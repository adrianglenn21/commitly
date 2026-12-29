import csv, io
from datetime import datetime, timedelta, timezone, date as date_cls
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response, StreamingResponse
from sqlalchemy import func, desc
from sqlalchemy.orm import Session
from ..database.session import get_db
from ..models.models import (GitAccount, Repository, Commit, ChangedFile, Branch,
    FeatureCategory, CommitClassification, SyncLog, Setting, ClassificationRule)
from ..schemas.schemas import *
from ..core.security import encrypt, generate_keypair, validate_private_key, fingerprint as fp_of
from ..core.config import DEFAULT_SYNC_MINUTES
from ..services import git_service, discovery, analytics
from ..services.classifier import recalculate_all

router = APIRouter()

def parse_dt(s):
    if not s: return None
    try:
        d = datetime.fromisoformat(s.replace("Z", "+00:00"))
        return d if d.tzinfo else d.replace(tzinfo=timezone.utc)
    except Exception:
        return None

def filters(repository_id=None, account_id=None, branch=None, author=None, date_from=None, date_to=None):
    return {"repository_id": repository_id, "account_id": account_id, "branch": branch, "author": author,
            "from": parse_dt(date_from), "to": parse_dt(date_to)}

def account_out(a: GitAccount):
    return {"id": a.id, "account_name": a.account_name, "hostname": a.hostname, "port": a.port,
        "ssh_username": a.ssh_username, "authentication_type": a.authentication_type,
        "provider_type": a.provider_type, "api_base_url": a.api_base_url,
        "has_private_key": bool(a.encrypted_private_key), "public_key": a.public_key,
        "key_fingerprint": a.key_fingerprint, "key_algorithm": a.key_algorithm,
        "host_key_fingerprint": a.host_key_fingerprint, "host_key_verified": bool(a.host_key_verified),
        "has_api_token": bool(a.encrypted_api_token), "connection_status": a.connection_status,
        "last_connected_at": a.last_connected_at.isoformat() if a.last_connected_at else None,
        "repository_count": len(a.repositories),
        "created_at": a.created_at.isoformat() if a.created_at else None}

def repo_out(r: Repository, db=None):
    tq = db.query(func.count(Commit.id)).filter_by(repository_id=r.id).scalar() if db else None
    return {"id": r.id, "git_account_id": r.git_account_id, "name": r.name, "namespace": r.namespace,
        "remote_url": r.remote_url, "local_path": r.local_path, "default_branch": r.default_branch,
        "description": r.description, "visibility": r.visibility, "is_monitored": bool(r.is_monitored),
        "sync_status": r.sync_status, "sync_interval": r.sync_interval, "last_synced_at": r.last_synced_at.isoformat() if r.last_synced_at else None,
        "last_error": r.last_error, "total_commits": tq,
        "git_account_name": r.git_account.account_name if r.git_account else None,
        "created_at": r.created_at.isoformat() if r.created_at else None}

def get_account(db, aid):
    a = db.query(GitAccount).filter_by(id=aid).first()
    if not a: raise HTTPException(404, "Git account not found")
    return a
def get_repo(db, rid):
    r = db.query(Repository).filter_by(id=rid).first()
    if not r: raise HTTPException(404, "Repository not found")
    return r

# ---------------- Git accounts ----------------
@router.post("/git-accounts", status_code=201)
def create_account(body: GitAccountCreate, db: Session = Depends(get_db)):
    a = GitAccount(account_name=body.account_name, hostname=body.hostname, port=body.port,
        ssh_username=body.ssh_username, provider_type=body.provider_type, api_base_url=body.api_base_url,
        authentication_type=body.authentication_type,
        encrypted_api_token=encrypt(body.api_token) if body.api_token else None)
    db.add(a); db.commit(); db.refresh(a)
    return account_out(a)

@router.get("/git-accounts")
def list_accounts(db: Session = Depends(get_db)):
    return [account_out(a) for a in db.query(GitAccount).order_by(GitAccount.id).all()]

@router.get("/git-accounts/{aid}")
def get_one_account(aid: int, db: Session = Depends(get_db)):
    return account_out(get_account(db, aid))

@router.put("/git-accounts/{aid}")
def update_account(aid: int, body: GitAccountUpdate, db: Session = Depends(get_db)):
    a = get_account(db, aid)
    for k, v in body.model_dump(exclude_none=True).items():
        if k == "api_token": a.encrypted_api_token = encrypt(v)
        else: setattr(a, k, v)
    db.commit(); db.refresh(a)
    return account_out(a)

@router.delete("/git-accounts/{aid}", status_code=204)
def delete_account(aid: int, db: Session = Depends(get_db)):
    a = get_account(db, aid); db.delete(a); db.commit()
    return Response(status_code=204)

# ---------------- SSH keys ----------------
@router.post("/git-accounts/{aid}/ssh-keys/upload")
def upload_key(aid: int, body: SSHKeyUpload, db: Session = Depends(get_db)):
    a = get_account(db, aid)
    res = validate_private_key(body.private_key, body.passphrase)
    if not res["valid"]:
        raise HTTPException(400, res["error"])
    a.encrypted_private_key = encrypt(body.private_key)
    a.encrypted_passphrase = encrypt(body.passphrase) if body.passphrase else None
    a.public_key = res["public_key"]; a.key_fingerprint = res["fingerprint"]; a.key_algorithm = res["algorithm"]
    a.authentication_type = "ssh_key"
    db.commit()
    return {"valid": True, "public_key": a.public_key, "fingerprint": a.key_fingerprint, "algorithm": a.key_algorithm}

@router.post("/git-accounts/{aid}/ssh-keys/generate")
def generate_key(aid: int, body: SSHKeyGenerate, db: Session = Depends(get_db)):
    a = get_account(db, aid)
    kp = generate_keypair(body.algorithm, body.passphrase)
    a.encrypted_private_key = encrypt(kp["private_key"])
    a.encrypted_passphrase = encrypt(body.passphrase) if body.passphrase else None
    a.public_key = kp["public_key"]; a.key_fingerprint = kp["fingerprint"]; a.key_algorithm = kp["algorithm"]
    a.authentication_type = "ssh_key"
    db.commit()
    return {"public_key": kp["public_key"], "fingerprint": kp["fingerprint"], "algorithm": kp["algorithm"]}

@router.get("/git-accounts/{aid}/ssh-keys/public")
def get_public_key(aid: int, db: Session = Depends(get_db)):
    a = get_account(db, aid)
    return {"public_key": a.public_key, "fingerprint": a.key_fingerprint, "algorithm": a.key_algorithm, "has_key": bool(a.encrypted_private_key)}

@router.delete("/git-accounts/{aid}/ssh-keys", status_code=204)
def delete_key(aid: int, db: Session = Depends(get_db)):
    a = get_account(db, aid)
    a.encrypted_private_key = None; a.encrypted_passphrase = None; a.public_key = None; a.key_fingerprint = None; a.key_algorithm = None
    db.commit(); return Response(status_code=204)

# ---------------- Connection / host verification ----------------
@router.post("/git-accounts/verify-host")
def verify_host(body: HostVerifyRequest):
    return git_service.ssh_keyscan(body.hostname, body.port)

@router.post("/git-accounts/{aid}/approve-host-key")
def approve_host(aid: int, db: Session = Depends(get_db)):
    a = get_account(db, aid)
    res = git_service.approve_host_key(a.hostname, int(a.port or 22))
    if res.get("ok"):
        fps = res.get("fingerprints") or []
        a.host_key_fingerprint = fps[0]["fingerprint"] if fps else None
        a.host_key_verified = True; db.commit()
    return res

@router.post("/git-accounts/{aid}/test-connection")
def test_conn(aid: int, body: TestConnectionRequest, db: Session = Depends(get_db)):
    a = get_account(db, aid)
    res = git_service.test_connection(a, body.repository_url)
    a.connection_status = res["status"]
    if res["status"] == "connected": a.last_connected_at = datetime.now(timezone.utc)
    db.commit()
    return res

@router.get("/git-accounts/{aid}/connection-status")
def conn_status(aid: int, db: Session = Depends(get_db)):
    a = get_account(db, aid)
    return {"id": a.id, "connection_status": a.connection_status, "last_connected_at": a.last_connected_at.isoformat() if a.last_connected_at else None,
            "has_private_key": bool(a.encrypted_private_key), "host_key_verified": bool(a.host_key_verified), "host_key_fingerprint": a.host_key_fingerprint}

# ---------------- Discovery ----------------
@router.post("/git-accounts/{aid}/discover-repositories")
def discover_repos(aid: int, db: Session = Depends(get_db)):
    a = get_account(db, aid)
    return discovery.discover(a)

@router.post("/git-accounts/{aid}/refresh-repositories")
def refresh_repos(aid: int, db: Session = Depends(get_db)):
    a = get_account(db, aid)
    res = discovery.discover(a)
    if res.get("ok"):
        existing_urls = {r.remote_url for r in a.repositories}
        added = 0
        for item in res["repositories"]:
            if item.get("ssh_url") and item["ssh_url"] not in existing_urls:
                db.add(Repository(git_account_id=aid, name=item["name"], namespace=item.get("namespace"),
                    remote_url=item["ssh_url"], default_branch=item.get("default_branch"),
                    description=item.get("description"), visibility=item.get("visibility"), is_monitored=False))
                added += 1
        db.commit(); res["added"] = added
    return res

@router.get("/git-accounts/{aid}/available-repositories")
def available_repos(aid: int, db: Session = Depends(get_db)):
    a = get_account(db, aid)
    res = discovery.discover(a)
    monitored = {r.remote_url for r in a.repositories}
    for item in res.get("repositories", []):
        item["already_added"] = item.get("ssh_url") in monitored
    return res

# ---------------- Repositories ----------------
@router.get("/repositories")
def list_repos(db: Session = Depends(get_db), account_id: int | None = None, monitored: bool | None = None, search: str | None = None):
    q = db.query(Repository)
    if account_id: q = q.filter_by(git_account_id=account_id)
    if monitored is not None: q = q.filter(Repository.is_monitored.is_(monitored))
    if search: q = q.filter(Repository.name.ilike(f"%{search}%"))
    out = []
    for r in q.order_by(Repository.name).all():
        stats = db.query(func.count(Commit.id), func.coalesce(func.sum(Commit.insertions),0),
            func.coalesce(func.sum(Commit.deletions),0), func.coalesce(func.sum(Commit.files_changed),0),
            func.max(Commit.committed_at)).filter_by(repository_id=r.id).first()
        d = repo_out(r, db)
        d.update({"insertions": stats[1], "deletions": stats[2], "files_changed": stats[3],
                  "last_commit_at": stats[4].isoformat() if stats[4] else None})
        out.append(d)
    return out

def _derive_name(payload: RepositoryCreate) -> str:
    if payload.name: return payload.name
    url = payload.remote_url.rstrip("/")
    base = url.split(":")[-1].split("/")[-1]
    return base.removesuffix(".git") or "repository"

@router.post("/repositories", status_code=201)
def create_repo(body: RepositoryCreate, db: Session = Depends(get_db), git_account_id: int | None = Query(None)):
    account = None
    if git_account_id:
        account = get_account(db, git_account_id)
    # validate (ls-remote when we have credentials)
    val = git_service.validate_repo_url(body.remote_url, account)
    if not val["ok"]:
        raise HTTPException(400, val.get("error") or "Invalid repository URL")
    r = Repository(git_account_id=git_account_id, name=_derive_name(body), namespace=body.namespace,
        remote_url=body.remote_url, default_branch=body.default_branch, description=body.description,
        visibility=body.visibility, is_monitored=body.is_monitored)
    db.add(r); db.commit(); db.refresh(r)
    return repo_out(r, db)

@router.post("/repositories/local-import", status_code=201)
def local_import(body: RepositoryCreate, db: Session = Depends(get_db)):
    """Import a local/on-prem path repository (no SSH server needed) — real Git data."""
    from pathlib import Path
    p = Path(body.remote_url).expanduser()
    if not p.exists(): raise HTTPException(400, f"Path not found: {p}")
    if not ((p / ".git").exists() or (p / "HEAD").exists()):
        raise HTTPException(400, "Path is not a Git repository (no .git directory).")
    # Ensure a bare Git account record exists for grouping
    acct = db.query(GitAccount).filter_by(hostname="local").first()
    if not acct:
        acct = GitAccount(account_name="Local repositories", hostname="local", port=22, ssh_username="",
                          provider_type="custom", authentication_type="local", connection_status="connected")
        db.add(acct); db.commit(); db.refresh(acct)
    existing = db.query(Repository).filter_by(git_account_id=acct.id, remote_url=str(p.resolve())).first()
    if existing: return repo_out(existing, db)
    r = Repository(git_account_id=acct.id, name=body.name or p.name, namespace=body.namespace or str(p.parent),
        remote_url=str(p.resolve()), default_branch=body.default_branch, description=body.description or f"Local path {p}",
        is_monitored=body.is_monitored, sync_status="never_synced")
    db.add(r); db.commit(); db.refresh(r)
    return repo_out(r, db)

@router.get("/repositories/{rid}")
def get_one_repo(rid: int, db: Session = Depends(get_db)):
    r = get_repo(db, rid)
    d = repo_out(r, db)
    stats = db.query(func.count(Commit.id), func.coalesce(func.sum(Commit.insertions),0),
        func.coalesce(func.sum(Commit.deletions),0), func.coalesce(func.sum(Commit.files_changed),0),
        func.max(Commit.committed_at), func.min(Commit.committed_at)).filter_by(repository_id=rid).first()
    d.update({"insertions": stats[1], "deletions": stats[2], "files_changed": stats[3],
              "last_commit_at": stats[4].isoformat() if stats[4] else None,
              "first_commit_at": stats[5].isoformat() if stats[5] else None,
              "branches": [{"branch_name": b.branch_name, "last_commit_hash": b.last_commit_hash,
                            "last_synced_at": b.last_synced_at.isoformat() if b.last_synced_at else None} for b in r.branches],
              "authors": [{"author": n, "commits": c} for n, c in db.query(Commit.author_name, func.count(Commit.id)).filter_by(repository_id=rid).group_by(Commit.author_name).order_by(desc(func.count(Commit.id))).limit(10).all()]})
    return d

@router.put("/repositories/{rid}")
def update_repo(rid: int, body: RepositoryUpdate, db: Session = Depends(get_db)):
    r = get_repo(db, rid)
    for k, v in body.model_dump(exclude_none=True).items(): setattr(r, k, v)
    db.commit(); db.refresh(r); return repo_out(r, db)

@router.delete("/repositories/{rid}", status_code=204)
def delete_repo(rid: int, db: Session = Depends(get_db)):
    r = get_repo(db, rid); db.delete(r); db.commit(); return Response(status_code=204)

@router.post("/repositories/{rid}/sync")
def sync_one(rid: int, db: Session = Depends(get_db)):
    r = get_repo(db, rid)
    return git_service.sync_repository(db, r)

@router.post("/repositories/sync-all")
def sync_global(db: Session = Depends(get_db)):
    return git_service.sync_all(db)

@router.get("/sync-logs")
def sync_logs(db: Session = Depends(get_db), limit: int = 50):
    rows = db.query(SyncLog).order_by(desc(SyncLog.started_at)).limit(limit).all()
    return [{"id": x.id, "repository_id": x.repository_id,
             "repository_name": (db.query(Repository.name).filter_by(id=x.repository_id).scalar() if x.repository_id else None),
             "started_at": x.started_at.isoformat() if x.started_at else None,
             "completed_at": x.completed_at.isoformat() if x.completed_at else None,
             "status": x.status, "commits_processed": x.commits_processed, "error_message": x.error_message} for x in rows]

@router.get("/sync/status")
def sync_status(db: Session = Depends(get_db)):
    repos = db.query(Repository).all()
    last = db.query(func.max(SyncLog.completed_at)).filter_by(status="success").scalar()
    return {"total_repositories": len(repos),
            "monitored": sum(1 for r in repos if r.is_monitored),
            "success": sum(1 for r in repos if r.sync_status == "success"),
            "errors": sum(1 for r in repos if r.sync_status == "error"),
            "last_successful_sync": last.isoformat() if last else None,
            "default_interval_minutes": _setting_int(db, "sync_interval_minutes", DEFAULT_SYNC_MINUTES)}

def _setting_int(db, key, default):
    s = db.query(Setting).filter_by(setting_key=key).first()
    try: return int(s.setting_value) if s and s.setting_value else default
    except Exception: return default

# ---------------- Dashboard / analytics ----------------
@router.get("/dashboard/overview")
def dash_overview(db: Session = Depends(get_db), repository_id: int|None=None, account_id: int|None=None,
                  branch: str|None=None, author: str|None=None, date_from: str|None=None, date_to: str|None=None):
    return analytics.overview(db, filters(repository_id, account_id, branch, author, date_from, date_to))

@router.get("/dashboard/activity")
def dash_activity(db: Session = Depends(get_db), repository_id: int|None=None, account_id: int|None=None,
                  branch: str|None=None, author: str|None=None, date_from: str|None=None, date_to: str|None=None):
    f = filters(repository_id, account_id, branch, author, date_from, date_to)
    series = analytics.daily_series(db, f)
    series = analytics.fill_date_range(series, f["from"], f["to"])
    st = analytics.streaks(db, f)
    return {"series": series, "by_repository": analytics.by_repository(db, f), **st}

@router.get("/dashboard/trends")
def dash_trends(db: Session = Depends(get_db), repository_id: int|None=None, account_id: int|None=None,
                branch: str|None=None, author: str|None=None, date_from: str|None=None, date_to: str|None=None):
    return analytics.daily_series(db, filters(repository_id, account_id, branch, author, date_from, date_to))

@router.get("/analytics/commits")
def an_commits(db: Session = Depends(get_db), repository_id: int|None=None, account_id: int|None=None,
               branch: str|None=None, author: str|None=None, date_from: str|None=None, date_to: str|None=None):
    f = filters(repository_id, account_id, branch, author, date_from, date_to)
    return {"series": analytics.fill_date_range(analytics.daily_series(db, f), f["from"], f["to"]),
            "by_repository": analytics.by_repository(db, f)}

@router.get("/analytics/categories")
def an_categories(db: Session = Depends(get_db), repository_id: int|None=None, account_id: int|None=None,
                  branch: str|None=None, author: str|None=None, date_from: str|None=None, date_to: str|None=None):
    return analytics.categories(db, filters(repository_id, account_id, branch, author, date_from, date_to))

@router.get("/analytics/features")
def an_features(db: Session = Depends(get_db), repository_id: int|None=None, account_id: int|None=None,
                branch: str|None=None, author: str|None=None, date_from: str|None=None, date_to: str|None=None):
    return analytics.features(db, filters(repository_id, account_id, branch, author, date_from, date_to))

@router.get("/analytics/languages")
def an_languages(db: Session = Depends(get_db), repository_id: int|None=None, account_id: int|None=None,
                 branch: str|None=None, author: str|None=None, date_from: str|None=None, date_to: str|None=None):
    return analytics.languages(db, filters(repository_id, account_id, branch, author, date_from, date_to))

@router.get("/analytics/activity-distribution")
def an_distribution(db: Session = Depends(get_db), repository_id: int|None=None, account_id: int|None=None,
                    branch: str|None=None, author: str|None=None, date_from: str|None=None, date_to: str|None=None):
    return analytics.distribution(db, filters(repository_id, account_id, branch, author, date_from, date_to))

# ---------------- Commits ----------------
def commit_out(c: Commit):
    cl = c.classification
    return {"id": c.id, "repository_id": c.repository_id,
        "repository_name": c.repository.name if c.repository else None,
        "commit_hash": c.commit_hash, "short_hash": c.commit_hash[:8],
        "parent_hashes": c.parent_hashes or [], "author_name": c.author_name, "author_email": c.author_email,
        "committer_name": c.committer_name, "committer_email": c.committer_email,
        "commit_message": c.commit_message, "subject": c.subject, "branch_name": c.branch_name,
        "committed_at": c.committed_at.isoformat() if c.committed_at else None,
        "files_changed": c.files_changed, "insertions": c.insertions, "deletions": c.deletions,
        "category": cl.category.name if cl and cl.category else None,
        "category_id": cl.category_id if cl else None,
        "feature_name": cl.feature_name if cl else None, "area": cl.area if cl else None,
        "classification_method": cl.classification_method if cl else None,
        "confidence_score": cl.confidence_score if cl else None,
        "manually_verified": bool(cl.manually_verified) if cl else False,
        "classification_id": cl.id if cl else None}

@router.get("/commits")
def list_commits(db: Session = Depends(get_db), repository_id: int|None=None, account_id: int|None=None,
                 branch: str|None=None, author: str|None=None, date_from: str|None=None, date_to: str|None=None,
                 category_id: int|None=None, search: str|None=None, page: int=1, page_size: int=50):
    f = filters(repository_id, account_id, branch, author, date_from, date_to)
    f["category_id"] = category_id
    q = analytics._filtered(db, f)
    if search:
        q = q.filter(Commit.subject.ilike(f"%{search}%") | Commit.commit_message.ilike(f"%{search}%") | Commit.commit_hash.ilike(f"%{search}%"))
    total = q.with_entities(func.count(Commit.id)).scalar() or 0
    rows = q.order_by(desc(Commit.committed_at)).offset((page-1)*page_size).limit(page_size).all()
    return {"items": [commit_out(c) for c in rows], "total": total, "page": page, "page_size": page_size, "total_pages": (total+page_size-1)//page_size if page_size else 0}

@router.get("/commits/{cid}")
def get_commit(cid: int, db: Session = Depends(get_db)):
    c = db.query(Commit).filter_by(id=cid).first()
    if not c: raise HTTPException(404, "Commit not found")
    d = commit_out(c)
    d["changed_files"] = [{"file_path": f.file_path, "file_extension": f.file_extension, "change_type": f.change_type,
                           "insertions": f.insertions, "deletions": f.deletions} for f in c.changed_files]
    return d

@router.put("/commits/{cid}/classification")
def update_classification(cid: int, body: ClassificationUpdate, db: Session = Depends(get_db)):
    c = db.query(Commit).filter_by(id=cid).first()
    if not c: raise HTTPException(404, "Commit not found")
    cl = c.classification
    if not cl:
        cl = CommitClassification(commit_id=c.id); db.add(cl)
    if body.category_id is not None: cl.category_id = body.category_id
    if body.feature_name is not None: cl.feature_name = body.feature_name
    if body.area is not None: cl.area = body.area
    cl.classification_method = "manual"; cl.manually_verified = True; cl.confidence_score = 1.0
    db.commit(); db.refresh(c)
    return commit_out(c)

@router.post("/commits/recalculate-classifications")
def recalc(db: Session = Depends(get_db)):
    return {"recalculated": recalculate_all(db)}

# ---------------- Categories & rules ----------------
@router.get("/categories")
def list_categories(db: Session = Depends(get_db)):
    total = dict(db.query(CommitClassification.category_id, func.count(CommitClassification.id)).group_by(CommitClassification.category_id).all())
    return [{"id": c.id, "name": c.name, "description": c.description, "color": c.color, "is_active": bool(c.is_active),
             "keywords": c.keywords or [], "commit_count": total.get(c.id, 0)} for c in db.query(FeatureCategory).order_by(FeatureCategory.name).all()]

@router.post("/categories", status_code=201)
def create_category(body: CategoryCreate, db: Session = Depends(get_db)):
    if db.query(FeatureCategory).filter_by(name=body.name).first():
        raise HTTPException(400, "Category already exists")
    c = FeatureCategory(name=body.name, color=body.color, description=body.description, keywords=body.keywords)
    db.add(c); db.commit(); db.refresh(c)
    return {"id": c.id, "name": c.name, "color": c.color, "description": c.description, "keywords": c.keywords or []}

@router.put("/categories/{cid}")
def update_category(cid: int, body: CategoryCreate, db: Session = Depends(get_db)):
    c = db.query(FeatureCategory).filter_by(id=cid).first()
    if not c: raise HTTPException(404, "Category not found")
    c.name = body.name; c.color = body.color; c.description = body.description; c.keywords = body.keywords
    db.commit(); return {"id": c.id, "name": c.name, "color": c.color}

@router.delete("/categories/{cid}", status_code=204)
def delete_category(cid: int, db: Session = Depends(get_db)):
    c = db.query(FeatureCategory).filter_by(id=cid).first()
    if not c: raise HTTPException(404, "Category not found")
    # detach classifications to a fallback category if present
    db.query(CommitClassification).filter_by(category_id=cid).update({"category_id": None})
    db.delete(c); db.commit(); return Response(status_code=204)

@router.get("/classification-rules")
def list_rules(db: Session = Depends(get_db)):
    return [{"id": r.id, "keyword": r.keyword, "category_name": r.category_name, "applies_to": r.applies_to, "priority": r.priority}
            for r in db.query(ClassificationRule).order_by(ClassificationRule.priority, ClassificationRule.keyword).all()]

@router.post("/classification-rules", status_code=201)
def create_rule(body: RuleCreate, db: Session = Depends(get_db)):
    r = ClassificationRule(keyword=body.keyword, category_name=body.category_name, applies_to=body.applies_to, priority=body.priority)
    db.add(r); db.commit(); db.refresh(r)
    return {"id": r.id, "keyword": r.keyword, "category_name": r.category_name, "applies_to": r.applies_to, "priority": r.priority}

@router.delete("/classification-rules/{rid}", status_code=204)
def delete_rule(rid: int, db: Session = Depends(get_db)):
    r = db.query(ClassificationRule).filter_by(id=rid).first()
    if not r: raise HTTPException(404, "Rule not found")
    db.delete(r); db.commit(); return Response(status_code=204)

# ---------------- Reports ----------------
def _report_range(db, kind: str, when: str | None):
    if kind == "daily":
        d = parse_dt(when) or datetime.now(timezone.utc)
        start = d.replace(hour=0, minute=0, second=0, microsecond=0)
        end = start + timedelta(days=1)
    elif kind == "weekly":
        d = parse_dt(when) or datetime.now(timezone.utc)
        start = (d - timedelta(days=d.weekday())).replace(hour=0, minute=0, second=0, microsecond=0)
        end = start + timedelta(days=7)
    elif kind == "monthly":
        d = parse_dt(when) or datetime.now(timezone.utc)
        start = d.replace(day=1, hour=0, minute=0, second=0, microsecond=0)
        end = (start + timedelta(days=32)).replace(day=1)
    elif kind == "yearly":
        d = parse_dt(when) or datetime.now(timezone.utc)
        start = d.replace(month=1, day=1, hour=0, minute=0, second=0, microsecond=0)
        end = start.replace(year=start.year + 1)
    else:
        raise HTTPException(400, "kind must be daily, weekly, monthly, or yearly")
    return start, end

def build_report(db, kind: str, when: str | None, account_id=None, repository_id=None):
    start, end = _report_range(db, kind, when)
    f = {"repository_id": repository_id, "account_id": account_id, "branch": None, "author": None, "from": start, "to": end}
    commits = analytics._filtered(db, f).order_by(Commit.committed_at).all()
    prev_f = {**f, "from": start - (end-start), "to": start}
    prev_count = analytics._filtered(db, prev_f).with_entities(func.count(Commit.id)).scalar() or 0
    cats = analytics.categories(db, f)
    feats = analytics.features(db, f)
    repos = analytics.by_repository(db, f)
    return {
        "kind": kind, "period_start": start.isoformat(), "period_end": end.isoformat(),
        "total_commits": len(commits), "previous_period_commits": prev_count,
        "change_pct": round(((len(commits)-prev_count)/prev_count*100),1) if prev_count else None,
        "lines_added": sum(c.insertions or 0 for c in commits), "lines_deleted": sum(c.deletions or 0 for c in commits),
        "files_modified": sum(c.files_changed or 0 for c in commits),
        "repositories_worked_on": sorted({c.repository.name for c in commits if c.repository}),
        "most_active_repository": repos[0]["name"] if repos else None,
        "top_categories": cats[:5], "category_distribution": cats,
        "top_features": feats[:10],
        "daily_activity": analytics.daily_series(db, f),
        "timeline": [{"time": c.committed_at.isoformat() if c.committed_at else None, "subject": c.subject,
                      "repository_name": c.repository.name if c.repository else None,
                      "category": c.classification.category.name if c.classification and c.classification.category else None,
                      "feature": c.classification.feature_name if c.classification else None,
                      "files_changed": c.files_changed, "insertions": c.insertions, "deletions": c.deletions} for c in commits],
        "accomplishments": [c.subject for c in commits if c.subject],
    }

@router.get("/reports/daily")
def daily_report(db: Session = Depends(get_db), date: str|None=None, account_id: int|None=None, repository_id: int|None=None):
    return build_report(db, "daily", date, account_id, repository_id)

@router.get("/reports/weekly")
def weekly_report(db: Session = Depends(get_db), date: str|None=None, account_id: int|None=None, repository_id: int|None=None):
    return build_report(db, "weekly", date, account_id, repository_id)

@router.get("/reports/monthly")
def monthly_report(db: Session = Depends(get_db), date: str|None=None, account_id: int|None=None, repository_id: int|None=None):
    return build_report(db, "monthly", date, account_id, repository_id)

@router.get("/reports/yearly")
def yearly_report(db: Session = Depends(get_db), date: str|None=None, account_id: int|None=None, repository_id: int|None=None):
    return build_report(db, "yearly", date, account_id, repository_id)

@router.get("/reports/export")
def export_report(db: Session = Depends(get_db), kind: str="daily", date: str|None=None, format: str="csv",
                  account_id: int|None=None, repository_id: int|None=None):
    report = build_report(db, kind, date, account_id, repository_id)
    if format == "csv":
        buf = io.StringIO(); w = csv.writer(buf)
        w.writerow(["time","repository","subject","category","feature","files_changed","insertions","deletions"])
        for t in report["timeline"]:
            cl = (t.get("category") or "")
            w.writerow([t["time"], t["repository_name"], t["subject"], cl, t.get("feature") or "", t["files_changed"], t["insertions"], t["deletions"]])
        data = buf.getvalue().encode()
        return Response(content=data, media_type="text/csv", headers={"Content-Disposition": f'attachment; filename="commitly-{kind}-report.csv"'})
    if format == "pdf":
        from reportlab.lib.pagesizes import A4
        from reportlab.lib.units import mm
        from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle
        from reportlab.lib.styles import getSampleStyleSheet
        from reportlab.lib import colors
        bio = io.BytesIO()
        styles = getSampleStyleSheet()
        doc = SimpleDocTemplate(bio, pagesize=A4, topMargin=15*mm, bottomMargin=15*mm, leftMargin=15*mm, rightMargin=15*mm,
                                title=f"Commitly {kind} report")
        story = [Paragraph(f"Commitly — {kind.capitalize()} Development Report", styles["Title"]),
                 Paragraph(f"{report['period_start'][:10]} to {report['period_end'][:10]}", styles["Normal"]), Spacer(1, 10),
                 Paragraph(f"Total commits: <b>{report['total_commits']}</b> &nbsp; Lines added: <b>{report['lines_added']}</b> &nbsp; "
                           f"Lines deleted: <b>{report['lines_deleted']}</b> &nbsp; Files modified: <b>{report['files_modified']}</b> &nbsp; "
                           f"Repositories: <b>{', '.join(report['repositories_worked_on']) or '—'}</b>", styles["Normal"]), Spacer(1, 12),
                 Paragraph("Accomplishments (from commit messages)", styles["Heading2"])]
        for a in report["accomplishments"][:100]:
            story.append(Paragraph("• " + (a.replace("&","&amp;")[:200]), styles["Normal"]))
        story.append(Spacer(1, 12)); story.append(Paragraph("Commit timeline", styles["Heading2"]))
        rows = [["Time","Repository","Subject","Files","+","-"]]
        for t in report["timeline"][:200]:
            rows.append([(t["time"] or "")[:16], t["repository_name"] or "", (t["subject"] or "")[:70], str(t["files_changed"]), str(t["insertions"]), str(t["deletions"])])
        tbl = Table(rows, repeatRows=1, colWidths=[32*mm, 30*mm, 80*mm, 14*mm, 14*mm, 14*mm])
        tbl.setStyle(TableStyle([("BACKGROUND",(0,0),(-1,0),colors.HexColor("#111827")),("TEXTCOLOR",(0,0),(-1,0),colors.white),
                                 ("FONTSIZE",(0,0),(-1,-1),8),("GRID",(0,0),(-1,-1),0.4,colors.grey),("VALIGN",(0,0),(-1,-1),"TOP")]))
        story.append(tbl)
        doc.build(story)
        return Response(content=bio.getvalue(), media_type="application/pdf",
                        headers={"Content-Disposition": f'attachment; filename="commitly-{kind}-report.pdf"'})
    raise HTTPException(400, "format must be csv or pdf")

# ---------------- Settings ----------------
@router.get("/settings")
def get_settings(db: Session = Depends(get_db)):
    rows = {s.setting_key: s.setting_value for s in db.query(Setting).all()}
    return {"sync_interval_minutes": rows.get("sync_interval_minutes", str(DEFAULT_SYNC_MINUTES)),
            "app_name": rows.get("app_name", "Commitly"),
            "values": rows}

@router.put("/settings/{key}")
def put_setting(key: str, body: SettingUpdate, db: Session = Depends(get_db)):
    s = db.query(Setting).filter_by(setting_key=key).first()
    if not s: s = Setting(setting_key=key, setting_value=body.value); db.add(s)
    else: s.setting_value = body.value
    db.commit()
    return {"setting_key": key, "setting_value": body.value}

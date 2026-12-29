from datetime import date as date_cls, datetime, timedelta, timezone
from sqlalchemy import func, desc
from ..models.models import Commit, Repository, ChangedFile, CommitClassification, FeatureCategory, GitAccount

def _filtered(db, params: dict):
    q = db.query(Commit)
    if params.get("repository_id"): q = q.filter(Commit.repository_id == params["repository_id"])
    if params.get("account_id"):
        q = q.join(Repository, Commit.repository_id == Repository.id).filter(Repository.git_account_id == params["account_id"])
    if params.get("branch"): q = q.filter(Commit.branch_name == params["branch"])
    if params.get("author"):
        q = q.filter((Commit.author_name.ilike(f"%{params['author']}%")) | (Commit.author_email.ilike(f"%{params['author']}%")))
    if params.get("from"): q = q.filter(Commit.committed_at >= params["from"])
    if params.get("to"): q = q.filter(Commit.committed_at <= params["to"])
    if params.get("category_id"):
        q = q.join(CommitClassification, Commit.id == CommitClassification.commit_id).filter(CommitClassification.category_id == params["category_id"])
    return q

def _period(db, params, days: int):
    end = params.get("to") or datetime.now(timezone.utc)
    if isinstance(end, str): end = datetime.fromisoformat(end)
    start = end - timedelta(days=days)
    p = {**params, "from": start, "to": end}
    row = _filtered(db, p).with_entities(func.count(Commit.id)).first()
    return row[0] if row else 0

def _pct(cur, prev):
    if not prev: return None
    return round(((cur - prev) / prev) * 100, 1)

def overview(db, params: dict) -> dict:
    q = _filtered(db, params)
    total = q.with_entities(func.count(Commit.id), func.coalesce(func.sum(Commit.insertions),0),
        func.coalesce(func.sum(Commit.deletions),0), func.coalesce(func.sum(Commit.files_changed),0)).first()
    repo_q = db.query(Repository)
    if params.get("account_id"): repo_q = repo_q.filter(Repository.git_account_id == params["account_id"])
    total_repos = repo_q.count()
    active_repos = db.query(Commit.repository_id).distinct().count() if not params.get("repository_id") else 1
    # active days + avg/day
    days_q = q.with_entities(func.date(Commit.committed_at)).distinct()
    active_days = days_q.count()
    avg_per_day = round((total[0] or 0) / active_days, 2) if active_days else 0
    span_days = 0
    if params.get("from") and params.get("to"):
        f = params["from"] if isinstance(params["from"], datetime) else datetime.fromisoformat(str(params["from"]))
        t = params["to"] if isinstance(params["to"], datetime) else datetime.fromisoformat(str(params["to"]))
        span_days = max(1, (t - f).days)
    # most active repo
    top = (q.with_entities(Repository.name, func.count(Commit.id).label("n")).join(Repository, Commit.repository_id==Repository.id)
           .group_by(Repository.name).order_by(desc("n")).first())
    return {
        "total_commits": total[0] or 0, "total_repositories": total_repos, "active_repositories": active_repos,
        "lines_added": total[1] or 0, "lines_deleted": total[2] or 0, "files_modified": total[3] or 0,
        "active_days": active_days, "average_commits_per_day": avg_per_day,
        "most_active_repository": top[0] if top else None,
        "commits_change_pct_vs_prev_period": _pct(total[0] or 0, _prev_period_count(db, params)),
        "lines_change_pct_vs_prev_period": None,
    }

def _prev_period_count(db, params):
    if not params.get("from") or not params.get("to"): return 0
    f = params["from"] if isinstance(params["from"], datetime) else datetime.fromisoformat(str(params["from"]))
    t = params["to"] if isinstance(params["to"], datetime) else datetime.fromisoformat(str(params["to"]))
    span = t - f
    p = {k:v for k,v in params.items() if k not in ("from","to")}
    p["from"] = f - span; p["to"] = f
    return _filtered(db, p).with_entities(func.count(Commit.id)).first()[0] or 0

def daily_series(db, params: dict) -> list[dict]:
    rows = (_filtered(db, params).with_entities(func.date(Commit.committed_at).label("d"),
        func.count(Commit.id).label("commits"), func.coalesce(func.sum(Commit.insertions),0).label("ins"),
        func.coalesce(func.sum(Commit.deletions),0).label("del_"), func.coalesce(func.sum(Commit.files_changed),0).label("files"))
        .group_by("d").order_by("d").all())
    return [{"date": str(r.d), "commits": r.commits, "insertions": r.ins, "deletions": r.del_, "files_changed": r.files} for r in rows]

def fill_date_range(series, start, end):
    if not start or not end: return series
    s = start.date() if isinstance(start, datetime) else datetime.fromisoformat(str(start)).date()
    e = end.date() if isinstance(end, datetime) else datetime.fromisoformat(str(end)).date()
    by = {x["date"]: x for x in series}
    out, cur = [], s
    while cur <= e:
        out.append(by.get(str(cur), {"date": str(cur), "commits":0,"insertions":0,"deletions":0,"files_changed":0}))
        cur += timedelta(days=1)
    return out

def _to_date(v):
    # func.date() results arrive as str on SQLite (and may be datetime/date elsewhere)
    if v is None: return None
    if isinstance(v, datetime): return v.date()
    if isinstance(v, str): return date_cls.fromisoformat(v[:10])
    return v

def streaks(db, params: dict) -> dict:
    rows = _filtered(db, params).with_entities(func.date(Commit.committed_at).label("d")).distinct().order_by("d").all()
    days = sorted({d for d in (_to_date(r.d) for r in rows) if d})
    longest = cur = 0; prev = None
    for d in days:
        cur = cur + 1 if prev and (d - prev).days == 1 else 1
        longest = max(longest, cur); prev = d
    # current streak ending today/yesterday
    streak, target = 0, datetime.now(timezone.utc).date()
    dayset = set(days)
    if target not in dayset: target -= timedelta(days=1)
    while target in dayset:
        streak += 1; target -= timedelta(days=1)
    return {"active_days": len(days), "longest_streak": longest, "current_streak": streak}

def distribution(db, params: dict) -> dict:
    rows = _filtered(db, params).all()
    by_weekday = [0]*7; by_hour = [0]*24
    for c in rows:
        if c.committed_at:
            by_weekday[c.committed_at.weekday()] += 1
            by_hour[c.committed_at.hour] += 1
    return {"by_weekday": by_weekday, "by_hour": by_hour, "total": len(rows)}

def languages(db, params: dict) -> list[dict]:
    rows = (_filtered(db, params).join(ChangedFile, ChangedFile.commit_id==Commit.id)
        .with_entities(ChangedFile.file_extension, func.count(ChangedFile.id).label("n"),
                       func.coalesce(func.sum(ChangedFile.insertions),0).label("ins"))
        .group_by(ChangedFile.file_extension).order_by(desc("n")).all())
    return [{"language": (r.file_extension or "no-extension"), "files": r.n, "insertions": r.ins} for r in rows]

def categories(db, params: dict) -> list[dict]:
    q = (_filtered(db, params).join(CommitClassification, Commit.id==CommitClassification.commit_id)
         .with_entities(FeatureCategory.id, FeatureCategory.name, FeatureCategory.color, func.count(Commit.id).label("n"))
         .outerjoin(FeatureCategory, CommitClassification.category_id==FeatureCategory.id)
         .group_by(FeatureCategory.id, FeatureCategory.name, FeatureCategory.color).order_by(desc("n")))
    rows = q.all(); total = sum(r.n for r in rows) or 0
    return [{"id": r.id, "name": r.name or "Uncategorized", "color": r.color or "#94a3b8", "commits": r.n,
             "percentage": round(r.n/total*100,1) if total else 0} for r in rows]

def features(db, params: dict) -> list[dict]:
    rows = (_filtered(db, params).join(CommitClassification, Commit.id==CommitClassification.commit_id)
        .with_entities(CommitClassification.feature_name, CommitClassification.area,
                       FeatureCategory.name.label("cat"), func.count(Commit.id).label("n"),
                       func.coalesce(func.sum(Commit.files_changed),0).label("f"))
        .outerjoin(FeatureCategory, CommitClassification.category_id==FeatureCategory.id)
        .group_by(CommitClassification.feature_name, CommitClassification.area, FeatureCategory.name)
        .order_by(desc("n")).all())
    return [{"feature": r.feature_name, "area": r.area, "category": r.cat, "commits": r.n, "files_changed": r.f} for r in rows]

def by_repository(db, params: dict) -> list[dict]:
    rows = (_filtered(db, params).with_entities(Repository.id, Repository.name, func.count(Commit.id).label("n"),
        func.coalesce(func.sum(Commit.insertions),0).label("ins"), func.coalesce(func.sum(Commit.deletions),0).label("del_"),
        func.coalesce(func.sum(Commit.files_changed),0).label("f"))
        .join(Repository, Commit.repository_id==Repository.id)
        .group_by(Repository.id, Repository.name).order_by(desc("n")).all())
    return [{"repository_id": r.id, "name": r.name, "commits": r.n, "insertions": r.ins, "deletions": r.del_, "files_changed": r.f} for r in rows]

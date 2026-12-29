"""Git-over-SSH operations via the system git CLI (argument arrays only, never a shell).
Uses dedicated bare-mirror clones; read-only; StrictHostKeyChecking always on."""
import os, re, shutil, socket, subprocess, tempfile, threading
from datetime import datetime, timezone
from pathlib import Path
from ..core.config import CLONES_DIR, KNOWN_HOSTS
from ..core.security import encrypt, decrypt, decrypted_unlocked_pem
from .classifier import classify_and_store

_locks: dict[int, threading.Lock] = {}
_locks_guard = threading.Lock()
def repo_lock(repo_id: int) -> threading.Lock:
    with _locks_guard:
        return _locks.setdefault(repo_id, threading.Lock())

def _run(args: list[str], env=None, timeout=120, cwd=None) -> subprocess.CompletedProcess:
    full_env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
    if env: full_env.update(env)
    return subprocess.run(args, capture_output=True, text=True, timeout=timeout, env=full_env, cwd=cwd)

def _ssh_env(account) -> tuple[dict, tempfile.TemporaryDirectory | None]:
    """Returns env with GIT_SSH_COMMAND pointing at a short-lived 0600 key file, or LOCAL if no key."""
    if not getattr(account, "encrypted_private_key", None):
        return {}, None
    pem = decrypted_unlocked_pem(account)
    if not pem:
        return {}, None
    tmp = tempfile.TemporaryDirectory(prefix="commitly-ssh-")
    os.chmod(tmp.name, 0o700)
    key_path = Path(tmp.name) / "id_key"
    key_path.write_text(pem)
    os.chmod(key_path, 0o600)
    KNOWN_HOSTS.touch(exist_ok=True)
    cmd = (f"ssh -i {key_path} -o IdentitiesOnly=yes -o BatchMode=yes "
           f"-o StrictHostKeyChecking=yes -o UserKnownHostsFile={KNOWN_HOSTS} "
           f"-o ConnectTimeout=15")
    if account.port and int(account.port) != 22:
        cmd += f" -p {account.port}"
    return {"GIT_SSH_COMMAND": cmd}, tmp

def ssh_keyscan(hostname: str, port: int = 22) -> dict:
    """Retrieve host keys without trusting them. Returns fingerprint data."""
    try:
        proc = _run(["ssh-keyscan", "-T", "10", "-p", str(port), "-t", "ed25519,ecdsa,rsa", hostname], timeout=30)
    except Exception as e:
        return {"ok": False, "error": f"Could not reach host: {e}", "lines": [], "fingerprints": []}
    lines = [l for l in proc.stdout.splitlines() if l and not l.startswith("#")]
    fps = []
    for line in lines:
        parts = line.split()
        if len(parts) >= 3:
            from ..core.security import fingerprint
            pub = f"{parts[1]} {parts[2]}"
            fps.append({"key_type": parts[1], "fingerprint": fingerprint(pub), "public_key": pub})
    stderr = proc.stderr.strip()
    if not lines:
        return {"ok": False, "error": stderr or "No host key received (host unreachable or port closed)",
                "lines": [], "fingerprints": []}
    return {"ok": True, "error": None, "lines": lines, "fingerprints": fps}

LOOPBACK_ALIASES = {"127.0.0.1": ["localhost"], "localhost": ["127.0.0.1"], "::1": ["localhost", "127.0.0.1"]}

def approve_host_key(hostname: str, port: int = 22) -> dict:
    res = ssh_keyscan(hostname, port)
    if not res["ok"]:
        return res
    lines = list(res["lines"])
    fingerprints = list(res["fingerprints"])
    trusted = {f["fingerprint"] for f in fingerprints}
    aliases_added = []
    # known_hosts matching is literal: [127.0.0.1]:2222 does not cover [localhost]:2222.
    # For loopback hosts, also store the alias name — but only when the
    # fingerprint matches one just scanned for the primary hostname (same
    # server/key, so no new trust decision is introduced).
    for alias in LOOPBACK_ALIASES.get(hostname.lower(), []):
        ares = ssh_keyscan(alias, port)
        if not ares["ok"]:
            continue
        if any(f["fingerprint"] in trusted for f in ares["fingerprints"]):
            for f in ares["fingerprints"]:
                if f not in fingerprints:
                    fingerprints.append(f)
            lines.extend(ares["lines"])
            aliases_added.append(alias)
    KNOWN_HOSTS.touch(exist_ok=True)
    existing = KNOWN_HOSTS.read_text() if KNOWN_HOSTS.exists() else ""
    to_add = [l for l in lines if l not in existing]
    if to_add:
        with KNOWN_HOSTS.open("a") as f:
            for l in to_add: f.write(l + "\n")
    return {"ok": True, "error": None, "lines": lines, "fingerprints": fingerprints,
            "added": len(to_add), "aliases_added": aliases_added}

def test_connection(account, repo_url: str | None = None) -> dict:
    host = account.hostname
    port = int(account.port or 22)
    # 1. TCP reachability (skip for local paths / already-a-path host)
    if host and not Path(host).exists() and ":" not in host and "/" not in host:
        try:
            with socket.create_connection((host, port), timeout=8):
                pass
        except Exception as e:
            return {"status": "unreachable", "detail": f"Server unreachable at {host}:{port} ({e.__class__.__name__})."}
    if not getattr(account, "host_key_verified", False) and repo_url and "://" not in repo_url and repo_url.startswith(f"{account.ssh_username}@"):
        # surface host-key requirement but still attempt ls-remote so user sees real status
        pass
    # 2. git ls-remote if a URL given
    if repo_url:
        env, tmp = _ssh_env(account) if account else ({}, None)
        try:
            proc = _run(["git", "ls-remote", "--exit-code", repo_url], env=env, timeout=60)
        except subprocess.TimeoutExpired:
            return {"status": "timeout", "detail": "Connection timed out during git ls-remote."}
        except Exception as e:
            return {"status": "error", "detail": str(e)}
        finally:
            if tmp: tmp.cleanup()
        if proc.returncode == 0:
            n = len([l for l in proc.stdout.splitlines() if l.strip()])
            return {"status": "connected", "detail": f"SSH authentication OK. Repository reachable ({n} refs)."}
        err = (proc.stderr or "").lower()
        if "host key verification failed" in err or "remote host identification" in err:
            return {"status": "host_key_verification_required", "detail": "Host key verification required. Fetch and approve the host fingerprint first."}
        if "permission denied" in err and "publickey" in err:
            return {"status": "authentication_failed", "detail": "Authentication failed — check the SSH private key / public key registered on the server."}
        if "could not resolve hostname" in err or "connection refused" in err or "timed out" in err:
            return {"status": "unreachable", "detail": "Server unreachable. Check hostname and port."}
        if "repository not found" in err or "does not exist" in err or "403" in err:
            return {"status": "repository_access_denied", "detail": "Repository access denied or not found for this SSH identity."}
        return {"status": "error", "detail": (proc.stderr or "git ls-remote failed").strip()[:400]}
    return {"status": "connected", "detail": "Host reachable over TCP. Supply a repository URL to verify Git authentication."}

def validate_repo_url(url: str, account=None) -> dict:
    if not url or not url.strip():
        return {"ok": False, "error": "Repository URL is required."}
    url = url.strip()
    if Path(url).exists():  # local repository path (useful for testing / LAN shares)
        return {"ok": Path(url, ".git").exists() or Path(url, "HEAD").exists(), "error": None if (Path(url, ".git").exists() or Path(url, "HEAD").exists()) else "Path is not a Git repository.", "is_local": True}
    if not re.match(r"^([\w.-]+@[\w.-]+:|ssh://|git@|https?://)", url):
        return {"ok": False, "error": "Enter an SSH URL like git@host:owner/repo.git or a local path."}
    if account is not None:
        env, tmp = _ssh_env(account)
        try:
            proc = _run(["git", "ls-remote", "--exit-code", url], env=env, timeout=60)
        except subprocess.TimeoutExpired:
            return {"ok": False, "error": "Timed out validating repository access."}
        finally:
            if tmp: tmp.cleanup()
        if proc.returncode == 0:
            return {"ok": True, "error": None}
        return {"ok": False, "error": (proc.stderr or "Repository not accessible").strip()[:400]}
    return {"ok": True, "error": None}

def _local_clone_path(repo) -> Path:
    acct_id = repo.git_account_id or 0
    base = CLONES_DIR / f"account-{acct_id}"
    base.mkdir(parents=True, exist_ok=True)
    name = re.sub(r"[^A-Za-z0-9._-]", "_", (repo.name or f"repo-{repo.id}"))[:80]
    return base / f"{repo.id}-{name}.git"

def ensure_clone(db, repo, account) -> Path:
    path = Path(repo.local_path) if repo.local_path else _local_clone_path(repo)
    if repo.local_path and Path(repo.local_path).exists():
        path = Path(repo.local_path)
    env, tmp = _ssh_env(account) if account else ({}, None)
    try:
        if (path / "HEAD").exists():
            proc = _run(["git", "fetch", "--all", "--tags", "--prune"], env=env, cwd=str(path), timeout=300)
            if proc.returncode != 0:
                raise RuntimeError(f"git fetch failed: {(proc.stderr or '').strip()[:500]}")
        else:
            path.parent.mkdir(parents=True, exist_ok=True)
            proc = _run(["git", "clone", "--mirror", repo.remote_url, str(path)], env=env, timeout=900)
            if proc.returncode != 0:
                raise RuntimeError(f"git clone failed: {(proc.stderr or '').strip()[:500]}")
    finally:
        if tmp: tmp.cleanup()
    repo.local_path = str(path)
    return path

HEADER_FMT = "%H%x1f%P%x1f%an%x1f%ae%x1f%cn%x1f%ce%x1f%aI%x1f%s%x1f%b%x1e"
NUMSTAT_RE = re.compile(r"^(\d+|-)\s+(\d+|-)\s+(.*)$")

def _parse_log(output: str) -> list[dict]:
    # git emits: HEADER %x1e NUMSTAT HEADER %x1e NUMSTAT ...  (numstat follows its commit)
    commits = []
    segments = output.split("\x1e")
    for idx, segment in enumerate(segments):
        lines = segment.split("\n")
        pos = 0
        if idx > 0 and commits:
            # leading lines of this segment are the previous commit's numstat
            while pos < len(lines):
                line = lines[pos]
                if line == "":
                    pos += 1; continue
                m = NUMSTAT_RE.match(line)
                if not m: break
                ins = 0 if m.group(1) == "-" else int(m.group(1))
                dele = 0 if m.group(2) == "-" else int(m.group(2))
                fp = m.group(3)
                if " => " in fp:
                    fp = fp.split(" => ")[-1].strip("{}")
                commits[-1]["files"].append({"path": fp, "insertions": ins, "deletions": dele})
                pos += 1
        while pos < len(lines) and lines[pos] == "":
            pos += 1
        if pos >= len(lines):
            continue
        header = lines[pos].split("\x1f")
        if len(header) < 8:
            continue
        body_extra = "\n".join(lines[pos+1:]).strip()
        body = header[8] if len(header) > 8 else ""
        if body_extra:
            body = (body + "\n" + body_extra).strip()
        commits.append({
            "hash": header[0], "parents": header[1].split() if header[1] else [],
            "author_name": header[2], "author_email": header[3],
            "committer_name": header[4], "committer_email": header[5],
            "committed_at": header[6], "subject": header[7],
            "body": body, "files": []})
    return commits

def _branches(path: Path, env) -> list[str]:
    proc = _run(["git", "for-each-ref", "--format=%(refname:short)", "refs/heads", "refs/remotes"], env=env, cwd=str(path), timeout=60)
    branches = []
    for line in proc.stdout.splitlines():
        b = line.strip()
        if b and not b.endswith("/HEAD"):
            branches.append(b)
    return branches or ["HEAD"]

def sync_repository(db, repo) -> dict:
    """Incremental, idempotent sync of one repository. Returns {status, commits_processed, error}."""
    from ..models.models import Commit, ChangedFile, Branch, SyncLog
    lock = repo_lock(repo.id)
    if not lock.acquire(blocking=False):
        return {"status": "already_running", "commits_processed": 0, "error": "Synchronization already in progress for this repository."}
    log = SyncLog(repository_id=repo.id, status="running")
    db.add(log); db.commit(); db.refresh(log)
    processed = 0
    try:
        account = repo.git_account
        path = ensure_clone(db, repo, account)
        env, tmp = _ssh_env(account) if account else ({}, None)
        try:
            branches = _branches(path, env)
            seen_hashes: set[str] = set()
            branch_of: dict[str, str] = {}
            for br in branches:
                proc = _run(["git", "log", "--pretty=format:" + HEADER_FMT, "--numstat", br], env=env, cwd=str(path), timeout=600)
                if proc.returncode != 0:
                    continue
                for c in _parse_log(proc.stdout):
                    branch_of.setdefault(c["hash"], br)
                    if c["hash"] in seen_hashes: continue
                    seen_hashes.add(c["hash"])
                    exists = db.query(Commit).filter_by(repository_id=repo.id, commit_hash=c["hash"]).first()
                    if exists:
                        if not exists.branch_name: exists.branch_name = br
                        continue
                    try:
                        committed = datetime.fromisoformat(c["committed_at"])
                    except Exception:
                        committed = datetime.now(timezone.utc)
                    commit = Commit(repository_id=repo.id, commit_hash=c["hash"], parent_hashes=c["parents"],
                        author_name=c["author_name"], author_email=c["author_email"],
                        committer_name=c["committer_name"], committer_email=c["committer_email"],
                        commit_message=(c["subject"] + ("\n" + c["body"] if c["body"] else "")), subject=c["subject"],
                        committed_at=committed, branch_name=br,
                        files_changed=len(c["files"]),
                        insertions=sum(f["insertions"] for f in c["files"]),
                        deletions=sum(f["deletions"] for f in c["files"]))
                    db.add(commit); db.flush()
                    for f in c["files"]:
                        ext = f["path"].rsplit(".", 1)[-1].lower() if "." in f["path"].rsplit("/",1)[-1] else ""
                        ctype = "binary" if (f["insertions"] == 0 and f["deletions"] == 0) else "modified"
                        db.add(ChangedFile(commit_id=commit.id, file_path=f["path"], file_extension=ext,
                                           change_type=ctype, insertions=f["insertions"], deletions=f["deletions"]))
                    db.flush()
                    classify_and_store(db, commit)
                    processed += 1
                db.commit()
            # branch rows
            for br in branches:
                proc = _run(["git", "rev-parse", br], env=env, cwd=str(path), timeout=30)
                head = proc.stdout.strip() if proc.returncode == 0 else None
                row = db.query(Branch).filter_by(repository_id=repo.id, branch_name=br).first()
                if not row:
                    row = Branch(repository_id=repo.id, branch_name=br); db.add(row)
                row.last_commit_hash = head; row.last_synced_at = datetime.now(timezone.utc)
            db.commit()
        finally:
            if tmp: tmp.cleanup()
        repo.sync_status = "success"; repo.last_synced_at = datetime.now(timezone.utc); repo.last_error = None
        log.status = "success"; log.commits_processed = processed; log.completed_at = datetime.now(timezone.utc)
        db.commit()
        return {"status": "success", "commits_processed": processed, "error": None}
    except Exception as e:
        db.rollback()
        repo.sync_status = "error"; repo.last_error = str(e)[:1000]
        log.status = "failed"; log.error_message = str(e)[:1000]; log.completed_at = datetime.now(timezone.utc)
        log.commits_processed = processed
        try: db.commit()
        except Exception: db.rollback()
        return {"status": "failed", "commits_processed": processed, "error": str(e)[:500]}
    finally:
        lock.release()

def sync_all(db, only_monitored: bool = True) -> dict:
    from ..models.models import Repository
    q = db.query(Repository)
    if only_monitored: q = q.filter(Repository.is_monitored.is_(True))
    results = []
    for repo in q.all():
        results.append({"repository_id": repo.id, "name": repo.name, **sync_repository(db, repo)})
    return {"results": results, "synced": sum(1 for r in results if r["status"] == "success"),
            "failed": sum(1 for r in results if r["status"] == "failed")}

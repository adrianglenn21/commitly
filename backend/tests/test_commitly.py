import os, subprocess, sys, tempfile
from pathlib import Path
import pytest

# Isolate DB/data before importing app modules
TMP = tempfile.mkdtemp(prefix="commitly-test-")
os.environ["COMMITLY_DATA_DIR"] = TMP
os.environ["DATABASE_URL"] = f"sqlite:///{TMP}/test.db"
os.environ["COMMITLY_SCHEDULER"] = "0"
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.core.security import encrypt, decrypt, generate_keypair, validate_private_key
from app.services.classifier import classify
from app.database.session import SessionLocal, init_db
from app.models.models import GitAccount, Repository, Commit
from app.services.git_service import sync_repository
from app.services import analytics

def run(*args, cwd):
    subprocess.run(args, cwd=cwd, check=True, capture_output=True, text=True,
                   env={**os.environ, "GIT_AUTHOR_NAME":"Ada Dev","GIT_AUTHOR_EMAIL":"ada@example.com",
                        "GIT_COMMITTER_NAME":"Ada Dev","GIT_COMMITTER_EMAIL":"ada@example.com"})

@pytest.fixture(scope="module")
def db():
    init_db()
    s = SessionLocal()
    yield s
    s.close()

def make_repo(tmp_path: Path) -> Path:
    repo = tmp_path / "sample-app"; repo.mkdir()
    run("git","init","-b","main", cwd=repo)
    (repo/"README.md").write_text("# Sample\n")
    run("git","add",".", cwd=repo); run("git","commit","-m","docs: initial readme", cwd=repo)
    (repo/"auth.py").write_text("def login():\n    pass\n")
    run("git","add",".", cwd=repo); run("git","commit","-m","feat(auth): implement login token handling", cwd=repo)
    (repo/"auth.py").write_text("def login():\n    return 'ok'\n")
    run("git","add",".", cwd=repo); run("git","commit","-m","fix: resolve authentication token expiration", cwd=repo)
    (repo/"dashboard.tsx").write_text("export const D = () => null;\n")
    run("git","add",".", cwd=repo); run("git","commit","-m","feat: add temperature monitoring chart to dashboard", cwd=repo)
    run("git","checkout","-b","feature-sensor", cwd=repo)
    (repo/"sensor.py").write_text("temp = 21\n")
    run("git","add",".", cwd=repo); run("git","commit","-m","feat(iot): add sensor reading for temperature", cwd=repo)
    return repo

def test_encryption_roundtrip():
    assert decrypt(encrypt("top-secret")) == "top-secret"
    assert encrypt(None) is None

def test_keygen_and_validation():
    kp = generate_keypair("ED25519", "pw12345")
    ok = validate_private_key(kp["private_key"], "pw12345")
    assert ok["valid"] and ok["fingerprint"].startswith("SHA256:")
    bad = validate_private_key(kp["private_key"], "wrong")
    assert not bad["valid"]
    garbage = validate_private_key("not a key at all......", None)
    assert not garbage["valid"]

def test_classifier_rules(db):
    r = classify(db, "fix: resolve authentication token expiration", "", ["src/auth/token.py"], "main")
    assert r["category_name"] == "Bug Fixes"
    r2 = classify(db, "feat: implement real-time temperature monitoring", "", ["iot/sensor.py"], "main")
    assert r2["category_name"] in ("IoT and Automation", "Feature Development", "Dashboard and Analytics")
    assert "temperature" in r2["feature_name"].lower()

def test_sync_incremental_and_dedupe(db, tmp_path):
    source = make_repo(tmp_path)
    acct = GitAccount(account_name="Local", hostname="local", ssh_username="", authentication_type="local")
    db.add(acct); db.commit(); db.refresh(acct)
    repo = Repository(git_account_id=acct.id, name="sample-app", remote_url=str(source), is_monitored=True)
    db.add(repo); db.commit(); db.refresh(repo)
    res1 = sync_repository(db, repo)
    assert res1["status"] == "success", res1
    assert res1["commits_processed"] >= 5
    count1 = db.query(Commit).filter_by(repository_id=repo.id).count()
    res2 = sync_repository(db, repo)  # second sync: no duplicates
    assert res2["status"] == "success"
    assert db.query(Commit).filter_by(repository_id=repo.id).count() == count1
    # new commit picked up incrementally
    (source/"new.py").write_text("x=1\n")
    run("git","add",".", cwd=source); run("git","commit","-m","feat: add new module", cwd=source)
    res3 = sync_repository(db, repo)
    assert res3["commits_processed"] == 1
    assert db.query(Commit).filter_by(repository_id=repo.id).count() == count1 + 1
    # analytics from real data
    ov = analytics.overview(db, {})
    assert ov["total_commits"] == count1 + 1
    assert ov["lines_added"] > 0
    cats = analytics.categories(db, {})
    assert cats and cats[0]["commits"] >= 1
    langs = analytics.languages(db, {})
    assert any(l["language"] == "py" for l in langs)

def test_api_smoke(db):
    from fastapi.testclient import TestClient
    from app.main import app
    c = TestClient(app)
    assert c.get("/health").json()["status"] == "ok"
    r = c.post("/api/v1/git-accounts", json={"account_name":"LAN Git","hostname":"10.80.1.250","ssh_username":"git","port":22,"provider_type":"gitea","api_base_url":"http://10.80.1.250:3000"})
    assert r.status_code == 201, r.text
    aid = r.json()["id"]
    # private key never in responses
    assert "encrypted_private_key" not in r.text
    kp = c.post(f"/api/v1/git-accounts/{aid}/ssh-keys/generate", json={"algorithm":"ED25519"})
    assert kp.status_code == 200 and kp.json()["public_key"].startswith("ssh-ed25519")
    pub = c.get(f"/api/v1/git-accounts/{aid}/ssh-keys/public").json()
    assert pub["has_key"] is True and "private" not in str(pub).lower()
    ov = c.get("/api/v1/dashboard/overview").json()
    assert "total_commits" in ov
    # Regression: /dashboard/activity (streaks) must not 500 on SQLite date strings
    act = c.get("/api/v1/dashboard/activity")
    assert act.status_code == 200, act.text
    body = act.json()
    assert "series" in body and "longest_streak" in body and "current_streak" in body
    assert c.get("/api/v1/analytics/commits").status_code == 200
    rep = c.get("/api/v1/reports/weekly").json()
    assert "timeline" in rep
    for kind in ("monthly", "yearly"):
        r = c.get(f"/api/v1/reports/{kind}")
        assert r.status_code == 200, (kind, r.text)
        assert r.json()["kind"] == kind and "timeline" in r.json()
    assert c.get("/api/v1/reports/bogus").status_code in (400, 404)

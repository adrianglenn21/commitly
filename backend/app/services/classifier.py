"""Deterministic, rule-based commit classification (AI classifier can plug in later
behind classify_commit())."""
import re
from sqlalchemy.orm import Session
from ..models.models import FeatureCategory, ClassificationRule, CommitClassification

DEFAULT_CATEGORIES = [
    ("Frontend Development", "#38bdf8", ["frontend","ui component","react","vue","angular","css","html","tsx","jsx","button","page","view","screen","layout"]),
    ("Backend Development", "#a78bfa", ["backend","server","endpoint logic","service","controller","api handler","middleware","job","worker"]),
    ("API Integration", "#34d399", ["api integration","rest api","graphql","webhook","http client","fetch ","axios","third-party","external api"]),
    ("Database", "#f59e0b", ["database","migration","schema","sql","query","table","index","postgres","mysql","sqlite","orm","seed"]),
    ("Authentication", "#f87171", ["auth","login","logout","session","token","password","oauth","jwt","permission","role","access control","credential"]),
    ("Dashboard and Analytics", "#10b981", ["dashboard","analytics","chart","graph","report","metrics","statistics","visualization","kpi"]),
    ("UI/UX Improvements", "#e879f9", ["ux","ui improvement","design","styling","theme","responsive","accessibility","animation","polish"]),
    ("Bug Fixes", "#ef4444", ["fix","bug","bugfix","hotfix","repair","resolve issue","crash","error handling","regression"]),
    ("Refactoring", "#94a3b8", ["refactor","cleanup","clean up","restructure","simplify","rename","extract","dead code","technical debt"]),
    ("DevOps and Infrastructure", "#fb923c", ["devops","docker","ci/cd","pipeline","deploy","infrastructure","server config","nginx","systemd","backup"]),
    ("Testing", "#4ade80", ["test","spec","pytest","jest","unit test","integration test","e2e","fixture","coverage"]),
    ("Documentation", "#facc15", ["docs","documentation","readme","comment","changelog","guide","manual"]),
    ("IoT and Automation", "#2dd4bf", ["iot","sensor","temperature","humidity","mqtt","esp32","esp8266","arduino","raspberry","device","automation","relay","monitoring hardware"]),
    ("Performance Optimization", "#f472b6", ["performance","optimize","optimisation","optimization","cache","speed","latency","query optimization","bundle"]),
    ("Security", "#fca5a5", ["security","vulnerability","xss","csrf","sanitize","encryption","secret","injection","hardening"]),
    ("Feature Development", "#6ee7b7", ["feat","feature","implement","add","introduce","new feature"]),
]

PATH_RULES = [
    (r"(^|/)(api|backend|server|src/routes|app/api)/", "Backend Development"),
    (r"(^|/)(components|pages|views|src/app|frontend|ui)/", "Frontend Development"),
    (r"(^|/)(migrations|db|database|models|prisma)/|\.sql$", "Database"),
    (r"(^|/)(tests?|__tests__|spec)/|test_|_test\.|\.spec\.", "Testing"),
    (r"\.(md|rst|txt)$|docs/", "Documentation"),
    (r"(^|/)(auth|security)/|auth", "Authentication"),
    (r"docker|Dockerfile|\.github/workflows|terraform|\.ya?ml$", "DevOps and Infrastructure"),
    (r"(^|/)(\.pio|firmware|iot|devices?)/", "IoT and Automation"),
]

CONVENTIONAL = {"feat":"Feature Development","feature":"Feature Development","fix":"Bug Fixes","bugfix":"Bug Fixes",
  "hotfix":"Bug Fixes","refactor":"Refactoring","docs":"Documentation","doc":"Documentation","test":"Testing",
  "chore":"DevOps and Infrastructure","ci":"DevOps and Infrastructure","perf":"Performance Optimization",
  "security":"Security","style":"UI/UX Improvements","ui":"UI/UX Improvements"}

def seed_categories(db: Session):
    existing = {c.name for c in db.query(FeatureCategory).all()}
    for name, color, kws in DEFAULT_CATEGORIES:
        if name not in existing:
            db.add(FeatureCategory(name=name, color=color, keywords=kws))
    db.commit()

def _clean_feature(text: str) -> str:
    t = re.sub(r"^(feat|fix|refactor|docs?|test|chore|ci|perf|style|ui|hotfix|bugfix)(\([^)]*\))?:\s*", "", text.strip(), flags=re.I)
    t = re.sub(r"^(add|implement|implementing|fix|fixes|fixed|resolve|resolves|update|updates|create|added|improve|improves)\s+", "", t, flags=re.I)
    t = t.strip(" .-:").split("\n")[0].strip()
    if len(t) > 80: t = t[:80].rsplit(" ", 1)[0]
    return (t[:1].upper() + t[1:]) if t else "General Development"

def _area_from_paths(paths):
    for p in paths:
        parts = [x for x in p.split("/") if x]
        for part in parts[:-1]:
            if part not in {"src","app","lib","packages","internal","cmd"}:
                return part.replace("-"," ").replace("_"," ").title()
    return None

def classify(db: Session, subject: str, body: str, file_paths: list[str], branch: str | None) -> dict:
    text = f"{subject}\n{body}".lower()
    paths = [p.lower() for p in file_paths]
    scores: dict[str, float] = {}

    def bump(name, pts): scores[name] = scores.get(name, 0) + pts

    m = re.match(r"\s*([a-z]+)(\([^)]*\))?:", subject.lower())
    prefix_cat = CONVENTIONAL.get(m.group(1)) if m else None
    if prefix_cat: bump(prefix_cat, 3)

    # Conventional scope often names the area, e.g. feat(auth): ...
    scope = None
    if m:
        sm = re.search(r"\(([^)]*)\)", subject)
        if sm: scope = sm.group(1)

    # DB categories with keywords
    cats = db.query(FeatureCategory).filter(FeatureCategory.is_active.is_(True)).all() if db else []
    cat_by_name = {c.name: c for c in cats}
    for c in cats:
        for kw in (c.keywords or []):
            if kw.lower() in text: bump(c.name, 1)
        if scope and (scope.lower() in [k.lower() for k in (c.keywords or [])] or scope.lower() in c.name.lower()):
            bump(c.name, 2.5)
    # user rules
    try:
        rules = db.query(ClassificationRule).order_by(ClassificationRule.priority).all() if db else []
    except Exception:
        rules = []
    for r in rules:
        hay = text if r.applies_to in ("message","any") else ""
        phay = "\n".join(paths) if r.applies_to in ("path","any") else ""
        if r.keyword.lower() in hay or r.keyword.lower() in phay:
            bump(r.category_name, 2.5)

    for p in paths:
        for pat, name in PATH_RULES:
            if re.search(pat, p): bump(name, 0.7)

    # extension hints
    exts = {p.rsplit(".",1)[-1] for p in paths if "." in p}
    if exts & {"tsx","jsx","css","scss","html"}: bump("Frontend Development", 0.5)
    if exts & {"py","go","rs","java"} and paths and all(re.search(r"(api|server|backend|routes)", p) for p in paths[:3]): bump("Backend Development", 0.8)
    if ".sql" in exts or any(p.endswith(".sql") for p in paths): bump("Database", 0.8)

    if branch and re.search(r"fix|bug", branch.lower()): bump("Bug Fixes", 1)
    if branch and re.search(r"feat|feature", branch.lower()): bump("Feature Development", 1)

    if not scores:
        category, conf = "Feature Development", 0.3
    else:
        category, conf = max(scores.items(), key=lambda kv: kv[1])
        conf = min(0.95, 0.45 + scores[category] * 0.09)
    feature = _clean_feature(subject)
    area = (scope.replace("-"," ").replace("_"," ").title() if scope else None) or _area_from_paths(file_paths)
    # If a known custom/default category exists use it, else fall back to Feature Development row
    cat_obj = cat_by_name.get(category)
    return {"category_name": category, "category_id": cat_obj.id if cat_obj else None,
            "feature_name": feature, "area": area, "confidence_score": round(conf,2), "method":"rule"}

def classify_and_store(db: Session, commit) -> CommitClassification | None:
    paths = [f.file_path or "" for f in commit.changed_files]
    r = classify(db, commit.subject or "", commit.commit_message or "", paths, commit.branch_name)
    existing = commit.classification if hasattr(commit, "classification") else None
    if existing and existing.manually_verified:
        return existing
    if existing:
        existing.category_id = r["category_id"]; existing.feature_name = r["feature_name"]
        existing.area = r["area"]; existing.confidence_score = r["confidence_score"]
        existing.classification_method = r["method"]
        return existing
    obj = CommitClassification(commit_id=commit.id, category_id=r["category_id"], feature_name=r["feature_name"],
        area=r["area"], confidence_score=r["confidence_score"], classification_method=r["method"])
    db.add(obj)
    return obj

def recalculate_all(db: Session) -> int:
    from ..models.models import Commit
    n = 0
    for commit in db.query(Commit).all():
        if commit.classification and commit.classification.manually_verified: continue
        classify_and_store(db, commit); n += 1
    db.commit()
    return n

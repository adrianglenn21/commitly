"""Repository discovery: provider APIs (Gitea/Forgejo/GitLab) + generic SSH via ls-remote."""
import httpx
from ..core.security import decrypt

def discover(account) -> dict:
    ptype = (account.provider_type or "custom").lower()
    if ptype in ("gitea", "forgejo"):
        return _gitea_like(account, ptype)
    if ptype == "gitlab":
        return _gitlab(account)
    return {"ok": False, "error": "Automatic discovery is not available for generic SSH servers. Add repositories manually with their SSH URL.", "repositories": []}

def _base(account) -> str:
    if account.api_base_url:
        return account.api_base_url.rstrip("/")
    proto = "https" if int(account.port or 22) == 443 else "http"
    return f"{proto}://{account.hostname}"

def _gitea_like(account, ptype):
    base = _base(account)
    token = decrypt(account.encrypted_api_token) if account.encrypted_api_token else None
    headers = {"Accept": "application/json"}
    if token: headers["Authorization"] = f"token {token}"
    repos, page = [], 1
    try:
        while True:
            r = httpx.get(f"{base}/api/v1/user/repos", params={"limit": 50, "page": page}, headers=headers, timeout=30)
            r.raise_for_status()
            batch = r.json()
            if not batch: break
            for item in batch:
                owner = (item.get("owner") or {}).get("login", "")
                repos.append({"name": item.get("name"), "namespace": owner,
                    "ssh_url": item.get("ssh_url") or item.get("clone_url"),
                    "default_branch": item.get("default_branch"), "description": item.get("description"),
                    "visibility": "private" if item.get("private") else "public"})
            if len(batch) < 50: break
            page += 1
    except httpx.HTTPStatusError as e:
        label = ptype.capitalize()
        if e.response.status_code in (401, 403):
            token_note = "No API token is configured for this account." if not token else "The configured API token was rejected."
            return {"ok": False, "error": (
                f"{label} API discovery failed with {e.response.status_code} (unauthorized). "
                "/api/v1/user/repos requires a personal access token — your SSH key authenticates Git cloning, but the REST API needs its own token. "
                f"{token_note} To fix: in {label}, open your avatar menu → Settings → Applications → “Generate New Token” "
                "(grant repository read access, e.g. the `repo` / `read:repository` scopes), then in Commitly go to "
                "Settings → Git Connections → Edit this account and paste it into “New API token”. "
                "Alternatively, skip discovery and add repositories manually by SSH URL on the Repositories page — that works with your SSH key alone."
            ), "repositories": []}
        return {"ok": False, "error": f"{label} API discovery failed ({e.response.status_code}): {e}. Check the API base URL, or add repositories manually.", "repositories": []}
    except Exception as e:
        return {"ok": False, "error": f"{ptype.capitalize()} API discovery failed: {e}. Check the API base URL is reachable from the backend (e.g. http://localhost:3000), or add repositories manually.", "repositories": []}
    return {"ok": True, "error": None, "repositories": repos}

def _gitlab(account):
    base = _base(account)
    token = decrypt(account.encrypted_api_token) if account.encrypted_api_token else None
    headers = {"Accept": "application/json"}
    if token: headers["PRIVATE-TOKEN"] = token
    repos, page = [], 1
    try:
        while True:
            r = httpx.get(f"{base}/api/v4/projects", params={"membership": "true", "per_page": 100, "page": page}, headers=headers, timeout=30)
            r.raise_for_status()
            batch = r.json()
            if not batch: break
            for item in batch:
                ns = ((item.get("namespace") or {}).get("full_path") or (item.get("namespace") or {}).get("name") or "")
                repos.append({"name": item.get("path") or item.get("name"), "namespace": ns,
                    "ssh_url": item.get("ssh_url_to_repo"), "default_branch": item.get("default_branch"),
                    "description": item.get("description"),
                    "visibility": item.get("visibility")})
            if len(batch) < 100: break
            page += 1
    except httpx.HTTPStatusError as e:
        if e.response.status_code in (401, 403):
            token_note = "No API token is configured for this account." if not token else "The configured API token was rejected."
            return {"ok": False, "error": (
                f"GitLab API discovery failed with {e.response.status_code} (unauthorized). "
                f"{token_note} Create a personal access token in GitLab (User settings → Access tokens, scope `read_api`) "
                "and paste it into Settings → Git Connections → Edit → “New API token”. "
                "Alternatively, add repositories manually by SSH URL — that uses your SSH key alone."
            ), "repositories": []}
        return {"ok": False, "error": f"GitLab API discovery failed ({e.response.status_code}): {e}. Check the API base URL, or add repositories manually.", "repositories": []}
    except Exception as e:
        return {"ok": False, "error": f"GitLab API discovery failed: {e}. Check the API base URL is reachable from the backend, or add repositories manually.", "repositories": []}
    return {"ok": True, "error": None, "repositories": repos}

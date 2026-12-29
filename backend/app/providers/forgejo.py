from ..services.discovery import _gitea_like

def discover_repositories(account):
    return _gitea_like(account, "forgejo")

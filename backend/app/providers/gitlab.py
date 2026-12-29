from ..services.discovery import _gitlab

def discover_repositories(account):
    return _gitlab(account)

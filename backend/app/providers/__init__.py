"""Provider adapters for automatic repository discovery.

Implementations live in app/services/discovery.py (shared HTTP plumbing for
Gitea/Forgejo's compatible APIs and GitLab's API). Generic SSH servers use
manual registration via `git ls-remote` (see app/services/git_service.py).
"""
from ..services.discovery import discover

__all__ = ["discover"]

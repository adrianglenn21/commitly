from pydantic import BaseModel, Field
from typing import Optional
from datetime import datetime

class GitAccountCreate(BaseModel):
    account_name: str
    hostname: str = "localhost"
    port: int = 22
    ssh_username: str = "git"
    provider_type: str = "custom"
    api_base_url: Optional[str] = None
    api_token: Optional[str] = None
    authentication_type: str = "ssh_key"

class GitAccountUpdate(BaseModel):
    account_name: Optional[str] = None
    hostname: Optional[str] = None
    port: Optional[int] = None
    ssh_username: Optional[str] = None
    provider_type: Optional[str] = None
    api_base_url: Optional[str] = None
    api_token: Optional[str] = None
    authentication_type: Optional[str] = None

class SSHKeyUpload(BaseModel):
    private_key: str = Field(..., min_length=20)
    passphrase: Optional[str] = None

class SSHKeyGenerate(BaseModel):
    algorithm: str = "ED25519"
    passphrase: Optional[str] = None

class TestConnectionRequest(BaseModel):
    repository_url: Optional[str] = None

class RepositoryCreate(BaseModel):
    name: Optional[str] = None
    namespace: Optional[str] = None
    remote_url: str
    default_branch: Optional[str] = None
    description: Optional[str] = None
    visibility: Optional[str] = None
    is_monitored: bool = True

class RepositoryUpdate(BaseModel):
    name: Optional[str] = None
    namespace: Optional[str] = None
    remote_url: Optional[str] = None
    default_branch: Optional[str] = None
    description: Optional[str] = None
    is_monitored: Optional[bool] = None
    sync_interval: Optional[int] = None

class BulkRepositories(BaseModel):
    repositories: list[RepositoryCreate]

class CategoryCreate(BaseModel):
    name: str
    color: str = "#10b981"
    description: Optional[str] = None
    keywords: list[str] = []

class ClassificationUpdate(BaseModel):
    category_id: Optional[int] = None
    feature_name: Optional[str] = None
    area: Optional[str] = None

class RuleCreate(BaseModel):
    keyword: str
    category_name: str
    applies_to: str = "any"
    priority: int = 100

class SettingUpdate(BaseModel):
    value: str

class HostVerifyRequest(BaseModel):
    hostname: str
    port: int = 22

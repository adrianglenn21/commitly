from datetime import datetime, timezone
from sqlalchemy import (Column, Integer, String, Text, Boolean, DateTime, Float,
                        ForeignKey, UniqueConstraint, Index, JSON)
from sqlalchemy.orm import relationship
from ..database.session import Base

def now(): return datetime.now(timezone.utc)

class GitAccount(Base):
    __tablename__ = "git_accounts"
    id = Column(Integer, primary_key=True)
    account_name = Column(String(200), nullable=False)
    hostname = Column(String(255), nullable=False)
    port = Column(Integer, default=22)
    ssh_username = Column(String(100), default="git")
    authentication_type = Column(String(50), default="ssh_key")  # ssh_key | none (local)
    encrypted_private_key = Column(Text)
    encrypted_passphrase = Column(Text)
    public_key = Column(Text)
    key_fingerprint = Column(String(120))
    key_algorithm = Column(String(20))
    host_key_fingerprint = Column(String(120))
    host_key_verified = Column(Boolean, default=False)
    provider_type = Column(String(50), default="custom")  # custom|gitea|forgejo|gitlab
    api_base_url = Column(String(500))  # e.g. http://10.80.1.250:3000 for provider APIs
    encrypted_api_token = Column(Text)
    connection_status = Column(String(50), default="unknown")
    last_connected_at = Column(DateTime(timezone=True))
    created_at = Column(DateTime(timezone=True), default=now)
    updated_at = Column(DateTime(timezone=True), default=now, onupdate=now)
    repositories = relationship("Repository", back_populates="git_account", cascade="all, delete-orphan")

class Repository(Base):
    __tablename__ = "repositories"
    __table_args__ = (UniqueConstraint("git_account_id", "remote_url", name="uq_repo_account_url"),)
    id = Column(Integer, primary_key=True)
    git_account_id = Column(Integer, ForeignKey("git_accounts.id", ondelete="CASCADE"), index=True)
    name = Column(String(300), nullable=False)
    namespace = Column(String(300))
    remote_url = Column(String(1000), nullable=False)
    local_path = Column(String(1000))
    default_branch = Column(String(200))
    description = Column(Text)
    visibility = Column(String(50))
    is_monitored = Column(Boolean, default=True, index=True)
    sync_status = Column(String(50), default="never_synced")
    sync_interval = Column(Integer)  # minutes; null = global setting
    last_synced_at = Column(DateTime(timezone=True))
    last_error = Column(Text)
    created_at = Column(DateTime(timezone=True), default=now)
    updated_at = Column(DateTime(timezone=True), default=now, onupdate=now)
    git_account = relationship("GitAccount", back_populates="repositories")
    commits = relationship("Commit", back_populates="repository", cascade="all, delete-orphan")
    branches = relationship("Branch", back_populates="repository", cascade="all, delete-orphan")

class Commit(Base):
    __tablename__ = "commits"
    __table_args__ = (UniqueConstraint("repository_id", "commit_hash", name="uq_commit_repo_hash"),
                      Index("ix_commit_repo_time", "repository_id", "committed_at"))
    id = Column(Integer, primary_key=True)
    repository_id = Column(Integer, ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True)
    commit_hash = Column(String(64), nullable=False, index=True)
    parent_hashes = Column(JSON, default=list)
    author_name = Column(String(300), index=True)
    author_email = Column(String(300), index=True)
    committer_name = Column(String(300))
    committer_email = Column(String(300))
    commit_message = Column(Text)
    subject = Column(String(1000), index=True)
    committed_at = Column(DateTime(timezone=True), index=True)
    branch_name = Column(String(300), index=True)
    files_changed = Column(Integer, default=0)
    insertions = Column(Integer, default=0)
    deletions = Column(Integer, default=0)
    repository = relationship("Repository", back_populates="commits")
    changed_files = relationship("ChangedFile", back_populates="commit", cascade="all, delete-orphan")
    classification = relationship("CommitClassification", back_populates="commit", uselist=False, cascade="all, delete-orphan")

class ChangedFile(Base):
    __tablename__ = "changed_files"
    id = Column(Integer, primary_key=True)
    commit_id = Column(Integer, ForeignKey("commits.id", ondelete="CASCADE"), nullable=False, index=True)
    file_path = Column(String(1000))
    file_extension = Column(String(50), index=True)
    change_type = Column(String(20), default="modified")  # added|modified|deleted|renamed|binary
    insertions = Column(Integer, default=0)
    deletions = Column(Integer, default=0)
    commit = relationship("Commit", back_populates="changed_files")

class Branch(Base):
    __tablename__ = "branches"
    __table_args__ = (UniqueConstraint("repository_id", "branch_name", name="uq_branch_repo_name"),)
    id = Column(Integer, primary_key=True)
    repository_id = Column(Integer, ForeignKey("repositories.id", ondelete="CASCADE"), nullable=False, index=True)
    branch_name = Column(String(300), nullable=False)
    last_commit_hash = Column(String(64))
    last_synced_at = Column(DateTime(timezone=True))
    repository = relationship("Repository", back_populates="branches")

class FeatureCategory(Base):
    __tablename__ = "feature_categories"
    id = Column(Integer, primary_key=True)
    name = Column(String(150), unique=True, nullable=False)
    description = Column(Text)
    color = Column(String(20), default="#10b981")
    is_active = Column(Boolean, default=True)
    keywords = Column(JSON, default=list)  # rule keywords for this category
    created_at = Column(DateTime(timezone=True), default=now)

class CommitClassification(Base):
    __tablename__ = "commit_classifications"
    id = Column(Integer, primary_key=True)
    commit_id = Column(Integer, ForeignKey("commits.id", ondelete="CASCADE"), unique=True, nullable=False)
    category_id = Column(Integer, ForeignKey("feature_categories.id"), index=True)
    feature_name = Column(String(300), index=True)
    area = Column(String(300))
    classification_method = Column(String(50), default="rule")  # rule | manual | ai
    confidence_score = Column(Float, default=0.5)
    manually_verified = Column(Boolean, default=False)
    created_at = Column(DateTime(timezone=True), default=now)
    updated_at = Column(DateTime(timezone=True), default=now, onupdate=now)
    commit = relationship("Commit", back_populates="classification")
    category = relationship("FeatureCategory")

class SyncLog(Base):
    __tablename__ = "sync_logs"
    id = Column(Integer, primary_key=True)
    repository_id = Column(Integer, ForeignKey("repositories.id", ondelete="SET NULL"), index=True)
    started_at = Column(DateTime(timezone=True), default=now)
    completed_at = Column(DateTime(timezone=True))
    status = Column(String(50), default="running")  # running|success|failed
    commits_processed = Column(Integer, default=0)
    error_message = Column(Text)

class Setting(Base):
    __tablename__ = "settings"
    __table_args__ = (UniqueConstraint("setting_key", name="uq_setting_key"),)
    id = Column(Integer, primary_key=True)
    setting_key = Column(String(150), unique=True, nullable=False)
    setting_value = Column(Text)
    updated_at = Column(DateTime(timezone=True), default=now, onupdate=now)

class ClassificationRule(Base):
    __tablename__ = "classification_rules"
    id = Column(Integer, primary_key=True)
    keyword = Column(String(200), nullable=False, index=True)
    category_name = Column(String(150), nullable=False, index=True)
    applies_to = Column(String(20), default="any")  # message|path|any
    priority = Column(Integer, default=100)
    created_at = Column(DateTime(timezone=True), default=now)

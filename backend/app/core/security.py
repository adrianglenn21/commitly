"""Credential encryption (Fernet/AES-128-CBC+HMAC, master key outside SQLite)
and SSH key generation/validation/fingerprinting."""
import base64, hashlib, os
from cryptography.fernet import Fernet, InvalidToken
from cryptography.hazmat.primitives.asymmetric import ed25519, rsa
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.serialization import (
    Encoding, PrivateFormat, PublicFormat, NoEncryption, BestAvailableEncryption,
    load_pem_private_key, load_ssh_public_key)
from .config import SECRETS_DIR, MASTER_KEY_ENV

def _master_key() -> bytes:
    if MASTER_KEY_ENV:
        return MASTER_KEY_ENV.encode()
    path = SECRETS_DIR / "master.key"
    if path.exists():
        return path.read_bytes().strip()
    key = Fernet.generate_key()
    path.write_bytes(key)
    os.chmod(path, 0o600)
    return key

_fernet = Fernet(_master_key())

def encrypt(plaintext: str | None) -> str | None:
    if plaintext is None or plaintext == "":
        return None
    return _fernet.encrypt(plaintext.encode()).decode()

def decrypt(ciphertext: str | None) -> str | None:
    if not ciphertext:
        return None
    try:
        return _fernet.decrypt(ciphertext.encode()).decode()
    except InvalidToken:
        return None

def fingerprint(public_key_openssh: str) -> str:
    """OpenSSH SHA256 fingerprint, e.g. SHA256:abc..."""
    try:
        pub = load_ssh_public_key(public_key_openssh.encode())
        raw = pub.public_bytes(Encoding.OpenSSH, PublicFormat.OpenSSH).split()[1]
        digest = base64.b64encode(hashlib.sha256(base64.b64decode(raw)).digest()).decode().rstrip("=")
        return f"SHA256:{digest}"
    except Exception:
        return ""

def _load_private(pem: str, passphrase: str | None):
    from cryptography.hazmat.primitives.serialization import load_ssh_private_key
    pw = passphrase.encode() if passphrase else None
    try:
        return load_pem_private_key(pem.encode(), password=pw)
    except Exception:
        return load_ssh_private_key(pem.encode(), password=pw)

def validate_private_key(pem: str, passphrase: str | None) -> dict:
    """Returns {valid, error, public_key, fingerprint, algorithm}."""
    try:
        key = _load_private(pem, passphrase)
    except Exception as e:
        msg = str(e).lower()
        err = "Invalid passphrase" if "passphrase" in msg or "password" in msg else "Invalid private key"
        return {"valid": False, "error": err, "public_key": None, "fingerprint": None, "algorithm": None}
    algo = "ED25519" if isinstance(key, ed25519.Ed25519PrivateKey) else "RSA" if isinstance(key, rsa.RSAPrivateKey) else type(key).__name__
    pub = key.public_key().public_bytes(Encoding.OpenSSH, PublicFormat.OpenSSH).decode()
    return {"valid": True, "error": None, "public_key": pub, "fingerprint": fingerprint(pub), "algorithm": algo}

def generate_keypair(algorithm: str = "ED25519", passphrase: str | None = None) -> dict:
    if algorithm.upper().startswith("RSA"):
        key = rsa.generate_private_key(public_exponent=65537, key_size=3072)
    else:
        key = ed25519.Ed25519PrivateKey.generate()
        algorithm = "ED25519"
    enc = BestAvailableEncryption(passphrase.encode()) if passphrase else NoEncryption()
    priv = key.private_bytes(Encoding.PEM, PrivateFormat.OpenSSH, enc).decode()
    pub = key.public_key().public_bytes(Encoding.OpenSSH, PublicFormat.OpenSSH).decode()
    return {"private_key": priv, "public_key": pub, "fingerprint": fingerprint(pub), "algorithm": algorithm.upper()}

def decrypted_unlocked_pem(account) -> str | None:
    """Load stored key (decrypting Fernet layer + optional passphrase) and return an
    *unencrypted* PEM suitable for a short-lived 0600 temp file. Caller must delete it."""
    pem = decrypt(account.encrypted_private_key)
    if not pem:
        return None
    passphrase = decrypt(account.encrypted_passphrase) if getattr(account, "encrypted_passphrase", None) else None
    try:
        key = _load_private(pem, passphrase)
        return key.private_bytes(Encoding.PEM, PrivateFormat.OpenSSH, NoEncryption()).decode()
    except Exception:
        return pem

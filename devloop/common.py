from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
import uuid


class Problem(Exception):
    def __init__(self, message: str, status: int = 400, code: int | None = None):
        self.status = status
        self.code = code or status * 100 + 1
        self.message = message
        super().__init__(message)


def uid() -> str:
    return uuid.uuid4().hex


def now() -> str:
    return dt.datetime.now(dt.UTC).isoformat(timespec="microseconds")


def encode(data) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), sort_keys=True)


def fingerprint(data) -> str:
    return hashlib.sha256(encode(data).encode("utf-8")).hexdigest()


PRIVATE_NAME = re.compile(
    r"(^|/)(?:\.env(?:$|\..*)|\.ssh|\.aws|\.npmrc|\.pypirc|\.netrc|\.git-credentials|"
    r"(?:id_rsa|id_ed25519|id_ecdsa)(?:\..*)?|[^/]*(?:credentials?|secret|private[-_]key|"
    r"token|passwd|password|kubeconfig)[^/]*|[^/]+\.(?:key|pem|p12|pfx|jks|crt|cer|"
    r"db|sqlite3?|log|lock)|(?:package-lock|pnpm-lock)\..*|node_modules|dist|vendor)(?:$|/)",
    re.I,
)
_SECRET_LINE = re.compile(
    r"(?i)(?:api[-_ ]?key|access[-_ ]?key|auth(?:orization)?|token|password|passwd|"
    r"secret|cookie|private[-_ ]?key|db_url|database_url)[\w.'\x22\-\]]*\s*[:=]"
    r"|-----BEGIN [^-\r\n]*PRIVATE KEY-----|\b(?:sk-|gh\w_|github_pat_|AKIA)[a-zA-Z0-9_\-]{8,}"
    r"|\bBearer\s+\S+|\w+://[^/\s:@]+:[^@\s]+@"
)


def scrub(text: str) -> str:
    """Conservative masking, not a substitute for reviewing the outbound preview."""
    if re.search(r"-----BEGIN [^-]*PRIVATE KEY-----", text):
        return "[已隐藏含私钥的数据]"
    return "\n".join(
        (line[:1] if line[:1] in ("+", "-", " ") else "") + "[已隐藏敏感行]"
        if _SECRET_LINE.search(line)
        else line
        for line in text.split("\n")
    )

import hashlib
import hmac
import secrets
from datetime import datetime, timedelta
from typing import Optional
from fastapi import Depends, Header, HTTPException, status
from .config import SESSION_TTL_HOURS
from .db import fetch_one, execute

ITERATIONS = 120_000


def hash_password(password: str, salt: Optional[str] = None) -> str:
    """Hash a password using PBKDF2-HMAC-SHA256 (stdlib, cross-platform)."""
    if salt is None:
        salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), ITERATIONS)
    return f"pbkdf2_sha256${ITERATIONS}${salt}${dk.hex()}"


def verify_password(plain_password: str, stored_hash: str) -> bool:
    try:
        algo, iters_s, salt, hex_digest = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac(
            "sha256",
            plain_password.encode("utf-8"),
            salt.encode("utf-8"),
            int(iters_s),
        )
        return hmac.compare_digest(dk.hex(), hex_digest)
    except Exception:
        return False


def create_session(user_id: int) -> tuple[str, str]:
    token = secrets.token_urlsafe(48)
    expires_at = (datetime.now() + timedelta(hours=SESSION_TTL_HOURS)).strftime("%Y-%m-%d %H:%M:%S")
    execute(
        "INSERT INTO user_sessions (token, user_id, expires_at) VALUES (%s, %s, %s)",
        (token, user_id, expires_at),
    )
    return token, expires_at


def delete_session(token: str) -> None:
    execute("DELETE FROM user_sessions WHERE token = %s", (token,))


def extract_bearer_token(authorization: Optional[str]) -> Optional[str]:
    if not authorization:
        return None
    parts = authorization.strip().split(" ", 1)
    if len(parts) == 2 and parts[0].lower() == "bearer":
        return parts[1].strip()
    return None


def get_current_user(authorization: Optional[str] = Header(default=None)) -> dict:
    token = extract_bearer_token(authorization)
    if not token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required. Please log in.",
        )
    user = fetch_one(
        """
        SELECT u.user_id, u.email, u.full_name, u.role, u.customer_id, u.restaurant_id,
               u.is_active, s.expires_at,
               c.customer_type, c.calorie_limit,
               r.restaurant_name
        FROM user_sessions s
        JOIN users u ON u.user_id = s.user_id
        LEFT JOIN customers c ON c.customer_id = u.customer_id
        LEFT JOIN restaurants r ON r.restaurant_id = u.restaurant_id
        WHERE s.token = %s AND s.expires_at > NOW() AND u.is_active = 1
        """,
        (token,),
    )
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Session expired or invalid. Please log in again.",
        )
    user["token"] = token
    return user


def get_optional_user(authorization: Optional[str] = Header(default=None)) -> Optional[dict]:
    token = extract_bearer_token(authorization)
    if not token:
        return None
    return fetch_one(
        """
        SELECT u.user_id, u.email, u.full_name, u.role, u.customer_id, u.restaurant_id
        FROM user_sessions s
        JOIN users u ON u.user_id = s.user_id
        WHERE s.token = %s AND s.expires_at > NOW() AND u.is_active = 1
        """,
        (token,),
    )


def require_roles(*allowed_roles: str):
    def _dep(user: dict = Depends(get_current_user)) -> dict:
        if user["role"] not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Access denied. Required role: {', '.join(allowed_roles)}.",
            )
        return user
    return _dep

"""Authentication service helpers for registration, login, and token revocation."""

from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import (
    DecodedAccessToken,
    create_access_token,
    hash_password,
    verify_password,
)
from app.models.revoked_token import RevokedToken
from app.models.user import User


def prune_expired_revoked_tokens(db: Session) -> None:
    """Best-effort cleanup of already-expired JWT revocation entries."""
    now = datetime.now(timezone.utc)
    db.execute(delete(RevokedToken).where(RevokedToken.expires_at < now))


def register_standard_user(
    *,
    db: Session,
    email: str,
    full_name: str,
    password: str,
) -> tuple[User, str]:
    """Create a user account with Argon2id hashing and issue a JWT."""
    existing = db.scalar(select(User).where(User.email == email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    user = User(
        email=email,
        full_name=full_name,
        password_hash=hash_password(password),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from exc

    db.refresh(user)
    access_token, _, _ = create_access_token(user.id)
    return user, access_token


def authenticate_user(
    *,
    db: Session,
    email: str,
    password: str,
) -> tuple[User, str]:
    """Validate credentials, verify active status, and issue a JWT."""
    user = db.scalar(select(User).where(User.email == email))
    if user is None or not verify_password(password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )

    access_token, _, _ = create_access_token(user.id)
    return user, access_token


def revoke_access_token(
    *,
    db: Session,
    claims: DecodedAccessToken,
    user: User,
) -> None:
    """Persist a JWT ID in the blocklist and clean up expired entries."""
    existing = db.scalar(
        select(RevokedToken.id).where(RevokedToken.jti == claims.jti)
    )
    if existing is None:
        db.add(
            RevokedToken(
                jti=claims.jti,
                user_id=user.id,
                expires_at=claims.expires_at,
            )
        )
    prune_expired_revoked_tokens(db)
    db.commit()

"""Reusable FastAPI dependencies for JWT authentication."""

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import DecodedAccessToken, decode_access_token
from app.db.session import get_db
from app.models.revoked_token import RevokedToken
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


def _unauthorized(detail: str = "Not authenticated.") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_bearer_token_claims(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> DecodedAccessToken:
    """Validate Bearer JWT presence, signature, expiry, and revocation status."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized("Authentication credentials were not provided.")

    try:
        claims = decode_access_token(credentials.credentials)
    except ValueError as exc:
        raise _unauthorized(str(exc)) from exc

    revoked = db.scalar(
        select(RevokedToken.id).where(RevokedToken.jti == claims.jti)
    )
    if revoked is not None:
        raise _unauthorized("Token has been revoked.")

    return claims


def get_current_user(
    claims: DecodedAccessToken = Depends(get_bearer_token_claims),
    db: Session = Depends(get_db),
) -> User:
    """Return the authenticated, active User for the current request."""
    user = db.scalar(select(User).where(User.id == claims.user_id))
    if user is None:
        raise _unauthorized("Authenticated user no longer exists.")
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User account is inactive.",
        )
    return user

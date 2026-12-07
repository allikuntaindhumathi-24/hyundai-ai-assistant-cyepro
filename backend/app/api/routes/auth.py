"""Authentication routes: register, login, logout, and current user."""

from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.api.deps import get_bearer_token_claims, get_current_user
from app.core.security import DecodedAccessToken
from app.db.session import get_db
from app.models.user import User
from app.schemas.auth import (
    AuthResponse,
    LoginRequest,
    LogoutResponse,
    RegisterRequest,
    UserResponse,
)
from app.services.auth_service import (
    authenticate_user,
    register_standard_user,
    revoke_access_token,
)

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post(
    "/register",
    response_model=AuthResponse,
    status_code=status.HTTP_201_CREATED,
)
def register_user(
    payload: RegisterRequest,
    db: Session = Depends(get_db),
) -> AuthResponse:
    """Register a standard user account with Argon2-hashed password and return a JWT."""
    user, access_token = register_standard_user(
        db=db,
        email=payload.email,
        full_name=payload.full_name,
        password=payload.password,
    )
    return AuthResponse(
        access_token=access_token,
        user=UserResponse.model_validate(user),
    )


@router.post("/login", response_model=AuthResponse)
def login_user(
    payload: LoginRequest,
    db: Session = Depends(get_db),
) -> AuthResponse:
    """Authenticate an existing user and issue a JWT access token."""
    user, access_token = authenticate_user(
        db=db,
        email=payload.email,
        password=payload.password,
    )
    return AuthResponse(
        access_token=access_token,
        user=UserResponse.model_validate(user),
    )


@router.post("/logout", response_model=LogoutResponse)
def logout_user(
    claims: DecodedAccessToken = Depends(get_bearer_token_claims),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> LogoutResponse:
    """Revoke the current JWT access token so it cannot be reused."""
    revoke_access_token(db=db, claims=claims, user=current_user)
    return LogoutResponse(message="Successfully logged out.")


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> UserResponse:
    """Return the authenticated user's profile."""
    return UserResponse.model_validate(current_user)

import hashlib
import os
import secrets
from typing import Annotated

import psycopg
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from psycopg.conninfo import conninfo_to_dict
from psycopg.rows import dict_row
from pwdlib import PasswordHash
from pydantic import BaseModel, SecretStr, StringConstraints


COOKIE = "library_session"
SESSION_SECONDS = 8 * 60 * 60
LOGIN_LIMIT = 15
PASSWORDS = PasswordHash.recommended()
DUMMY_HASH = PASSWORDS.hash(secrets.token_urlsafe(32))
Email = Annotated[str, StringConstraints(
    strip_whitespace=True, to_lower=True, max_length=254, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$"
)]
auth_router = APIRouter(prefix="/api/auth", tags=["Admin sign-in"])


class Admin(BaseModel):
    id: int
    name: str
    email: str


class Credentials(BaseModel):
    email: Email
    password: SecretStr


class NewAdmin(Credentials):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)]


class SignUpAdmin(NewAdmin):
    setup_code: SecretStr | None = None


def database_options():
    url = os.environ.get("SUPABASE_DB_URL", "").strip()
    if not url:
        raise RuntimeError("Set SUPABASE_DB_URL and run backend/supabase_setup.sql before starting FastAPI.")
    options = conninfo_to_dict(url)
    options.setdefault("sslmode", "require")
    options.setdefault("connect_timeout", "5")
    return options


def connect(request: Request):
    return psycopg.connect(**request.app.state.database_options, row_factory=dict_row)


def require_write_header(request: Request):
    # Browsers require a successful CORS preflight before sending this header across origins.
    if request.headers.get("X-Library-Request") != "1":
        raise HTTPException(403, "This request must come from the library app.")


def token_hash(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def require_admin(request: Request) -> Admin:
    token = request.cookies.get(COOKIE)
    if not token:
        raise HTTPException(401, "Sign in to continue.")
    with connect(request) as connection:
        admin = connection.execute(
            """
            SELECT a.id, a.name, a.email
            FROM library.admin_sessions AS s
            JOIN library.admins AS a ON a.id = s.admin_id
            WHERE s.token_hash = %s AND s.expires_at > now() AND a.password_hash IS NOT NULL
            """,
            (token_hash(token),),
        ).fetchone()
    if admin is None:
        raise HTTPException(401, "Sign in to continue.")
    return Admin.model_validate(admin)


def create_admin(connection, payload: NewAdmin):
    password = payload.password.get_secret_value()
    if not 4 <= len(password) <= 15:
        raise HTTPException(422, "Use a password between 4 and 15 characters.")
    admin = connection.execute(
        """
        INSERT INTO library.admins (name, email, password_hash)
        VALUES (%s, %s, %s)
        ON CONFLICT (email) DO UPDATE
        SET name = EXCLUDED.name, password_hash = EXCLUDED.password_hash
        WHERE library.admins.password_hash IS NULL
        RETURNING id, name, email
        """,
        (payload.name, payload.email, PASSWORDS.hash(password)),
    ).fetchone()
    if admin is None:
        raise HTTPException(409, "An admin with this email already exists.")
    return admin


@auth_router.post("/signup", response_model=Admin, status_code=201, dependencies=[Depends(require_write_header)])
def sign_up(payload: SignUpAdmin, request: Request):
    local_host = request.url.hostname in {"localhost", "127.0.0.1", "::1"}
    local_client = request.client is not None and request.client.host in {"127.0.0.1", "::1"}
    if payload.setup_code is not None:
        code = os.environ.get("LIBRARY_SETUP_TOKEN", "")
        if not code or not secrets.compare_digest(code.encode(), payload.setup_code.get_secret_value().encode()):
            raise HTTPException(403, "The admin sign-up code is incorrect.")
    elif not (local_host and local_client):
        raise HTTPException(403, "Ask a signed-in admin to create an account for you on this site.")
    with connect(request) as connection:
        return create_admin(connection, payload)


@auth_router.post("/login", response_model=Admin, dependencies=[Depends(require_write_header)])
def login(payload: Credentials, request: Request, response: Response):
    client = request.client.host if request.client else "unknown"
    password = payload.password.get_secret_value()
    if not 1 <= len(password) <= 128:
        raise HTTPException(401, "Email or password is incorrect.")
    admin = None
    with connect(request) as connection:
        connection.execute("DELETE FROM library.admin_login_attempts WHERE expires_at <= now()")
        attempt = connection.execute(
            """
            INSERT INTO library.admin_login_attempts (client, attempts, expires_at)
            VALUES (%s, 1, now() + interval '5 minutes')
            ON CONFLICT (client) DO UPDATE SET attempts = library.admin_login_attempts.attempts + 1
            RETURNING attempts
            """,
            (client,),
        ).fetchone()
        if attempt["attempts"] <= LOGIN_LIMIT:
            record = connection.execute(
                "SELECT id, name, email, password_hash FROM library.admins WHERE email = %s",
                (payload.email,),
            ).fetchone()
            stored_hash = record["password_hash"] if record and record["password_hash"] else DUMMY_HASH
            if PASSWORDS.verify(password, stored_hash) and record and record["password_hash"]:
                admin = Admin.model_validate(record)
                token = secrets.token_urlsafe(32)
                previous_token = request.cookies.get(COOKIE, "")
                connection.execute(
                    "DELETE FROM library.admin_sessions WHERE expires_at <= now() OR token_hash = %s",
                    (token_hash(previous_token),),
                )
                connection.execute(
                    "INSERT INTO library.admin_sessions VALUES (%s, %s, now() + interval '8 hours')",
                    (token_hash(token), admin.id),
                )
                connection.execute("DELETE FROM library.admin_login_attempts WHERE client = %s", (client,))
    if attempt["attempts"] > LOGIN_LIMIT:
        raise HTTPException(429, "Too many sign-in attempts. Try again in a few minutes.")
    if admin is None:
        raise HTTPException(401, "Email or password is incorrect.")
    local_http = request.url.scheme == "http" and request.url.hostname in {"localhost", "127.0.0.1", "::1"}
    response.set_cookie(COOKIE, token, max_age=SESSION_SECONDS, httponly=True,
                        secure=not local_http, samesite="strict")
    return admin


@auth_router.get("/me", response_model=Admin)
def current_admin(admin: Annotated[Admin, Depends(require_admin)]):
    return admin


@auth_router.post("/logout", dependencies=[Depends(require_write_header)])
def logout(request: Request, response: Response):
    token = request.cookies.get(COOKIE)
    if token:
        with connect(request) as connection:
            connection.execute("DELETE FROM library.admin_sessions WHERE token_hash = %s", (token_hash(token),))
    response.delete_cookie(COOKIE)
    return {"signed_out": True}


@auth_router.post("/admins", response_model=Admin, status_code=201,
                  dependencies=[Depends(require_admin), Depends(require_write_header)])
def add_admin(payload: NewAdmin, request: Request):
    with connect(request) as connection:
        return create_admin(connection, payload)

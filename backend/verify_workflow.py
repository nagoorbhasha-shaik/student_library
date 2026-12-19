"""Verify admin sign-in and circulation against a fresh local PostgreSQL database."""

import json
import os
import secrets
import socket
import subprocess
import sys
import time
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager
from http.cookiejar import CookieJar
from pathlib import Path
from tempfile import TemporaryFile
from urllib.error import HTTPError, URLError
from urllib.request import HTTPCookieProcessor, Request, build_opener

import psycopg
from psycopg.conninfo import conninfo_to_dict

ADMIN = {"name": "Test Admin", "email": "test-admin@example.com", "password": "test"}


class LibraryClient:
    def __init__(self, port):
        self.base_url = f"http://127.0.0.1:{port}/api"
        self.opener = build_opener(HTTPCookieProcessor(CookieJar()))

    def request(self, path, *, method="GET", payload=None):
        body = json.dumps(payload).encode() if payload is not None else None
        headers = {"Content-Type": "application/json", "X-Library-Request": "1"}
        request = Request(self.base_url + path, data=body, method=method, headers=headers)
        try:
            with self.opener.open(request, timeout=10) as response:
                return response.status, json.load(response)
        except HTTPError as response:
            with response:
                return response.code, json.load(response)

    def issue(self, student_id, book_id):
        return self.request("/loans", method="POST", payload={"student_id": student_id, "book_id": book_id})

    def return_loan(self, loan_id):
        return self.request(f"/loans/{loan_id}/return", method="POST")

    def login(self, admin=ADMIN):
        return self.request("/auth/login", method="POST", payload={
            "email": admin["email"], "password": admin["password"],
        })


@contextmanager
def run_server(database_url, setup_code):
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        port = listener.getsockname()[1]
    client = LibraryClient(port)
    environment = {**os.environ, "SUPABASE_DB_URL": database_url, "LIBRARY_SETUP_TOKEN": setup_code}
    with TemporaryFile(mode="w+", encoding="utf-8") as log:
        process = subprocess.Popen(
            [sys.executable, "-m", "uvicorn", "backend.main:app", "--port", str(port)],
            cwd=Path(__file__).resolve().parents[1],
            env=environment, stdout=log, stderr=log,
        )
        try:
            deadline = time.monotonic() + 15
            while process.poll() is None and time.monotonic() < deadline:
                try:
                    if client.request("/auth/me")[0] == 401:
                        break
                except URLError:
                    time.sleep(0.1)
            else:
                log.seek(0)
                raise RuntimeError(f"FastAPI did not start:\n{log.read()}")
            yield client
        finally:
            process.terminate()
            try:
                process.wait(timeout=5)
            except subprocess.TimeoutExpired:
                process.kill()
                process.wait()


def verify(database_url):
    setup_code = secrets.token_urlsafe(32)
    with run_server(database_url, setup_code) as client:
        assert client.request("/books")[0] == 401
        assert client.request("/books", method="POST", payload={})[0] == 401
        assert client.request("/students", method="POST", payload={})[0] == 401
        assert client.request("/auth/signup", method="POST", payload={**ADMIN, "setup_code": "wrong"})[0] == 403
        assert client.request("/auth/signup", method="POST", payload=ADMIN)[0] == 201
        assert client.request("/auth/signup", method="POST", payload=ADMIN)[0] == 409
        second_admin = {"name": "Second Admin", "email": "second-admin@example.com", "password": "test-password15"}
        assert client.request("/auth/signup", method="POST", payload=second_admin)[0] == 201
        third_admin = {**second_admin, "name": "Third Admin", "email": "third-admin@example.com"}
        assert client.request("/auth/admins", method="POST", payload=third_admin)[0] == 401
        assert client.login({**ADMIN, "password": "incorrect"})[0] == 401
        assert client.login()[0] == 200
        assert client.request("/auth/me")[1]["email"] == ADMIN["email"]
        for invalid_password in ("abc", "0123456789abcdef"):
            assert client.request("/auth/admins", method="POST", payload={
                **third_admin, "password": invalid_password,
            })[0] == 422
        assert client.request("/auth/admins", method="POST", payload=third_admin)[0] == 201
        assert client.request("/auth/admins", method="POST", payload=third_admin)[0] == 409
        assert client.request("/auth/logout", method="POST")[0] == 200
        assert client.request("/students")[0] == 401
        assert client.login(second_admin)[0] == 200
        code, students = client.request("/students")
        assert code == 200 and len(students) == len({row["id"] for row in students}) == 10
        code, books = client.request("/books")
        assert code == 200 and len(books) == 100 and all(row["available"] for row in books)
        for field in ("id", "title", "author"):
            assert len({row[field] for row in books}) == 100
        assert len({row["subject"] for row in books}) == 6
        first, second, third = [row["id"] for row in students[:3]]
        book_ids = [row["id"] for row in books[:8]]

        new_student = {"id": "st-011", "name": "  Jordan Vale  "}
        code, student = client.request("/students", method="POST", payload=new_student)
        assert (code, student) == (201, {"id": "ST-011", "name": "Jordan Vale", "active_loan_count": 0})
        assert client.request("/students", method="POST", payload=new_student)[0] == 409
        assert client.request("/students", method="POST", payload={"id": "invalid/id", "name": "Jordan Vale"})[0] == 422

        new_book = {"id": "BK-101", "title": "Library Science in Practice", "author": "Casey Winter", "subject": "Library Science"}
        code, book = client.request("/books", method="POST", payload=new_book)
        assert (code, book) == (201, {**new_book, "available": True})
        assert client.request("/books", method="POST", payload=new_book)[0] == 409
        assert client.request("/books", method="POST", payload={**new_book, "id": "BK-102"})[0] == 409
        code, new_loan = client.issue(student["id"], book["id"])
        assert code == 201
        code, record = client.request(f"/students/{student['id']}/loans")
        assert code == 200 and record["active_loans"][0]["book"]["title"] == new_book["title"]
        assert client.return_loan(new_loan["id"])[0] == 200

        assert client.issue("missing", book_ids[0])[0] == 404
        assert client.issue(first, "missing")[0] == 404
        code, loan = client.issue(first, book_ids[0])
        assert code == 201 and loan["return_date"] is None
        assert client.issue(first, book_ids[1])[0] == 201
        code, rejection = client.issue(first, book_ids[2])
        assert code == 409 and "2 active loans" in rejection["detail"]
        code, rejection = client.issue(second, book_ids[0])
        assert code == 409 and "already on loan" in rejection["detail"]
        code, returned = client.return_loan(loan["id"])
        assert code == 200 and returned["return_date"]
        code, rejection = client.return_loan(loan["id"])
        assert code == 409 and "already been returned" in rejection["detail"]
        code, available = client.request(f"/books?subject=Computer+Science&available=true&q={book_ids[0]}")
        assert code == 200 and [book["id"] for book in available] == [book_ids[0]]
        code, reissued = client.issue(second, book_ids[0])
        assert code == 201 and reissued["id"] != loan["id"]

        with ThreadPoolExecutor(max_workers=2) as pool:
            attempts = [pool.submit(client.issue, student, book_ids[3]) for student in (first, second)]
            assert sorted(attempt.result()[0] for attempt in attempts) == [201, 409]
            assert client.issue(third, book_ids[4])[0] == 201
            attempts = [pool.submit(client.issue, third, book) for book in book_ids[5:7]]
            assert sorted(attempt.result()[0] for attempt in attempts) == [201, 409]

    with run_server(database_url, setup_code) as client:
        assert client.login()[0] == 200
        code, record = client.request(f"/students/{student['id']}/loans")
        assert code == 200 and not record["active_loans"] and record["history"][0]["id"] == new_loan["id"]
        assert client.request(f"/books?available=true&q={book['id']}") == (200, [book])
        code, record = client.request(f"/students/{first}/loans")
        assert code == 200 and all(item["id"] != loan["id"] for item in record["active_loans"])
        previous = next(item for item in record["history"] if item["id"] == loan["id"])
        assert previous["return_date"] == returned["return_date"] and previous["book_id"] == book_ids[0]
        code, record = client.request(f"/students/{second}/loans")
        assert code == 200 and any(item["id"] == reissued["id"] for item in record["active_loans"])

if __name__ == "__main__":
    database_url = os.environ.get("LIBRARY_TEST_DB_URL", "")
    if conninfo_to_dict(database_url).get("host") not in {"localhost", "127.0.0.1", "::1"}:
        raise SystemExit("Set LIBRARY_TEST_DB_URL to a disposable local PostgreSQL database.")
    setup = Path(__file__).with_name("supabase_setup.sql").read_text(encoding="utf-8")
    with psycopg.connect(database_url, autocommit=True) as connection:
        if connection.execute("SELECT to_regnamespace('library')").fetchone()[0] is not None:
            raise SystemExit("Use an empty test database. The library schema already exists.")
        connection.execute(setup)
        connection.execute(setup)
    verify(database_url)
    print("Passed SQL setup, admin creation and sign-in, seed, circulation, concurrency, and restart checks.")

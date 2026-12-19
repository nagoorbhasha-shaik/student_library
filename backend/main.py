from contextlib import asynccontextmanager
from datetime import date
from typing import Annotated
from uuid import uuid4

import psycopg
from fastapi import APIRouter, Depends, FastAPI, HTTPException, Query, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, StringConstraints

from backend.auth import auth_router, database_options, require_admin, require_write_header


LOAN_LIMIT = 2
RecordId = Annotated[str, StringConstraints(strip_whitespace=True, to_upper=True, max_length=64,
                                            pattern=r"^[A-Za-z0-9][A-Za-z0-9._-]*$")]
RecordText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class Student(BaseModel):
    id: str
    name: str


class StudentSummary(Student):
    active_loan_count: int


class NewStudent(BaseModel):
    id: RecordId
    name: RecordText


class Book(BaseModel):
    id: str
    title: str
    author: str
    subject: str


class CatalogBook(Book):
    available: bool


class NewBook(BaseModel):
    id: RecordId
    title: RecordText
    author: RecordText
    subject: RecordText


class Loan(BaseModel):
    id: str
    student_id: str
    book_id: str
    issue_date: date
    return_date: date | None = None


class LoanDetails(Loan):
    book: Book


class StudentLoans(BaseModel):
    student: Student
    active_loans: list[LoanDetails]
    history: list[LoanDetails]


class IssueBook(BaseModel):
    student_id: str = Field(min_length=1)
    book_id: str = Field(min_length=1)


def connect(request: Request):
    return psycopg.connect(**request.app.state.database_options, row_factory=dict_row)


@asynccontextmanager
async def lifespan(app: FastAPI):
    try:
        options = database_options()
        with psycopg.connect(**options) as connection:
            connection.execute("SELECT id, name FROM library.students LIMIT 0")
            connection.execute("SELECT id, name, email, password_hash FROM library.admins LIMIT 0")
            connection.execute("SELECT id, title, author, subject FROM library.books LIMIT 0")
            connection.execute("SELECT id, student_id, book_id, issue_date, return_date, sequence FROM library.loans LIMIT 0")
            connection.execute("SELECT token_hash FROM library.admin_sessions LIMIT 0")
            connection.execute("SELECT client FROM library.admin_login_attempts LIMIT 0")
    except psycopg.Error:
        raise RuntimeError(
            "Cannot initialize PostgreSQL. Check SUPABASE_DB_URL and run backend/supabase_setup.sql."
        ) from None
    app.state.database_options = options
    yield


app = FastAPI(title="College Library API", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type", "X-Library-Request"],
    allow_credentials=True,
)
circulation = APIRouter(prefix="/api", dependencies=[Depends(require_admin)])


@app.exception_handler(psycopg.Error)
def postgres_unavailable(request: Request, error: psycopg.Error):
    return JSONResponse(status_code=503, content={"detail": "The library database is unavailable. Please try again."})


@circulation.get("/students", response_model=list[StudentSummary])
def list_students(request: Request):
    with connect(request) as connection:
        return connection.execute(
            """
            SELECT s.id, s.name, COUNT(l.id) AS active_loan_count
            FROM library.students AS s
            LEFT JOIN library.loans AS l ON l.student_id = s.id AND l.return_date IS NULL
            GROUP BY s.id, s.name
            ORDER BY s.id
            """
        ).fetchall()


@circulation.post("/students", response_model=StudentSummary, status_code=201,
                  dependencies=[Depends(require_write_header)])
def add_student(payload: NewStudent, request: Request):
    with connect(request) as connection:
        student = connection.execute(
            """
            INSERT INTO library.students (id, name) VALUES (%(id)s, %(name)s)
            ON CONFLICT (id) DO NOTHING
            RETURNING id, name, 0 AS active_loan_count
            """,
            payload.model_dump(),
        ).fetchone()
        if student is None:
            raise HTTPException(409, "A student with this ID already exists.")
        return student


@circulation.get("/books", response_model=list[CatalogBook])
def list_books(request: Request, subject: str | None = None, available: bool | None = None,
               q: str = Query(default="", max_length=200)):
    query = q.strip().casefold()
    with connect(request) as connection:
        books = connection.execute(
            """
            SELECT b.id, b.title, b.author, b.subject, (l.id IS NULL) AS available
            FROM library.books AS b
            LEFT JOIN library.loans AS l ON l.book_id = b.id AND l.return_date IS NULL
            ORDER BY b.id
            """
        ).fetchall()

    return [
        book for book in books
        if (subject is None or book["subject"].casefold() == subject.strip().casefold())
        and (available is None or book["available"] == available)
        and any(query in book[field].casefold() for field in ("title", "author", "id"))
    ]


@circulation.post("/books", response_model=CatalogBook, status_code=201,
                  dependencies=[Depends(require_write_header)])
def add_book(payload: NewBook, request: Request):
    try:
        with connect(request) as connection:
            book = connection.execute(
                """
                INSERT INTO library.books (id, title, author, subject)
                VALUES (%(id)s, %(title)s, %(author)s, %(subject)s)
                ON CONFLICT (id) DO NOTHING
                RETURNING id, title, author, subject, true AS available
                """,
                payload.model_dump(),
            ).fetchone()
            if book is None:
                raise HTTPException(409, "A book with this ID already exists.")
            return book
    except psycopg.errors.UniqueViolation as error:
        if error.diag.constraint_name == "books_title_key":
            raise HTTPException(409, "A book with this title already exists.") from None
        raise


@circulation.get("/students/{student_id}/loans", response_model=StudentLoans)
def student_loans(student_id: str, request: Request):
    with connect(request) as connection:
        student = connection.execute(
            "SELECT id, name FROM library.students WHERE id = %s", (student_id,)
        ).fetchone()
        if student is None:
            raise HTTPException(404, f"Student {student_id} was not found.")
        history = connection.execute(
            """
            SELECT l.id, l.student_id, l.book_id, l.issue_date, l.return_date, row_to_json(b) AS book
            FROM library.loans AS l
            JOIN library.books AS b ON b.id = l.book_id
            WHERE l.student_id = %s
            ORDER BY l.sequence DESC
            """,
            (student_id,),
        ).fetchall()
    return StudentLoans(
        student=student, active_loans=[loan for loan in history if loan["return_date"] is None],
        history=history,
    )


@circulation.post("/loans", response_model=Loan, status_code=201, dependencies=[Depends(require_write_header)])
def issue_book(payload: IssueBook, request: Request):
    with connect(request) as connection:
        # Lock the student and book before reading active loans. Keep the order consistent.
        student = connection.execute(
            "SELECT id FROM library.students WHERE id = %s FOR UPDATE", (payload.student_id,)
        ).fetchone()
        if student is None:
            raise HTTPException(404, f"Student {payload.student_id} was not found.")
        book = connection.execute(
            "SELECT id FROM library.books WHERE id = %s FOR UPDATE", (payload.book_id,)
        ).fetchone()
        if book is None:
            raise HTTPException(404, f"Book {payload.book_id} was not found.")
        unavailable = connection.execute(
            "SELECT 1 FROM library.loans WHERE book_id = %s AND return_date IS NULL", (payload.book_id,)
        ).fetchone()
        if unavailable:
            raise HTTPException(409, "This book is already on loan.")
        active = connection.execute(
            "SELECT COUNT(*) AS total FROM library.loans WHERE student_id = %s AND return_date IS NULL",
            (payload.student_id,),
        ).fetchone()
        if active["total"] >= LOAN_LIMIT:
            raise HTTPException(409, f"This student already has {LOAN_LIMIT} active loans.")
        return connection.execute(
            """
            INSERT INTO library.loans (id, student_id, book_id, issue_date)
            VALUES (%s, %s, %s, %s)
            RETURNING id, student_id, book_id, issue_date, return_date
            """,
            (str(uuid4()), payload.student_id, payload.book_id, date.today()),
        ).fetchone()


@circulation.post("/loans/{loan_id}/return", response_model=Loan, dependencies=[Depends(require_write_header)])
def return_book(loan_id: str, request: Request):
    with connect(request) as connection:
        loan = connection.execute(
            """
            UPDATE library.loans
            SET return_date = %s
            WHERE id = %s AND return_date IS NULL
            RETURNING id, student_id, book_id, issue_date, return_date
            """,
            (date.today(), loan_id),
        ).fetchone()
        if loan is not None:
            return loan
        if connection.execute("SELECT 1 FROM library.loans WHERE id = %s", (loan_id,)).fetchone():
            raise HTTPException(409, "This loan has already been returned.")
        raise HTTPException(404, f"Loan {loan_id} was not found.")


app.include_router(auth_router)
app.include_router(circulation)

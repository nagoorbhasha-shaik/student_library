# College Library

A FastAPI and React circulation desk backed by Supabase PostgreSQL. The setup SQL seeds 10 fictional students and 100 books with one physical copy per book record. Admins can issue books, record returns, and add other admins. Each student can hold up to two active loans.

## 1. Set up Supabase

1. Open your Supabase project, select **SQL Editor → New query**, and run all of [backend/supabase_setup.sql](backend/supabase_setup.sql). It creates the tables and populates the initial students and books. A fresh database starts with no admins and no loans. Run the script again to reapply setup without overwriting existing rows.
2. Open **Connect** and choose **Session pooler**. Copy its PostgreSQL connection string and replace the password placeholder with your database password. URL-encode special characters in the password. The backend requires SSL by default. [Supabase connection instructions](https://supabase.com/docs/guides/database/connecting-to-postgres)
3. Set the connection string as `SUPABASE_DB_URL` in the backend environment. React never receives the database connection string.

The app uses PostgreSQL for students, books, loans, admin accounts, and login sessions. Old local JSON data is ignored.

## 2. Run FastAPI

Install Python 3.10 or later and Node.js 22 or later. Open two terminals in the project root.

### Windows PowerShell

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
$env:SUPABASE_DB_URL = [System.Net.NetworkCredential]::new('', (Read-Host 'Supabase connection string' -AsSecureString)).Password
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

### macOS or Linux (Bash)

```bash
python3 -m venv .venv
./.venv/bin/python -m pip install -r backend/requirements.txt
read -rsp 'Supabase connection string: ' SUPABASE_DB_URL
printf '\n'
export SUPABASE_DB_URL
./.venv/bin/python -m uvicorn backend.main:app --host 127.0.0.1 --port 8000
```

## 3. Run React and create an admin

In the second terminal:

```sh
cd frontend
npm ci
npm run dev
```

Open the [library app](http://127.0.0.1:5173/). Select **Sign up** and enter your name, email, and a password of 4 to 15 characters. Sign in with the same email and password. Signed-in admins can also create accounts using **Add admin** in the header.

The catalogue and student records require an admin session. **Home** shows collection and borrowing totals. Use **Catalogue → Add book** to add a book with its ID, title, author, and subject. In **Students**, use **Add student** to register a student with their ID and name. Search by name or ID, then choose a student to see their active loans and history. **Issue a book** adds a loan. **Return book** closes it, keeps it in history, and makes that copy available to borrow again. IDs can follow the existing format, such as `ST-011` or `BK-101`.

For an Azure deployment, serve the React build and API from the same HTTPS origin and set `SUPABASE_DB_URL` as a backend app setting. Include the full `backend` Python package in the deployment archive. Create your first admin from the local app connected to the same database, then use **Add admin** from a signed-in account for additional staff on the hosted app.

## Deploy to Render

The root `Dockerfile` builds React and serves it from FastAPI on the same HTTPS domain. In the Render dashboard, choose **New → Web Service**, select this GitHub repository and the `main` branch, set **Language** to **Docker**, and select the **Free** instance type. Leave the root directory blank so Render can build both parts of the app.

In **Environment**, set `SUPABASE_DB_URL` to your Supabase Session pooler connection string and deploy. Open the `.onrender.com` URL once the deployment is live. Use an admin account created through the local app and the same Supabase database. [Render Docker deployment instructions](https://render.com/docs/docker)

## Verify

The verifier applies the SQL twice to a disposable **local** PostgreSQL database, exercises admin creation and sign-in, issues two loans, checks a rejected third loan, returns and reissues the book, and checks history after restarting FastAPI. It also checks concurrent issues and duplicate returns. It requires an empty database because it leaves its test data there.

```powershell
$env:LIBRARY_TEST_DB_URL = 'postgresql://postgres:YOUR_LOCAL_PASSWORD@127.0.0.1:5432/library_test?sslmode=disable'
.\.venv\Scripts\python.exe -m backend.verify_workflow
```

On macOS or Linux set the same variable with `export` and run `./.venv/bin/python -m backend.verify_workflow`.

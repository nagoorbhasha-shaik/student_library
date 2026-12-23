import React, { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowDownLeft, ArrowDownToLine, ArrowUpRight, BookOpen, BookOpenCheck, CheckCircle2,
  ChevronDown, ChevronLeft, ChevronRight, CircleAlert, Compass, GraduationCap,
  LibraryBig, Search, Users, X,
} from './icons.jsx';
import './styles.css';

const API = import.meta.env.VITE_API_URL || (import.meta.env.DEV ? `http://${window.location.hostname}:8000` : '');
const PAGE_SIZE = 8;
const VIEWS = [
  { id: 'home', label: 'Home', heading: 'Library overview', icon: Compass },
  { id: 'catalogue', label: 'Catalogue', heading: 'Catalogue', icon: BookOpen },
  { id: 'students', label: 'Students', heading: 'Students', icon: Users },
];
const SUBJECT_CLASSES = {
  'Computer Science': 'cs', Mathematics: 'math', Physics: 'physics',
  Chemistry: 'chemistry', English: 'english', Economics: 'economics',
};
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });

function formatDate(value) {
  return dateFormat.format(new Date(`${value}T00:00:00Z`));
}

async function api(path, { body, method = 'GET', signal } = {}) {
  let response;
  try {
    response = await fetch(`${API}/api${path}`, {
      method, signal, credentials: 'include',
      headers: {
        ...(method === 'POST' && { 'X-Library-Request': '1' }),
        ...(body && { 'Content-Type': 'application/json' }),
      },
      ...(body && { body: JSON.stringify(body) }),
    });
  } catch (error) {
    if (error.name === 'AbortError') throw error;
    throw new Error('Could not connect to the library server. Check that FastAPI is running.');
  }
  const result = await response.json().catch(() => null);
  if (!response.ok) {
    const detail = result?.detail;
    const message = typeof detail === 'string' ? detail : Array.isArray(detail)
      ? detail.map(item => item.msg).join(' ')
      : `The library server returned an error (${response.status}).`;
    if (response.status === 401 && !path.startsWith('/auth/')) {
      window.dispatchEvent(new Event('library-session-expired'));
    }
    throw Object.assign(new Error(message), { status: response.status });
  }
  return result;
}

function initials(name) {
  return name.split(' ').map(part => part[0]).join('').slice(0, 2);
}

function Avatar({ name }) {
  return <span className="avatar" aria-hidden="true">{initials(name)}</span>;
}

function Notice({ message, error = false, close }) {
  const Icon = error ? CircleAlert : CheckCircle2;
  return (
    <div className={`notice ${error ? 'notice-error' : ''}`} role={error ? 'alert' : 'status'}>
      <Icon size={17} /><span>{message}</span>
      {close && <button className="icon-button" onClick={close} aria-label="Dismiss message"><X size={16} /></button>}
    </div>
  );
}

function Stat({ icon: Icon, label, value, tone }) {
  return (
    <div className="stat">
      <span className={`stat-icon ${tone}`}><Icon size={20} strokeWidth={1.8} /></span>
      <div><div className="stat-value">{value}</div><div className="stat-label">{label}</div></div>
    </div>
  );
}

function Select({ children, className = '', ...props }) {
  return <div className={`select-wrap ${className}`}><select {...props}>{children}</select><ChevronDown size={15} /></div>;
}

function Status({ available, children }) {
  return <span className={`status ${available ? 'status-green' : 'status-amber'}`}><span />{children}</span>;
}

function Home({ books, students, availableCount, loading, onNavigate }) {
  const subjects = new Map();
  for (const book of books) {
    const counts = subjects.get(book.subject) || { total: 0, available: 0 };
    counts.total += 1;
    if (book.available) counts.available += 1;
    subjects.set(book.subject, counts);
  }
  const borrowers = students.filter(student => student.active_loan_count > 0).length;
  const atLimit = students.filter(student => student.active_loan_count >= 2).length;

  return (
    <>
      <div className="stats">
        <Stat icon={LibraryBig} label="Total books" value={loading ? '—' : books.length} tone="sand" />
        <Stat icon={BookOpenCheck} label="Available books" value={loading ? '—' : availableCount} tone="mint" />
        <Stat icon={ArrowDownToLine} label="Books on loan" value={loading ? '—' : books.length - availableCount} tone="rose" />
        <Stat icon={Users} label="Students" value={loading ? '—' : students.length} tone="lavender" />
      </div>
      <div className="content-grid overview-grid">
        <section className="card" aria-labelledby="overview-catalogue">
          <div className="card-heading"><div><h2 id="overview-catalogue">Catalogue by subject</h2><p>Available copies out of the total in each subject.</p></div>
            <button className="text-button" onClick={() => onNavigate('catalogue')}>View catalogue <ChevronRight size={15} /></button></div>
          <dl className="summary-list">{[...subjects].sort(([a], [b]) => a.localeCompare(b)).map(([subject, counts]) => (
            <div key={subject}><dt>{subject}</dt><dd>{counts.available} / {counts.total}</dd></div>
          ))}</dl>
        </section>
        <section className="card" aria-labelledby="overview-students">
          <div className="card-heading"><h2 id="overview-students">Student borrowing</h2>
            <button className="text-button" onClick={() => onNavigate('students')}>View students <ChevronRight size={15} /></button></div>
          <dl className="summary-list">
            <div><dt>Students with active loans</dt><dd>{loading ? '—' : borrowers}</dd></div>
            <div><dt>Students at the borrowing limit</dt><dd>{loading ? '—' : atLimit}</dd></div>
            <div><dt>Students without active loans</dt><dd>{loading ? '—' : students.length - borrowers}</dd></div>
          </dl>
        </section>
      </div>
    </>
  );
}

function Catalog({ books, loading }) {
  const [search, setSearch] = useState('');
  const [subject, setSubject] = useState('');
  const [availability, setAvailability] = useState('');
  const [page, setPage] = useState(1);
  const subjects = [...new Set(books.map(book => book.subject))].sort();
  const searchText = search.trim().toLowerCase();
  const filtered = books.filter(book => (
    (!subject || book.subject === subject) &&
    (!availability || book.available === (availability === 'available')) &&
    [book.title, book.author, book.id].some(value => value.toLowerCase().includes(searchText))
  ));
  const pages = Math.max(Math.ceil(filtered.length / PAGE_SIZE), 1);
  const currentPage = Math.min(page, pages);
  const offset = (currentPage - 1) * PAGE_SIZE;
  const visibleBooks = filtered.slice(offset, offset + PAGE_SIZE);

  return (
    <section className="card catalog" aria-labelledby="catalog-heading">
      <div className="card-heading"><h2 id="catalog-heading">Book collection</h2></div>
      <div className="filters">
        <label className="search"><Search size={17} /><input type="search" aria-label="Search catalogue" placeholder="Search title, author, or ID" value={search} onChange={event => { setSearch(event.target.value); setPage(1); }} /></label>
        <Select aria-label="Filter by subject" value={subject} onChange={event => { setSubject(event.target.value); setPage(1); }}>
          <option value="">All subjects</option>{subjects.map(name => <option key={name}>{name}</option>)}
        </Select>
        <Select aria-label="Filter by availability" value={availability} onChange={event => { setAvailability(event.target.value); setPage(1); }}>
          <option value="">All statuses</option><option value="available">Available</option><option value="issued">On loan</option>
        </Select>
      </div>
      <div className="table-wrap">
        <table>
          <thead><tr><th scope="col">Book</th><th scope="col">Subject</th><th scope="col">Status</th></tr></thead>
          <tbody>
            {visibleBooks.map(book => (
              <tr key={book.id}>
                <td><div className="book-cell">
                  <span className={`book-icon ${SUBJECT_CLASSES[book.subject] || ''}`}><BookOpen size={17} strokeWidth={1.7} /></span>
                  <div><div className="book-title">{book.title}</div><div className="book-meta">{book.author} <span aria-hidden="true">·</span> {book.id}</div></div>
                </div></td>
                <td className="subject-cell">{book.subject}</td>
                <td><Status available={book.available}>{book.available ? 'Available' : 'On loan'}</Status></td>
              </tr>
            ))}
            {!visibleBooks.length && <tr><td colSpan="3" className="table-empty">{loading ? 'Loading books…' : 'No books match your filters.'}</td></tr>}
          </tbody>
        </table>
      </div>
      <div className="pagination">
        <span>{filtered.length ? `${offset + 1}–${offset + visibleBooks.length} of ${filtered.length} books` : '0 books'}</span>
        <div><button className="icon-button" onClick={() => setPage(currentPage - 1)} disabled={currentPage === 1} aria-label="Previous page"><ChevronLeft size={17} /></button>
          <span>{currentPage} / {pages}</span>
          <button className="icon-button" onClick={() => setPage(currentPage + 1)} disabled={currentPage === pages} aria-label="Next page"><ChevronRight size={17} /></button></div>
      </div>
    </section>
  );
}

function Students({ students, search, onSearch, selected, onSelect, loading }) {
  return (
    <section className="card students" aria-labelledby="students-heading">
      <div className="card-heading"><div><h2 id="students-heading">Student directory</h2><p>Select a student to view their loans and borrowing history.</p></div></div>
      <div className="filters">
        <label className="search"><Search size={17} /><input type="search" value={search} onChange={event => onSearch(event.target.value)} aria-label="Search students" placeholder="Search by name or student ID" /></label>
      </div>
      <div className="student-list-heading"><span>Student</span><span>Active loans</span></div>
      <ul className="student-results" aria-label="Student search results">
      {students.map(student => (<li key={student.id}>
        <button className={`student-row ${selected === student.id ? 'selected' : ''}`} onClick={() => onSelect(student.id)} aria-pressed={selected === student.id}>
          <Avatar name={student.name} /><span className="student-row-name"><strong>{student.name}</strong><small>{student.id}</small></span>
          <span className="student-count">{student.active_loan_count} / 2</span><ChevronRight size={16} />
        </button>
      </li>))}
      </ul>
      {!students.length && <p className="directory-empty">{loading ? 'Loading students…' : search.trim() ? 'No students match your search.' : 'No students available.'}</p>}
    </section>
  );
}

function StudentRecord({ student, details, error, onIssue, onReturn, canIssue, busy }) {
  const [tab, setTab] = useState('active');
  const active = tab === 'active';
  const loans = active ? details?.active_loans : details?.history;
  return (
    <section className="card record" aria-labelledby="record-heading">
      <div className="card-heading"><div><h2 id="record-heading">Student loans</h2><p>Manage borrowing and returns.</p></div><span className="record-icon"><GraduationCap size={20} /></span></div>
      {student && (
        <>
          <div className="student-profile">
            <Avatar name={student.name} /><div><strong>{student.name}</strong><small>{student.id}</small></div>
            <span className="student-count">{student.active_loan_count} / 2</span>
          </div>
          <div className="record-actions"><button className="primary-button" onClick={onIssue} disabled={busy || !canIssue}><ArrowUpRight size={16} /> Issue a book</button></div>
        </>
      )}
      <div className="record-tabs" aria-label="Loan view">
        <button aria-pressed={active} onClick={() => setTab('active')}>Active loans {student && <span>{student.active_loan_count}</span>}</button>
        <button aria-pressed={!active} onClick={() => setTab('history')}>History</button>
      </div>
      {error && <div className="record-message"><Notice message={error} error /></div>}
      {!error && !loans && <div className="record-empty"><p>{student ? 'Loading loans…' : 'Select a student to view loans.'}</p></div>}
      {!error && loans?.length === 0 && (
        <div className="record-empty"><span><BookOpen size={24} strokeWidth={1.6} /></span><strong>{active ? 'No active loans' : 'No borrowing history'}</strong><p>{active ? 'Books issued to this student will appear here.' : 'Issued and returned books will appear here.'}</p></div>
      )}
      {!error && loans?.length > 0 && (
        <ul className="loan-list">{loans.map(loan => (
          <li key={loan.id}>
            <div className="loan-title">{loan.book.title}</div>
            <div className="loan-date">Issued {formatDate(loan.issue_date)}</div>
            {active ? (
              <button className="text-button" disabled={busy} onClick={() => onReturn(loan)}><ArrowDownLeft size={15} /> Return book</button>
            ) : (
              <Status available={Boolean(loan.return_date)}>{loan.return_date ? `Returned ${formatDate(loan.return_date)}` : 'On loan'}</Status>
            )}
          </li>
        ))}</ul>
      )}
    </section>
  );
}

function IssueDialog({ books, students, initialStudent, close, submit, busy, error }) {
  const dialog = useRef(null);
  const [studentId, setStudentId] = useState(initialStudent || '');
  const [bookId, setBookId] = useState('');

  useEffect(() => { dialog.current.showModal(); }, []);

  return (
    <dialog ref={dialog} aria-labelledby="issue-heading" onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
      <form onSubmit={event => { event.preventDefault(); submit(studentId, bookId); }}>
        <div className="dialog-heading"><div><h2 id="issue-heading">Issue a book</h2><p>Choose a student and an available book.</p></div><button type="button" className="icon-button" aria-label="Close" onClick={close} disabled={busy}><X size={20} /></button></div>
        {error && <Notice error message={error} />}
        <label htmlFor="issue-student">Student</label>
        <Select id="issue-student" value={studentId} onChange={event => setStudentId(event.target.value)} required disabled={busy}>
          <option value="">Choose a student</option>
          {students.map(student => <option key={student.id} value={student.id}>{student.name} ({student.active_loan_count} / 2 loans)</option>)}
        </Select>
        <label htmlFor="issue-book">Book</label>
        <Select id="issue-book" value={bookId} onChange={event => setBookId(event.target.value)} required disabled={busy}>
          <option value="">Choose a book</option>
          {books.filter(book => book.available).map(book => <option value={book.id} key={book.id}>{book.title} · {book.id}</option>)}
        </Select>
        <div className="dialog-actions"><button type="button" className="secondary-button" onClick={close} disabled={busy}>Cancel</button><button className="primary-button" disabled={!bookId || !studentId || busy}>{busy ? 'Issuing…' : 'Issue book'}</button></div>
      </form>
    </dialog>
  );
}

function AddRecordDialog({ kind, books, close, onCreated }) {
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const isStudent = kind === 'student';
  useEffect(() => { dialog.current.showModal(); }, []);

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      onCreated(await api(isStudent ? '/students' : '/books', { method: 'POST', body }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="add-record-heading" onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
      <form onSubmit={submit}>
        <div className="dialog-heading"><h2 id="add-record-heading">Adding123 {kind}</h2><button type="button" className="icon-button" aria-label="Close" onClick={close} disabled={busy}><X size={18} /></button></div>
        {error && <Notice error message={error} />}
        <div className="form-fields">
          <label>{isStudent ? 'Student ID' : 'Book ID'}<input name="id" placeholder={isStudent ? 'ST-011' : 'BK-101'} required maxLength={64} disabled={busy} /></label>
          {isStudent ? (
            <label>Student name<input name="name" required maxLength={200} disabled={busy} /></label>
          ) : (
            <>
              <label>Title<input name="title" required maxLength={200} disabled={busy} /></label>
              <label>Author<input name="author" required maxLength={200} disabled={busy} /></label>
              <label>Subject<input name="subject" list="catalogue-subjects" required maxLength={200} disabled={busy} /></label>
              <datalist id="catalogue-subjects">{[...new Set(books.map(book => book.subject))].sort().map(subject => <option key={subject} value={subject} />)}</datalist>
            </>
          )}
        </div>
        <div className="dialog-actions"><button className="secondary-button" type="button" onClick={close} disabled={busy}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? 'Saving…' : `Add ${kind}`}</button></div>
      </form>
    </dialog>
  );
}

function AdminFields({ create = false }) {
  function validatePassword(event) {
    const input = event.currentTarget;
    const length = Array.from(input.value).length;
    input.setCustomValidity(length < 4 || length > 15 ? 'Use a password between 4 and 15 characters.' : '');
  }

  return (
    <div className="form-fields">
      {create && <label>Name<input name="name" autoComplete="name" required maxLength={120} /></label>}
      <label>Email<input type="email" name="email" autoComplete={create ? 'off' : 'username'} required maxLength={254} /></label>
      <label>{create ? 'Choose a password' : 'Password'}<input type="password" name="password" required maxLength={create ? undefined : 128} onChange={create ? validatePassword : undefined} autoComplete={create ? 'off' : 'current-password'} /></label>
      {create && <small>Enter your own password using 4 to 15 characters.</small>}
    </div>
  );
}

function AdminDialog({ close, onCreated }) {
  const dialog = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { dialog.current.showModal(); }, []);

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    try {
      onCreated(await api('/auth/admins', { method: 'POST', body }));
    } catch (failure) {
      if (failure.status === 401) window.dispatchEvent(new Event('library-session-expired'));
      else setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <dialog ref={dialog} aria-labelledby="add-admin-heading" onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
      <form onSubmit={submit}>
        <div className="dialog-heading"><h2 id="add-admin-heading">Add admin</h2><button type="button" className="icon-button" aria-label="Close" onClick={close} disabled={busy}><X size={18} /></button></div>
        {error && <Notice error message={error} />}
        <AdminFields create />
        <div className="dialog-actions"><button className="secondary-button" type="button" onClick={close} disabled={busy}>Cancel</button><button className="primary-button" disabled={busy}>{busy ? 'Creating…' : 'Create admin'}</button></div>
      </form>
    </dialog>
  );
}

function App({ admin, onSignedOut }) {
  const [view, setView] = useState('home');
  const [books, setBooks] = useState([]);
  const [students, setStudents] = useState([]);
  const [selected, setSelected] = useState('');
  const [studentSearch, setStudentSearch] = useState('');
  const [details, setDetails] = useState(null);
  const [detailsError, setDetailsError] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [notice, setNotice] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [revision, setRevision] = useState(0);
  const [issue, setIssue] = useState(false);
  const [issueError, setIssueError] = useState('');
  const [addingRecord, setAddingRecord] = useState(null);
  const [addingAdmin, setAddingAdmin] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const query = studentSearch.trim().toLowerCase();
  const matches = students.filter(item => [item.name, item.id].some(value => value.toLowerCase().includes(query)));
  const student = matches.find(item => item.id === selected) || matches[0];
  const studentId = view === 'students' ? student?.id : undefined;
  const page = VIEWS.find(item => item.id === view);

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    Promise.all([api('/books', { signal }), api('/students', { signal })])
      .then(([catalog, directory]) => { if (!signal.aborted) { setBooks(catalog); setStudents(directory); setLoadError(''); } })
      .catch(error => { if (!signal.aborted) setLoadError(error.message); })
      .finally(() => { if (!signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [revision]);

  useEffect(() => {
    if (!studentId) return;
    const controller = new AbortController();
    const { signal } = controller;
    api(`/students/${encodeURIComponent(studentId)}/loans`, { signal })
      .then(data => { if (!signal.aborted) { setDetails({ revision, data }); setDetailsError(null); } })
      .catch(error => { if (!signal.aborted) setDetailsError({ revision, studentId, message: error.message }); });
    return () => controller.abort();
  }, [studentId, revision]);

  function selectStudent(id) {
    setDetailsError(null);
    setSelected(id);
  }

  function openIssue() {
    setIssueError('');
    setIssue(true);
  }

  async function issueBook(id, bookId) {
    setBusy(true);
    setIssueError('');
    try {
      await api('/loans', { method: 'POST', body: { student_id: id, book_id: bookId } });
      if (!matches.some(item => item.id === id)) setStudentSearch('');
      selectStudent(id);
      setIssue(false);
      setNotice({ message: 'Book issued successfully.' });
      setRevision(value => value + 1);
    } catch (error) {
      setIssueError(error.message);
    } finally {
      setBusy(false);
    }
  }

  function recordCreated(record) {
    if (addingRecord === 'student') {
      setStudents(items => [...items.filter(item => item.id !== record.id), record].sort((a, b) => a.id.localeCompare(b.id)));
      setStudentSearch('');
      selectStudent(record.id);
      setNotice({ message: `${record.name} was added to the student directory.` });
    } else {
      setBooks(items => [...items.filter(item => item.id !== record.id), record].sort((a, b) => a.id.localeCompare(b.id)));
      setNotice({ message: `“${record.title}” (${record.id}) was added to the catalogue.` });
    }
    setAddingRecord(null);
    setRevision(value => value + 1);
  }

  async function returnBook(loan) {
    setBusy(true);
    try {
      await api(`/loans/${encodeURIComponent(loan.id)}/return`, { method: 'POST' });
      setNotice({ message: `“${loan.book.title}” was returned and is available to borrow.` });
      setRevision(value => value + 1);
    } catch (error) {
      setNotice({ message: error.message, error: true });
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    setSigningOut(true);
    try {
      await api('/auth/logout', { method: 'POST' });
      onSignedOut();
    } catch (error) {
      setNotice({ message: error.message, error: true });
    } finally {
      setSigningOut(false);
    }
  }

  const availableCount = books.filter(book => book.available).length;
  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand"><span className="brand-icon"><LibraryBig size={23} strokeWidth={1.8} /></span><div>College Library<small>Circulation desk</small></div></div>
        <nav aria-label="Main navigation">
          {VIEWS.map(({ id, label, icon: Icon }) => (
            <button key={id} className={view === id ? 'nav-current' : ''} aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}><Icon size={18} /> {label}</button>
          ))}
        </nav>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div className="breadcrumb"><Compass size={18} /><span>Library desk</span><ChevronRight size={14} /><strong>{page.label}</strong></div>
          <div className="admin-actions"><span>{admin.name}</span><button className="text-button" onClick={() => setAddingAdmin(true)}>Add admin</button><button className="text-button" onClick={signOut} disabled={signingOut}>Sign out</button></div>
        </header>
        <main>
          <div className="page-heading"><h1>{page.heading}</h1>
            {view === 'catalogue' && <button className="primary-button" onClick={() => setAddingRecord('book')}>Add book</button>}
            {view === 'students' && <button className="primary-button" onClick={() => setAddingRecord('student')}>Add student</button>}
          </div>
          {loadError && <div className="load-error"><Notice message={loadError} error /><button className="secondary-button" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
          {notice && <Notice {...notice} close={() => setNotice(null)} />}
          {view === 'home' && <Home books={books} students={students} availableCount={availableCount} loading={loading} onNavigate={setView} />}
          {view === 'catalogue' && <Catalog books={books} loading={loading} />}
          {view === 'students' && (
            <div className="content-grid">
              <Students students={matches} search={studentSearch} onSearch={setStudentSearch} selected={studentId} onSelect={selectStudent} loading={loading} />
              <StudentRecord key={studentId || 'no-student'} student={student} onIssue={openIssue} onReturn={returnBook} canIssue={availableCount > 0} busy={busy}
                details={details?.revision === revision && details?.data.student.id === studentId ? details.data : null}
                error={detailsError?.revision === revision && detailsError?.studentId === studentId ? detailsError.message : null} />
            </div>
          )}
        </main>
      </div>
      {issue && <IssueDialog books={books} students={students} initialStudent={studentId} close={() => setIssue(false)} submit={issueBook} busy={busy} error={issueError} />}
      {addingRecord && <AddRecordDialog kind={addingRecord} books={books} close={() => setAddingRecord(null)} onCreated={recordCreated} />}
      {addingAdmin && <AdminDialog close={() => setAddingAdmin(false)} onCreated={added => {
        setAddingAdmin(false);
        setNotice({ message: `${added.name} can now sign in as an admin.` });
      }} />}
    </div>
  );
}

function Library() {
  const [admin, setAdmin] = useState(null);
  const [mode, setMode] = useState('sign-in');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const signingUp = mode === 'sign-up';

  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    api('/auth/me', { signal }).then(current => {
      if (!signal.aborted) setAdmin(current);
    }).catch(failure => {
      if (!signal.aborted && failure.status !== 401) setLoadError(failure.message);
    }).finally(() => {
      if (!signal.aborted) setLoading(false);
    });
    return () => controller.abort();
  }, [attempt]);

  useEffect(() => {
    function sessionExpired() {
      setAdmin(null);
      setMode('sign-in');
      setMessage('');
      setError('Your session expired. Sign in to continue.');
    }
    window.addEventListener('library-session-expired', sessionExpired);
    return () => window.removeEventListener('library-session-expired', sessionExpired);
  }, []);

  async function submit(event) {
    event.preventDefault();
    const body = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true);
    setError('');
    setMessage('');
    try {
      if (signingUp) {
        await api('/auth/signup', { method: 'POST', body });
        setMode('sign-in');
        setMessage('Account created. Sign in with the email and password you just chose.');
        return;
      }
      const { email, password } = body;
      setAdmin(await api('/auth/login', { method: 'POST', body: { email, password } }));
    } catch (failure) {
      setError(failure.message);
    } finally {
      setBusy(false);
    }
  }

  function selectMode(nextMode) {
    setMode(nextMode);
    setError('');
    setMessage('');
  }

  if (admin) return <App admin={admin} onSignedOut={() => { setAdmin(null); selectMode('sign-in'); }} />;

  return (
    <main className="auth-page">
      <section className="card auth-card" aria-labelledby="auth-title">
        <span className="brand-icon"><LibraryBig size={24} /></span>
        <h1 id="auth-title">College Library</h1>
        {loading ? <p>Checking sign-in…</p> : loadError ? (
          <><Notice error message={loadError} /><button className="secondary-button" onClick={() => {
            setLoadError(''); setLoading(true); setAttempt(value => value + 1);
          }}>Retry</button></>
        ) : (
          <>
            <div className="auth-switch" role="group" aria-label="Admin access">
              <button type="button" aria-pressed={!signingUp} disabled={busy} onClick={() => selectMode('sign-in')}>Sign in</button>
              <button type="button" aria-pressed={signingUp} disabled={busy} onClick={() => selectMode('sign-up')}>Sign up</button>
            </div>
            {error && <Notice error message={error} />}
            {message && <Notice message={message} />}
            <form onSubmit={submit} key={mode} aria-label={signingUp ? 'Admin sign-up' : 'Admin sign-in'}>
              <AdminFields create={signingUp} />
              <button className="primary-button" disabled={busy}>{signingUp ? 'Create account' : 'Sign in'}</button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}

createRoot(document.getElementById('root')).render(<Library />);

BEGIN;

CREATE SCHEMA IF NOT EXISTS library;
REVOKE ALL ON SCHEMA library FROM PUBLIC;

CREATE TABLE IF NOT EXISTS library.students (
    id text PRIMARY KEY CHECK (id <> '' AND id = btrim(id)),
    name text NOT NULL CHECK (btrim(name) <> '')
);

CREATE TABLE IF NOT EXISTS library.admins (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    name text NOT NULL CHECK (btrim(name) <> ''),
    email text NOT NULL UNIQUE CHECK (
        email <> '' AND email = lower(btrim(email))
    ),
    password_hash text
);

ALTER TABLE library.admins ADD COLUMN IF NOT EXISTS password_hash text;

CREATE TABLE IF NOT EXISTS library.admin_sessions (
    token_hash text PRIMARY KEY,
    admin_id bigint NOT NULL REFERENCES library.admins(id) ON DELETE CASCADE,
    expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS library.admin_login_attempts (
    client text PRIMARY KEY,
    attempts integer NOT NULL,
    expires_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS library.books (
    id text PRIMARY KEY,
    title text NOT NULL UNIQUE,
    author text NOT NULL,
    subject text NOT NULL
);

CREATE TABLE IF NOT EXISTS library.loans (
    id text PRIMARY KEY,
    sequence bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
    student_id text NOT NULL REFERENCES library.students(id),
    book_id text NOT NULL REFERENCES library.books(id),
    issue_date date NOT NULL,
    return_date date CHECK (return_date >= issue_date)
);

CREATE UNIQUE INDEX IF NOT EXISTS loans_one_active_copy
    ON library.loans (book_id) WHERE return_date IS NULL;
CREATE INDEX IF NOT EXISTS loans_student_history
    ON library.loans (student_id, sequence DESC);

REVOKE ALL ON TABLE library.students, library.admins, library.books, library.loans FROM PUBLIC;
REVOKE ALL ON TABLE library.admin_sessions, library.admin_login_attempts FROM PUBLIC;
ALTER TABLE library.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE library.admins ENABLE ROW LEVEL SECURITY;
ALTER TABLE library.books ENABLE ROW LEVEL SECURITY;
ALTER TABLE library.loans ENABLE ROW LEVEL SECURITY;
ALTER TABLE library.admin_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE library.admin_login_attempts ENABLE ROW LEVEL SECURITY;

-- Re-running setup preserves existing rows and loan history.
INSERT INTO library.students (id, name) VALUES
    ('ST-001', 'Amara Nalin'),
    ('ST-002', 'Rohan Deyal'),
    ('ST-003', 'Leena Varik'),
    ('ST-004', 'Dev Mehraan'),
    ('ST-005', 'Tara Sovan'),
    ('ST-006', 'Ishan Tarve'),
    ('ST-007', 'Meera Adiv'),
    ('ST-008', 'Nikhil Saren'),
    ('ST-009', 'Kavya Nerali'),
    ('ST-010', 'Arjun Vedran')
ON CONFLICT (id) DO NOTHING;

INSERT INTO library.books (id, title, author, subject) VALUES
    ('BK-001', 'Algorithms in Practice', 'Mira Sarin', 'Computer Science'),
    ('BK-002', 'Foundations of Programming', 'Asha Bellmere', 'Computer Science'),
    ('BK-003', 'Data Structures Illustrated', 'Theo Kavir', 'Computer Science'),
    ('BK-004', 'Operating System Design', 'Nila Marlowe', 'Computer Science'),
    ('BK-005', 'Database Systems', 'Naveen Virel', 'Computer Science'),
    ('BK-006', 'Computer Networks', 'Lena Kestrel', 'Computer Science'),
    ('BK-007', 'Software Engineering Studio', 'Rowan Dastin', 'Computer Science'),
    ('BK-008', 'Computational Thinking', 'Adil Alver', 'Computer Science'),
    ('BK-009', 'Principles of Cybersecurity', 'Veda Revik', 'Computer Science'),
    ('BK-010', 'Human–Computer Interaction', 'Jonah Navan', 'Computer Science'),
    ('BK-011', 'Introduction to Machine Learning', 'Mira Bellmere', 'Computer Science'),
    ('BK-012', 'Compilers and Languages', 'Asha Kavir', 'Computer Science'),
    ('BK-013', 'Distributed Computing', 'Theo Marlowe', 'Computer Science'),
    ('BK-014', 'Web Application Development', 'Nila Virel', 'Computer Science'),
    ('BK-015', 'Discrete Structures for Computing', 'Naveen Kestrel', 'Computer Science'),
    ('BK-016', 'Computer Architecture', 'Lena Dastin', 'Computer Science'),
    ('BK-017', 'Data Visualization', 'Rowan Alver', 'Computer Science'),
    ('BK-018', 'Differential Calculus', 'Adil Revik', 'Mathematics'),
    ('BK-019', 'Integral Calculus', 'Veda Navan', 'Mathematics'),
    ('BK-020', 'Linear Algebra and Geometry', 'Jonah Sarin', 'Mathematics'),
    ('BK-021', 'Real Analysis', 'Mira Kavir', 'Mathematics'),
    ('BK-022', 'Complex Variables', 'Asha Marlowe', 'Mathematics'),
    ('BK-023', 'Number Theory', 'Theo Virel', 'Mathematics'),
    ('BK-024', 'Applied Probability', 'Nila Kestrel', 'Mathematics'),
    ('BK-025', 'Mathematical Statistics', 'Naveen Dastin', 'Mathematics'),
    ('BK-026', 'Ordinary Differential Equations', 'Lena Alver', 'Mathematics'),
    ('BK-027', 'Combinatorics', 'Rowan Revik', 'Mathematics'),
    ('BK-028', 'Abstract Algebra', 'Adil Navan', 'Mathematics'),
    ('BK-029', 'Numerical Methods', 'Veda Sarin', 'Mathematics'),
    ('BK-030', 'Topology for Beginners', 'Jonah Bellmere', 'Mathematics'),
    ('BK-031', 'Optimization Techniques', 'Mira Marlowe', 'Mathematics'),
    ('BK-032', 'Graph Theory', 'Asha Virel', 'Mathematics'),
    ('BK-033', 'Mathematical Modeling', 'Theo Kestrel', 'Mathematics'),
    ('BK-034', 'Vector Calculus', 'Nila Dastin', 'Mathematics'),
    ('BK-035', 'Classical Mechanics', 'Naveen Alver', 'Physics'),
    ('BK-036', 'Electricity and Magnetism', 'Lena Revik', 'Physics'),
    ('BK-037', 'Thermal Physics', 'Rowan Navan', 'Physics'),
    ('BK-038', 'Quantum Mechanics', 'Adil Sarin', 'Physics'),
    ('BK-039', 'Optics and Photonics', 'Veda Bellmere', 'Physics'),
    ('BK-040', 'Waves and Oscillations', 'Jonah Kavir', 'Physics'),
    ('BK-041', 'Special Relativity', 'Mira Virel', 'Physics'),
    ('BK-042', 'Condensed Matter Physics', 'Asha Kestrel', 'Physics'),
    ('BK-043', 'Atomic and Molecular Physics', 'Theo Dastin', 'Physics'),
    ('BK-044', 'Nuclear Physics', 'Nila Alver', 'Physics'),
    ('BK-045', 'Modern Astrophysics', 'Naveen Revik', 'Physics'),
    ('BK-046', 'Fluid Mechanics', 'Lena Navan', 'Physics'),
    ('BK-047', 'Particle Physics', 'Rowan Sarin', 'Physics'),
    ('BK-048', 'Statistical Mechanics', 'Adil Bellmere', 'Physics'),
    ('BK-049', 'Experimental Physics', 'Veda Kavir', 'Physics'),
    ('BK-050', 'Electrodynamics', 'Jonah Marlowe', 'Physics'),
    ('BK-051', 'Materials Physics', 'Mira Kestrel', 'Physics'),
    ('BK-052', 'Organic Chemistry', 'Asha Dastin', 'Chemistry'),
    ('BK-053', 'Inorganic Chemistry', 'Theo Alver', 'Chemistry'),
    ('BK-054', 'Physical Chemistry', 'Nila Revik', 'Chemistry'),
    ('BK-055', 'Analytical Chemistry', 'Naveen Navan', 'Chemistry'),
    ('BK-056', 'Chemical Thermodynamics', 'Lena Sarin', 'Chemistry'),
    ('BK-057', 'Chemical Kinetics', 'Rowan Bellmere', 'Chemistry'),
    ('BK-058', 'Spectroscopy', 'Adil Kavir', 'Chemistry'),
    ('BK-059', 'Polymer Chemistry', 'Veda Marlowe', 'Chemistry'),
    ('BK-060', 'Environmental Chemistry', 'Jonah Virel', 'Chemistry'),
    ('BK-061', 'Medicinal Chemistry', 'Mira Dastin', 'Chemistry'),
    ('BK-062', 'Electrochemistry', 'Asha Alver', 'Chemistry'),
    ('BK-063', 'Principles of Biochemistry', 'Theo Revik', 'Chemistry'),
    ('BK-064', 'Laboratory Chemistry', 'Nila Navan', 'Chemistry'),
    ('BK-065', 'Coordination Chemistry', 'Naveen Sarin', 'Chemistry'),
    ('BK-066', 'Green Chemistry', 'Lena Bellmere', 'Chemistry'),
    ('BK-067', 'Molecular Structure', 'Rowan Kavir', 'Chemistry'),
    ('BK-068', 'Industrial Chemistry', 'Adil Marlowe', 'Chemistry'),
    ('BK-069', 'Reading the Modern Novel', 'Veda Virel', 'English'),
    ('BK-070', 'An Introduction to Poetry', 'Jonah Kestrel', 'English'),
    ('BK-071', 'Writing Academic Essays', 'Mira Alver', 'English'),
    ('BK-072', 'Studies in English Drama', 'Asha Revik', 'English'),
    ('BK-073', 'Literary Theory', 'Theo Navan', 'English'),
    ('BK-074', 'World Literature in English', 'Nila Sarin', 'English'),
    ('BK-075', 'Language and Style', 'Naveen Bellmere', 'English'),
    ('BK-076', 'The Short Story Workshop', 'Lena Kavir', 'English'),
    ('BK-077', 'Shakespeare on Stage', 'Rowan Marlowe', 'English'),
    ('BK-078', 'Victorian Literature', 'Adil Virel', 'English'),
    ('BK-079', 'Postcolonial Voices', 'Veda Kestrel', 'English'),
    ('BK-080', 'Romantic Literature', 'Jonah Dastin', 'English'),
    ('BK-081', 'Creative Nonfiction', 'Mira Revik', 'English'),
    ('BK-082', 'The Art of Revision', 'Asha Navan', 'English'),
    ('BK-083', 'History of the English Language', 'Theo Sarin', 'English'),
    ('BK-084', 'Contemporary Fiction', 'Nila Bellmere', 'English'),
    ('BK-085', 'Principles of Microeconomics', 'Naveen Kavir', 'Economics'),
    ('BK-086', 'Principles of Macroeconomics', 'Lena Marlowe', 'Economics'),
    ('BK-087', 'Introduction to Econometrics', 'Rowan Virel', 'Economics'),
    ('BK-088', 'Public Economics', 'Adil Kestrel', 'Economics'),
    ('BK-089', 'International Trade', 'Veda Dastin', 'Economics'),
    ('BK-090', 'Development Economics', 'Jonah Alver', 'Economics'),
    ('BK-091', 'Labor Economics', 'Mira Navan', 'Economics'),
    ('BK-092', 'Money and Banking', 'Asha Sarin', 'Economics'),
    ('BK-093', 'Environmental Economics', 'Theo Bellmere', 'Economics'),
    ('BK-094', 'Behavioral Economics', 'Nila Kavir', 'Economics'),
    ('BK-095', 'Industrial Organization', 'Naveen Marlowe', 'Economics'),
    ('BK-096', 'Game Theory in Economics', 'Lena Virel', 'Economics'),
    ('BK-097', 'Economics of Education', 'Rowan Kestrel', 'Economics'),
    ('BK-098', 'Economic History', 'Adil Dastin', 'Economics'),
    ('BK-099', 'Urban Economics', 'Veda Alver', 'Economics'),
    ('BK-100', 'Financial Markets', 'Jonah Revik', 'Economics')
ON CONFLICT (id) DO NOTHING;

COMMIT;

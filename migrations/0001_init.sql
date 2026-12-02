-- Schema for SendIt. All timestamps are INTEGER milliseconds since epoch.
-- IDs are TEXT (UUIDs for user data; stable readable strings for seeded gyms/grades).

CREATE TABLE users (
  id          TEXT PRIMARY KEY,
  google_sub  TEXT NOT NULL UNIQUE,
  email       TEXT NOT NULL,
  name        TEXT NOT NULL,
  is_demo     INTEGER NOT NULL DEFAULT 0,
  created_at  INTEGER NOT NULL
);

-- id is the SHA-256 of the session token, never the token itself.
CREATE TABLE auth_sessions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_auth_sessions_user ON auth_sessions(user_id);

CREATE TABLE gyms (
  id          TEXT PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  scale_kind  TEXT NOT NULL CHECK (scale_kind IN ('color', 'v', 'slices'))
);

-- sort_order NULL means "unordered" (BHive wildcard); listed after ordered grades.
-- color_key is the BHive tag name the UI maps to a CSS token; NULL for other scales.
CREATE TABLE grades (
  id          TEXT PRIMARY KEY,
  gym_id      TEXT NOT NULL REFERENCES gyms(id),
  label       TEXT NOT NULL,
  sort_order  INTEGER,
  color_key   TEXT,
  v_min       INTEGER,
  v_max       INTEGER
);
CREATE INDEX idx_grades_gym ON grades(gym_id);

CREATE TABLE problems (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  gym_id      TEXT NOT NULL REFERENCES gyms(id),
  grade_id    TEXT NOT NULL REFERENCES grades(id),
  label       TEXT,
  created_at  INTEGER NOT NULL
);
CREATE INDEX idx_problems_user_gym ON problems(user_id, gym_id);

CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  gym_id      TEXT NOT NULL REFERENCES gyms(id),
  started_at  INTEGER NOT NULL,
  ended_at    INTEGER
);
CREATE INDEX idx_sessions_user_gym_started ON sessions(user_id, gym_id, started_at);

-- user_id is denormalized from the session so every query can scope by user directly.
-- started_at is NULL when the user skipped Start.
CREATE TABLE attempts (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  session_id  TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  problem_id  TEXT NOT NULL REFERENCES problems(id) ON DELETE CASCADE,
  started_at  INTEGER,
  ended_at    INTEGER NOT NULL,
  result      TEXT NOT NULL CHECK (result IN ('fell', 'sent'))
);
CREATE INDEX idx_attempts_user_session ON attempts(user_id, session_id);
CREATE INDEX idx_attempts_user_problem_ended ON attempts(user_id, problem_id, ended_at);

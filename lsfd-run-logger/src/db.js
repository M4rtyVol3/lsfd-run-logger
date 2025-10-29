import Database from 'better-sqlite3';
const dbPath = process.env.DB_PATH || 'lsfd_runs.db';
const db = new Database('lsfd_runs.db');
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS meta (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS incidents (
  id TEXT PRIMARY KEY,
  seq INTEGER NOT NULL,
  created_at TEXT NOT NULL,
  opened_by TEXT NOT NULL,
  type TEXT NOT NULL,
  location TEXT NOT NULL,
  commander TEXT,
  station TEXT,
  vehicles TEXT,
  firefighters TEXT,
  used_substances TEXT,
  leaked_substances TEXT,
  injured_count INTEGER DEFAULT 0,
  deceased_count INTEGER DEFAULT 0,
  narrative TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN',
  message_id TEXT,
  channel_id TEXT,
  thread_id TEXT
);

CREATE TABLE IF NOT EXISTS milestones (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_id TEXT NOT NULL,
  label TEXT NOT NULL,
  at TEXT NOT NULL,
  user_id TEXT NOT NULL,
  FOREIGN KEY (incident_id) REFERENCES incidents(id)
);

CREATE TABLE IF NOT EXISTS participants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  incident_id TEXT NOT NULL,
  user_id TEXT,
  name TEXT,
  UNIQUE(incident_id, user_id, name)
);
`);

const hasSeq = db.prepare("SELECT value FROM meta WHERE key='seq'").get();
if (!hasSeq) db.prepare("INSERT INTO meta(key,value) VALUES('seq','0')").run();

export default db;

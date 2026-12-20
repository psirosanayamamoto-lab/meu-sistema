'use strict';
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

/* Restauração de cópia de segurança agendada pela tela "Backup e migração":
   troca o banco e a chave antes de abrir, guardando os atuais em backups/antes-da-restauracao-… */
(function applyPendingRestore() {
  const dir = path.join(DATA_DIR, 'restore');
  const flag = path.join(dir, 'pending.json');
  if (!fs.existsSync(flag)) return;
  try {
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    const keep = path.join(DATA_DIR, 'backups', `antes-da-restauracao-${stamp}`);
    fs.mkdirSync(keep, { recursive: true });
    for (const f of ['clinica.db', 'clinica.db-wal', 'clinica.db-shm', '.secret.key']) {
      const src = path.join(DATA_DIR, f);
      if (fs.existsSync(src)) fs.renameSync(src, path.join(keep, f));
    }
    fs.renameSync(path.join(dir, 'clinica.db'), path.join(DATA_DIR, 'clinica.db'));
    fs.renameSync(path.join(dir, 'secret.key'), path.join(DATA_DIR, '.secret.key'));
    fs.chmodSync(path.join(DATA_DIR, '.secret.key'), 0o600);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.writeFileSync(path.join(DATA_DIR, 'last-restore.json'), JSON.stringify({ at: new Date().toISOString(), previous: keep }));
    console.log('✓ Cópia de segurança restaurada. Dados anteriores guardados em', keep);
  } catch (e) {
    console.error('✗ Falha ao aplicar a restauração pendente:', e.message);
  }
})();

const db = new DatabaseSync(path.join(DATA_DIR, 'clinica.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'colaborador',
  title TEXT,
  register_number TEXT,
  color TEXT DEFAULT '#5e7152',
  permissions TEXT NOT NULL DEFAULT '{}',
  active INTEGER NOT NULL DEFAULT 1,
  must_change_password INTEGER NOT NULL DEFAULT 0,
  last_login TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS patients (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  social_name TEXT,
  birth_date TEXT,
  gender TEXT,
  cpf TEXT,
  rg TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  guardian_name TEXT,
  guardian_phone TEXT,
  emergency_contact TEXT,
  chief_complaint TEXT,
  diagnosis TEXT,
  medications TEXT,
  history TEXT,
  status TEXT NOT NULL DEFAULT 'ativo',
  modality TEXT DEFAULT 'presencial',
  session_fee_cents INTEGER DEFAULT 0,
  professional_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  tags TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS appointments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER REFERENCES patients(id) ON DELETE CASCADE,
  professional_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  title TEXT,
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  type TEXT DEFAULT 'sessao',
  modality TEXT DEFAULT 'presencial',
  status TEXT NOT NULL DEFAULT 'agendado',
  notes TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_appt_start ON appointments(start);

CREATE TABLE IF NOT EXISTS reports (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  type TEXT NOT NULL DEFAULT 'evolucao',
  title TEXT NOT NULL,
  content_enc TEXT NOT NULL,
  private INTEGER NOT NULL DEFAULT 0,
  session_date TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT 'receita',
  description TEXT NOT NULL,
  category TEXT,
  amount_cents INTEGER NOT NULL DEFAULT 0,
  due_date TEXT NOT NULL,
  paid_at TEXT,
  status TEXT NOT NULL DEFAULT 'pendente',
  method TEXT,
  patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS audit (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity TEXT,
  entity_id INTEGER,
  detail TEXT,
  ip TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT
);
`);

/* ---------- Evolução do esquema (migrações seguras) ---------- */
function addColumn(table, col, def) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all().map((c) => c.name);
  if (!cols.includes(col)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`);
}
addColumn('patients', 'insurance', 'TEXT');
addColumn('patients', 'insurance_number', 'TEXT');
addColumn('patients', 'billing_mode', "TEXT DEFAULT 'sessao'");
addColumn('patients', 'billing_amount_cents', 'INTEGER DEFAULT 0');
addColumn('patients', 'billing_due_day', 'INTEGER');
addColumn('appointments', 'room_id', 'INTEGER');
addColumn('appointments', 'service_id', 'INTEGER');
addColumn('appointments', 'group_id', 'INTEGER');
addColumn('transactions', 'appointment_id', 'INTEGER');
addColumn('transactions', 'billing_ref', 'TEXT');
addColumn('transactions', 'payer', 'TEXT');
addColumn('transactions', 'professional_id', 'INTEGER');
addColumn('transactions', 'fiscal_status', "TEXT DEFAULT 'pendente'");
addColumn('transactions', 'fiscal_type', 'TEXT');
addColumn('transactions', 'fiscal_number', 'TEXT');
addColumn('transactions', 'fiscal_date', 'TEXT');
addColumn('users', 'split_percent', 'INTEGER DEFAULT 0');
addColumn('users', 'cpf', 'TEXT');

db.exec(`
CREATE TABLE IF NOT EXISTS groups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  kind TEXT DEFAULT 'terapeutico',
  description TEXT,
  schedule TEXT,
  professional_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS group_members (
  group_id INTEGER NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
  patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  PRIMARY KEY (group_id, patient_id)
);
CREATE TABLE IF NOT EXISTS services (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  description TEXT,
  duration_min INTEGER NOT NULL DEFAULT 50,
  price_cents INTEGER NOT NULL DEFAULT 0,
  modality TEXT DEFAULT 'ambos',
  online INTEGER NOT NULL DEFAULT 1,
  active INTEGER NOT NULL DEFAULT 1,
  sort INTEGER DEFAULT 0
);
CREATE TABLE IF NOT EXISTS rooms (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  hourly_rate_cents INTEGER NOT NULL DEFAULT 0,
  active INTEGER NOT NULL DEFAULT 1
);
CREATE TABLE IF NOT EXISTS booking_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  service_id INTEGER REFERENCES services(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  modality TEXT,
  preferred_start TEXT,
  message TEXT,
  status TEXT NOT NULL DEFAULT 'pendente',
  patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
  appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
  ip TEXT,
  handled_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  handled_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_tx_due ON transactions(due_date);
CREATE INDEX IF NOT EXISTS idx_tx_appt ON transactions(appointment_id);
`);

db.exec(`
CREATE TABLE IF NOT EXISTS message_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER REFERENCES patients(id) ON DELETE SET NULL,
  appointment_id INTEGER REFERENCES appointments(id) ON DELETE SET NULL,
  kind TEXT NOT NULL,
  channel TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'enviado',
  recipient TEXT,
  detail TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_msg_patient ON message_log(patient_id, kind);
CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT,
  link TEXT,
  read_at TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_notif_user ON notifications(user_id, read_at);
`);
for (const [c, d] of [['confirm_token', 'TEXT'], ['confirm_sent_at', 'TEXT'], ['confirm_response', 'TEXT'], ['confirm_responded_at', 'TEXT'], ['confirm_note', 'TEXT']]) {
  if (!db.prepare("SELECT 1 FROM pragma_table_info('appointments') WHERE name = ?").get(c)) db.exec(`ALTER TABLE appointments ADD COLUMN ${c} ${d}`);
}
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_appt_token ON appointments(confirm_token)');
/* ----- Sublocação de salas ----- */
db.exec(`
CREATE TABLE IF NOT EXISTS room_tenants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  profession TEXT,
  document TEXT,
  phone TEXT,
  email TEXT,
  color TEXT NOT NULL,
  user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  custom_rate_cents INTEGER,
  notes TEXT,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS room_bookings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room_id INTEGER NOT NULL REFERENCES rooms(id) ON DELETE CASCADE,
  tenant_id INTEGER NOT NULL REFERENCES room_tenants(id) ON DELETE CASCADE,
  start TEXT NOT NULL,
  end TEXT NOT NULL,
  price_cents INTEGER NOT NULL DEFAULT 0,
  price_mode TEXT NOT NULL DEFAULT 'hora',
  price_manual INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'reservado',
  payment_status TEXT NOT NULL DEFAULT 'pendente',
  paid_at TEXT,
  series_id TEXT,
  transaction_id INTEGER REFERENCES transactions(id) ON DELETE SET NULL,
  notes TEXT,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_rb_start ON room_bookings(start);
CREATE INDEX IF NOT EXISTS idx_rb_room ON room_bookings(room_id, start);
CREATE INDEX IF NOT EXISTS idx_rb_series ON room_bookings(series_id);
`);
addColumn('rooms', 'period_rate_cents', 'INTEGER DEFAULT 0');
addColumn('rooms', 'period_hours', 'INTEGER DEFAULT 4');
addColumn('rooms', 'monthly_rate_cents', 'INTEGER DEFAULT 0');
addColumn('rooms', 'sublet', 'INTEGER DEFAULT 1');
addColumn('rooms', 'description', 'TEXT');
// Anamneses estruturadas (modelos Adulto, Infantil e Pessoa Idosa). Respostas criptografadas.
db.exec(`
CREATE TABLE IF NOT EXISTS anamneses (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  model TEXT NOT NULL,
  data_enc TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'rascunho',
  interview_date TEXT,
  progress INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_anam_patient ON anamneses(patient_id);
`);
// Gravações de áudio das sessões, ligadas à evolução (conteúdo cifrado com AES-256-GCM)
db.exec(`
CREATE TABLE IF NOT EXISTS report_audios (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  report_id INTEGER NOT NULL REFERENCES reports(id) ON DELETE CASCADE,
  patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  mime TEXT NOT NULL DEFAULT 'audio/webm',
  duration_sec INTEGER NOT NULL DEFAULT 0,
  size INTEGER NOT NULL DEFAULT 0,
  consent INTEGER NOT NULL DEFAULT 0,
  label TEXT,
  data_enc BLOB NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_audio_report ON report_audios(report_id);

-- documentos emitidos a partir dos modelos (declaração, recibo, laudo, encaminhamento, contrato, NFS-e)
CREATE TABLE IF NOT EXISTS documents (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER REFERENCES patients(id) ON DELETE CASCADE,
  model TEXT NOT NULL,
  title TEXT NOT NULL,
  doc_date TEXT,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  transaction_id INTEGER,
  appointment_id INTEGER,
  data_enc TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_documents_patient ON documents(patient_id);
-- Modelos em PDF preenchível e envios para o paciente preencher e assinar
CREATE TABLE IF NOT EXISTS pdf_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  filename TEXT,
  size INTEGER,
  pages INTEGER,
  fields TEXT,
  patient_fields TEXT,
  defaults_enc TEXT,
  data_enc BLOB NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE TABLE IF NOT EXISTS pdf_requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  patient_id INTEGER NOT NULL REFERENCES patients(id) ON DELETE CASCADE,
  template_id INTEGER REFERENCES pdf_templates(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  token_hash TEXT UNIQUE,
  token_enc TEXT,
  prefill_enc TEXT,
  sent_enc BLOB NOT NULL,
  sent_sha256 TEXT,
  status TEXT NOT NULL DEFAULT 'enviado',
  expires_at TEXT,
  opened_at TEXT,
  returned_at TEXT,
  completed_at TEXT,
  author_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_pdfreq_patient ON pdf_requests(patient_id);
CREATE TABLE IF NOT EXISTS pdf_request_files (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES pdf_requests(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  filename TEXT,
  size INTEGER,
  sha256 TEXT,
  check_json TEXT,
  data_enc BLOB NOT NULL,
  uploaded_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);
CREATE INDEX IF NOT EXISTS idx_pdffiles_req ON pdf_request_files(request_id);
`);
// Assinatura (imagem) de cada profissional, usada nos documentos emitidos
addColumn('users', 'signature_enc', 'TEXT');
// Salas da clínica criadas na primeira execução (podem ser renomeadas ou excluídas depois)
if (!db.prepare("SELECT 1 FROM settings WHERE key = 'rooms_seeded'").get()) {
  if (!db.prepare('SELECT 1 FROM rooms LIMIT 1').get()) {
    for (const n of ['Sala 1', 'Sala 2', 'Sala Zen']) db.prepare('INSERT INTO rooms (name) VALUES (?)').run(n);
  }
  db.prepare("INSERT INTO settings (key, value) VALUES ('rooms_seeded', '1')").run();
}

// Permissão nova "mensagens": quem já administra a agenda passa a poder enviar confirmações e parabéns.
for (const u of db.prepare("SELECT id, permissions FROM users WHERE role <> 'admin'").all()) {
  let p = {}; try { p = JSON.parse(u.permissions || '{}'); } catch { p = {}; }
  let changed = false;
  if (p.mensagens === undefined) { p.mensagens = p.agenda === 'edit' ? 'edit' : 'none'; changed = true; }
  // "salas": quem administra a agenda de todos edita a sublocação; quem vê a agenda passa a consultar as salas
  if (p.salas === undefined) { p.salas = p.agenda === 'edit' && p.scope === 'all' ? 'edit' : p.agenda && p.agenda !== 'none' ? 'view' : 'none'; changed = true; }
  if (!changed) continue;
  db.prepare('UPDATE users SET permissions = ? WHERE id = ?').run(JSON.stringify(p), u.id);
}
function tx(fn) {
  db.exec('BEGIN');
  try { const r = fn(); db.exec('COMMIT'); return r; }
  catch (e) { db.exec('ROLLBACK'); throw e; }
}

const all = (sql, ...p) => db.prepare(sql).all(...p).map((r) => ({ ...r }));
const get = (sql, ...p) => { const r = db.prepare(sql).get(...p); return r ? { ...r } : undefined; };
const run = (sql, ...p) => db.prepare(sql).run(...p);

module.exports = { db, all, get, run, tx, DATA_DIR };

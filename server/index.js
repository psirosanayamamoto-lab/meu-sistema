'use strict';
const path = require('node:path');
const express = require('express');
const { db, all, get, run, tx, DATA_DIR } = require('./db');
const S = require('./security');
const P = require('./permissions');

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const SESSION_HOURS = 8;
const COOKIE = 'sid';

app.disable('x-powered-by');
app.set('trust proxy', 'loopback');
app.use(express.json({ limit: '5mb' }));

/* ---------- Cabeçalhos de segurança ---------- */
app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'no-referrer',
    'Permissions-Policy': 'camera=(), microphone=(self), geolocation=()',
    'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; media-src 'self' blob:; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; script-src 'self'; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  });
  next();
});

app.get('/c/:token', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'confirmar.html')));
app.get('/d/:token', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'assinar.html')));
app.get('/agendar', (req, res) => res.sendFile(path.join(__dirname, '..', 'public', 'agendar.html')));
app.use(express.static(path.join(__dirname, '..', 'public'), { index: 'index.html' }));

/* ---------- Utilidades ---------- */
const ip = (req) => req.ip || req.socket.remoteAddress;
function audit(req, action, entity, entityId, detail) {
  run('INSERT INTO audit (user_id, action, entity, entity_id, detail, ip) VALUES (?,?,?,?,?,?)',
    req.user ? req.user.id : null, action, entity || null, entityId ?? null, detail || null, ip(req));
}
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };
const str = (v, max = 5000) => (v === undefined || v === null ? null : String(v).trim().slice(0, max) || null);
const int = (v) => (v === '' || v === null || v === undefined ? null : Number.parseInt(v, 10));
const cents = (v) => { const n = Math.round(Number(String(v ?? 0).replace(',', '.')) * 100); return Number.isFinite(n) ? n : 0; };

function parseCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}
function setSessionCookie(req, res, token, maxAgeSec) {
  const secure = req.secure ? '; Secure' : '';
  res.setHeader('Set-Cookie', `${COOKIE}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${maxAgeSec}${secure}`);
}

/* Exige JSON nas requisições que alteram dados (proteção extra contra CSRF). */
app.use('/api', (req, res, next) => {
  // exceção: envio do arquivo de cópia de segurança, identificado por um cabeçalho próprio
  if (req.method === 'POST' && req.path === '/backup/restore' && req.is('application/octet-stream') && req.get('X-Restore-Request') === '1') return next();
  // exceção: envio da gravação de áudio de uma sessão
  if (req.method === 'POST' && /^\/reports\/\d+\/audios$/.test(req.path) && req.is('application/octet-stream') && req.get('X-Audio-Upload') === '1') return next();
  // exceção: envio de PDF (modelo, documento assinado anexado ou devolvido pelo paciente pelo link)
  if (req.method === 'POST' && /^\/(pdf-templates|pdf-requests\/\d+\/files|public\/doc\/[\w-]+\/return)$/.test(req.path) && req.is('application/pdf') && req.get('X-Pdf-Upload') === '1') return next();
  if (['POST', 'PUT', 'DELETE', 'PATCH'].includes(req.method) && !req.is('application/json')) {
    return res.status(415).json({ error: 'Envie os dados em JSON.' });
  }
  next();
});

/* ---------- Autenticação ---------- */
app.use('/api', (req, res, next) => {
  const token = parseCookies(req)[COOKIE];
  if (token) {
    const s = get('SELECT * FROM sessions WHERE token_hash = ?', S.sha256(token));
    if (s && s.expires_at > Date.now()) {
      const u = get('SELECT * FROM users WHERE id = ? AND active = 1', s.user_id);
      if (u) req.user = u;
    } else if (s) run('DELETE FROM sessions WHERE token_hash = ?', s.token_hash);
  }
  next();
});
const auth = (req, res, next) => (req.user ? next() : res.status(401).json({ error: 'Sessão expirada. Faça login novamente.' }));
const need = (key, level = 'view') => (req, res, next) =>
  (P.can(req.user, key, level) ? next() : res.status(403).json({ error: 'Você não tem autorização para esta função.' }));
const adminOnly = (req, res, next) =>
  (req.user.role === 'admin' ? next() : res.status(403).json({ error: 'Função exclusiva da administração.' }));

function publicUser(u) {
  return {
    id: u.id, name: u.name, email: u.email, role: u.role, title: u.title, register_number: u.register_number,
    color: u.color, active: !!u.active, last_login: u.last_login, created_at: u.created_at,
    must_change_password: !!u.must_change_password, split_percent: u.split_percent || 0, cpf: u.cpf,
    permissions: P.effectivePermissions(u),
  };
}

/* ---------- Kit de marca (logotipos) ---------- */
const fs = require('node:fs');
const crypto = require('node:crypto');
const BRAND_DIR = path.join(__dirname, '..', 'public', 'img', 'brand');
const BRAND_SLOTS = [
  { key: 'simbolo', label: 'Símbolo / monograma', desc: 'Usado no menu lateral, ícone do navegador e telas pequenas.' },
  { key: 'simbolo_claro', label: 'Símbolo para fundo claro', desc: 'Cabeçalho de relatórios e documentos impressos.' },
  { key: 'vertical', label: 'Logotipo vertical', desc: 'Destaque na capa da tela de login.' },
  { key: 'horizontal', label: 'Logotipo horizontal', desc: 'Faixa de capa e cabeçalhos largos.' },
  { key: 'horizontal_claro', label: 'Horizontal para fundo claro', desc: 'Papel timbrado de relatórios, laudos e declarações.' },
  { key: 'selo', label: 'Selo circular', desc: 'Alternativa para o menu e materiais institucionais.' },
  { key: 'favicon', label: 'Ícone da aba do navegador', desc: 'Quadrado pequeno com fundo, exibido na aba e nos favoritos.' },
];
const MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', svg: 'image/svg+xml', webp: 'image/webp' };
function brandFile(slot) {
  for (const ext of Object.keys(MIME)) {
    const f = path.join(BRAND_DIR, `${slot}.${ext}`);
    if (fs.existsSync(f)) return { file: f, ext };
  }
  return null;
}
function brandMap() {
  const out = {};
  const rows = all("SELECT key, value FROM settings WHERE key LIKE 'brand_%'");
  const db = Object.fromEntries(rows.map((r) => [r.key.slice(6), r.value]));
  for (const { key } of BRAND_SLOTS) {
    if (db[key]) out[key] = `/api/brand/${key}?v=${crypto.createHash('md5').update(db[key]).digest('hex').slice(0, 10)}`;
    else { const f = brandFile(key); if (f) out[key] = `/api/brand/${key}?v=${fs.statSync(f.file).mtimeMs | 0}`; }
  }
  return out;
}
app.get('/api/brand/:slot', (req, res) => {
  const slot = String(req.params.slot);
  if (!BRAND_SLOTS.some((b) => b.key === slot)) return res.status(404).end();
  const row = get('SELECT value FROM settings WHERE key = ?', `brand_${slot}`);
  res.set({ 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox" });
  if (row) {
    const m = /^data:(image\/[a-z+]+);base64,(.*)$/s.exec(row.value);
    if (m) { res.type(m[1]); return res.send(Buffer.from(m[2], 'base64')); }
  }
  const f = brandFile(slot);
  if (f) { res.type(MIME[f.ext]); return res.sendFile(f.file); }
  res.status(404).end();
});

/* ---------- Configurações públicas (tela de login) ---------- */
function settingsObj() {
  const o = {};
  for (const r of all("SELECT key, value FROM settings WHERE key NOT LIKE 'brand_%'")) o[r.key] = r.value;
  return {
    clinic_name: o.clinic_name || 'Rosana Yamamoto',
    tagline: o.tagline || 'Psicologia & Consultoria',
    cover_quote: o.cover_quote || 'Cuidar da mente é cultivar o que há de mais humano em nós.',
    accent: o.accent || '#5d7052',
    phone: o.phone || '', email: o.email || '', address: o.address || '', document: o.document || '', city: o.city || '',
    doc_header: o.doc_header || '', doc_footer: o.doc_footer || '',
    font_theme: o.font_theme || 'marca',
    brand: brandMap(),
  };
}
app.get('/api/public', (req, res) => {
  const s = settingsObj();
  const needsSetup = !get('SELECT id FROM users LIMIT 1');
  res.json({ clinic_name: s.clinic_name, tagline: s.tagline, brand: s.brand, cover_quote: s.cover_quote, accent: s.accent, font_theme: s.font_theme, needs_setup: needsSetup });
});

app.post('/api/setup', (req, res) => {
  if (get('SELECT id FROM users LIMIT 1')) fail(409, 'O sistema já foi configurado.');
  const { name, email, password, clinic_name } = req.body || {};
  if (!str(name) || !str(email)) fail(400, 'Informe nome e e-mail.');
  const weak = S.validatePasswordStrength(password); if (weak) fail(400, weak);
  tx(() => {
    run(`INSERT INTO users (name, email, password_hash, role, title, color) VALUES (?,?,?,?,?,?)`,
      str(name, 120), str(email, 160).toLowerCase(), S.hashPassword(password), 'admin', 'Psicóloga responsável', '#5e7152');
    if (str(clinic_name)) run('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', 'clinic_name', str(clinic_name, 120));
  });
  res.json({ ok: true });
});

app.post('/api/login', (req, res) => {
  const email = String(req.body?.email || '').trim().toLowerCase();
  const password = String(req.body?.password || '');
  const key = `${ip(req)}|${email}`;
  if (S.loginBlocked(key)) fail(429, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.');
  const u = get('SELECT * FROM users WHERE email = ?', email);
  if (!u || !S.verifyPassword(password, u.password_hash)) {
    S.loginFailed(key);
    run('INSERT INTO audit (user_id, action, detail, ip) VALUES (?,?,?,?)', u ? u.id : null, 'login_falhou', email, ip(req));
    fail(401, 'E-mail ou senha incorretos.');
  }
  if (!u.active) fail(403, 'Acesso desativado. Fale com a administração.');
  S.loginSucceeded(key);
  const token = S.newToken();
  const remember = !!req.body?.remember;
  const hours = remember ? 24 * 7 : SESSION_HOURS;
  run('INSERT INTO sessions (token_hash, user_id, expires_at, ip, user_agent) VALUES (?,?,?,?,?)',
    S.sha256(token), u.id, Date.now() + hours * 3600e3, ip(req), String(req.headers['user-agent'] || '').slice(0, 200));
  run("UPDATE users SET last_login = datetime('now','localtime') WHERE id = ?", u.id);
  run('DELETE FROM sessions WHERE expires_at < ?', Date.now());
  setSessionCookie(req, res, token, hours * 3600);
  req.user = u; audit(req, 'login');
  res.json({ user: publicUser(u) });
});

app.post('/api/logout', (req, res) => {
  const token = parseCookies(req)[COOKIE];
  if (token) run('DELETE FROM sessions WHERE token_hash = ?', S.sha256(token));
  setSessionCookie(req, res, '', 0);
  res.json({ ok: true });
});

app.get('/api/me', auth, (req, res) => res.json({ user: publicUser(req.user), settings: settingsObj() }));

app.post('/api/me/password', auth, (req, res) => {
  const { current, next } = req.body || {};
  if (!S.verifyPassword(String(current || ''), req.user.password_hash)) fail(400, 'Senha atual incorreta.');
  const weak = S.validatePasswordStrength(next); if (weak) fail(400, weak);
  run('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?', S.hashPassword(next), req.user.id);
  const token = parseCookies(req)[COOKIE];
  run('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', req.user.id, S.sha256(token || ''));
  audit(req, 'senha_alterada', 'user', req.user.id);
  res.json({ ok: true });
});

app.get('/api/meta', auth, (req, res) => res.json({ permissions: P.PERMISSIONS, scopes: P.SCOPES, presets: P.PRESETS }));

/* ---------- Configurações ---------- */
app.get('/api/brand-slots', auth, (req, res) => res.json(BRAND_SLOTS));
app.put('/api/brand/:slot', auth, adminOnly, (req, res) => {
  const slot = String(req.params.slot);
  if (!BRAND_SLOTS.some((b) => b.key === slot)) fail(404, 'Tipo de logotipo inválido.');
  const v = req.body?.image;
  if (!v) {
    run('DELETE FROM settings WHERE key = ?', `brand_${slot}`);
  } else {
    if (!/^data:image\/(png|jpe?g|svg\+xml|webp);base64,/.test(v)) fail(400, 'Envie PNG, JPG, SVG ou WEBP.');
    if (v.length > 4_000_000) fail(400, 'Imagem muito grande (máx. ~3 MB).');
    run('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', `brand_${slot}`, v);
  }
  audit(req, v ? 'logotipo_cadastrado' : 'logotipo_removido', 'brand', null, slot);
  res.json(brandMap());
});
app.get('/api/settings', auth, (req, res) => res.json(settingsObj()));
app.put('/api/settings', auth, adminOnly, (req, res) => {
  const allowed = ['clinic_name', 'tagline', 'cover_quote', 'accent', 'phone', 'email', 'address', 'document', 'font_theme', 'city', 'doc_header', 'doc_footer'];
  tx(() => {
    for (const k of allowed) {
      if (!(k in (req.body || {}))) continue;
      const v = str(req.body[k], 300);
      if (v) run('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', k, v);
      else run('DELETE FROM settings WHERE key = ?', k);
    }
  });
  audit(req, 'configuracoes_alteradas');
  res.json(settingsObj());
});

/* ---------- Equipe e permissões ---------- */
app.get('/api/professionals', auth, (req, res) => {
  res.json(all('SELECT id, name, title, color FROM users WHERE active = 1 ORDER BY name'));
});
app.get('/api/users', auth, adminOnly, (req, res) => {
  res.json(all('SELECT * FROM users ORDER BY role, name').map(publicUser));
});
app.post('/api/users', auth, adminOnly, (req, res) => {
  const b = req.body || {};
  if (!str(b.name) || !str(b.email)) fail(400, 'Informe nome e e-mail.');
  const weak = S.validatePasswordStrength(b.password); if (weak) fail(400, weak);
  if (get('SELECT id FROM users WHERE email = ?', str(b.email).toLowerCase())) fail(409, 'Já existe um usuário com este e-mail.');
  const role = b.role === 'admin' ? 'admin' : 'colaborador';
  const r = run(`INSERT INTO users (name, email, password_hash, role, title, register_number, color, permissions, must_change_password)
    VALUES (?,?,?,?,?,?,?,?,1)`, str(b.name, 120), str(b.email, 160).toLowerCase(), S.hashPassword(b.password), role,
  str(b.title, 120), str(b.register_number, 40), str(b.color, 20) || '#5fb3a1', JSON.stringify(P.sanitizePermissions(b.permissions)));
  run('UPDATE users SET split_percent = ?, cpf = ? WHERE id = ?', Math.max(0, Math.min(100, int(b.split_percent) || 0)), str(b.cpf, 20), r.lastInsertRowid);
  audit(req, 'usuario_criado', 'user', Number(r.lastInsertRowid), str(b.email));
  res.json(publicUser(get('SELECT * FROM users WHERE id = ?', r.lastInsertRowid)));
});
app.put('/api/users/:id', auth, adminOnly, (req, res) => {
  const u = get('SELECT * FROM users WHERE id = ?', int(req.params.id)) || fail(404, 'Usuário não encontrado.');
  const b = req.body || {};
  const role = b.role === 'admin' ? 'admin' : b.role === 'colaborador' ? 'colaborador' : u.role;
  const active = b.active === undefined ? u.active : (b.active ? 1 : 0);
  if (u.id === req.user.id && (role !== 'admin' || !active)) fail(400, 'Você não pode remover o seu próprio acesso de administração.');
  if (b.email && str(b.email).toLowerCase() !== u.email &&
      get('SELECT id FROM users WHERE email = ? AND id <> ?', str(b.email).toLowerCase(), u.id)) fail(409, 'E-mail já em uso.');
  run(`UPDATE users SET name=?, email=?, role=?, title=?, register_number=?, color=?, permissions=?, active=? WHERE id=?`,
    str(b.name, 120) || u.name, (str(b.email, 160) || u.email).toLowerCase(), role, str(b.title, 120), str(b.register_number, 40),
    str(b.color, 20) || u.color, b.permissions ? JSON.stringify(P.sanitizePermissions(b.permissions)) : u.permissions, active, u.id);
  if ('split_percent' in b || 'cpf' in b) run('UPDATE users SET split_percent = ?, cpf = ? WHERE id = ?', Math.max(0, Math.min(100, int(b.split_percent) || 0)), str(b.cpf, 20), u.id);
  if (!active) run('DELETE FROM sessions WHERE user_id = ?', u.id);
  audit(req, 'permissoes_alteradas', 'user', u.id, JSON.stringify(b.permissions || {}));
  res.json(publicUser(get('SELECT * FROM users WHERE id = ?', u.id)));
});
app.post('/api/users/:id/password', auth, adminOnly, (req, res) => {
  const u = get('SELECT * FROM users WHERE id = ?', int(req.params.id)) || fail(404, 'Usuário não encontrado.');
  const weak = S.validatePasswordStrength(req.body?.password); if (weak) fail(400, weak);
  run('UPDATE users SET password_hash = ?, must_change_password = ? WHERE id = ?', S.hashPassword(req.body.password), u.id === req.user.id ? 0 : 1, u.id);
  run('DELETE FROM sessions WHERE user_id = ?', u.id);
  audit(req, 'senha_redefinida', 'user', u.id);
  res.json({ ok: true });
});
app.delete('/api/users/:id/sessions', auth, adminOnly, (req, res) => {
  run('DELETE FROM sessions WHERE user_id = ?', int(req.params.id));
  audit(req, 'sessoes_encerradas', 'user', int(req.params.id));
  res.json({ ok: true });
});

/* ---------- Pacientes ---------- */
const PATIENT_FIELDS = {
  base: ['name', 'social_name', 'gender', 'status', 'modality', 'professional_id', 'tags'],
  'pacientes.documentos': ['birth_date', 'cpf', 'rg'],
  'pacientes.contato': ['phone', 'email', 'address', 'guardian_name', 'guardian_phone', 'emergency_contact'],
  'pacientes.clinico': ['chief_complaint', 'diagnosis', 'medications', 'history'],
  financeiro: ['session_fee_cents', 'insurance', 'insurance_number', 'billing_mode', 'billing_amount_cents', 'billing_due_day'],
};
const CLINICAL = PATIENT_FIELDS['pacientes.clinico'];

function patientScope(req, alias = 'p') {
  return P.seesAll(req.user) ? { sql: '1=1', args: [] } : { sql: `${alias}.professional_id = ?`, args: [req.user.id] };
}
function shapePatient(req, p) {
  const out = { id: p.id, created_at: p.created_at, updated_at: p.updated_at, professional_name: p.professional_name, professional_color: p.professional_color };
  for (const f of PATIENT_FIELDS.base) out[f] = p[f];
  for (const key of ['pacientes.documentos', 'pacientes.contato', 'pacientes.clinico', 'financeiro']) {
    if (!P.can(req.user, key, 'view')) continue;
    for (const f of PATIENT_FIELDS[key]) out[f] = CLINICAL.includes(f) ? safeDecrypt(p[f]) : p[f];
  }
  return out;
}
function safeDecrypt(v) { try { return S.decrypt(v); } catch { return '[não foi possível descriptografar]'; } }
function loadPatient(req, id) {
  const sc = patientScope(req);
  return get(`SELECT p.*, u.name AS professional_name, u.color AS professional_color FROM patients p
    LEFT JOIN users u ON u.id = p.professional_id WHERE p.id = ? AND ${sc.sql}`, int(id), ...sc.args)
    || fail(404, 'Paciente não encontrado ou fora do seu acesso.');
}
function writablePatientFields(req) {
  const fields = [...PATIENT_FIELDS.base];
  for (const key of ['pacientes.documentos', 'pacientes.contato', 'pacientes.clinico', 'financeiro']) {
    if (P.can(req.user, key, 'edit')) fields.push(...PATIENT_FIELDS[key]);
  }
  if (!P.seesAll(req.user)) fields.splice(fields.indexOf('professional_id'), 1);
  return fields;
}
function patientValue(f, v) {
  if (f === 'professional_id') return int(v);
  if (f === 'session_fee_cents' || f === 'billing_amount_cents') return cents(v);
  if (f === 'billing_due_day') { const d = int(v); return d >= 1 && d <= 28 ? d : null; }
  if (f === 'billing_mode') return ['sessao', 'mensal', 'pacote', 'isento'].includes(v) ? v : 'sessao';
  if (CLINICAL.includes(f)) return S.encrypt(str(v, 20000));
  return str(v, f === 'address' ? 400 : 200);
}

app.get('/api/patients', auth, need('pacientes'), (req, res) => {
  const sc = patientScope(req);
  const where = [sc.sql]; const args = [...sc.args];
  if (req.query.q) { where.push('(p.name LIKE ? OR p.social_name LIKE ?)'); args.push(`%${req.query.q}%`, `%${req.query.q}%`); }
  if (req.query.status) { where.push('p.status = ?'); args.push(String(req.query.status)); }
  const rows = all(`SELECT p.*, u.name AS professional_name, u.color AS professional_color,
      (SELECT MAX(start) FROM appointments a WHERE a.patient_id = p.id AND a.status = 'realizado') AS last_session,
      (SELECT MIN(start) FROM appointments a WHERE a.patient_id = p.id AND a.start >= strftime('%Y-%m-%dT%H:%M','now','localtime') AND a.status IN ('agendado','confirmado')) AS next_session
    FROM patients p LEFT JOIN users u ON u.id = p.professional_id WHERE ${where.join(' AND ')} ORDER BY p.name COLLATE NOCASE`, ...args);
  res.json(rows.map((p) => {
    const o = shapePatient(req, p);
    for (const f of CLINICAL) delete o[f];
    o.last_session = p.last_session; o.next_session = p.next_session;
    return o;
  }));
});
app.get('/api/patients/:id', auth, need('pacientes'), (req, res) => {
  const p = loadPatient(req, req.params.id);
  if (P.can(req.user, 'pacientes.clinico')) audit(req, 'ficha_clinica_visualizada', 'patient', p.id);
  res.json(shapePatient(req, p));
});
app.post('/api/patients', auth, need('pacientes', 'edit'), (req, res) => {
  const b = req.body || {};
  if (!str(b.name)) fail(400, 'Informe o nome do paciente.');
  const fields = writablePatientFields(req);
  if (!P.seesAll(req.user)) { fields.push('professional_id'); b.professional_id = req.user.id; }
  const cols = fields.filter((f) => f in b);
  const r = run(`INSERT INTO patients (${cols.join(',')}) VALUES (${cols.map(() => '?').join(',')})`, ...cols.map((f) => patientValue(f, b[f])));
  audit(req, 'paciente_criado', 'patient', Number(r.lastInsertRowid));
  res.json(shapePatient(req, loadPatient(req, r.lastInsertRowid)));
});
app.put('/api/patients/:id', auth, need('pacientes', 'edit'), (req, res) => {
  const p = loadPatient(req, req.params.id);
  const b = req.body || {};
  const cols = writablePatientFields(req).filter((f) => f in b);
  if (cols.includes('name') && !str(b.name)) fail(400, 'Informe o nome do paciente.');
  if (cols.length) {
    run(`UPDATE patients SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now','localtime') WHERE id = ?`,
      ...cols.map((f) => patientValue(f, b[f])), p.id);
  }
  audit(req, 'paciente_alterado', 'patient', p.id, cols.join(','));
  res.json(shapePatient(req, loadPatient(req, p.id)));
});
app.delete('/api/patients/:id', auth, adminOnly, (req, res) => {
  const p = loadPatient(req, req.params.id);
  run('DELETE FROM patients WHERE id = ?', p.id);
  audit(req, 'paciente_excluido', 'patient', p.id, p.name);
  res.json({ ok: true });
});

/* ---------- Agenda ---------- */
function apptScope(req) {
  return P.seesAll(req.user) ? { sql: '1=1', args: [] } : { sql: '(a.professional_id = ? OR p.professional_id = ?)', args: [req.user.id, req.user.id] };
}
const APPT_SELECT = `SELECT a.*, p.name AS patient_name, p.social_name AS patient_social_name, p.session_fee_cents AS patient_fee_cents,
  u.name AS professional_name, u.color AS professional_color, r.name AS room_name, g.name AS group_name,
  (SELECT t.status FROM transactions t WHERE t.appointment_id = a.id ORDER BY t.id DESC LIMIT 1) AS payment_status
  FROM appointments a LEFT JOIN patients p ON p.id = a.patient_id LEFT JOIN users u ON u.id = a.professional_id
  LEFT JOIN rooms r ON r.id = a.room_id LEFT JOIN groups g ON g.id = a.group_id`;
const APPT_STATUS = ['agendado', 'confirmado', 'realizado', 'faltou', 'cancelado', 'remarcado'];

app.get('/api/appointments', auth, need('agenda'), (req, res) => {
  const sc = apptScope(req);
  const where = [sc.sql]; const args = [...sc.args];
  if (req.query.from) { where.push('a.start >= ?'); args.push(String(req.query.from)); }
  if (req.query.to) { where.push('a.start < ?'); args.push(String(req.query.to)); }
  if (req.query.patient_id) { where.push('a.patient_id = ?'); args.push(int(req.query.patient_id)); }
  if (req.query.professional_id) { where.push('a.professional_id = ?'); args.push(int(req.query.professional_id)); }
  if (req.query.status) { where.push('a.status = ?'); args.push(String(req.query.status)); }
  if (req.query.group_id) { where.push('a.group_id = ?'); args.push(int(req.query.group_id)); }
  res.json(all(`${APPT_SELECT} WHERE ${where.join(' AND ')} ORDER BY a.start`, ...args));
});
function apptData(req, b) {
  if (!b.start || !b.end) fail(400, 'Informe início e término.');
  if (b.end <= b.start) fail(400, 'O término deve ser depois do início.');
  if (b.patient_id) loadPatient(req, b.patient_id);
  const prof = P.seesAll(req.user) ? int(b.professional_id) || req.user.id : req.user.id;
  return [int(b.patient_id), prof, str(b.title, 160), str(b.start, 16), str(b.end, 16), str(b.type, 40) || 'sessao',
    str(b.modality, 20) || 'presencial', APPT_STATUS.includes(b.status) ? b.status : 'agendado', str(b.notes, 1000),
    int(b.room_id), int(b.service_id), int(b.group_id)];
}
/* sala ocupada por sublocação ou por outro atendimento no mesmo horário */
function roomBusy(roomId, start, end, ignoreId = 0) {
  if (!roomId) return null;
  const b = get(`SELECT t.name, r.name AS room FROM room_bookings b JOIN room_tenants t ON t.id = b.tenant_id JOIN rooms r ON r.id = b.room_id
    WHERE b.room_id = ? AND b.status = 'reservado' AND b.start < ? AND b.end > ? LIMIT 1`, roomId, end, start);
  if (b) return `${b.room} está sublocada para ${b.name} neste horário.`;
  const a = get(`SELECT r.name AS room FROM appointments a JOIN rooms r ON r.id = a.room_id WHERE a.room_id = ? AND a.id <> ?
    AND a.status NOT IN ('cancelado','remarcado') AND a.start < ? AND a.end > ? LIMIT 1`, roomId, ignoreId, end, start);
  return a ? `${a.room} já está ocupada por outro atendimento neste horário.` : null;
}
function conflict(prof, start, end, ignoreId = 0) {
  return get(`SELECT id FROM appointments WHERE professional_id = ? AND id <> ? AND status NOT IN ('cancelado','remarcado')
    AND start < ? AND end > ?`, prof, ignoreId, end, start);
}
app.post('/api/appointments', auth, need('agenda', 'edit'), (req, res) => {
  const d = apptData(req, req.body || {});
  if (conflict(d[1], d[3], d[4]) && !req.body.force) fail(409, 'Já existe um atendimento neste horário para este profissional.');
  const rb = roomBusy(d[9], d[3], d[4]); if (rb && !req.body.force) fail(409, rb);
  const r = run(`INSERT INTO appointments (patient_id, professional_id, title, start, end, type, modality, status, notes, room_id, service_id, group_id, created_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, ...d, req.user.id);
  const repeat = Math.min(int(req.body.repeat_weeks) || 0, 52);
  for (let i = 1; i <= repeat; i++) {
    const shift = (s) => { const t = new Date(s); t.setDate(t.getDate() + 7 * i); return localIso(t); };
    run(`INSERT INTO appointments (patient_id, professional_id, title, start, end, type, modality, status, notes, room_id, service_id, group_id, created_by)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, d[0], d[1], d[2], shift(d[3]), shift(d[4]), d[5], d[6], 'agendado', d[8], d[9], d[10], d[11], req.user.id);
  }
  audit(req, 'agendamento_criado', 'appointment', Number(r.lastInsertRowid), repeat ? `+${repeat} semanas` : null);
  res.json(get(`${APPT_SELECT} WHERE a.id = ?`, r.lastInsertRowid));
});
function localIso(d) {
  const z = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}`;
}
function loadAppt(req, id) {
  const sc = apptScope(req);
  return get(`${APPT_SELECT} WHERE a.id = ? AND ${sc.sql}`, int(id), ...sc.args) || fail(404, 'Agendamento não encontrado.');
}
app.put('/api/appointments/:id', auth, need('agenda', 'edit'), (req, res) => {
  const a = loadAppt(req, req.params.id);
  const d = apptData(req, { ...a, ...req.body });
  if (conflict(d[1], d[3], d[4], a.id) && !req.body.force) fail(409, 'Já existe um atendimento neste horário para este profissional.');
  const rb = roomBusy(d[9], d[3], d[4], a.id); if (rb && !req.body.force) fail(409, rb);
  run(`UPDATE appointments SET patient_id=?, professional_id=?, title=?, start=?, end=?, type=?, modality=?, status=?, notes=?, room_id=?, service_id=?, group_id=? WHERE id=?`, ...d, a.id);
  audit(req, 'agendamento_alterado', 'appointment', a.id, d[7]);
  res.json(get(`${APPT_SELECT} WHERE a.id = ?`, a.id));
});
app.delete('/api/appointments/:id', auth, need('agenda', 'edit'), (req, res) => {
  const a = loadAppt(req, req.params.id);
  run('DELETE FROM appointments WHERE id = ?', a.id);
  audit(req, 'agendamento_excluido', 'appointment', a.id);
  res.json({ ok: true });
});

/* ---------- Relatórios (sigiloso, criptografado, auditado) ---------- */
const REPORT_TYPES = ['evolucao', 'anamnese', 'relatorio', 'laudo', 'parecer', 'declaracao', 'avaliacao', 'devolutiva', 'registro'];
function reportVisibility(req) {
  const sc = patientScope(req);
  if (req.user.role === 'admin') return { sql: '1=1', args: [] };
  return { sql: `(r.private = 0 OR r.author_id = ?) AND (${sc.sql} OR r.author_id = ?)`, args: [req.user.id, ...sc.args, req.user.id] };
}
app.get('/api/reports', auth, need('relatorios'), (req, res) => {
  const v = reportVisibility(req);
  const where = [v.sql]; const args = [...v.args];
  if (req.query.patient_id) { where.push('r.patient_id = ?'); args.push(int(req.query.patient_id)); }
  if (req.query.type) { where.push('r.type = ?'); args.push(String(req.query.type)); }
  res.json(all(`SELECT r.id, r.patient_id, r.author_id, r.type, r.title, r.private, r.session_date, r.created_at, r.updated_at,
      p.name AS patient_name, u.name AS author_name, u.color AS author_color,
      (SELECT COUNT(*) FROM report_audios ra WHERE ra.report_id = r.id) AS audio_count
    FROM reports r JOIN patients p ON p.id = r.patient_id LEFT JOIN users u ON u.id = r.author_id
    WHERE ${where.join(' AND ')} ORDER BY COALESCE(r.session_date, r.created_at) DESC, r.id DESC LIMIT 500`, ...args));
});
function loadReport(req, id) {
  const v = reportVisibility(req);
  return get(`SELECT r.*, p.name AS patient_name, u.name AS author_name, u.title AS author_title, u.register_number AS author_register
    FROM reports r JOIN patients p ON p.id = r.patient_id LEFT JOIN users u ON u.id = r.author_id
    WHERE r.id = ? AND ${v.sql}`, int(id), ...v.args) || fail(404, 'Relatório não encontrado ou sem permissão.');
}
app.get('/api/reports/:id', auth, need('relatorios'), (req, res) => {
  const r = loadReport(req, req.params.id);
  audit(req, 'relatorio_visualizado', 'report', r.id, r.patient_name);
  const { content_enc, ...rest } = r;
  res.json({ ...rest, content: safeDecrypt(content_enc) });
});
app.post('/api/reports', auth, need('relatorios', 'edit'), (req, res) => {
  const b = req.body || {};
  loadPatient(req, b.patient_id);
  if (!str(b.title)) fail(400, 'Informe um título.');
  const r = run(`INSERT INTO reports (patient_id, author_id, type, title, content_enc, private, session_date) VALUES (?,?,?,?,?,?,?)`,
    int(b.patient_id), req.user.id, REPORT_TYPES.includes(b.type) ? b.type : 'evolucao', str(b.title, 200),
    S.encrypt(String(b.content || '').slice(0, 200000)) || S.encrypt(' '), b.private ? 1 : 0, str(b.session_date, 10));
  audit(req, 'relatorio_criado', 'report', Number(r.lastInsertRowid));
  res.json({ id: Number(r.lastInsertRowid) });
});
app.put('/api/reports/:id', auth, need('relatorios', 'edit'), (req, res) => {
  const r = loadReport(req, req.params.id);
  if (req.user.role !== 'admin' && r.author_id !== req.user.id) fail(403, 'Apenas o(a) autor(a) pode editar este relatório.');
  const b = req.body || {};
  run(`UPDATE reports SET type=?, title=?, content_enc=?, private=?, session_date=?, updated_at=datetime('now','localtime') WHERE id=?`,
    REPORT_TYPES.includes(b.type) ? b.type : r.type, str(b.title, 200) || r.title,
    'content' in b ? (S.encrypt(String(b.content || '').slice(0, 200000)) || S.encrypt(' ')) : r.content_enc,
    'private' in b ? (b.private ? 1 : 0) : r.private, 'session_date' in b ? str(b.session_date, 10) : r.session_date, r.id);
  audit(req, 'relatorio_alterado', 'report', r.id);
  res.json({ ok: true });
});
app.delete('/api/reports/:id', auth, need('relatorios', 'edit'), (req, res) => {
  const r = loadReport(req, req.params.id);
  if (req.user.role !== 'admin' && r.author_id !== req.user.id) fail(403, 'Apenas o(a) autor(a) pode excluir este relatório.');
  run('DELETE FROM report_audios WHERE report_id = ?', r.id);
  run('DELETE FROM reports WHERE id = ?', r.id);
  audit(req, 'relatorio_excluido', 'report', r.id, r.title);
  res.json({ ok: true });
});

/* ---------- Financeiro ---------- */
const TX_SELECT = `SELECT t.*, p.name AS patient_name, p.cpf AS patient_cpf, pu.name AS professional_name FROM transactions t LEFT JOIN patients p ON p.id = t.patient_id LEFT JOIN users pu ON pu.id = COALESCE(t.professional_id, p.professional_id)`;
app.get('/api/transactions', auth, need('financeiro'), (req, res) => {
  const where = ['1=1']; const args = [];
  if (req.query.from) { where.push('t.due_date >= ?'); args.push(String(req.query.from)); }
  if (req.query.to) { where.push('t.due_date <= ?'); args.push(String(req.query.to)); }
  if (req.query.patient_id) { where.push('t.patient_id = ?'); args.push(int(req.query.patient_id)); }
  if (req.query.kind) { where.push('t.kind = ?'); args.push(String(req.query.kind)); }
  if (req.query.status) { where.push('t.status = ?'); args.push(String(req.query.status)); }
  if (req.query.billing) where.push('(t.billing_ref IS NOT NULL OR t.appointment_id IS NOT NULL)');
  if (!P.seesAll(req.user)) { where.push('(p.professional_id = ? OR t.created_by = ?)'); args.push(req.user.id, req.user.id); }
  res.json(all(`${TX_SELECT} WHERE ${where.join(' AND ')} ORDER BY t.due_date DESC, t.id DESC`, ...args));
});
function txData(b) {
  if (!str(b.description)) fail(400, 'Informe a descrição.');
  if (!b.due_date) fail(400, 'Informe a data.');
  const status = ['pendente', 'pago', 'cancelado'].includes(b.status) ? b.status : 'pendente';
  return [b.kind === 'despesa' ? 'despesa' : 'receita', str(b.description, 200), str(b.category, 80), cents(b.amount),
    str(b.due_date, 10), status === 'pago' ? (str(b.paid_at, 10) || str(b.due_date, 10)) : null, status, str(b.method, 40), int(b.patient_id),
    str(b.payer, 80) || 'particular', int(b.professional_id), int(b.appointment_id)];
}
app.post('/api/transactions', auth, need('financeiro', 'edit'), (req, res) => {
  const r = run(`INSERT INTO transactions (kind, description, category, amount_cents, due_date, paid_at, status, method, patient_id, payer, professional_id, appointment_id, created_by)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, ...txData(req.body || {}), req.user.id);
  audit(req, 'lancamento_criado', 'transaction', Number(r.lastInsertRowid));
  res.json(get(`${TX_SELECT} WHERE t.id = ?`, r.lastInsertRowid));
});
app.put('/api/transactions/:id', auth, need('financeiro', 'edit'), (req, res) => {
  const t = get('SELECT * FROM transactions WHERE id = ?', int(req.params.id)) || fail(404, 'Lançamento não encontrado.');
  const merged = { ...t, amount: t.amount_cents / 100, ...req.body };
  run(`UPDATE transactions SET kind=?, description=?, category=?, amount_cents=?, due_date=?, paid_at=?, status=?, method=?, patient_id=?, payer=?, professional_id=?, appointment_id=? WHERE id=?`,
    ...txData(merged), t.id);
  audit(req, 'lancamento_alterado', 'transaction', t.id);
  res.json(get(`${TX_SELECT} WHERE t.id = ?`, t.id));
});
app.delete('/api/transactions/:id', auth, need('financeiro', 'edit'), (req, res) => {
  run('DELETE FROM transactions WHERE id = ?', int(req.params.id));
  audit(req, 'lancamento_excluido', 'transaction', int(req.params.id));
  res.json({ ok: true });
});
app.get('/api/finance/summary', auth, need('financeiro'), (req, res) => {
  const month = /^\d{4}-\d{2}$/.test(req.query.month || '') ? req.query.month : new Date().toISOString().slice(0, 7);
  const q = (kind, status) => get(`SELECT COALESCE(SUM(amount_cents),0) AS v FROM transactions WHERE kind = ? AND status = ? AND substr(due_date,1,7) = ?`, kind, status, month).v;
  const series = all(`SELECT substr(due_date,1,7) AS month,
      SUM(CASE WHEN kind='receita' AND status='pago' THEN amount_cents ELSE 0 END) AS receitas,
      SUM(CASE WHEN kind='despesa' AND status='pago' THEN amount_cents ELSE 0 END) AS despesas
    FROM transactions WHERE due_date >= date(? || '-01', '-5 months') AND substr(due_date,1,7) <= ? GROUP BY 1 ORDER BY 1`, month, month);
  res.json({
    month,
    received: q('receita', 'pago'), receivable: q('receita', 'pendente'),
    paid: q('despesa', 'pago'), payable: q('despesa', 'pendente'),
    overdue: get(`SELECT COALESCE(SUM(amount_cents),0) AS v, COUNT(*) AS n FROM transactions WHERE kind='receita' AND status='pendente' AND due_date < date('now','localtime')`),
    series,
  });
});

/* ---------- Painel ---------- */
app.get('/api/dashboard', auth, (req, res) => {
  const out = { greeting_name: req.user.name.split(' ')[0] };
  const today = localIso(new Date()).slice(0, 10);
  if (P.can(req.user, 'agenda')) {
    const sc = apptScope(req);
    out.today = all(`${APPT_SELECT} WHERE substr(a.start,1,10) = ? AND ${sc.sql} ORDER BY a.start`, today, ...sc.args);
    const wk = new Date(); wk.setDate(wk.getDate() + 7);
    out.week_count = get(`SELECT COUNT(*) AS n FROM appointments a LEFT JOIN patients p ON p.id = a.patient_id
      WHERE a.start >= ? AND a.start < ? AND a.status NOT IN ('cancelado','remarcado') AND ${sc.sql}`, today, localIso(wk).slice(0, 10), ...sc.args).n;
    const m = today.slice(0, 7);
    const st = get(`SELECT SUM(a.status='realizado') AS done, SUM(a.status='faltou') AS missed FROM appointments a
      LEFT JOIN patients p ON p.id = a.patient_id WHERE substr(a.start,1,7) = ? AND ${sc.sql}`, m, ...sc.args);
    out.month_done = st.done || 0; out.month_missed = st.missed || 0;
  }
  if (P.can(req.user, 'pacientes')) {
    const sc = patientScope(req);
    out.patients_active = get(`SELECT COUNT(*) AS n FROM patients p WHERE p.status = 'ativo' AND ${sc.sql}`, ...sc.args).n;
    out.patients_waiting = get(`SELECT COUNT(*) AS n FROM patients p WHERE p.status = 'espera' AND ${sc.sql}`, ...sc.args).n;
    if (P.can(req.user, 'pacientes.documentos')) {
      out.birthdays = all(`SELECT id, name, social_name, birth_date FROM patients p WHERE birth_date IS NOT NULL AND p.status <> 'inativo' AND ${sc.sql}
        AND strftime('%m', birth_date) = strftime('%m','now','localtime') ORDER BY strftime('%d', birth_date)`, ...sc.args);
    }
  }
  if (P.can(req.user, 'financeiro')) {
    const m = today.slice(0, 7);
    out.month_revenue = get(`SELECT COALESCE(SUM(amount_cents),0) AS v FROM transactions WHERE kind='receita' AND status='pago' AND substr(due_date,1,7)=?`, m).v;
    out.receivable = get(`SELECT COALESCE(SUM(amount_cents),0) AS v FROM transactions WHERE kind='receita' AND status='pendente'`).v;
  }
  if (P.can(req.user, 'relatorios')) {
    const v = reportVisibility(req);
    out.recent_reports = all(`SELECT r.id, r.title, r.type, r.session_date, r.created_at, p.name AS patient_name FROM reports r
      JOIN patients p ON p.id = r.patient_id WHERE ${v.sql} ORDER BY r.id DESC LIMIT 5`, ...v.args);
  }
  res.json(out);
});

/* ---------- Auditoria ---------- */
app.get('/api/audit', auth, adminOnly, (req, res) => {
  const where = ['1=1']; const args = [];
  if (req.query.user_id) { where.push('a.user_id = ?'); args.push(int(req.query.user_id)); }
  if (req.query.sensitive) where.push("a.action IN ('relatorio_visualizado','ficha_clinica_visualizada','relatorio_criado','relatorio_alterado','relatorio_excluido','login_falhou')");
  res.json(all(`SELECT a.*, u.name AS user_name FROM audit a LEFT JOIN users u ON u.id = a.user_id
    WHERE ${where.join(' AND ')} ORDER BY a.id DESC LIMIT 400`, ...args));
});

/* ---------- Módulos adicionais ---------- */
require('./extra')(app, { all, get, run, tx, S, P, audit, fail, str, int, cents, auth, need, adminOnly, ip,
  loadPatient, patientScope, shapePatient, apptScope, APPT_SELECT, TX_SELECT, localIso, settingsObj, safeDecrypt, conflict });

require('./backup')(app, { db, all, get, run, S, audit, fail, str, int, auth, adminOnly, DATA_DIR, BRAND_DIR });

const { compileData } = require('./prontuario')(app, { express, all, get, run, S, P, audit, fail, str, int, auth, need, loadPatient, loadReport, patientScope, reportVisibility, safeDecrypt, settingsObj });
require('./ia')(app, { get, run, S, audit, fail, str, auth, need, adminOnly, loadPatient, compileData });
require('./documentos')(app, { all, get, run, S, P, audit, fail, str, int, auth, loadPatient, patientScope, safeDecrypt });
require('./anamnese')(app, { all, get, run, S, P, audit, fail, str, int, auth, need, loadPatient, patientScope, safeDecrypt });

require('./sublet')(app, { all, get, run, tx, P, audit, fail, str, int, cents, auth, need, adminOnly, localIso });

const { notify } = require('./messages')(app, { all, get, run, tx, S, P, audit, fail, str, int, auth, need, adminOnly, ip,
  loadPatient, apptScope, APPT_SELECT, localIso, settingsObj });

require('./contratos')(app, { express, all, get, run, S, P, audit, fail, str, int, auth, need, adminOnly, ip, loadPatient, patientScope, notify, settingsObj });

/* ---------- Erros ---------- */
app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));
app.use((err, req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...(err.extra || {}) });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido.' });
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Arquivo grande demais.' });
  if (!err.type && Number.isInteger(err.status) && err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Erro interno. Tente novamente.' });
});

if (require.main === module) {
  app.listen(PORT, () => console.log(`\n✦ Sistema clínico em execução: http://localhost:${PORT}\n`));
}
module.exports = app;

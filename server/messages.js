'use strict';
/**
 * Mensagens aos pacientes: confirmação de consulta (link de resposta), aniversários,
 * envio por WhatsApp (link pronto) e e-mail (SMTP, inclusive automático), notificações internas
 * e registro de todas as mensagens (logs de notificações).
 */
const crypto = require('node:crypto');
let nodemailer = null;
try { nodemailer = require('nodemailer'); } catch { /* e-mail automático indisponível */ }

module.exports = function messages(app, c) {
  const { all, get, run, tx, S, P, audit, fail, str, int, auth, need, adminOnly, ip, loadPatient, apptScope, APPT_SELECT, localIso, settingsObj } = c;

  const setting = (k, d = '') => { const r = get('SELECT value FROM settings WHERE key = ?', k); return r ? r.value : d; };
  const setSetting = (k, v) => (v === null || v === undefined || v === ''
    ? run('DELETE FROM settings WHERE key = ?', k) : run('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', k, String(v)));
  const pad = (n) => String(n).padStart(2, '0');
  const WD = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const MO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const firstName = (p) => String((p && (p.social_name || p.name)) || '').trim().split(/\s+/)[0];

  /* ---------- Modelos ---------- */
  const DEFAULTS = {
    msg_confirm: 'Olá, {nome}! 🌿\n\nPassando para lembrar do seu atendimento {quando}, {data}, às {hora} ({modalidade}), com {profissional}.\n\nPor gentileza, confirme sua presença pelo link:\n{link}\n\nCaso precise remarcar, é só responder pelo mesmo link.\n{clinica}',
    msg_birthday: 'Feliz aniversário, {nome}! 🎉🌿\n\nQue este novo ciclo seja leve, cheio de saúde, afeto e boas descobertas. É uma alegria fazer parte da sua caminhada.\n\nCom carinho,\n{assinatura}',
    msg_confirm_subject: 'Confirme seu atendimento — {data} às {hora}',
    msg_birthday_subject: 'Feliz aniversário, {nome}! 🎉',
  };
  const tpl = (k) => setting(k, DEFAULTS[k]);
  const fill = (t, vars) => t.replace(/\{(\w+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));

  /* ---------- Endereço público (para os links) ---------- */
  function baseUrl(req) {
    const fixed = setting('public_url');
    if (fixed) return fixed.replace(/\/+$/, '');
    if (req) {
      const origin = `${req.protocol}://${req.get('host')}`;
      if (setting('public_url_auto') !== origin) setSetting('public_url_auto', origin);
      return origin;
    }
    return (setting('public_url_auto') || `http://localhost:${process.env.PORT || 3000}`).replace(/\/+$/, '');
  }

  /* ---------- Telefone → WhatsApp ---------- */
  function waNumber(phone) {
    let d = String(phone || '').replace(/\D/g, '');
    if (!d) return null;
    d = d.replace(/^0+/, '');
    if (d.length === 10 || d.length === 11) d = `55${d}`;
    return d.length >= 12 ? d : null;
  }
  const waUrl = (phone, text) => { const n = waNumber(phone); return n ? `https://wa.me/${n}?text=${encodeURIComponent(text)}` : null; };

  /* ---------- E-mail (SMTP) ---------- */
  function smtpConfig() {
    const host = setting('smtp_host'); const user = setting('smtp_user');
    if (!host || !nodemailer) return null;
    let pass = '';
    try { pass = setting('smtp_pass_enc') ? S.decrypt(setting('smtp_pass_enc')) : ''; } catch { pass = ''; }
    const port = Number(setting('smtp_port', '587')) || 587;
    return { host, port, secure: setting('smtp_secure', port === 465 ? '1' : '0') === '1', auth: user ? { user, pass } : undefined, from: setting('smtp_from') || user };
  }
  let transporter = null; let transporterKey = '';
  async function sendEmail(to, subject, text, html) {
    const cfg = smtpConfig(); if (!cfg) fail(400, 'Configure o servidor de e-mail em Mensagens › Modelos e envio.');
    const key = JSON.stringify([cfg.host, cfg.port, cfg.secure, cfg.auth && cfg.auth.user, cfg.auth && cfg.auth.pass]);
    if (!transporter || key !== transporterKey) { transporter = nodemailer.createTransport({ host: cfg.host, port: cfg.port, secure: cfg.secure, auth: cfg.auth }); transporterKey = key; }
    const s = settingsObj();
    await transporter.sendMail({ from: `"${s.clinic_name.replace(/"/g, '')}" <${cfg.from}>`, to, subject, text, html });
  }
  const escH = (v) => String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
  function emailHtml(base, text, button) {
    const s = settingsObj();
    const logo = s.brand && (s.brand.horizontal || s.brand.vertical) ? `${base}${s.brand.horizontal || s.brand.vertical}` : '';
    const body = escH(text).replace(/(https?:\/\/\S+)/g, '').replace(/\n/g, '<br>');
    return `<!doctype html><html><body style="margin:0;background:#f3f2ea;font-family:Montserrat,Arial,sans-serif;color:#2b3126">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f3f2ea;padding:28px 12px"><tr><td align="center">
<table width="560" cellpadding="0" cellspacing="0" style="max-width:560px;width:100%;background:#fbfbf6;border-radius:18px;overflow:hidden;border:1px solid #e3e1d3">
<tr><td style="background:#5d7052;padding:26px;text-align:center">${logo ? `<img src="${escH(logo)}" alt="${escH(s.clinic_name)}" style="max-width:260px;height:auto">` : `<div style="color:#fbfbe6;font-size:24px">${escH(s.clinic_name)}</div>`}</td></tr>
<tr><td style="height:3px;background:linear-gradient(90deg,#5d7052,#bfa274,#5d7052)"></td></tr>
<tr><td style="padding:30px 34px;font-size:15px;line-height:1.7">${body}
${button ? `<div style="text-align:center;margin:28px 0 8px"><a href="${escH(button.url)}" style="display:inline-block;background:#5d7052;color:#fff;text-decoration:none;padding:14px 30px;border-radius:12px;font-weight:600;letter-spacing:1px">${escH(button.label)}</a></div>` : ''}
</td></tr>
<tr><td style="padding:16px 34px 24px;font-size:12px;color:#8f917f;text-align:center;border-top:1px solid #e3e1d3">${escH(s.clinic_name)} · ${escH(s.tagline)}${s.phone ? ` · ${escH(s.phone)}` : ''}</td></tr>
</table></td></tr></table></body></html>`;
  }

  function logMsg(o) {
    run(`INSERT INTO message_log (patient_id, appointment_id, kind, channel, status, recipient, detail, created_by) VALUES (?,?,?,?,?,?,?,?)`,
      o.patient_id || null, o.appointment_id || null, o.kind, o.channel, o.status || 'enviado', o.recipient || null, o.detail ? String(o.detail).slice(0, 500) : null, o.user_id || null);
  }
  function notify(userIds, n) {
    const ids = [...new Set(userIds.filter(Boolean))];
    for (const uid of ids) run('INSERT INTO notifications (user_id, kind, title, body, link) VALUES (?,?,?,?,?)', uid, n.kind, n.title, n.body || null, n.link || null);
  }
  const adminIds = () => all("SELECT id FROM users WHERE role = 'admin' AND active = 1").map((r) => r.id);
  const deskIds = () => all("SELECT id, role, permissions FROM users WHERE active = 1").filter((u) => u.role === 'admin' || P.can(u, 'mensagens', 'edit') && P.seesAll(u)).map((u) => u.id);

  /* =====================================================================
     CONFIRMAÇÃO DE CONSULTA
     ===================================================================== */
  function ensureToken(apptId) {
    const a = get('SELECT confirm_token FROM appointments WHERE id = ?', apptId);
    if (a && a.confirm_token) return a.confirm_token;
    const t = crypto.randomBytes(12).toString('base64url');
    run('UPDATE appointments SET confirm_token = ? WHERE id = ?', t, apptId);
    return t;
  }
  function confirmVars(a, p, base) {
    const d = new Date(a.start); const today = new Date(); today.setHours(0, 0, 0, 0);
    const diff = Math.round((new Date(d.getFullYear(), d.getMonth(), d.getDate()) - today) / 864e5);
    const prof = get('SELECT name, title FROM users WHERE id = ?', a.professional_id) || {};
    const s = settingsObj();
    return {
      nome: firstName(p), nome_completo: p.name, data: `${pad(d.getDate())}/${pad(d.getMonth() + 1)}`, hora: `${pad(d.getHours())}:${pad(d.getMinutes())}`,
      dia_semana: WD[d.getDay()], quando: diff === 0 ? 'hoje' : diff === 1 ? 'amanhã' : `${WD[d.getDay()]}`,
      modalidade: a.modality === 'online' ? 'online' : 'presencial', profissional: prof.name || s.clinic_name,
      link: `${base}/c/${ensureToken(a.id)}`, clinica: s.clinic_name, assinatura: signature(prof.name, s),
    };
  }
  function loadAppt(req, id) {
    const sc = apptScope(req);
    const a = get(`${APPT_SELECT} WHERE a.id = ? AND ${sc.sql}`, int(id), ...sc.args) || fail(404, 'Atendimento não encontrado.');
    if (!a.patient_id) fail(400, 'Atendimento sem paciente.');
    return a;
  }
  const canContact = (req) => P.can(req.user, 'pacientes.contato', 'view');

  app.get('/api/messages/confirmations', auth, need('mensagens'), (req, res) => {
    const d0 = new Date(); d0.setDate(d0.getDate() + 1);
    const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || '') ? req.query.date : localIso(d0).slice(0, 10);
    const sc = apptScope(req);
    const rows = all(`${APPT_SELECT} WHERE substr(a.start,1,10) = ? AND a.patient_id IS NOT NULL AND (a.status NOT IN ('cancelado','remarcado') OR a.confirm_response IS NOT NULL) AND ${sc.sql} ORDER BY a.start`, date, ...sc.args);
    const cc = canContact(req);
    res.json({ date, rows: rows.map((a) => {
      const p = get('SELECT phone, email, guardian_phone FROM patients WHERE id = ?', a.patient_id) || {};
      const last = get(`SELECT channel, created_at FROM message_log WHERE appointment_id = ? AND kind = 'confirmacao' ORDER BY id DESC LIMIT 1`, a.id);
      return { ...a, confirm_token: undefined, phone: cc ? p.phone || p.guardian_phone : null, email: cc ? p.email : null, last_sent: last || null };
    }), email_ready: !!smtpConfig() });
  });

  app.post('/api/messages/confirmations/:id', auth, need('mensagens', 'edit'), async (req, res) => {
    if (!canContact(req)) fail(403, 'Seu perfil não tem acesso aos contatos dos pacientes.');
    const a = loadAppt(req, req.params.id);
    const p = get('SELECT * FROM patients WHERE id = ?', a.patient_id);
    const base = baseUrl(req); const vars = confirmVars(a, p, base);
    const text = fill(tpl('msg_confirm'), vars);
    const channel = req.body?.channel === 'email' ? 'email' : 'whatsapp';
    let out = { text };
    if (channel === 'email') {
      if (!p.email) fail(400, 'Paciente sem e-mail cadastrado.');
      await sendEmail(p.email, fill(tpl('msg_confirm_subject'), vars), text, emailHtml(base, text, { url: vars.link, label: 'CONFIRMAR OU REMARCAR' }));
      out.sent = true;
    } else {
      out.wa_url = waUrl(p.phone || p.guardian_phone, text);
      if (!out.wa_url) fail(400, 'Telefone do paciente ausente ou inválido. Cadastre com DDD.');
    }
    run("UPDATE appointments SET confirm_sent_at = datetime('now','localtime') WHERE id = ?", a.id);
    logMsg({ patient_id: p.id, appointment_id: a.id, kind: 'confirmacao', channel, recipient: channel === 'email' ? p.email : p.phone, user_id: req.user.id, status: channel === 'email' ? 'enviado' : 'aberto no WhatsApp' });
    res.json(out);
  });

  /* registro manual da resposta (ex.: paciente respondeu por mensagem) */
  app.put('/api/messages/confirmations/:id/response', auth, need('agenda', 'edit'), (req, res) => {
    const a = loadAppt(req, req.params.id);
    const r = ['confirmado', 'remarcar', 'cancelar', ''].includes(req.body?.response) ? req.body.response : '';
    applyResponse(a, r, 'Registrado pela equipe', req.user.id);
    res.json(get(`${APPT_SELECT} WHERE a.id = ?`, a.id));
  });

  /* assinatura sem repetir o nome quando a clínica leva o nome da profissional */
  function signature(profName, s) {
    const who = profName || s.clinic_name;
    return [who, s.clinic_name && s.clinic_name !== who ? s.clinic_name : s.tagline].filter(Boolean).join('\n');
  }
  function applyResponse(a, r, note, byUser) {
    tx(() => {
      run("UPDATE appointments SET confirm_response = ?, confirm_responded_at = CASE WHEN ? = '' THEN NULL ELSE datetime('now','localtime') END, confirm_note = ? WHERE id = ?", r || null, r, note || null, a.id);
      if (r === 'confirmado' && ['agendado', 'confirmado'].includes(a.status)) run("UPDATE appointments SET status = 'confirmado' WHERE id = ?", a.id);
      if (r === 'cancelar' && ['agendado', 'confirmado'].includes(a.status)) run("UPDATE appointments SET status = 'cancelado' WHERE id = ?", a.id);
      if (r && !byUser) {
        const d = new Date(a.start); const when = `${pad(d.getDate())}/${pad(d.getMonth() + 1)} às ${pad(d.getHours())}:${pad(d.getMinutes())}`;
        const name = a.patient_social_name || a.patient_name;
        const title = r === 'confirmado' ? `${name} confirmou presença` : r === 'cancelar' ? `${name} cancelou o atendimento` : `${name} pediu para remarcar`;
        notify([a.professional_id, ...deskIds()], { kind: r === 'confirmado' ? 'confirmacao' : 'alerta', title, body: `${when}${note ? ` — “${note}”` : ''}`, link: `#/confirmacoes/${a.start.slice(0, 10)}` });
        logMsg({ patient_id: a.patient_id, appointment_id: a.id, kind: 'resposta', channel: 'link', status: r, detail: note });
      }
    });
  }

  /* ----- página pública de confirmação ----- */
  const pubAppt = (token) => (/^[\w-]{10,40}$/.test(token || '') ? get(`${APPT_SELECT} WHERE a.confirm_token = ?`, token) : null);
  app.get('/api/public/confirm/:token', (req, res) => {
    const a = pubAppt(req.params.token); const s = settingsObj();
    const base = { clinic_name: s.clinic_name, tagline: s.tagline, brand: s.brand, font_theme: s.font_theme, phone: s.phone };
    if (!a) return res.status(404).json({ ...base, error: 'Link inválido ou expirado.' });
    const p = get('SELECT name, social_name FROM patients WHERE id = ?', a.patient_id);
    res.json({ ...base, patient: firstName(p), start: a.start, end: a.end, modality: a.modality, professional: a.professional_name,
      status: a.status, response: a.confirm_response, expired: a.start < localIso(new Date()) });
  });
  const hits = new Map();
  app.post('/api/public/confirm/:token', (req, res) => {
    const k = ip(req); const h = hits.get(k) || { n: 0, t: Date.now() };
    if (Date.now() - h.t > 600e3) { h.n = 0; h.t = Date.now(); }
    if (++h.n > 20) fail(429, 'Muitas tentativas. Tente novamente em alguns minutos.');
    hits.set(k, h);
    const a = pubAppt(req.params.token) || fail(404, 'Link inválido ou expirado.');
    if (a.start < localIso(new Date())) fail(400, 'Este atendimento já passou.');
    if (['cancelado', 'remarcado'].includes(a.status)) fail(400, 'Este atendimento não está mais ativo. Entre em contato com a clínica.');
    const r = { confirmar: 'confirmado', remarcar: 'remarcar', cancelar: 'cancelar' }[req.body?.answer] || fail(400, 'Resposta inválida.');
    applyResponse(a, r, str(req.body?.note, 300), null);
    res.json({ ok: true, response: r });
  });

  /* =====================================================================
     ANIVERSÁRIOS
     ===================================================================== */
  function birthdayRows(req, days) {
    const sc = P.seesAll(req.user) ? { sql: '1=1', args: [] } : { sql: 'p.professional_id = ?', args: [req.user.id] };
    const now = new Date(); const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const year = String(now.getFullYear());
    return all(`SELECT p.id, p.name, p.social_name, p.birth_date, p.phone, p.email, p.guardian_phone, p.status, u.name AS professional_name
      FROM patients p LEFT JOIN users u ON u.id = p.professional_id WHERE p.birth_date IS NOT NULL AND p.status <> 'inativo' AND ${sc.sql}`, ...sc.args)
      .map((p) => {
        const [y, m, d] = p.birth_date.split('-').map(Number);
        let next = new Date(now.getFullYear(), m - 1, d);
        if (next < t0) next = new Date(now.getFullYear() + 1, m - 1, d);
        const left = Math.round((next - t0) / 864e5);
        const sent = get(`SELECT channel, created_at FROM message_log WHERE patient_id = ? AND kind = 'aniversario' AND substr(created_at,1,4) = ? ORDER BY id DESC LIMIT 1`, p.id, String(next.getFullYear()));
        return { ...p, next: localIso(next).slice(0, 10), days: left, age: next.getFullYear() - y, sent: sent || null, year };
      }).filter((p) => p.days <= days).sort((a, b) => a.days - b.days || a.name.localeCompare(b.name));
  }
  app.get('/api/messages/birthdays', auth, need('mensagens'), (req, res) => {
    if (!P.can(req.user, 'pacientes.documentos', 'view')) fail(403, 'Seu perfil não tem acesso às datas de nascimento.');
    const days = req.query.days !== undefined ? Math.max(0, Math.min(366, int(req.query.days) || 0)) : 30;
    const cc = canContact(req);
    res.json({ rows: birthdayRows(req, days).map((p) => ({ ...p, phone: cc ? p.phone || p.guardian_phone : null, email: cc ? p.email : null })), email_ready: !!smtpConfig() });
  });
  function birthdayText(p) {
    const s = settingsObj();
    const prof = get('SELECT name FROM users WHERE id = (SELECT professional_id FROM patients WHERE id = ?)', p.id) || {};
    return { vars: { nome: firstName(p), nome_completo: p.name, clinica: s.clinic_name, profissional: prof.name || s.clinic_name, assinatura: signature(prof.name, s) } };
  }
  app.post('/api/messages/birthdays/:id', auth, need('mensagens', 'edit'), async (req, res) => {
    if (!canContact(req)) fail(403, 'Seu perfil não tem acesso aos contatos dos pacientes.');
    const p = loadPatient(req, req.params.id);
    const { vars } = birthdayText(p);
    const text = fill(str(req.body?.text, 2000) || tpl('msg_birthday'), vars);
    const channel = ['email', 'whatsapp', 'cartao'].includes(req.body?.channel) ? req.body.channel : 'whatsapp';
    const out = { text };
    if (channel === 'email') {
      if (!p.email) fail(400, 'Paciente sem e-mail cadastrado.');
      await sendEmail(p.email, fill(tpl('msg_birthday_subject'), vars), text, emailHtml(baseUrl(req), text));
      out.sent = true;
    } else if (channel === 'whatsapp') {
      out.wa_url = waUrl(p.phone || p.guardian_phone, text);
      if (!out.wa_url) fail(400, 'Telefone do paciente ausente ou inválido. Cadastre com DDD.');
    }
    logMsg({ patient_id: p.id, kind: 'aniversario', channel, recipient: channel === 'email' ? p.email : p.phone, user_id: req.user.id, status: channel === 'whatsapp' ? 'aberto no WhatsApp' : channel === 'cartao' ? 'cartão gerado' : 'enviado' });
    res.json(out);
  });

  /* =====================================================================
     MODELOS, CONFIGURAÇÕES DE ENVIO, REGISTRO E NOTIFICAÇÕES
     ===================================================================== */
  app.get('/api/messages/settings', auth, need('mensagens'), (req, res) => {
    const o = Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, tpl(k)]));
    res.json({ ...o, defaults: DEFAULTS, auto_confirm_email: setting('auto_confirm_email') === '1', auto_birthday_email: setting('auto_birthday_email') === '1',
      confirm_hours: Number(setting('confirm_hours', '24')), public_url: setting('public_url'), public_url_auto: setting('public_url_auto'),
      smtp: App_isAdmin(req) ? { host: setting('smtp_host'), port: setting('smtp_port', '587'), user: setting('smtp_user'), from: setting('smtp_from'), secure: setting('smtp_secure') === '1', has_pass: !!setting('smtp_pass_enc') } : null,
      email_ready: !!smtpConfig(), mailer: !!nodemailer });
  });
  const App_isAdmin = (req) => req.user.role === 'admin';
  app.put('/api/messages/settings', auth, need('mensagens', 'edit'), (req, res) => {
    const b = req.body || {};
    tx(() => {
      for (const k of Object.keys(DEFAULTS)) if (k in b) setSetting(k, str(b[k], 2000) === DEFAULTS[k] ? '' : str(b[k], 2000));
      if (App_isAdmin(req)) {
        if ('auto_confirm_email' in b) setSetting('auto_confirm_email', b.auto_confirm_email ? '1' : '0');
        if ('auto_birthday_email' in b) setSetting('auto_birthday_email', b.auto_birthday_email ? '1' : '0');
        if ('confirm_hours' in b) setSetting('confirm_hours', [12, 24, 36, 48].includes(int(b.confirm_hours)) ? int(b.confirm_hours) : 24);
        if ('public_url' in b) { const u = str(b.public_url, 200); if (u && !/^https?:\/\/[^\s]+$/.test(u)) fail(400, 'Endereço público inválido.'); setSetting('public_url', u); }
        if (b.smtp && typeof b.smtp === 'object') {
          setSetting('smtp_host', str(b.smtp.host, 120)); setSetting('smtp_port', int(b.smtp.port) || 587); setSetting('smtp_user', str(b.smtp.user, 160));
          setSetting('smtp_from', str(b.smtp.from, 160)); setSetting('smtp_secure', b.smtp.secure ? '1' : '0');
          if (b.smtp.pass) setSetting('smtp_pass_enc', S.encrypt(String(b.smtp.pass).slice(0, 300)));
          if (b.smtp.clear_pass) setSetting('smtp_pass_enc', '');
          transporter = null;
        }
      }
    });
    audit(req, 'mensagens_configuradas');
    res.json({ ok: true });
  });
  app.post('/api/messages/test-email', auth, adminOnly, async (req, res) => {
    const to = str(req.body?.to, 160) || req.user.email;
    await sendEmail(to, 'Teste de envio — sistema da clínica', 'Tudo certo! O envio de e-mails do sistema está funcionando. 🌿', emailHtml(baseUrl(req), 'Tudo certo! O envio de e-mails do sistema está funcionando. 🌿'))
      .catch((e) => fail(400, `Falha ao enviar: ${e.message}`));
    res.json({ ok: true, to });
  });

  app.get('/api/messages/log', auth, need('mensagens'), (req, res) => {
    const where = ['1=1']; const args = [];
    if (req.query.kind) { where.push('m.kind = ?'); args.push(String(req.query.kind)); }
    if (!P.seesAll(req.user)) { where.push('(p.professional_id = ? OR m.created_by = ?)'); args.push(req.user.id, req.user.id); }
    res.json(all(`SELECT m.*, p.name AS patient_name, p.social_name AS patient_social_name, u.name AS user_name, a.start AS appt_start
      FROM message_log m LEFT JOIN patients p ON p.id = m.patient_id LEFT JOIN users u ON u.id = m.created_by LEFT JOIN appointments a ON a.id = m.appointment_id
      WHERE ${where.join(' AND ')} ORDER BY m.id DESC LIMIT 500`, ...args));
  });

  app.get('/api/notifications', auth, (req, res) => {
    res.json({ unread: get('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', req.user.id).n,
      items: all('SELECT * FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 30', req.user.id) });
  });
  app.post('/api/notifications/read', auth, (req, res) => {
    if (req.body?.id) run("UPDATE notifications SET read_at = datetime('now','localtime') WHERE id = ? AND user_id = ?", int(req.body.id), req.user.id);
    else run("UPDATE notifications SET read_at = datetime('now','localtime') WHERE user_id = ? AND read_at IS NULL", req.user.id);
    res.json({ ok: true });
  });

  /* =====================================================================
     ENVIO AUTOMÁTICO POR E-MAIL (a cada 10 minutos)
     ===================================================================== */
  let running = false;
  async function autoSend() {
    if (running || !smtpConfig()) return;
    running = true;
    try {
      const base = baseUrl(null);
      if (setting('auto_confirm_email') === '1') {
        const hours = Number(setting('confirm_hours', '24')) || 24;
        const now = new Date(); const lim = new Date(now.getTime() + hours * 3600e3); const min = new Date(now.getTime() + 2 * 3600e3);
        const list = all(`SELECT a.* FROM appointments a JOIN patients p ON p.id = a.patient_id WHERE a.status = 'agendado' AND a.confirm_sent_at IS NULL
          AND a.start BETWEEN ? AND ? AND COALESCE(p.email,'') <> ''`, localIso(min), localIso(lim));
        for (const a of list) {
          const p = get('SELECT * FROM patients WHERE id = ?', a.patient_id); const vars = confirmVars(a, p, base); const text = fill(tpl('msg_confirm'), vars);
          try {
            await sendEmail(p.email, fill(tpl('msg_confirm_subject'), vars), text, emailHtml(base, text, { url: vars.link, label: 'CONFIRMAR OU REMARCAR' }));
            run("UPDATE appointments SET confirm_sent_at = datetime('now','localtime') WHERE id = ?", a.id);
            logMsg({ patient_id: p.id, appointment_id: a.id, kind: 'confirmacao', channel: 'email', recipient: p.email, status: 'enviado (automático)' });
          } catch (e) {
            run("UPDATE appointments SET confirm_sent_at = datetime('now','localtime') WHERE id = ?", a.id);
            logMsg({ patient_id: p.id, appointment_id: a.id, kind: 'confirmacao', channel: 'email', recipient: p.email, status: 'falhou', detail: e.message });
          }
        }
      }
      const now = new Date();
      if (setting('auto_birthday_email') === '1' && now.getHours() >= 8) {
        const md = `${pad(now.getMonth() + 1)}-${pad(now.getDate())}`; const year = String(now.getFullYear());
        const list = all(`SELECT * FROM patients WHERE substr(birth_date,6,5) = ? AND status IN ('ativo','espera','alta') AND COALESCE(email,'') <> ''
          AND NOT EXISTS (SELECT 1 FROM message_log m WHERE m.patient_id = patients.id AND m.kind = 'aniversario' AND substr(m.created_at,1,4) = ?)`, md, year);
        for (const p of list) {
          const { vars } = birthdayText(p); const text = fill(tpl('msg_birthday'), vars);
          try { await sendEmail(p.email, fill(tpl('msg_birthday_subject'), vars), text, emailHtml(base, text)); logMsg({ patient_id: p.id, kind: 'aniversario', channel: 'email', recipient: p.email, status: 'enviado (automático)' }); }
          catch (e) { logMsg({ patient_id: p.id, kind: 'aniversario', channel: 'email', recipient: p.email, status: 'falhou', detail: e.message }); }
        }
      }
    } catch (e) { console.error('Envio automático:', e.message); } finally { running = false; }
  }
  if (process.env.NODE_ENV !== 'test') { setTimeout(autoSend, 30e3).unref(); setInterval(autoSend, 10 * 60e3).unref(); }

  return { notify, adminIds };
};

'use strict';
/**
 * Módulos adicionais: grupos, serviços, agendamento online, salas, cobranças,
 * documentos fiscais, extrato, fluxo de caixa, repasses, relatórios gerenciais,
 * recibos e exportação/importação.
 */
module.exports = function extra(app, c) {
  const { all, get, run, tx, P, audit, fail, str, int, cents, auth, need, adminOnly, ip,
    loadPatient, patientScope, apptScope, APPT_SELECT, TX_SELECT, localIso, settingsObj, conflict } = c;

  const today = () => localIso(new Date()).slice(0, 10);
  const monthRange = (m) => {
    const mm = /^\d{4}-\d{2}$/.test(m || '') ? m : today().slice(0, 7);
    const [y, mo] = mm.split('-').map(Number);
    return { month: mm, from: `${mm}-01`, to: `${mm}-${String(new Date(y, mo, 0).getDate()).padStart(2, '0')}` };
  };
  const dateParam = (v, def) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : def);
  const setting = (k, def) => { const r = get('SELECT value FROM settings WHERE key = ?', k); return r ? r.value : def; };
  const setSetting = (k, v) => (v === null || v === undefined || v === ''
    ? run('DELETE FROM settings WHERE key = ?', k) : run('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', k, String(v)));
  const ownTx = (req, alias = 't', palias = 'p') => (P.seesAll(req.user) ? { sql: '1=1', args: [] }
    : { sql: `(COALESCE(${alias}.professional_id, ${palias}.professional_id) = ? OR ${alias}.created_by = ?)`, args: [req.user.id, req.user.id] });

  /* =====================================================================
     GRUPOS
     ===================================================================== */
  const groupScope = (req) => (P.seesAll(req.user) ? { sql: '1=1', args: [] } : { sql: 'g.professional_id = ?', args: [req.user.id] });
  function groupOut(g) {
    const members = all(`SELECT p.id, p.name, p.social_name, p.status FROM group_members gm JOIN patients p ON p.id = gm.patient_id
      WHERE gm.group_id = ? ORDER BY p.name COLLATE NOCASE`, g.id);
    return { ...g, members };
  }
  app.get('/api/groups', auth, need('pacientes'), (req, res) => {
    const sc = groupScope(req);
    res.json(all(`SELECT g.*, u.name AS professional_name, u.color AS professional_color,
        (SELECT COUNT(*) FROM group_members gm WHERE gm.group_id = g.id) AS member_count,
        (SELECT MIN(start) FROM appointments a WHERE a.group_id = g.id AND a.start >= ? AND a.status IN ('agendado','confirmado')) AS next_session
      FROM groups g LEFT JOIN users u ON u.id = g.professional_id WHERE ${sc.sql} ORDER BY g.active DESC, g.name COLLATE NOCASE`, localIso(new Date()), ...sc.args).map(groupOut));
  });
  function saveGroup(req, id) {
    const b = req.body || {};
    if (!str(b.name)) fail(400, 'Informe o nome do grupo.');
    const prof = P.seesAll(req.user) ? int(b.professional_id) || req.user.id : req.user.id;
    const vals = [str(b.name, 120), ['terapeutico', 'empresa', 'familia', 'orientacao', 'outro'].includes(b.kind) ? b.kind : 'terapeutico',
      str(b.description, 1000), str(b.schedule, 120), prof, b.active === false ? 0 : 1];
    return tx(() => {
      let gid = id;
      if (id) run('UPDATE groups SET name=?, kind=?, description=?, schedule=?, professional_id=?, active=? WHERE id=?', ...vals, id);
      else gid = Number(run('INSERT INTO groups (name, kind, description, schedule, professional_id, active) VALUES (?,?,?,?,?,?)', ...vals).lastInsertRowid);
      if (Array.isArray(b.member_ids)) {
        run('DELETE FROM group_members WHERE group_id = ?', gid);
        for (const pid of b.member_ids) { loadPatient(req, pid); run('INSERT OR IGNORE INTO group_members (group_id, patient_id) VALUES (?,?)', gid, int(pid)); }
      }
      return gid;
    });
  }
  const loadGroup = (req, id) => { const sc = groupScope(req); return get(`SELECT g.* FROM groups g WHERE g.id = ? AND ${sc.sql}`, int(id), ...sc.args) || fail(404, 'Grupo não encontrado.'); };
  app.post('/api/groups', auth, need('pacientes', 'edit'), (req, res) => {
    const id = saveGroup(req, null); audit(req, 'grupo_criado', 'group', id); res.json({ id });
  });
  app.put('/api/groups/:id', auth, need('pacientes', 'edit'), (req, res) => {
    const g = loadGroup(req, req.params.id); saveGroup(req, g.id); audit(req, 'grupo_alterado', 'group', g.id); res.json({ id: g.id });
  });
  app.delete('/api/groups/:id', auth, need('pacientes', 'edit'), (req, res) => {
    const g = loadGroup(req, req.params.id); run('DELETE FROM groups WHERE id = ?', g.id); audit(req, 'grupo_excluido', 'group', g.id, g.name); res.json({ ok: true });
  });

  /* =====================================================================
     SERVIÇOS e SALAS
     ===================================================================== */
  app.get('/api/services', auth, (req, res) => res.json(all('SELECT * FROM services ORDER BY active DESC, sort, name')));
  function serviceVals(b) {
    if (!str(b.name)) fail(400, 'Informe o nome do serviço.');
    return [str(b.name, 120), str(b.description, 600), Math.max(10, Math.min(480, int(b.duration_min) || 50)), cents(b.price),
      ['presencial', 'online', 'ambos'].includes(b.modality) ? b.modality : 'ambos', b.online ? 1 : 0, b.active === false ? 0 : 1, int(b.sort) || 0];
  }
  app.post('/api/services', auth, need('marketing', 'edit'), (req, res) => {
    const r = run('INSERT INTO services (name, description, duration_min, price_cents, modality, online, active, sort) VALUES (?,?,?,?,?,?,?,?)', ...serviceVals(req.body || {}));
    audit(req, 'servico_criado', 'service', Number(r.lastInsertRowid)); res.json({ id: Number(r.lastInsertRowid) });
  });
  app.put('/api/services/:id', auth, need('marketing', 'edit'), (req, res) => {
    run('UPDATE services SET name=?, description=?, duration_min=?, price_cents=?, modality=?, online=?, active=?, sort=? WHERE id=?', ...serviceVals(req.body || {}), int(req.params.id));
    audit(req, 'servico_alterado', 'service', int(req.params.id)); res.json({ ok: true });
  });
  app.delete('/api/services/:id', auth, need('marketing', 'edit'), (req, res) => {
    run('DELETE FROM services WHERE id = ?', int(req.params.id)); audit(req, 'servico_excluido', 'service', int(req.params.id)); res.json({ ok: true });
  });

  app.get('/api/rooms', auth, (req, res) => res.json(all('SELECT * FROM rooms ORDER BY active DESC, name')));
  app.post('/api/rooms', auth, adminOnly, (req, res) => {
    const b = req.body || {}; if (!str(b.name)) fail(400, 'Informe o nome da sala.');
    const r = run('INSERT INTO rooms (name, hourly_rate_cents, active, sublet, description) VALUES (?,?,?,?,?)', str(b.name, 80), cents(b.hourly_rate), b.active === false ? 0 : 1, b.sublet === false ? 0 : 1, str(b.description, 300));
    res.json({ id: Number(r.lastInsertRowid) });
  });
  app.put('/api/rooms/:id', auth, adminOnly, (req, res) => {
    const b = req.body || {}; if (!str(b.name)) fail(400, 'Informe o nome da sala.');
    run('UPDATE rooms SET name=?, active=?, sublet=?, description=? WHERE id=?', str(b.name, 80), b.active === false ? 0 : 1, b.sublet === false ? 0 : 1, str(b.description, 300), int(req.params.id));
    if (b.hourly_rate !== undefined) run('UPDATE rooms SET hourly_rate_cents=? WHERE id=?', cents(b.hourly_rate), int(req.params.id));
    res.json({ ok: true });
  });
  app.delete('/api/rooms/:id', auth, adminOnly, (req, res) => {
    if (get("SELECT 1 FROM room_bookings WHERE room_id = ? AND (payment_status = 'pago' OR transaction_id IS NOT NULL)", int(req.params.id))) {
      run('UPDATE rooms SET active = 0 WHERE id = ?', int(req.params.id)); return res.json({ ok: true, deactivated: true });
    }
    run('DELETE FROM rooms WHERE id = ?', int(req.params.id)); res.json({ ok: true });
  });

  /* =====================================================================
     AGENDAMENTO ONLINE (página pública + solicitações)
     ===================================================================== */
  const DEFAULT_HOURS = { 1: [['08:00', '12:00'], ['14:00', '19:00']], 2: [['08:00', '12:00'], ['14:00', '19:00']], 3: [['08:00', '12:00'], ['14:00', '19:00']], 4: [['08:00', '12:00'], ['14:00', '19:00']], 5: [['08:00', '12:00'], ['14:00', '18:00']] };
  function bookingSettings() {
    let hours = DEFAULT_HOURS;
    try { hours = JSON.parse(setting('booking_hours', '')) || DEFAULT_HOURS; } catch { /* padrão */ }
    const firstAdmin = get("SELECT id FROM users WHERE role = 'admin' AND active = 1 ORDER BY id LIMIT 1");
    return {
      enabled: setting('booking_enabled', '0') === '1',
      intro: setting('booking_intro', 'Escolha o serviço, o dia e o horário de sua preferência. Entraremos em contato para confirmar o seu atendimento.'),
      about: setting('booking_about', ''),
      step: Number(setting('booking_step', '60')) || 60,
      notice_hours: Number(setting('booking_notice_hours', '24')) || 0,
      days_ahead: Number(setting('booking_days_ahead', '21')) || 21,
      professional_id: Number(setting('booking_professional_id', firstAdmin ? firstAdmin.id : 0)) || (firstAdmin ? firstAdmin.id : null),
      hours,
    };
  }
  const toMin = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const fromMin = (n) => `${String(Math.floor(n / 60)).padStart(2, '0')}:${String(n % 60).padStart(2, '0')}`;
  function freeSlots(bs, duration) {
    const out = [];
    const now = new Date(); const minStart = new Date(now.getTime() + bs.notice_hours * 3600e3);
    const end = new Date(); end.setDate(end.getDate() + bs.days_ahead);
    const busy = all(`SELECT start, end FROM appointments WHERE professional_id = ? AND status NOT IN ('cancelado','remarcado') AND start >= ?`, bs.professional_id, today())
      .concat(all(`SELECT r.preferred_start AS start, r.preferred_start AS end, s.duration_min FROM booking_requests r LEFT JOIN services s ON s.id = r.service_id
        WHERE r.status = 'pendente' AND r.preferred_start >= ?`, today()).map((r) => {
        const d = new Date(r.start); d.setMinutes(d.getMinutes() + (r.duration_min || 50)); return { start: r.start, end: localIso(d) };
      }));
    for (let d = new Date(now.getFullYear(), now.getMonth(), now.getDate()); d <= end; d.setDate(d.getDate() + 1)) {
      const ranges = bs.hours[String(d.getDay())] || [];
      const date = localIso(d).slice(0, 10); const slots = [];
      for (const [a, b] of ranges) {
        for (let m = toMin(a); m + duration <= toMin(b); m += bs.step) {
          const s = `${date}T${fromMin(m)}`; const e = `${date}T${fromMin(m + duration)}`;
          if (new Date(s) < minStart) continue;
          if (busy.some((x) => x.start < e && x.end > s)) continue;
          slots.push(fromMin(m));
        }
      }
      if (slots.length) out.push({ date, slots });
    }
    return out;
  }
  app.get('/api/public/booking', (req, res) => {
    const bs = bookingSettings(); const s = settingsObj();
    const base = { enabled: bs.enabled, clinic_name: s.clinic_name, tagline: s.tagline, brand: s.brand, intro: bs.intro, about: bs.about, phone: s.phone, email: s.email, font_theme: s.font_theme };
    if (!bs.enabled) return res.json(base);
    const services = all('SELECT id, name, description, duration_min, price_cents, modality FROM services WHERE active = 1 AND online = 1 ORDER BY sort, name');
    const svc = services.find((x) => x.id === int(req.query.service_id)) || services[0];
    res.json({ ...base, services, service_id: svc ? svc.id : null, days: svc ? freeSlots(bs, svc.duration_min) : [] });
  });
  const bookingHits = new Map();
  app.post('/api/public/booking', (req, res) => {
    const bs = bookingSettings(); if (!bs.enabled) fail(403, 'Agendamento online indisponível no momento.');
    const b = req.body || {};
    if (b.website) return res.json({ ok: true }); // armadilha para robôs
    const key = ip(req); const h = bookingHits.get(key) || { n: 0, t: Date.now() };
    if (Date.now() - h.t > 3600e3) { h.n = 0; h.t = Date.now(); }
    if (++h.n > 5) fail(429, 'Muitas solicitações. Tente novamente mais tarde ou entre em contato por telefone.');
    bookingHits.set(key, h);
    if (!str(b.name) || (!str(b.phone) && !str(b.email))) fail(400, 'Informe seu nome e um telefone ou e-mail para contato.');
    if (!b.consent) fail(400, 'É necessário concordar com o uso dos dados para contato.');
    const svc = get('SELECT * FROM services WHERE id = ? AND active = 1 AND online = 1', int(b.service_id)) || fail(400, 'Selecione um serviço.');
    const start = `${dateParam(b.date, '')}T${/^\d{2}:\d{2}$/.test(b.time || '') ? b.time : ''}`;
    const day = freeSlots(bs, svc.duration_min).find((d) => d.date === b.date);
    if (!day || !day.slots.includes(b.time)) fail(409, 'Este horário acabou de ficar indisponível. Escolha outro, por favor.');
    run(`INSERT INTO booking_requests (service_id, name, phone, email, modality, preferred_start, message, ip) VALUES (?,?,?,?,?,?,?,?)`,
      svc.id, str(b.name, 120), str(b.phone, 40), str(b.email, 160), ['presencial', 'online'].includes(b.modality) ? b.modality : null, start, str(b.message, 600), key);
    res.json({ ok: true });
  });
  app.get('/api/booking-requests', auth, need('agenda', 'edit'), (req, res) => {
    const st = ['pendente', 'aprovada', 'recusada'].includes(req.query.status) ? req.query.status : null;
    res.json(all(`SELECT r.*, s.name AS service_name, s.duration_min, u.name AS handled_by_name FROM booking_requests r
      LEFT JOIN services s ON s.id = r.service_id LEFT JOIN users u ON u.id = r.handled_by
      ${st ? 'WHERE r.status = ?' : ''} ORDER BY CASE r.status WHEN 'pendente' THEN 0 ELSE 1 END, r.preferred_start DESC LIMIT 300`, ...(st ? [st] : [])));
  });
  app.get('/api/booking-requests/count', auth, (req, res) => {
    res.json({ pending: P.can(req.user, 'agenda', 'edit') ? get("SELECT COUNT(*) AS n FROM booking_requests WHERE status = 'pendente'").n : 0 });
  });
  app.post('/api/booking-requests/:id/approve', auth, need('agenda', 'edit'), (req, res) => {
    const r = get('SELECT r.*, s.duration_min, s.name AS service_name FROM booking_requests r LEFT JOIN services s ON s.id = r.service_id WHERE r.id = ?', int(req.params.id)) || fail(404, 'Solicitação não encontrada.');
    if (r.status !== 'pendente') fail(400, 'Esta solicitação já foi tratada.');
    const b = req.body || {};
    const bs = bookingSettings();
    const prof = P.seesAll(req.user) ? int(b.professional_id) || bs.professional_id : req.user.id;
    const start = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(b.start || '') ? b.start : r.preferred_start;
    const e = new Date(start); e.setMinutes(e.getMinutes() + (r.duration_min || 50)); const end = localIso(e);
    if (conflict(prof, start, end) && !b.force) fail(409, 'Já existe atendimento neste horário.');
    const out = tx(() => {
      let pid = int(b.patient_id);
      if (pid) loadPatient(req, pid);
      else {
        if (!P.can(req.user, 'pacientes', 'edit')) fail(403, 'Sem permissão para cadastrar pacientes.');
        pid = Number(run(`INSERT INTO patients (name, phone, email, status, modality, professional_id) VALUES (?,?,?,?,?,?)`,
          r.name, r.phone, r.email, 'ativo', r.modality || 'presencial', prof).lastInsertRowid);
      }
      const aid = Number(run(`INSERT INTO appointments (patient_id, professional_id, start, end, type, modality, status, notes, service_id, created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?)`, pid, prof, start, end, 'triagem', r.modality || 'presencial', 'agendado',
      `Agendamento online — ${r.service_name || ''}${r.message ? `. Mensagem: ${r.message}` : ''}`.slice(0, 1000), r.service_id, req.user.id).lastInsertRowid);
      run(`UPDATE booking_requests SET status='aprovada', patient_id=?, appointment_id=?, handled_by=?, handled_at=datetime('now','localtime') WHERE id=?`, pid, aid, req.user.id, r.id);
      return { patient_id: pid, appointment_id: aid };
    });
    audit(req, 'solicitacao_aprovada', 'booking', r.id);
    res.json(out);
  });
  app.post('/api/booking-requests/:id/reject', auth, need('agenda', 'edit'), (req, res) => {
    run(`UPDATE booking_requests SET status='recusada', handled_by=?, handled_at=datetime('now','localtime') WHERE id=? AND status='pendente'`, req.user.id, int(req.params.id));
    audit(req, 'solicitacao_recusada', 'booking', int(req.params.id)); res.json({ ok: true });
  });
  app.get('/api/booking-settings', auth, need('marketing'), (req, res) => res.json(bookingSettings()));
  app.put('/api/booking-settings', auth, need('marketing', 'edit'), (req, res) => {
    const b = req.body || {};
    tx(() => {
      if ('enabled' in b) setSetting('booking_enabled', b.enabled ? '1' : '0');
      if ('intro' in b) setSetting('booking_intro', str(b.intro, 600));
      if ('about' in b) setSetting('booking_about', str(b.about, 3000));
      if ('step' in b) setSetting('booking_step', [15, 20, 30, 45, 50, 60, 90].includes(int(b.step)) ? int(b.step) : 60);
      if ('notice_hours' in b) setSetting('booking_notice_hours', Math.max(0, Math.min(240, int(b.notice_hours) || 0)));
      if ('days_ahead' in b) setSetting('booking_days_ahead', Math.max(1, Math.min(120, int(b.days_ahead) || 21)));
      if ('professional_id' in b) setSetting('booking_professional_id', int(b.professional_id));
      if (b.hours && typeof b.hours === 'object') {
        const clean = {};
        for (const [d, ranges] of Object.entries(b.hours)) {
          if (!/^[0-6]$/.test(d) || !Array.isArray(ranges)) continue;
          clean[d] = ranges.filter((r) => Array.isArray(r) && /^\d{2}:\d{2}$/.test(r[0]) && /^\d{2}:\d{2}$/.test(r[1]) && r[0] < r[1]).slice(0, 4);
        }
        setSetting('booking_hours', JSON.stringify(clean));
      }
    });
    audit(req, 'agendamento_online_configurado'); res.json(bookingSettings());
  });

  /* =====================================================================
     SESSÕES: cobrança rápida
     ===================================================================== */
  app.put('/api/appointments/:id/status', auth, need('agenda', 'edit'), (req, res) => {
    const sc = apptScope(req);
    const a = get(`SELECT a.id FROM appointments a WHERE a.id = ? AND ${sc.sql}`, int(req.params.id), ...sc.args) || fail(404, 'Atendimento não encontrado.');
    const st = String(req.body?.status || '');
    if (!['agendado', 'confirmado', 'realizado', 'faltou', 'cancelado', 'remarcado'].includes(st)) fail(400, 'Situação inválida.');
    run(`UPDATE appointments SET status = ? WHERE id = ?`, st, a.id);
    audit(req, 'atendimento_status', 'appointment', a.id, st);
    res.json(get(`${APPT_SELECT} WHERE a.id = ?`, a.id));
  });
  app.post('/api/appointments/:id/charge', auth, need('financeiro', 'edit'), (req, res) => {
    const sc = apptScope(req);
    const a = get(`${APPT_SELECT} WHERE a.id = ? AND ${sc.sql}`, int(req.params.id), ...sc.args) || fail(404, 'Atendimento não encontrado.');
    if (!a.patient_id) fail(400, 'Atendimento sem paciente vinculado.');
    const b = req.body || {};
    const status = b.status === 'pago' ? 'pago' : 'pendente';
    const ex = get('SELECT * FROM transactions WHERE appointment_id = ? ORDER BY id DESC LIMIT 1', a.id);
    const day = a.start.slice(0, 10);
    if (ex) {
      run('UPDATE transactions SET status=?, paid_at=?, method=COALESCE(?, method) WHERE id=?', status, status === 'pago' ? (dateParam(b.paid_at, today())) : null, str(b.method, 40), ex.id);
    } else {
      const p = get('SELECT * FROM patients WHERE id = ?', a.patient_id);
      run(`INSERT INTO transactions (kind, description, category, amount_cents, due_date, paid_at, status, method, patient_id, payer, professional_id, appointment_id, billing_ref, created_by)
        VALUES ('receita',?,?,?,?,?,?,?,?,?,?,?,?,?)`, `Sessão ${day.split('-').reverse().join('/')} — ${p.social_name || p.name}`, 'Sessões',
      b.amount !== undefined ? cents(b.amount) : (p.session_fee_cents || 0), day, status === 'pago' ? dateParam(b.paid_at, today()) : null, status,
      str(b.method, 40), p.id, p.insurance || 'particular', a.professional_id, a.id, `sessao:${a.id}`, req.user.id);
    }
    audit(req, 'sessao_cobrada', 'appointment', a.id, status);
    res.json(get(`${APPT_SELECT} WHERE a.id = ?`, a.id));
  });

  /* =====================================================================
     COBRANÇAS
     ===================================================================== */
  app.get('/api/billing/config', auth, need('financeiro'), (req, res) => {
    const sc = patientScope(req);
    res.json(all(`SELECT p.id, p.name, p.social_name, p.status, p.session_fee_cents, p.insurance, p.insurance_number, p.billing_mode,
        p.billing_amount_cents, p.billing_due_day, u.name AS professional_name
      FROM patients p LEFT JOIN users u ON u.id = p.professional_id WHERE p.status IN ('ativo','espera') AND ${sc.sql} ORDER BY p.name COLLATE NOCASE`, ...sc.args));
  });
  app.put('/api/billing/config/:id', auth, need('financeiro', 'edit'), (req, res) => {
    const p = loadPatient(req, req.params.id); const b = req.body || {};
    const d = int(b.billing_due_day);
    run(`UPDATE patients SET session_fee_cents=?, billing_mode=?, billing_amount_cents=?, billing_due_day=?, insurance=?, insurance_number=?, updated_at=datetime('now','localtime') WHERE id=?`,
      cents(b.session_fee), ['sessao', 'mensal', 'pacote', 'isento'].includes(b.billing_mode) ? b.billing_mode : 'sessao', cents(b.billing_amount),
      d >= 1 && d <= 28 ? d : null, str(b.insurance, 80), str(b.insurance_number, 60), p.id);
    audit(req, 'cobranca_configurada', 'patient', p.id); res.json({ ok: true });
  });
  app.post('/api/billing/generate', auth, need('financeiro', 'edit'), (req, res) => {
    const { month, from, to } = monthRange(req.body?.month);
    const sc = patientScope(req);
    const patients = all(`SELECT p.* FROM patients p WHERE p.billing_mode <> 'isento' AND ${sc.sql}`, ...sc.args);
    let created = 0; let total = 0;
    const pad = (n) => String(n).padStart(2, '0');
    tx(() => {
      for (const p of patients) {
        const due = p.billing_due_day ? `${month}-${pad(p.billing_due_day)}` : null;
        const payer = p.insurance || 'particular';
        if (p.billing_mode === 'sessao' || !p.billing_mode) {
          const sessions = all(`SELECT a.* FROM appointments a WHERE a.patient_id = ? AND a.status = 'realizado' AND substr(a.start,1,10) BETWEEN ? AND ?
            AND NOT EXISTS (SELECT 1 FROM transactions t WHERE t.appointment_id = a.id)`, p.id, from, to);
          for (const a of sessions) {
            const day = a.start.slice(0, 10);
            run(`INSERT INTO transactions (kind, description, category, amount_cents, due_date, status, patient_id, payer, professional_id, appointment_id, billing_ref, created_by)
              VALUES ('receita',?,?,?,?,'pendente',?,?,?,?,?,?)`, `Sessão ${day.split('-').reverse().join('/')} — ${p.social_name || p.name}`, 'Sessões',
            p.session_fee_cents || 0, due || day, p.id, payer, a.professional_id, a.id, `sessao:${a.id}`, req.user.id);
            created++; total += p.session_fee_cents || 0;
          }
        } else {
          const ref = `${p.billing_mode}:${p.id}:${month}`;
          if (get('SELECT id FROM transactions WHERE billing_ref = ?', ref)) continue;
          const n = get(`SELECT COUNT(*) AS n FROM appointments WHERE patient_id = ? AND status IN ('realizado','agendado','confirmado') AND substr(start,1,10) BETWEEN ? AND ?`, p.id, from, to).n;
          if (!n && p.billing_mode === 'mensal') continue;
          const amount = p.billing_amount_cents || (p.session_fee_cents || 0) * n;
          if (!amount) continue;
          run(`INSERT INTO transactions (kind, description, category, amount_cents, due_date, status, patient_id, payer, professional_id, billing_ref, created_by)
            VALUES ('receita',?,?,?,?,'pendente',?,?,?,?,?)`, `${p.billing_mode === 'mensal' ? 'Mensalidade' : 'Pacote'} ${month.split('-').reverse().join('/')} — ${p.social_name || p.name}`,
          'Sessões', amount, due || to, p.id, payer, p.professional_id, ref, req.user.id);
          created++; total += amount;
        }
      }
    });
    audit(req, 'cobrancas_geradas', null, null, `${month}: ${created}`);
    res.json({ created, total_cents: total, month });
  });

  /* =====================================================================
     DOCUMENTOS FISCAIS (Receita Saúde / Nota fiscal) — controle de emissão
     ===================================================================== */
  app.get('/api/fiscal', auth, need('financeiro'), (req, res) => {
    const from = dateParam(req.query.from, `${today().slice(0, 7)}-01`); const to = dateParam(req.query.to, today());
    const o = ownTx(req); const where = [o.sql, "t.kind = 'receita'", "t.status = 'pago'", 't.paid_at BETWEEN ? AND ?']; const args = [...o.args, from, to];
    if (req.query.status === 'emitido') where.push("t.fiscal_status = 'emitido'");
    if (req.query.status === 'pendente') where.push("COALESCE(t.fiscal_status,'pendente') = 'pendente'");
    if (req.query.type) { where.push("(t.fiscal_type = ? OR COALESCE(t.fiscal_status,'pendente') = 'pendente')"); args.push(String(req.query.type)); }
    res.json(all(`${TX_SELECT} WHERE ${where.join(' AND ')} ORDER BY t.paid_at DESC, t.id DESC`, ...args));
  });
  app.put('/api/transactions/:id/fiscal', auth, need('financeiro', 'edit'), (req, res) => {
    const b = req.body || {};
    const st = b.fiscal_status === 'emitido' ? 'emitido' : 'pendente';
    run('UPDATE transactions SET fiscal_status=?, fiscal_type=?, fiscal_number=?, fiscal_date=? WHERE id=?', st,
      st === 'emitido' ? (['receita_saude', 'nota_fiscal'].includes(b.fiscal_type) ? b.fiscal_type : 'receita_saude') : null,
      st === 'emitido' ? str(b.fiscal_number, 60) : null, st === 'emitido' ? dateParam(b.fiscal_date, today()) : null, int(req.params.id));
    audit(req, 'documento_fiscal_registrado', 'transaction', int(req.params.id), st); res.json({ ok: true });
  });

  /* =====================================================================
     EXTRATO e FLUXO DE CAIXA
     ===================================================================== */
  app.get('/api/finance/statement', auth, need('financeiro'), (req, res) => {
    const { from: f0, to: t0 } = monthRange();
    const from = dateParam(req.query.from, f0); const to = dateParam(req.query.to, t0);
    const o = ownTx(req);
    const opening = get(`SELECT COALESCE(SUM(CASE WHEN t.kind='receita' THEN t.amount_cents ELSE -t.amount_cents END),0) AS v
      FROM transactions t LEFT JOIN patients p ON p.id = t.patient_id WHERE t.status='pago' AND t.paid_at < ? AND ${o.sql}`, from, ...o.args).v;
    let bal = opening;
    const rows = all(`${TX_SELECT} WHERE t.status='pago' AND t.paid_at BETWEEN ? AND ? AND ${o.sql} ORDER BY t.paid_at, t.id`, from, to, ...o.args)
      .map((t) => { bal += t.kind === 'receita' ? t.amount_cents : -t.amount_cents; return { ...t, balance: bal }; });
    res.json({ from, to, opening, closing: bal, rows });
  });
  app.get('/api/finance/cashflow', auth, need('financeiro'), (req, res) => {
    const y = today().slice(0, 4);
    const from = dateParam(req.query.from, `${y}-01-01`); const to = dateParam(req.query.to, `${y}-12-31`);
    const by = req.query.by === 'day' ? 10 : 7;
    const o = ownTx(req);
    const opening = get(`SELECT COALESCE(SUM(CASE WHEN t.kind='receita' THEN t.amount_cents ELSE -t.amount_cents END),0) AS v
      FROM transactions t LEFT JOIN patients p ON p.id = t.patient_id WHERE t.status='pago' AND t.paid_at < ? AND ${o.sql}`, from, ...o.args).v;
    const rows = all(`SELECT substr(CASE WHEN t.status='pago' THEN t.paid_at ELSE t.due_date END, 1, ${by}) AS period,
        SUM(CASE WHEN t.kind='receita' AND t.status='pago' THEN t.amount_cents ELSE 0 END) AS in_real,
        SUM(CASE WHEN t.kind='despesa' AND t.status='pago' THEN t.amount_cents ELSE 0 END) AS out_real,
        SUM(CASE WHEN t.kind='receita' AND t.status='pendente' THEN t.amount_cents ELSE 0 END) AS in_prev,
        SUM(CASE WHEN t.kind='despesa' AND t.status='pendente' THEN t.amount_cents ELSE 0 END) AS out_prev
      FROM transactions t LEFT JOIN patients p ON p.id = t.patient_id
      WHERE t.status IN ('pago','pendente') AND (CASE WHEN t.status='pago' THEN t.paid_at ELSE t.due_date END) BETWEEN ? AND ? AND ${o.sql}
      GROUP BY 1 ORDER BY 1`, from, to, ...o.args);
    let acc = opening;
    res.json({ from, to, opening, rows: rows.map((r) => { acc += r.in_real - r.out_real + r.in_prev - r.out_prev; return { ...r, net: r.in_real - r.out_real + r.in_prev - r.out_prev, accumulated: acc }; }) });
  });

  /* =====================================================================
     REPASSES
     ===================================================================== */
  app.get('/api/repasses/convenio', auth, need('financeiro'), (req, res) => {
    const from = dateParam(req.query.from, `${today().slice(0, 4)}-01-01`); const to = dateParam(req.query.to, today());
    const o = ownTx(req);
    const rows = all(`${TX_SELECT} WHERE t.kind='receita' AND t.status <> 'cancelado' AND COALESCE(t.payer,'particular') <> 'particular'
      AND t.due_date BETWEEN ? AND ? AND ${o.sql} ORDER BY t.payer, t.due_date DESC`, from, to, ...o.args);
    const groups = {};
    for (const t of rows) {
      const g = groups[t.payer] || (groups[t.payer] = { payer: t.payer, count: 0, total: 0, received: 0, pending: 0 });
      g.count++; g.total += t.amount_cents; if (t.status === 'pago') g.received += t.amount_cents; else g.pending += t.amount_cents;
    }
    res.json({ from, to, summary: Object.values(groups), rows });
  });
  app.get('/api/repasses/profissionais', auth, need('financeiro'), (req, res) => {
    const { month, from, to } = monthRange(req.query.month);
    const users = all(`SELECT id, name, title, color, split_percent FROM users WHERE active = 1 ${P.seesAll(req.user) ? '' : 'AND id = ?'} ORDER BY name`, ...(P.seesAll(req.user) ? [] : [req.user.id]));
    res.json({ month, rows: users.map((u) => {
      const sessions = get(`SELECT COUNT(*) AS n FROM appointments WHERE professional_id = ? AND status = 'realizado' AND substr(start,1,10) BETWEEN ? AND ?`, u.id, from, to).n;
      const received = get(`SELECT COALESCE(SUM(t.amount_cents),0) AS v FROM transactions t LEFT JOIN patients p ON p.id = t.patient_id
        WHERE t.kind='receita' AND t.status='pago' AND t.paid_at BETWEEN ? AND ? AND COALESCE(t.professional_id, p.professional_id) = ?`, from, to, u.id).v;
      const pct = u.split_percent || 0;
      return { ...u, sessions, received, professional_amount: Math.round(received * pct / 100), clinic_amount: received - Math.round(received * pct / 100) };
    }).filter((r) => r.sessions || r.received || r.split_percent) });
  });
  app.get('/api/repasses/salas', auth, need('financeiro'), (req, res) => {
    const { month, from, to } = monthRange(req.query.month);
    const own = P.seesAll(req.user) ? '' : 'AND a.professional_id = ?';
    const rows = all(`SELECT a.professional_id, u.name AS professional_name, u.color AS professional_color, r.id AS room_id, r.name AS room_name, r.hourly_rate_cents,
        COUNT(*) AS bookings, SUM((julianday(a.end) - julianday(a.start)) * 24 * 60) AS minutes
      FROM appointments a JOIN rooms r ON r.id = a.room_id LEFT JOIN users u ON u.id = a.professional_id
      WHERE a.status NOT IN ('cancelado','remarcado') AND substr(a.start,1,10) BETWEEN ? AND ? ${own}
      GROUP BY a.professional_id, r.id ORDER BY u.name, r.name`, from, to, ...(own ? [req.user.id] : []));
    res.json({ month, rows: rows.map((r) => ({ ...r, minutes: Math.round(r.minutes), amount: Math.round(r.minutes / 60 * r.hourly_rate_cents) })) });
  });

  /* =====================================================================
     RELATÓRIOS GERENCIAIS
     ===================================================================== */
  app.get('/api/insights/clientes', auth, need('indicadores'), (req, res) => {
    const sc = patientScope(req);
    const q = (col) => all(`SELECT COALESCE(${col}, 'nao_informado') AS k, COUNT(*) AS n FROM patients p WHERE ${sc.sql} GROUP BY 1 ORDER BY n DESC`, ...sc.args);
    const since = new Date(); since.setMonth(since.getMonth() - 11, 1);
    res.json({
      total: get(`SELECT COUNT(*) AS n FROM patients p WHERE ${sc.sql}`, ...sc.args).n,
      by_status: q('p.status'), by_modality: q('p.modality'), by_gender: q('p.gender'),
      by_professional: all(`SELECT COALESCE(u.name,'Sem profissional') AS k, u.color, COUNT(*) AS n FROM patients p LEFT JOIN users u ON u.id = p.professional_id
        WHERE p.status = 'ativo' AND ${sc.sql} GROUP BY 1 ORDER BY n DESC`, ...sc.args),
      by_age: all(`SELECT CASE WHEN birth_date IS NULL THEN 'Não informado'
          WHEN (julianday('now') - julianday(birth_date)) / 365.25 < 12 THEN 'Crianças (0–11)'
          WHEN (julianday('now') - julianday(birth_date)) / 365.25 < 18 THEN 'Adolescentes (12–17)'
          WHEN (julianday('now') - julianday(birth_date)) / 365.25 < 30 THEN 'Jovens adultos (18–29)'
          WHEN (julianday('now') - julianday(birth_date)) / 365.25 < 60 THEN 'Adultos (30–59)' ELSE 'Idosos (60+)' END AS k, COUNT(*) AS n
        FROM patients p WHERE p.status = 'ativo' AND ${sc.sql} GROUP BY 1 ORDER BY 1`, ...sc.args),
      new_by_month: all(`SELECT substr(created_at,1,7) AS k, COUNT(*) AS n FROM patients p WHERE created_at >= ? AND ${sc.sql} GROUP BY 1 ORDER BY 1`, localIso(since).slice(0, 10), ...sc.args),
      by_insurance: all(`SELECT COALESCE(NULLIF(insurance,''),'Particular') AS k, COUNT(*) AS n FROM patients p WHERE p.status='ativo' AND ${sc.sql} GROUP BY 1 ORDER BY n DESC`, ...sc.args),
    });
  });
  app.get('/api/insights/sessoes', auth, need('indicadores'), (req, res) => {
    const sc = apptScope(req);
    const months = Math.max(1, Math.min(24, int(req.query.months) || 6));
    const since = new Date(); since.setMonth(since.getMonth() - months + 1, 1); const s0 = localIso(since).slice(0, 10);
    const base = `FROM appointments a LEFT JOIN patients p ON p.id = a.patient_id WHERE substr(a.start,1,10) >= ? AND substr(a.start,1,10) <= ? AND ${sc.sql}`;
    const args = [s0, today(), ...sc.args];
    const tot = get(`SELECT SUM(a.status='realizado') AS done, SUM(a.status='faltou') AS missed, SUM(a.status='cancelado') AS cancelled, COUNT(*) AS n ${base}`, ...args);
    res.json({
      months, totals: tot,
      by_month: all(`SELECT substr(a.start,1,7) AS k, SUM(a.status='realizado') AS done, SUM(a.status='faltou') AS missed, SUM(a.status IN ('cancelado','remarcado')) AS cancelled ${base} GROUP BY 1 ORDER BY 1`, ...args),
      by_weekday: all(`SELECT strftime('%w', a.start) AS k, COUNT(*) AS n ${base} AND a.status NOT IN ('cancelado','remarcado') GROUP BY 1 ORDER BY 1`, ...args),
      by_hour: all(`SELECT substr(a.start,12,2) AS k, COUNT(*) AS n ${base} AND a.status NOT IN ('cancelado','remarcado') GROUP BY 1 ORDER BY 1`, ...args),
      by_professional: all(`SELECT COALESCE(u.name,'—') AS k, u.color, SUM(a.status='realizado') AS done, SUM(a.status='faltou') AS missed ${base.replace('WHERE', 'LEFT JOIN users u ON u.id = a.professional_id WHERE')} GROUP BY 1 ORDER BY done DESC`, ...args),
      by_type: all(`SELECT a.type AS k, COUNT(*) AS n ${base} AND a.status = 'realizado' GROUP BY 1 ORDER BY n DESC`, ...args),
      by_modality: all(`SELECT a.modality AS k, COUNT(*) AS n ${base} AND a.status = 'realizado' GROUP BY 1 ORDER BY n DESC`, ...args),
    });
  });
  app.get('/api/insights/relacionamento', auth, need('indicadores'), (req, res) => {
    const sc = patientScope(req);
    const d30 = new Date(); d30.setDate(d30.getDate() - 30); const d60 = new Date(); d60.setDate(d60.getDate() - 60);
    const now = localIso(new Date());
    const rows = all(`SELECT p.id, p.name, p.social_name, p.status, p.created_at, u.name AS professional_name,
        (SELECT MAX(start) FROM appointments a WHERE a.patient_id = p.id AND a.status = 'realizado') AS last_session,
        (SELECT MIN(start) FROM appointments a WHERE a.patient_id = p.id AND a.start >= ? AND a.status IN ('agendado','confirmado')) AS next_session,
        (SELECT COUNT(*) FROM appointments a WHERE a.patient_id = p.id AND a.status = 'faltou' AND a.start >= ?) AS recent_missed
      FROM patients p LEFT JOIN users u ON u.id = p.professional_id WHERE ${sc.sql}`, now, localIso(d60), ...sc.args);
    const out = {
      no_return: rows.filter((r) => r.status === 'ativo' && !r.next_session && (!r.last_session || r.last_session < localIso(d30))),
      frequent_absence: rows.filter((r) => r.recent_missed >= 2).sort((a, b) => b.recent_missed - a.recent_missed),
      waiting: rows.filter((r) => r.status === 'espera').sort((a, b) => a.created_at.localeCompare(b.created_at)),
    };
    if (P.can(req.user, 'pacientes.documentos')) {
      out.birthdays = all(`SELECT id, name, social_name, birth_date FROM patients p WHERE birth_date IS NOT NULL AND status <> 'inativo' AND ${sc.sql}`, ...sc.args)
        .map((p) => { const b = new Date(p.birth_date); const n = new Date(); let next = new Date(n.getFullYear(), b.getMonth(), b.getDate()); if (next < new Date(n.getFullYear(), n.getMonth(), n.getDate())) next.setFullYear(n.getFullYear() + 1); return { ...p, next: localIso(next).slice(0, 10), days: Math.round((next - new Date(n.getFullYear(), n.getMonth(), n.getDate())) / 864e5) }; })
        .filter((p) => p.days <= 30).sort((a, b) => a.days - b.days);
    }
    res.json(out);
  });
  app.get('/api/insights/pagamentos', auth, need('financeiro'), (req, res) => {
    const { from: f0, to: t0 } = monthRange();
    const from = dateParam(req.query.from, f0); const to = dateParam(req.query.to, t0);
    const sc = apptScope(req);
    const rows = all(`${APPT_SELECT} WHERE a.status = 'realizado' AND a.patient_id IS NOT NULL AND substr(a.start,1,10) BETWEEN ? AND ? AND ${sc.sql} ORDER BY a.start DESC`, from, to, ...sc.args)
      .map((a) => {
        const t = get('SELECT amount_cents, status FROM transactions WHERE appointment_id = ? ORDER BY id DESC LIMIT 1', a.id);
        const billed = !t && get("SELECT 1 FROM patients WHERE id = ? AND billing_mode IN ('mensal','pacote','isento')", a.patient_id);
        return { ...a, amount_cents: t ? t.amount_cents : a.patient_fee_cents, pay: t ? t.status : billed ? 'mensal' : 'sem_cobranca' };
      });
    const sum = (k) => rows.filter((r) => r.pay === k).reduce((s, r) => s + (r.amount_cents || 0), 0);
    res.json({ from, to, rows, totals: { pago: sum('pago'), pendente: sum('pendente'), sem_cobranca: sum('sem_cobranca'), n: rows.length } });
  });
  app.get('/api/insights/financeiro-paciente', auth, need('financeiro'), (req, res) => {
    const y = /^\d{4}$/.test(req.query.year || '') ? req.query.year : today().slice(0, 4);
    const sc = patientScope(req);
    res.json({ year: y, rows: all(`SELECT p.id, p.name, p.social_name, p.insurance, u.name AS professional_name,
        (SELECT COUNT(*) FROM appointments a WHERE a.patient_id = p.id AND a.status = 'realizado' AND substr(a.start,1,4) = ?) AS sessions,
        (SELECT COALESCE(SUM(amount_cents),0) FROM transactions t WHERE t.patient_id = p.id AND t.kind='receita' AND t.status <> 'cancelado' AND substr(t.due_date,1,4) = ?) AS billed,
        (SELECT COALESCE(SUM(amount_cents),0) FROM transactions t WHERE t.patient_id = p.id AND t.kind='receita' AND t.status = 'pago' AND substr(t.paid_at,1,4) = ?) AS received,
        (SELECT COALESCE(SUM(amount_cents),0) FROM transactions t WHERE t.patient_id = p.id AND t.kind='receita' AND t.status = 'pendente') AS pending
      FROM patients p LEFT JOIN users u ON u.id = p.professional_id WHERE ${sc.sql} ORDER BY received DESC, p.name`, y, y, y, ...sc.args).filter((r) => r.sessions || r.billed || r.received || r.pending) });
  });
  app.get('/api/insights/recibo-anual', auth, need('financeiro'), (req, res) => {
    const y = /^\d{4}$/.test(req.query.year || '') ? req.query.year : String(Number(today().slice(0, 4)) - 1);
    const p = loadPatient(req, req.query.patient_id);
    const payments = all(`SELECT t.id, t.paid_at, t.amount_cents, t.description, t.method FROM transactions t
      WHERE t.patient_id = ? AND t.kind='receita' AND t.status='pago' AND substr(t.paid_at,1,4) = ? ORDER BY t.paid_at`, p.id, y);
    const prof = get('SELECT name, title, register_number, cpf FROM users WHERE id = ?', p.professional_id) || get("SELECT name, title, register_number, cpf FROM users WHERE role='admin' ORDER BY id LIMIT 1");
    audit(req, 'recibo_anual_emitido', 'patient', p.id, y);
    res.json({ year: y, patient: { id: p.id, name: p.name, cpf: p.cpf, guardian_name: p.guardian_name }, professional: prof, settings: settingsObj(),
      payments, total: payments.reduce((s, x) => s + x.amount_cents, 0) });
  });
  app.get('/api/receipts/:id', auth, need('financeiro'), (req, res) => {
    const t = get(`${TX_SELECT} WHERE t.id = ?`, int(req.params.id)) || fail(404, 'Lançamento não encontrado.');
    if (t.kind !== 'receita') fail(400, 'Recibos são emitidos apenas para receitas.');
    if (t.patient_id) loadPatient(req, t.patient_id);
    const p = t.patient_id ? get('SELECT name, cpf, guardian_name, professional_id FROM patients WHERE id = ?', t.patient_id) : null;
    const prof = get('SELECT name, title, register_number, cpf FROM users WHERE id = ?', t.professional_id || (p && p.professional_id)) || get("SELECT name, title, register_number, cpf FROM users WHERE role='admin' ORDER BY id LIMIT 1");
    audit(req, 'recibo_emitido', 'transaction', t.id);
    res.json({ tx: t, patient: p, professional: prof, settings: settingsObj() });
  });
  app.get('/api/insights/sessoes-lista', auth, need('agenda'), (req, res) => {
    const { from: f0, to: t0 } = monthRange();
    const from = dateParam(req.query.from, f0); const to = dateParam(req.query.to, t0);
    const sc = apptScope(req); const where = ['substr(a.start,1,10) BETWEEN ? AND ?', sc.sql]; const args = [from, to, ...sc.args];
    if (req.query.status) { where.push('a.status = ?'); args.push(String(req.query.status)); }
    if (req.query.professional_id) { where.push('a.professional_id = ?'); args.push(int(req.query.professional_id)); }
    res.json(all(`${APPT_SELECT} WHERE ${where.join(' AND ')} ORDER BY a.start DESC LIMIT 2000`, ...args));
  });

  /* =====================================================================
     EXPORTAR / IMPORTAR
     ===================================================================== */
  const csvCell = (v) => { const s = v === null || v === undefined ? '' : String(v); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const toCsv = (rows, cols) => `﻿${cols.map((c2) => c2[1]).join(';')}\r\n${rows.map((r) => cols.map(([k, , f]) => csvCell(f ? f(r[k], r) : r[k])).join(';')).join('\r\n')}`;
  const brl = (v) => ((v || 0) / 100).toFixed(2).replace('.', ',');
  const EXPORTS = {
    pacientes: () => [all(`SELECT p.*, u.name AS professional_name FROM patients p LEFT JOIN users u ON u.id = p.professional_id ORDER BY p.name`), [
      ['id', 'ID'], ['name', 'Nome'], ['social_name', 'Nome social'], ['birth_date', 'Nascimento'], ['gender', 'Gênero'], ['cpf', 'CPF'], ['rg', 'RG'],
      ['phone', 'Telefone'], ['email', 'E-mail'], ['address', 'Endereço'], ['guardian_name', 'Responsável'], ['guardian_phone', 'Tel. responsável'],
      ['status', 'Situação'], ['modality', 'Modalidade'], ['professional_name', 'Profissional'], ['insurance', 'Convênio'], ['session_fee_cents', 'Valor sessão', brl], ['created_at', 'Cadastro']]],
    sessoes: () => [all(`${APPT_SELECT} ORDER BY a.start`), [['id', 'ID'], ['start', 'Início'], ['end', 'Término'], ['patient_name', 'Paciente'], ['title', 'Título'],
      ['professional_name', 'Profissional'], ['type', 'Tipo'], ['modality', 'Modalidade'], ['status', 'Situação'], ['room_name', 'Sala'], ['group_name', 'Grupo'], ['payment_status', 'Pagamento']]],
    financeiro: () => [all(`${TX_SELECT} ORDER BY t.due_date`), [['id', 'ID'], ['kind', 'Tipo'], ['description', 'Descrição'], ['category', 'Categoria'], ['amount_cents', 'Valor', brl],
      ['due_date', 'Vencimento'], ['paid_at', 'Pagamento'], ['status', 'Situação'], ['method', 'Forma'], ['patient_name', 'Paciente'], ['payer', 'Pagador'], ['fiscal_status', 'Doc. fiscal'], ['fiscal_number', 'Nº doc. fiscal']]],
  };
  app.get('/api/export/:kind', auth, adminOnly, (req, res) => {
    const kind = String(req.params.kind);
    if (kind === 'backup') {
      const tables = ['users', 'patients', 'appointments', 'reports', 'anamneses', 'transactions', 'groups', 'group_members', 'services', 'rooms', 'room_tenants', 'room_bookings', 'booking_requests', 'settings'];
      const data = {};
      for (const t of tables) data[t] = all(`SELECT * FROM ${t}`).map((r) => { const { password_hash, ...rest } = r; return t === 'users' ? rest : r; });
      audit(req, 'backup_exportado');
      res.set('Content-Disposition', `attachment; filename="backup-${today()}.json"`);
      return res.json({ generated_at: new Date().toISOString(), note: 'Campos clínicos permanecem criptografados; guarde também o arquivo .secret.key.', data });
    }
    const def = EXPORTS[kind] || fail(404, 'Tipo de exportação inválido.');
    const [rows, cols] = def();
    audit(req, 'registros_exportados', null, null, kind);
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="${kind}-${today()}.csv"` });
    res.send(toCsv(rows, cols));
  });
  app.post('/api/import/pacientes', auth, adminOnly, (req, res) => {
    const rows = Array.isArray(req.body?.rows) ? req.body.rows.slice(0, 5000) : fail(400, 'Nenhum registro enviado.');
    let created = 0; let skipped = 0;
    const normDate = (v) => { const s = String(v || '').trim(); let m = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(s); if (m) return `${m[3]}-${m[2]}-${m[1]}`; m = /^\d{4}-\d{2}-\d{2}$/.exec(s); return m ? s : null; };
    tx(() => {
      for (const r of rows) {
        const name = str(r.name, 160); if (!name) { skipped++; continue; }
        const cpf = str(r.cpf, 20);
        if ((cpf && get('SELECT id FROM patients WHERE cpf = ?', cpf)) || get('SELECT id FROM patients WHERE name = ? COLLATE NOCASE AND COALESCE(birth_date,"") = COALESCE(?, "")', name, normDate(r.birth_date))) { skipped++; continue; }
        run(`INSERT INTO patients (name, social_name, birth_date, cpf, phone, email, address, status, modality, professional_id, session_fee_cents)
          VALUES (?,?,?,?,?,?,?,?,?,?,?)`, name, str(r.social_name, 160), normDate(r.birth_date), cpf, str(r.phone, 40), str(r.email, 160), str(r.address, 400),
        ['ativo', 'espera', 'alta', 'inativo'].includes(String(r.status || '').toLowerCase()) ? String(r.status).toLowerCase() : 'ativo',
        String(r.modality || '').toLowerCase() === 'online' ? 'online' : 'presencial', req.user.id, cents(r.session_fee || 0));
        created++;
      }
    });
    audit(req, 'registros_importados', null, null, `pacientes: ${created}`);
    res.json({ created, skipped });
  });
};

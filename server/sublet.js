'use strict';
/**
 * Sublocação de salas: sublocatários (com cor própria), agenda de reservas por sala,
 * valores por sala definidos pela administração e fechamento mensal com lançamento no financeiro.
 */
const crypto = require('crypto');

/* Cores harmoniosas e bem distintas entre si, para identificar cada sublocatário na agenda */
const TENANT_COLORS = [
  '#5f8f75', '#b86b5e', '#6d8ea0', '#c39a4e', '#8a6fa8', '#4f8a8b', '#c07a95', '#7d9a4a',
  '#a0704a', '#5a6fb0', '#b8894a', '#4d7c5f', '#a35f7a', '#6a9cc0', '#9a8a3a', '#7f5f9e',
  '#c4705a', '#3f8f9f', '#8f6f5a', '#5c8a3c',
];

module.exports = function sublet(app, c) {
  const { all, get, run, tx, P, audit, fail, str, int, cents, auth, need, adminOnly, localIso } = c;

  const TENANT_SELECT = `SELECT t.*, u.name AS user_name,
      (SELECT COUNT(*) FROM room_bookings b WHERE b.tenant_id = t.id AND b.status = 'reservado' AND b.start >= ?) AS upcoming
    FROM room_tenants t LEFT JOIN users u ON u.id = t.user_id`;
  const BOOKING_SELECT = `SELECT b.*, t.name AS tenant_name, t.color AS tenant_color, t.profession AS tenant_profession, t.user_id AS tenant_user_id,
      r.name AS room_name
    FROM room_bookings b JOIN room_tenants t ON t.id = b.tenant_id JOIN rooms r ON r.id = b.room_id`;
  const nowIso = () => localIso(new Date());
  const isTime = (v) => /^\d{2}:\d{2}$/.test(v || '');
  const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
  const hoursOf = (s, e) => Math.max(0, (new Date(e) - new Date(s)) / 36e5);
  const addDays = (iso, n) => { const d = new Date(iso); d.setDate(d.getDate() + n); return localIso(d); };

  /* quem vê valores: administração, quem edita a sublocação ou quem tem acesso ao financeiro.
     O sublocatário vinculado a um usuário sempre vê os próprios valores. */
  const seesMoney = (req) => P.can(req.user, 'salas', 'edit') || P.can(req.user, 'financeiro', 'view');
  const shapeBooking = (req, b) => (seesMoney(req) || b.tenant_user_id === req.user.id ? b
    : { ...b, price_cents: null, payment_status: null, paid_at: null, transaction_id: null });
  const shapeTenant = (req, t) => (seesMoney(req) || t.user_id === req.user.id ? t
    : { ...t, custom_rate_cents: null, document: null, notes: null });

  const usedColors = (exceptId = 0) => all("SELECT color FROM room_tenants WHERE active = 1 AND id <> ?", exceptId).map((r) => r.color.toLowerCase());
  const freeColor = (exceptId = 0) => {
    const used = new Set(usedColors(exceptId));
    const c0 = TENANT_COLORS.find((x) => !used.has(x));
    if (c0) return c0;
    // todas as cores da paleta já usadas: gera um tom novo e distante
    const hue = (used.size * 137.508) % 360;
    return hslHex(hue, 32, 48);
  };
  function hslHex(h, s, l) {
    s /= 100; l /= 100;
    const k = (n) => (n + h / 30) % 12; const a = s * Math.min(l, 1 - l);
    const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1))))).toString(16).padStart(2, '0');
    return `#${f(0)}${f(8)}${f(4)}`;
  }

  /* ----- sublocatários ----- */
  app.get('/api/sublet/colors', auth, need('salas'), (req, res) => {
    const used = all('SELECT id, name, color FROM room_tenants WHERE active = 1');
    res.json({ palette: TENANT_COLORS, used, suggestion: freeColor(int(req.query.except) || 0) });
  });
  app.get('/api/sublet/tenants', auth, need('salas'), (req, res) => {
    res.json(all(`${TENANT_SELECT} ORDER BY t.active DESC, t.name COLLATE NOCASE`, nowIso()).map((t) => shapeTenant(req, t)));
  });
  function tenantData(req, b, id = 0) {
    const name = str(b.name, 120) || fail(400, 'Informe o nome de quem vai sublocar.');
    let color = String(b.color || '').toLowerCase();
    if (!/^#[0-9a-f]{6}$/.test(color)) color = freeColor(id);
    const active = b.active === false ? 0 : 1;
    if (active) {
      const dup = get('SELECT name FROM room_tenants WHERE active = 1 AND lower(color) = ? AND id <> ?', color, id);
      if (dup) fail(409, `Essa cor já identifica ${dup.name}. Escolha outra para não confundir na agenda.`);
    }
    const userId = int(b.user_id);
    if (userId && !get('SELECT 1 FROM users WHERE id = ?', userId)) fail(400, 'Usuário não encontrado.');
    return [name, str(b.profession, 80), str(b.document, 30), str(b.phone, 40), str(b.email, 120), color, userId || null,
      b.custom_rate === '' || b.custom_rate === null || b.custom_rate === undefined ? null : cents(b.custom_rate), str(b.notes, 1000), active];
  }
  app.post('/api/sublet/tenants', auth, need('salas', 'edit'), (req, res) => {
    const d = tenantData(req, req.body || {});
    const r = run(`INSERT INTO room_tenants (name, profession, document, phone, email, color, user_id, custom_rate_cents, notes, active)
      VALUES (?,?,?,?,?,?,?,?,?,?)`, ...d);
    audit(req, 'create', 'room_tenant', r.lastInsertRowid, d[0]);
    res.json(get(`${TENANT_SELECT} WHERE t.id = ?`, nowIso(), r.lastInsertRowid));
  });
  app.put('/api/sublet/tenants/:id', auth, need('salas', 'edit'), (req, res) => {
    const id = int(req.params.id); get('SELECT id FROM room_tenants WHERE id = ?', id) || fail(404, 'Sublocatário não encontrado.');
    const d = tenantData(req, req.body || {}, id);
    run(`UPDATE room_tenants SET name=?, profession=?, document=?, phone=?, email=?, color=?, user_id=?, custom_rate_cents=?, notes=?, active=? WHERE id=?`, ...d, id);
    audit(req, 'update', 'room_tenant', id, d[0]);
    res.json(get(`${TENANT_SELECT} WHERE t.id = ?`, nowIso(), id));
  });
  app.delete('/api/sublet/tenants/:id', auth, need('salas', 'edit'), (req, res) => {
    const id = int(req.params.id);
    const t = get('SELECT * FROM room_tenants WHERE id = ?', id) || fail(404, 'Sublocatário não encontrado.');
    if (get("SELECT 1 FROM room_bookings WHERE tenant_id = ? AND payment_status = 'pago'", id)) {
      run('UPDATE room_tenants SET active = 0 WHERE id = ?', id);
      audit(req, 'deactivate', 'room_tenant', id, t.name);
      return res.json({ ok: true, deactivated: true });
    }
    run('DELETE FROM room_tenants WHERE id = ?', id);
    audit(req, 'delete', 'room_tenant', id, t.name);
    res.json({ ok: true });
  });

  /* ----- salas disponíveis para sublocação ----- */
  app.get('/api/sublet/rooms', auth, need('salas'), (req, res) => {
    const rows = all('SELECT * FROM rooms WHERE active = 1 AND sublet = 1 ORDER BY name COLLATE NOCASE');
    res.json(seesMoney(req) ? rows : rows.map((r) => ({ id: r.id, name: r.name, description: r.description, period_hours: r.period_hours })));
  });

  /* ----- agenda ----- */
  app.get('/api/sublet/bookings', auth, need('salas'), (req, res) => {
    const from = isDate(req.query.from) ? req.query.from : nowIso().slice(0, 10);
    const to = isDate(req.query.to) ? req.query.to : from;
    const where = ['b.start < ?', 'b.end > ?']; const args = [`${to}T23:59`, `${from}T00:00`];
    if (int(req.query.room_id)) { where.push('b.room_id = ?'); args.push(int(req.query.room_id)); }
    if (int(req.query.tenant_id)) { where.push('b.tenant_id = ?'); args.push(int(req.query.tenant_id)); }
    if (req.query.status !== 'todos') where.push("b.status = 'reservado'");
    const bookings = all(`${BOOKING_SELECT} WHERE ${where.join(' AND ')} ORDER BY b.start`, ...args).map((b) => shapeBooking(req, b));
    // atendimentos da própria clínica nas mesmas salas (sem dados do paciente)
    const clinic = all(`SELECT a.id, a.room_id, a.start, a.end, u.name AS professional_name, u.color AS professional_color
      FROM appointments a LEFT JOIN users u ON u.id = a.professional_id
      WHERE a.room_id IS NOT NULL AND a.status NOT IN ('cancelado','remarcado') AND a.start < ? AND a.end > ?
      ${int(req.query.room_id) ? 'AND a.room_id = ?' : ''} ORDER BY a.start`, ...args.slice(0, 2), ...(int(req.query.room_id) ? [int(req.query.room_id)] : []));
    res.json({ bookings, clinic, money: seesMoney(req) });
  });

  function priceFor(room, tenant, start, end, mode) {
    const h = hoursOf(start, end);
    if (mode === 'periodo') return room.period_rate_cents || 0;
    if (mode === 'mensal') return room.monthly_rate_cents || 0;
    const rate = tenant.custom_rate_cents != null ? tenant.custom_rate_cents : room.hourly_rate_cents || 0;
    return Math.round(rate * h);
  }
  app.post('/api/sublet/quote', auth, need('salas'), (req, res) => {
    const b = req.body || {};
    const room = get('SELECT * FROM rooms WHERE id = ?', int(b.room_id)) || fail(400, 'Escolha a sala.');
    const tenant = get('SELECT * FROM room_tenants WHERE id = ?', int(b.tenant_id)) || { custom_rate_cents: null };
    const start = `${b.date}T${b.start_time}`; const end = `${b.date}T${b.end_time}`;
    res.json({ price_cents: seesMoney(req) ? priceFor(room, tenant, start, end, b.price_mode) : null, hours: hoursOf(start, end) });
  });

  function conflicts(roomId, occ, ignore = { ids: [] }) {
    const out = [];
    for (const o of occ) {
      const ph = ignore.ids.length ? `AND b.id NOT IN (${ignore.ids.map(() => '?').join(',')})` : '';
      const b = get(`SELECT b.start, t.name FROM room_bookings b JOIN room_tenants t ON t.id = b.tenant_id
        WHERE b.room_id = ? AND b.status = 'reservado' AND b.start < ? AND b.end > ? ${ph} LIMIT 1`, roomId, o.end, o.start, ...ignore.ids);
      const a = b ? null : get(`SELECT a.start, u.name FROM appointments a LEFT JOIN users u ON u.id = a.professional_id
        WHERE a.room_id = ? AND a.status NOT IN ('cancelado','remarcado') AND a.start < ? AND a.end > ? LIMIT 1`, roomId, o.end, o.start);
      const hit = b || a;
      if (hit) out.push({ start: o.start, who: b ? b.name : `atendimento da clínica${a.name ? ` (${a.name})` : ''}` });
    }
    return out;
  }
  const failX = (status, msg, extra) => { try { fail(status, msg); } catch (e) { e.extra = extra; throw e; } };
  const fmtBr = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)} às ${iso.slice(11, 16)}`;
  function bookingInput(b) {
    const room = get('SELECT * FROM rooms WHERE id = ? AND active = 1', int(b.room_id)) || fail(400, 'Escolha a sala.');
    const tenant = get('SELECT * FROM room_tenants WHERE id = ?', int(b.tenant_id)) || fail(400, 'Escolha quem vai sublocar.');
    if (!isDate(b.date) || !isTime(b.start_time) || !isTime(b.end_time)) fail(400, 'Informe data e horários.');
    const start = `${b.date}T${b.start_time}`; const end = `${b.date}T${b.end_time}`;
    if (end <= start) fail(400, 'O horário de término precisa ser depois do início.');
    const mode = ['hora', 'periodo', 'mensal', 'combinado'].includes(b.price_mode) ? b.price_mode : 'hora';
    return { room, tenant, start, end, mode };
  }

  app.post('/api/sublet/bookings', auth, need('salas', 'edit'), (req, res) => {
    const b = req.body || {};
    const { room, tenant, start, end, mode } = bookingInput(b);
    const weeks = Math.max(0, Math.min(int(b.repeat_weeks) || 0, 52));
    let occ = [...Array(weeks + 1)].map((_, i) => ({ start: addDays(start, 7 * i), end: addDays(end, 7 * i) }));
    const busy = conflicts(room.id, occ);
    if (busy.length && !['skip', 'all'].includes(b.on_conflict)) {
      failX(409, `${room.name} já está ocupada em ${busy.length} data(s): ${busy.slice(0, 4).map((x) => `${fmtBr(x.start)} (${x.who})`).join('; ')}${busy.length > 4 ? '…' : ''}.`, { busy, total: occ.length });
    }
    if (b.on_conflict === 'skip') { const set = new Set(busy.map((x) => x.start)); occ = occ.filter((o) => !set.has(o.start)); }
    if (!occ.length) fail(409, 'Todas as datas escolhidas já estão ocupadas.');
    const manual = mode === 'combinado' || b.price_manual === true || b.price_manual === 'true';
    const series = occ.length > 1 ? crypto.randomBytes(8).toString('hex') : null;
    const paid = b.payment_status === 'pago' && seesMoney(req);
    const ids = tx(() => occ.map((o) => {
      const price = manual ? cents(b.price) : priceFor(room, tenant, o.start, o.end, mode);
      return run(`INSERT INTO room_bookings (room_id, tenant_id, start, end, price_cents, price_mode, price_manual, payment_status, paid_at, series_id, notes, created_by)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, room.id, tenant.id, o.start, o.end, seesMoney(req) ? price : priceFor(room, tenant, o.start, o.end, mode), mode, manual ? 1 : 0,
      paid ? 'pago' : 'pendente', paid ? nowIso().slice(0, 10) : null, series, str(b.notes, 1000), req.user.id).lastInsertRowid;
    }));
    audit(req, 'create', 'room_booking', ids[0], `${tenant.name} · ${room.name} · ${ids.length} reserva(s)`);
    res.json({ ok: true, ids, created: ids.length, skipped: busy.length && b.on_conflict === 'skip' ? busy.length : 0 });
  });

  const loadBooking = (id) => get(`${BOOKING_SELECT} WHERE b.id = ?`, int(id)) || fail(404, 'Reserva não encontrada.');
  const scopeIds = (bk, scope) => (scope === 'future' && bk.series_id
    ? all("SELECT id, start FROM room_bookings WHERE series_id = ? AND start >= ? AND status = 'reservado' ORDER BY start", bk.series_id, bk.start)
    : [{ id: bk.id, start: bk.start }]);

  app.put('/api/sublet/bookings/:id', auth, need('salas', 'edit'), (req, res) => {
    const bk = loadBooking(req.params.id); const b = req.body || {};
    const { room, tenant, start, end, mode } = bookingInput(b);
    const targets = scopeIds(bk, b.scope);
    // desloca as demais ocorrências da série pela mesma diferença de dia/horário
    const dStart = new Date(start) - new Date(bk.start); const dur = new Date(end) - new Date(start);
    const occ = targets.map((t) => { const s = new Date(new Date(t.start).getTime() + dStart); return { id: t.id, start: localIso(s), end: localIso(new Date(s.getTime() + dur)) }; });
    const busy = conflicts(room.id, occ, { ids: occ.map((o) => o.id) });
    if (busy.length && b.on_conflict !== 'all') {
      failX(409, `${room.name} já está ocupada: ${busy.slice(0, 4).map((x) => `${fmtBr(x.start)} (${x.who})`).join('; ')}.`, { busy, total: occ.length, noSkip: true });
    }
    const manual = mode === 'combinado' || b.price_manual === true || b.price_manual === 'true';
    const money = seesMoney(req);
    tx(() => occ.forEach((o) => {
      const cur = get('SELECT * FROM room_bookings WHERE id = ?', o.id);
      const price = !money ? cur.price_cents : manual ? cents(b.price) : priceFor(room, tenant, o.start, o.end, mode);
      const pay = money && ['pago', 'pendente'].includes(b.payment_status) ? b.payment_status : cur.payment_status;
      run(`UPDATE room_bookings SET room_id=?, tenant_id=?, start=?, end=?, price_cents=?, price_mode=?, price_manual=?, payment_status=?, paid_at=?, notes=? WHERE id=?`,
        room.id, tenant.id, o.start, o.end, price, mode, manual ? 1 : 0, pay, pay === 'pago' ? cur.paid_at || nowIso().slice(0, 10) : null, str(b.notes, 1000), o.id);
    }));
    audit(req, 'update', 'room_booking', bk.id, `${occ.length} reserva(s)`);
    res.json({ ok: true, updated: occ.length });
  });

  app.post('/api/sublet/bookings/:id/cancel', auth, need('salas', 'edit'), (req, res) => {
    const bk = loadBooking(req.params.id);
    const targets = scopeIds(bk, req.body?.scope);
    tx(() => targets.forEach((t) => run("UPDATE room_bookings SET status = 'cancelado' WHERE id = ? AND payment_status <> 'pago'", t.id)));
    audit(req, 'cancel', 'room_booking', bk.id, `${targets.length} reserva(s)`);
    res.json({ ok: true, cancelled: targets.length });
  });
  app.delete('/api/sublet/bookings/:id', auth, need('salas', 'edit'), (req, res) => {
    const bk = loadBooking(req.params.id);
    const targets = scopeIds(bk, req.body?.scope);
    tx(() => targets.forEach((t) => run("DELETE FROM room_bookings WHERE id = ? AND payment_status <> 'pago'", t.id)));
    audit(req, 'delete', 'room_booking', bk.id, `${targets.length} reserva(s)`);
    res.json({ ok: true });
  });
  app.post('/api/sublet/bookings/:id/pay', auth, need('salas', 'edit'), (req, res) => {
    if (!seesMoney(req)) fail(403, 'Sem acesso aos valores.');
    const bk = loadBooking(req.params.id);
    const paid = req.body?.paid !== false;
    run('UPDATE room_bookings SET payment_status = ?, paid_at = ? WHERE id = ?', paid ? 'pago' : 'pendente', paid ? nowIso().slice(0, 10) : null, bk.id);
    if (bk.transaction_id && paid) run("UPDATE transactions SET status = 'pago', paid_at = COALESCE(paid_at, ?) WHERE id = ? AND NOT EXISTS (SELECT 1 FROM room_bookings WHERE transaction_id = ? AND payment_status <> 'pago')", nowIso().slice(0, 10), bk.transaction_id, bk.transaction_id);
    audit(req, paid ? 'pay' : 'unpay', 'room_booking', bk.id, bk.tenant_name);
    res.json({ ok: true });
  });

  /* ----- fechamento mensal ----- */
  const monthOf = (m) => {
    const mm = /^\d{4}-\d{2}$/.test(m || '') ? m : nowIso().slice(0, 7);
    const [y, mo] = mm.split('-').map(Number);
    return { month: mm, from: `${mm}-01T00:00`, to: `${mm}-${String(new Date(y, mo, 0).getDate()).padStart(2, '0')}T23:59`, days: new Date(y, mo, 0).getDate() };
  };
  app.get('/api/sublet/summary', auth, need('salas'), (req, res) => {
    const m = monthOf(req.query.month);
    const money = seesMoney(req);
    const rows = all(`${BOOKING_SELECT} WHERE b.status = 'reservado' AND b.start >= ? AND b.start <= ? ORDER BY b.start`, m.from, m.to);
    const tenants = {}; const rooms = {};
    for (const b of rows) {
      const h = hoursOf(b.start, b.end);
      const t = tenants[b.tenant_id] ||= { tenant_id: b.tenant_id, name: b.tenant_name, color: b.tenant_color, profession: b.tenant_profession, user_id: b.tenant_user_id, count: 0, hours: 0, total: 0, paid: 0, pending: 0, launched: 0 };
      t.count++; t.hours += h; t.total += b.price_cents; t[b.payment_status === 'pago' ? 'paid' : 'pending'] += b.price_cents;
      if (b.transaction_id) t.launched += b.price_cents;
      const r = rooms[b.room_id] ||= { room_id: b.room_id, name: b.room_name, count: 0, hours: 0, total: 0 };
      r.count++; r.hours += h; r.total += b.price_cents;
    }
    // ocupação: horas reservadas sobre as horas úteis do mês (seg–sáb, 7h–22h)
    let open = 0; for (let d = 1; d <= m.days; d++) { const wd = new Date(`${m.month}-${String(d).padStart(2, '0')}T12:00`).getDay(); if (wd !== 0) open += 15; }
    const allRooms = all('SELECT id, name FROM rooms WHERE active = 1 AND sublet = 1 ORDER BY name COLLATE NOCASE')
      .map((r) => ({ ...(rooms[r.id] || { room_id: r.id, name: r.name, count: 0, hours: 0, total: 0 }), occupancy: Math.round(((rooms[r.id]?.hours || 0) / open) * 1000) / 10 }));
    const own = (t) => money || t.user_id === req.user.id;
    res.json({ month: m.month, money,
      tenants: Object.values(tenants).sort((a, b) => b.hours - a.hours).map((t) => (own(t) ? t : { ...t, total: null, paid: null, pending: null, launched: null })),
      rooms: allRooms.map((r) => (money ? r : { ...r, total: null })) });
  });

  /* lança no financeiro o valor do mês de um sublocatário (uma receita) e, se pedido, já marca como pago */
  app.post('/api/sublet/close', auth, need('salas', 'edit'), need('financeiro', 'edit'), (req, res) => {
    const m = monthOf(req.body?.month);
    const tenant = get('SELECT * FROM room_tenants WHERE id = ?', int(req.body?.tenant_id)) || fail(400, 'Sublocatário não encontrado.');
    const rows = all(`SELECT * FROM room_bookings WHERE tenant_id = ? AND status = 'reservado' AND start >= ? AND start <= ? AND transaction_id IS NULL`, tenant.id, m.from, m.to);
    if (!rows.length) fail(400, 'Não há reservas deste mês ainda sem lançamento.');
    const paidNow = req.body?.paid === true;
    const [y, mo] = m.month.split('-');
    const due = isDate(req.body?.due_date) ? req.body.due_date : `${m.month}-${String(new Date(+y, +mo, 0).getDate()).padStart(2, '0')}`;
    const today = nowIso().slice(0, 10);
    // reservas já pagas viram uma receita paga; as demais, uma receita a receber (ou paga, se "já recebi")
    const groups = paidNow ? [{ status: 'pago', list: rows }]
      : [{ status: 'pago', list: rows.filter((b) => b.payment_status === 'pago') }, { status: 'pendente', list: rows.filter((b) => b.payment_status !== 'pago') }];
    const out = tx(() => groups.filter((g) => g.list.length).map((g) => {
      const total = g.list.reduce((sum, b) => sum + b.price_cents, 0);
      const n = g.list.length;
      const t = run(`INSERT INTO transactions (kind, description, category, amount_cents, due_date, paid_at, status, method, payer, billing_ref, created_by)
        VALUES ('receita', ?, 'Sublocação de salas', ?, ?, ?, ?, ?, ?, ?, ?)`,
      `Sublocação de sala — ${tenant.name} — ${mo}/${y} (${n} reserva${n > 1 ? 's' : ''}${g.status === 'pago' && !paidNow ? ', já pagas' : ''})`, total,
      g.status === 'pago' ? (g.list.map((b) => b.paid_at).filter(Boolean).sort().pop() || today) : due,
      g.status === 'pago' ? (g.list.map((b) => b.paid_at).filter(Boolean).sort().pop() || today) : null, g.status, str(req.body?.method, 30), tenant.name, `sublet:${tenant.id}:${m.month}`, req.user.id).lastInsertRowid;
      for (const b of g.list) run('UPDATE room_bookings SET transaction_id = ?, payment_status = ?, paid_at = ? WHERE id = ?', t, g.status, g.status === 'pago' ? b.paid_at || today : null, b.id);
      return { id: t, total, status: g.status };
    }));
    audit(req, 'close', 'room_tenant', tenant.id, `${m.month}: ${rows.length} reservas`);
    res.json({ ok: true, transactions: out, total_cents: out.reduce((sum, t) => sum + t.total, 0) });
  });

  /* valores das salas (somente administração), com opção de aplicar às reservas futuras ainda não pagas */
  app.put('/api/sublet/rooms/:id/prices', auth, adminOnly, (req, res) => {
    const room = get('SELECT * FROM rooms WHERE id = ?', int(req.params.id)) || fail(404, 'Sala não encontrada.');
    const b = req.body || {};
    const ph = Math.max(1, Math.min(int(b.period_hours) || room.period_hours || 4, 12));
    run('UPDATE rooms SET hourly_rate_cents = ?, period_rate_cents = ?, period_hours = ?, monthly_rate_cents = ? WHERE id = ?',
      cents(b.hourly_rate), cents(b.period_rate), ph, cents(b.monthly_rate), room.id);
    let updated = 0;
    if (b.apply_future) {
      const fresh = get('SELECT * FROM rooms WHERE id = ?', room.id);
      const rows = all(`SELECT b.*, t.custom_rate_cents FROM room_bookings b JOIN room_tenants t ON t.id = b.tenant_id
        WHERE b.room_id = ? AND b.start >= ? AND b.status = 'reservado' AND b.payment_status = 'pendente' AND b.transaction_id IS NULL AND b.price_manual = 0`, room.id, nowIso());
      tx(() => rows.forEach((r) => { run('UPDATE room_bookings SET price_cents = ? WHERE id = ?', priceFor(fresh, r, r.start, r.end, r.price_mode), r.id); updated++; }));
    }
    audit(req, 'update', 'room_prices', room.id, `${room.name}${updated ? ` · ${updated} reservas atualizadas` : ''}`);
    res.json({ ok: true, updated });
  });
};

module.exports.TENANT_COLORS = TENANT_COLORS;

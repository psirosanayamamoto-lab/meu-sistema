'use strict';

/**
 * Documentos em PDF para o paciente preencher e assinar (ex.: contrato de psicoterapia):
 *  - a administração envia o modelo em PDF preenchível (guardado cifrado);
 *  - para cada paciente, o sistema preenche os campos já conhecidos, pode bloquear os do combinado
 *    (valor, chave PIX…) e gera um link pessoal (/d/<token>) para o paciente baixar, preencher, assinar
 *    e devolver o arquivo pelo mesmo link;
 *  - o PDF devolvido (ou anexado pela profissional) fica guardado cifrado, com data, tamanho, hash
 *    e a conferência automática (aceite marcado, campos preenchidos, assinatura digital detectada).
 */
const crypto = require('crypto');
const { PDFDocument, PDFTextField, PDFCheckBox, StandardFonts } = require('pdf-lib');

module.exports = function contratos(app, { express, all, get, run, S, P, audit, fail, str, int, auth, need, adminOnly, ip, loadPatient, patientScope, notify, settingsObj }) {
  const MAX_PDF = 25 * 1024 * 1024;
  const raw = express.raw({ type: 'application/pdf', limit: MAX_PDF });
  const hdr = (req, h) => { try { return decodeURIComponent(String(req.get(h) || '')); } catch { return ''; } };
  const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
  const isPdf = (b) => Buffer.isBuffer(b) && b.length > 100 && b.subarray(0, 1024).includes('%PDF-');
  const pad = (n) => String(n).padStart(2, '0');
  const now = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`; };
  const addDays = (n) => { const d = new Date(Date.now() + n * 864e5); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} 23:59:59`; };
  const firstName = (p) => String((p && (p.social_name || p.name)) || '').trim().split(/\s+/)[0];
  const safeJson = (t, d) => { try { return JSON.parse(t); } catch { return d; } };
  const dec = (t) => { try { return S.decrypt(t); } catch { return null; } };
  const canOpenFiles = (u) => u.role === 'admin' || P.can(u, 'pacientes.clinico', 'view');

  async function readFields(buf) {
    const doc = await PDFDocument.load(buf, { ignoreEncryption: true, updateMetadata: false });
    let form; try { form = doc.getForm(); } catch { return { doc, fields: [] }; }
    const fields = form.getFields().map((f) => ({
      name: f.getName(),
      type: f instanceof PDFTextField ? 'text' : f instanceof PDFCheckBox ? 'check' : 'other',
      page: (() => { try { const w = f.acroField.getWidgets()[0]; return doc.getPages().findIndex((p) => p.ref === w.P()) + 1; } catch { return 0; } })(),
    }));
    return { doc, form, fields, pages: doc.getPageCount(), title: doc.getTitle() || '' };
  }

  /* conferência do PDF devolvido: o que foi preenchido e se há assinatura digital */
  async function checkPdf(buf, tpl) {
    const out = { pages: 0, filled: 0, total: 0, accepted: null, signed_digital: false, signatures: 0, empty: [] };
    const s = buf.toString('latin1');
    out.signatures = (s.match(/\/ByteRange\s*\[/g) || []).length;
    out.signed_digital = out.signatures > 0;
    try {
      const { form, fields, pages } = await readFields(buf);
      out.pages = pages;
      const want = new Set((tpl && safeJson(tpl.patient_fields, null)) || []);
      for (const f of fields) {
        if (f.type === 'check') { try { const v = form.getCheckBox(f.name).isChecked(); if (/aceite|concord|ciente/i.test(f.name)) out.accepted = out.accepted || v; } catch { /* */ } continue; }
        if (f.type !== 'text' || /rubrica|assinatura_contratada/i.test(f.name)) continue;
        let v = ''; try { v = form.getTextField(f.name).getText() || ''; } catch { /* */ }
        out.total++; if (v.trim()) out.filled++; else if (!want.size || want.has(f.name)) out.empty.push(f.name);
      }
      out.empty = out.empty.slice(0, 30);
    } catch { out.unreadable = true; }
    return out;
  }

  /* ===================== modelos em PDF ===================== */
  const TPL_COLS = 'id, name, filename, size, pages, fields, patient_fields, defaults_enc, active, created_at, updated_at';
  const tplOut = (t) => ({ id: t.id, name: t.name, filename: t.filename, size: t.size, pages: t.pages, active: !!t.active, created_at: t.created_at, updated_at: t.updated_at,
    fields: safeJson(t.fields, []), patient_fields: safeJson(t.patient_fields, []), defaults: safeJson(dec(t.defaults_enc) || '{}', {}) });

  app.get('/api/pdf-templates', auth, need('pacientes'), (req, res) => {
    res.json(all(`SELECT ${TPL_COLS} FROM pdf_templates WHERE active = 1 ORDER BY name`).map(tplOut));
  });

  app.post('/api/pdf-templates', auth, adminOnly, raw, async (req, res) => {
    if (!isPdf(req.body)) fail(400, 'Envie um arquivo PDF.');
    let info; try { info = await readFields(req.body); } catch { fail(400, 'Não foi possível ler este PDF. Ele pode estar protegido por senha ou corrompido.'); }
    if (!info.fields.length) fail(400, 'Este PDF não tem campos preenchíveis. Gere o PDF com campos de formulário (ex.: no Word, Canva ou Acrobat) e envie novamente.');
    const fname = str(hdr(req, 'X-File-Name'), 200) || 'modelo.pdf';
    const name = str(hdr(req, 'X-Doc-Name'), 120) || info.title || fname.replace(/\.pdf$/i, '');
    const ins = run(`INSERT INTO pdf_templates (name, filename, size, pages, fields, patient_fields, defaults_enc, data_enc, created_by) VALUES (?,?,?,?,?,?,?,?,?)`,
      name, fname, req.body.length, info.pages, JSON.stringify(info.fields), null, S.encrypt('{}'), S.encryptBuf(req.body), req.user.id);
    const id = Number(ins.lastInsertRowid);
    audit(req, 'modelo_pdf_enviado', 'pdf_template', id, `${name} · ${info.fields.length} campos`);
    res.json(tplOut(get(`SELECT ${TPL_COLS} FROM pdf_templates WHERE id = ?`, id)));
  });

  app.put('/api/pdf-templates/:id', auth, adminOnly, (req, res) => {
    const t = get('SELECT id, fields FROM pdf_templates WHERE id = ? AND active = 1', int(req.params.id)) || fail(404, 'Modelo não encontrado.');
    const b = req.body || {};
    const names = new Set(safeJson(t.fields, []).map((f) => f.name));
    if (b.name !== undefined) run("UPDATE pdf_templates SET name = ?, updated_at = datetime('now','localtime') WHERE id = ?", str(b.name, 120) || 'Documento', t.id);
    if (b.defaults && typeof b.defaults === 'object') {
      const d = {}; for (const [k, v] of Object.entries(b.defaults)) if (names.has(k)) d[k] = str(v, 500);
      run("UPDATE pdf_templates SET defaults_enc = ?, updated_at = datetime('now','localtime') WHERE id = ?", S.encrypt(JSON.stringify(d)), t.id);
    }
    if (Array.isArray(b.patient_fields)) run('UPDATE pdf_templates SET patient_fields = ? WHERE id = ?', JSON.stringify(b.patient_fields.filter((k) => names.has(k))), t.id);
    res.json(tplOut(get(`SELECT ${TPL_COLS} FROM pdf_templates WHERE id = ?`, t.id)));
  });

  app.get('/api/pdf-templates/:id/file', auth, need('pacientes'), (req, res) => {
    const t = get('SELECT * FROM pdf_templates WHERE id = ?', int(req.params.id)) || fail(404, 'Modelo não encontrado.');
    sendPdf(res, S.decryptBuf(t.data_enc), t.filename, req.query.download === '1');
  });

  app.delete('/api/pdf-templates/:id', auth, adminOnly, (req, res) => {
    const t = get('SELECT id, name FROM pdf_templates WHERE id = ?', int(req.params.id)) || fail(404, 'Modelo não encontrado.');
    const used = get('SELECT COUNT(*) AS n FROM pdf_requests WHERE template_id = ?', t.id).n;
    if (used) run("UPDATE pdf_templates SET active = 0, updated_at = datetime('now','localtime') WHERE id = ?", t.id);
    else run('DELETE FROM pdf_templates WHERE id = ?', t.id);
    audit(req, 'modelo_pdf_removido', 'pdf_template', t.id, t.name);
    res.json({ ok: true });
  });

  function sendPdf(res, buf, filename, download) {
    const fname = String(filename || 'documento.pdf').replace(/[\\/:*?"<>|\r\n]+/g, ' ');
    res.set({ 'Content-Type': 'application/pdf', 'Content-Length': buf.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Content-Disposition': `${download ? 'attachment' : 'inline'}; filename="documento.pdf"; filename*=UTF-8''${encodeURIComponent(fname)}` });
    res.end(buf);
  }

  /* ===================== envios ao paciente ===================== */
  const REQ_SELECT = `SELECT r.id, r.patient_id, r.template_id, r.title, r.status, r.expires_at, r.opened_at, r.returned_at, r.completed_at, r.author_id,
      r.sent_sha256, r.created_at, r.updated_at, u.name AS author_name, p.name AS patient_name, p.social_name AS patient_social_name, p.professional_id,
      (SELECT COUNT(*) FROM pdf_request_files f WHERE f.request_id = r.id) AS files
    FROM pdf_requests r LEFT JOIN users u ON u.id = r.author_id JOIN patients p ON p.id = r.patient_id`;
  const expired = (r) => r.expires_at && r.expires_at < now();
  const reqOut = (r) => ({ ...r, expired: !!expired(r) && !['concluido', 'cancelado'].includes(r.status) });

  function loadReq(req, id) {
    const sc = patientScope(req);
    return get(`${REQ_SELECT} WHERE r.id = ? AND ${sc.sql}`, int(id), ...sc.args) || fail(404, 'Envio não encontrado ou fora do seu acesso.');
  }
  const canWrite = (req, r) => P.can(req.user, 'pacientes', 'edit') && (req.user.role === 'admin' || r.author_id === req.user.id || P.seesAll(req.user) || r.professional_id === req.user.id);
  const filesOf = (id) => all('SELECT id, kind, filename, size, sha256, check_json, uploaded_by, created_at, (SELECT name FROM users WHERE id = uploaded_by) AS uploader FROM pdf_request_files WHERE request_id = ? ORDER BY id', id)
    .map((f) => ({ ...f, check: safeJson(f.check_json, null), check_json: undefined }));

  app.get('/api/pdf-requests', auth, need('pacientes'), (req, res) => {
    const sc = patientScope(req);
    const pid = int(req.query.patient_id);
    res.json(all(`${REQ_SELECT} WHERE ${sc.sql} ${pid ? 'AND r.patient_id = ?' : ''} ORDER BY r.id DESC LIMIT 500`, ...sc.args, ...(pid ? [pid] : [])).map(reqOut));
  });

  app.post('/api/pdf-requests', auth, need('pacientes', 'edit'), async (req, res) => {
    const b = req.body || {};
    const p = loadPatient(req, b.patient_id);
    const t = get('SELECT * FROM pdf_templates WHERE id = ? AND active = 1', int(b.template_id)) || fail(404, 'Modelo não encontrado.');
    const { doc, form, fields } = await readFields(S.decryptBuf(t.data_enc));
    const values = b.values && typeof b.values === 'object' ? b.values : {};
    const helv = await doc.embedFont(StandardFonts.Helvetica);
    /* texto maior que o campo: reduz a fonte só o necessário (mínimo 6,5 pt) para não ficar cortado */
    const fit = (tf, text) => {
      try {
        if (tf.isMultiline()) return;
        const w = tf.acroField.getWidgets()[0].getRectangle().width - 4;
        const m = /([\d.]+)\s+Tf/.exec(tf.acroField.getDefaultAppearance() || ''); const size = (m && Number(m[1])) || 10;
        const tw = helv.widthOfTextAtSize(text, size || 10);
        if (size && tw > w) tf.setFontSize(Math.max(6.5, Math.floor((size * w / tw) * 10) / 10));
      } catch { /* mantém o tamanho do modelo */ }
    };
    const locked = new Set(Array.isArray(b.locked) ? b.locked : []);
    for (const f of fields) {
      const v = values[f.name];
      try {
        if (f.type === 'text' && v !== undefined && v !== null && String(v).trim() !== '') {
          const tf = form.getTextField(f.name); const txt = String(v).slice(0, 2000); fit(tf, txt); tf.setText(txt);
          if (locked.has(f.name)) tf.enableReadOnly();
        }
      } catch { /* campo com valor incompatível: fica em branco para o paciente */ }
    }
    const title = str(b.title, 160) || t.name;
    doc.setTitle(`${title} — ${p.name}`); doc.setModificationDate(new Date());
    let out;
    try { out = Buffer.from(await doc.save({ updateFieldAppearances: true })); } catch { fail(500, 'Não foi possível preencher o PDF. Tente sem os campos preenchidos.'); }
    const days = Math.min(90, Math.max(1, int(b.days) || 30));
    const token = S.newToken();
    const ins = run(`INSERT INTO pdf_requests (patient_id, template_id, title, token_hash, token_enc, prefill_enc, sent_enc, sent_sha256, status, expires_at, author_id)
      VALUES (?,?,?,?,?,?,?,?,?,?,?)`, p.id, t.id, title, S.sha256(token), S.encrypt(token), S.encrypt(JSON.stringify({ values, locked: [...locked] })),
      S.encryptBuf(out), sha(out), 'enviado', addDays(days), req.user.id);
    const id = Number(ins.lastInsertRowid);
    audit(req, 'documento_pdf_enviado', 'patient', p.id, `${title} · ${p.name}`);
    res.json({ ...reqOut(loadReq(req, id)), token });
  });

  app.get('/api/pdf-requests/:id', auth, need('pacientes'), (req, res) => {
    const r = loadReq(req, req.params.id);
    const raw = get('SELECT token_enc, prefill_enc FROM pdf_requests WHERE id = ?', r.id);
    res.json({ ...reqOut(r), token: ['concluido', 'cancelado'].includes(r.status) ? null : dec(raw.token_enc), prefill: safeJson(dec(raw.prefill_enc) || '{}', {}),
      files: filesOf(r.id), can_edit: canWrite(req, r), can_open: canOpenFiles(req.user) });
  });

  app.get('/api/pdf-requests/:id/sent', auth, need('pacientes'), (req, res) => {
    const r = loadReq(req, req.params.id);
    const row = get('SELECT sent_enc FROM pdf_requests WHERE id = ?', r.id);
    sendPdf(res, S.decryptBuf(row.sent_enc), `${r.title} - ${r.patient_name} (enviado).pdf`, req.query.download === '1');
  });

  app.get('/api/pdf-requests/:id/files/:fid', auth, need('pacientes'), (req, res) => {
    const r = loadReq(req, req.params.id);
    if (!canOpenFiles(req.user)) fail(403, 'O documento devolvido pode conter informações de saúde (ficha de segurança). Seu perfil não tem acesso ao prontuário.');
    const f = get('SELECT * FROM pdf_request_files WHERE id = ? AND request_id = ?', int(req.params.fid), r.id) || fail(404, 'Arquivo não encontrado.');
    let buf; try { buf = S.decryptBuf(f.data_enc); } catch { fail(500, 'Não foi possível abrir o arquivo (chave de criptografia diferente?).'); }
    audit(req, 'documento_pdf_aberto', 'patient', r.patient_id, `${r.title} · ${r.patient_name}`);
    sendPdf(res, buf, f.filename, req.query.download === '1');
  });

  async function storeFile(r, buf, kind, filename, userId) {
    const tpl = r.template_id ? get('SELECT patient_fields FROM pdf_templates WHERE id = ?', r.template_id) : null;
    const check = await checkPdf(buf, tpl);
    const ins = run('INSERT INTO pdf_request_files (request_id, kind, filename, size, sha256, check_json, data_enc, uploaded_by) VALUES (?,?,?,?,?,?,?,?)',
      r.id, kind, filename, buf.length, sha(buf), JSON.stringify(check), S.encryptBuf(buf), userId || null);
    return { id: Number(ins.lastInsertRowid), check };
  }

  /* a profissional anexa o PDF assinado (recebido por outro meio, ou já com a assinatura dela) */
  app.post('/api/pdf-requests/:id/files', auth, need('pacientes', 'edit'), raw, async (req, res) => {
    const r = loadReq(req, req.params.id);
    if (!canWrite(req, r)) fail(403, 'Sem permissão para alterar este envio.');
    if (!isPdf(req.body)) fail(400, 'Envie o documento em PDF.');
    const fname = str(hdr(req, 'X-File-Name'), 200) || `${r.title} - ${r.patient_name} (assinado).pdf`;
    const done = hdr(req, 'X-Complete') === '1';
    const f = await storeFile(r, req.body, done ? 'final' : 'paciente', fname, req.user.id);
    run(`UPDATE pdf_requests SET status = ?, ${done ? "completed_at = datetime('now','localtime')," : "returned_at = COALESCE(returned_at, datetime('now','localtime')),"} updated_at = datetime('now','localtime') WHERE id = ?`,
      done ? 'concluido' : 'devolvido', r.id);
    audit(req, 'documento_pdf_anexado', 'patient', r.patient_id, `${r.title} · ${r.patient_name}${done ? ' · concluído' : ''}`);
    res.json({ ok: true, file_id: f.id, check: f.check });
  });

  app.post('/api/pdf-requests/:id/status', auth, need('pacientes', 'edit'), (req, res) => {
    const r = loadReq(req, req.params.id);
    if (!canWrite(req, r)) fail(403, 'Sem permissão para alterar este envio.');
    const st = String((req.body || {}).status || '');
    if (st === 'concluido') {
      if (!r.files) fail(400, 'Anexe o PDF assinado antes de concluir.');
      run("UPDATE pdf_requests SET status = 'concluido', completed_at = datetime('now','localtime'), updated_at = datetime('now','localtime') WHERE id = ?", r.id);
    } else if (st === 'cancelado') {
      run("UPDATE pdf_requests SET status = 'cancelado', updated_at = datetime('now','localtime') WHERE id = ?", r.id);
    } else if (st === 'reabrir') {
      const days = Math.min(90, Math.max(1, int((req.body || {}).days) || 15));
      run("UPDATE pdf_requests SET status = ?, expires_at = ?, completed_at = NULL, updated_at = datetime('now','localtime') WHERE id = ?", r.files ? 'devolvido' : (r.opened_at ? 'aberto' : 'enviado'), addDays(days), r.id);
    } else fail(400, 'Situação inválida.');
    audit(req, `documento_pdf_${st}`, 'patient', r.patient_id, `${r.title} · ${r.patient_name}`);
    res.json({ ok: true });
  });

  app.delete('/api/pdf-requests/:id', auth, need('pacientes', 'edit'), (req, res) => {
    const r = loadReq(req, req.params.id);
    if (!(req.user.role === 'admin' || r.author_id === req.user.id)) fail(403, 'Apenas quem enviou ou a administração pode excluir.');
    run('DELETE FROM pdf_requests WHERE id = ?', r.id);
    audit(req, 'documento_pdf_excluido', 'patient', r.patient_id, `${r.title} · ${r.patient_name}`);
    res.json({ ok: true });
  });

  /* ===================== link público do paciente ===================== */
  const pubReq = (token) => (/^[\w-]{20,64}$/.test(token || '') ? get(`${REQ_SELECT} WHERE r.token_hash = ?`, S.sha256(token)) : null);
  const hits = new Map();
  const limit = (req, max) => {
    const k = ip(req); const h = hits.get(k) || { n: 0, t: Date.now() };
    if (Date.now() - h.t > 600e3) { h.n = 0; h.t = Date.now(); }
    if (++h.n > max) fail(429, 'Muitas tentativas. Tente novamente em alguns minutos.');
    hits.set(k, h);
  };
  const usable = (r) => r && !['concluido', 'cancelado'].includes(r.status) && !expired(r);

  app.get('/api/public/doc/:token', (req, res) => {
    limit(req, 120);
    const s = settingsObj(); const r = pubReq(req.params.token);
    const base = { clinic_name: s.clinic_name, tagline: s.tagline, brand: s.brand, font_theme: s.font_theme, phone: s.phone };
    if (!r) return res.status(404).json({ ...base, error: 'Link inválido. Peça um novo link à sua psicóloga.' });
    const p = get('SELECT name, social_name FROM patients WHERE id = ?', r.patient_id);
    res.json({ ...base, title: r.title, patient: firstName(p), professional: r.author_name, status: r.status, expires_at: r.expires_at,
      returned_at: r.returned_at, done: r.status === 'concluido', closed: !usable(r), reason: r.status === 'cancelado' ? 'cancelado' : expired(r) ? 'expirado' : r.status === 'concluido' ? 'concluido' : null });
  });

  app.get('/api/public/doc/:token/file', (req, res) => {
    limit(req, 60);
    const r = pubReq(req.params.token);
    if (!usable(r)) fail(404, 'Link inválido ou expirado.');
    const row = get('SELECT sent_enc FROM pdf_requests WHERE id = ?', r.id);
    if (!r.opened_at) {
      run("UPDATE pdf_requests SET opened_at = datetime('now','localtime'), status = CASE WHEN status = 'enviado' THEN 'aberto' ELSE status END WHERE id = ?", r.id);
    }
    const p = get('SELECT name FROM patients WHERE id = ?', r.patient_id);
    sendPdf(res, S.decryptBuf(row.sent_enc), `${r.title} - ${p.name}.pdf`, true);
  });

  app.post('/api/public/doc/:token/return', raw, async (req, res) => {
    limit(req, 15);
    const r = pubReq(req.params.token);
    if (!usable(r)) fail(404, 'Link inválido ou expirado. Peça um novo link à sua psicóloga.');
    if (!isPdf(req.body)) fail(400, 'Envie o documento em PDF (o mesmo arquivo que você baixou, depois de preenchido e assinado).');
    const p = get('SELECT name FROM patients WHERE id = ?', r.patient_id);
    const f = await storeFile(r, req.body, 'paciente', `${r.title} - ${p.name} (devolvido pelo paciente).pdf`, null);
    run("UPDATE pdf_requests SET status = 'devolvido', returned_at = datetime('now','localtime'), updated_at = datetime('now','localtime') WHERE id = ?", r.id);
    audit(req, 'documento_pdf_devolvido', 'patient', r.patient_id, `${r.title} · ${p.name} · pelo link`);
    notify([r.author_id, r.professional_id], { kind: 'alerta', title: `${firstName(p)} devolveu: ${r.title}`, body: f.check.signed_digital ? 'Com assinatura digital.' : 'Confira o arquivo e conclua o registro.', link: `#/documento-pdf/${r.id}` });
    res.json({ ok: true, signed_digital: f.check.signed_digital, accepted: f.check.accepted });
  });
};

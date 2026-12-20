'use strict';
/**
 * Documentos emitidos a partir dos modelos da clínica:
 * declaração de comparecimento, recibo, nota fiscal (dados para a NFS-e), encaminhamento, laudo e contrato.
 * O conteúdo fica criptografado. Cada modelo exige a permissão correspondente (os clínicos exigem "Relatórios").
 * Cada profissional pode salvar os próprios textos-modelo.
 */
module.exports = function documentos(app, { all, get, run, S, P, audit, fail, str, int, auth, loadPatient, patientScope, safeDecrypt }) {
  const MODELS = {
    declaracao: { label: 'Declaração de comparecimento', perm: 'pacientes' },
    recibo: { label: 'Recibo', perm: 'financeiro' },
    nota_fiscal: { label: 'Nota fiscal (dados para NFS-e)', perm: 'financeiro' },
    encaminhamento: { label: 'Encaminhamento', perm: 'relatorios' },
    laudo: { label: 'Laudo psicológico', perm: 'relatorios' },
    contrato: { label: 'Contrato de prestação de serviços', perm: 'pacientes' },
  };
  const canModel = (req, m, level = 'view') => !!MODELS[m] && P.can(req.user, MODELS[m].perm, level);
  const modelOf = (m) => MODELS[m] || fail(400, 'Modelo de documento desconhecido.');
  const isoDay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : null);

  app.get('/api/documents', auth, (req, res) => {
    const models = Object.keys(MODELS).filter((m) => canModel(req, m));
    if (!models.length) return res.json([]);
    const sc = patientScope(req);
    const w = [`d.model IN (${models.map(() => '?').join(',')})`, `(d.patient_id IS NULL OR ${sc.sql})`]; const a = [...models, ...sc.args];
    if (req.query.patient_id) { w.push('d.patient_id = ?'); a.push(int(req.query.patient_id)); }
    if (req.query.model) { w.push('d.model = ?'); a.push(String(req.query.model)); }
    res.json(all(`SELECT d.id, d.patient_id, d.model, d.title, d.doc_date, d.author_id, d.transaction_id, d.appointment_id, d.created_at, d.updated_at,
        p.name AS patient_name, p.social_name AS patient_social_name, u.name AS author_name
      FROM documents d LEFT JOIN patients p ON p.id = d.patient_id LEFT JOIN users u ON u.id = d.author_id
      WHERE ${w.join(' AND ')} ORDER BY COALESCE(d.doc_date, substr(d.created_at, 1, 10)) DESC, d.id DESC LIMIT 1000`, ...a));
  });

  function loadDoc(req, id, level = 'view') {
    const d = get('SELECT * FROM documents WHERE id = ?', int(id)) || fail(404, 'Documento não encontrado.');
    if (!canModel(req, d.model, level)) fail(403, 'Você não tem acesso a este tipo de documento.');
    if (d.patient_id) loadPatient(req, d.patient_id);
    return d;
  }
  const canWrite = (req, d) => req.user.role === 'admin' || d.author_id === req.user.id;

  app.get('/api/documents/:id', auth, (req, res) => {
    const d = loadDoc(req, req.params.id);
    let data = {};
    try { data = JSON.parse(safeDecrypt(d.data_enc) || '{}'); } catch { data = {}; }
    const { data_enc, ...rest } = d;
    audit(req, 'documento_visualizado', 'document', d.id, MODELS[d.model].label);
    res.json({ ...rest, data, can_edit: canWrite(req, d) && canModel(req, d.model, 'edit') });
  });

  function body(req) {
    const b = req.body || {};
    modelOf(b.model);
    if (!canModel(req, b.model, 'edit')) fail(403, 'Você não tem permissão para emitir este tipo de documento.');
    const patientId = b.patient_id ? loadPatient(req, b.patient_id).id : null;
    if (!patientId) fail(400, 'Escolha o paciente.');
    const data = JSON.stringify(b.data || {});
    if (data.length > 400000) fail(413, 'O documento é grande demais.');
    return {
      patient_id: patientId, model: b.model, title: str(b.title, 200) || MODELS[b.model].label, doc_date: isoDay(b.doc_date),
      transaction_id: int(b.transaction_id) || null, appointment_id: int(b.appointment_id) || null, data_enc: S.encrypt(data),
    };
  }

  app.post('/api/documents', auth, (req, res) => {
    const d = body(req);
    const r = run(`INSERT INTO documents (patient_id, model, title, doc_date, author_id, transaction_id, appointment_id, data_enc) VALUES (?,?,?,?,?,?,?,?)`,
      d.patient_id, d.model, d.title, d.doc_date, req.user.id, d.transaction_id, d.appointment_id, d.data_enc);
    const id = Number(r.lastInsertRowid);
    audit(req, 'documento_emitido', 'document', id, `${MODELS[d.model].label} · ${d.title}`);
    res.json({ id });
  });

  app.put('/api/documents/:id', auth, (req, res) => {
    const old = loadDoc(req, req.params.id, 'edit');
    if (!canWrite(req, old)) fail(403, 'Apenas quem emitiu o documento pode alterá-lo.');
    const d = body(req);
    if (d.model !== old.model) fail(400, 'O modelo do documento não pode ser trocado.');
    run(`UPDATE documents SET patient_id=?, title=?, doc_date=?, transaction_id=?, appointment_id=?, data_enc=?, updated_at=datetime('now','localtime') WHERE id=?`,
      d.patient_id, d.title, d.doc_date, d.transaction_id, d.appointment_id, d.data_enc, old.id);
    audit(req, 'documento_alterado', 'document', old.id, MODELS[old.model].label);
    res.json({ id: old.id });
  });

  app.delete('/api/documents/:id', auth, (req, res) => {
    const d = loadDoc(req, req.params.id, 'edit');
    if (!canWrite(req, d)) fail(403, 'Apenas quem emitiu o documento pode excluí-lo.');
    run('DELETE FROM documents WHERE id = ?', d.id);
    audit(req, 'documento_excluido', 'document', d.id, MODELS[d.model].label);
    res.json({ ok: true });
  });

  /* ---------- textos-modelo de cada profissional ---------- */
  const tplKey = (uid, m) => `doctpl:${uid}:${m}`;
  app.get('/api/doc-templates', auth, (req, res) => {
    const out = {};
    for (const r of all('SELECT key, value FROM settings WHERE key LIKE ?', `doctpl:${req.user.id}:%`)) {
      try { out[r.key.split(':')[2]] = JSON.parse(r.value); } catch { /* ignora */ }
    }
    res.json(out);
  });
  app.put('/api/doc-templates/:model', auth, (req, res) => {
    const m = String(req.params.model); modelOf(m);
    const texts = (req.body || {}).texts || {};
    const clean = {};
    for (const [k, v] of Object.entries(texts)) if (/^[a-z_]{1,40}$/.test(k)) clean[k] = String(v || '').slice(0, 30000);
    run('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', tplKey(req.user.id, m), JSON.stringify(clean));
    res.json({ ok: true });
  });
  app.delete('/api/doc-templates/:model', auth, (req, res) => {
    run('DELETE FROM settings WHERE key = ?', tplKey(req.user.id, String(req.params.model)));
    res.json({ ok: true });
  });
};

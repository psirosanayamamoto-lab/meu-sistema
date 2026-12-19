'use strict';

/**
 * Anamneses estruturadas (Adulto, Infantil, Pessoa Idosa).
 * As respostas ficam num JSON criptografado (AES-256-GCM), como os demais dados clínicos.
 * Acesso: permissão "pacientes.clinico" (sigiloso) + abrangência de pacientes. Toda abertura é auditada.
 */
module.exports = function anamnese(app, { all, get, run, S, P, audit, fail, str, int, auth, need, loadPatient, patientScope, safeDecrypt }) {
  const MODELS = ['adulto', 'infantil', 'idosa'];
  const LIST_SELECT = `SELECT a.id, a.patient_id, a.author_id, a.model, a.status, a.interview_date, a.progress, a.created_at, a.updated_at,
      p.name AS patient_name, p.social_name AS patient_social_name, u.name AS author_name, u.color AS author_color
    FROM anamneses a JOIN patients p ON p.id = a.patient_id LEFT JOIN users u ON u.id = a.author_id`;

  function load(req, id) {
    const sc = patientScope(req);
    return get(`SELECT a.*, p.name AS patient_name, p.social_name AS patient_social_name, u.name AS author_name, u.title AS author_title,
        u.register_number AS author_register
      FROM anamneses a JOIN patients p ON p.id = a.patient_id LEFT JOIN users u ON u.id = a.author_id
      WHERE a.id = ? AND ${sc.sql}`, int(id), ...sc.args) || fail(404, 'Anamnese não encontrada ou fora do seu acesso.');
  }
  function canWrite(req, a) {
    if (req.user.role !== 'admin' && a.author_id && a.author_id !== req.user.id) fail(403, 'Apenas quem iniciou esta anamnese (ou a administração) pode alterá-la.');
  }
  function packData(d) {
    const json = JSON.stringify(d && typeof d === 'object' && !Array.isArray(d) ? d : {});
    if (json.length > 400000) fail(413, 'A anamnese ficou grande demais para ser salva.');
    return S.encrypt(json);
  }
  const pct = (v) => Math.max(0, Math.min(100, int(v) || 0));

  app.get('/api/anamneses', auth, need('pacientes.clinico'), (req, res) => {
    const sc = patientScope(req);
    const where = [sc.sql]; const args = [...sc.args];
    if (req.query.patient_id) { where.push('a.patient_id = ?'); args.push(int(req.query.patient_id)); }
    res.json(all(`${LIST_SELECT} WHERE ${where.join(' AND ')} ORDER BY COALESCE(a.interview_date, a.created_at) DESC, a.id DESC LIMIT 300`, ...args));
  });

  app.get('/api/anamneses/:id', auth, need('pacientes.clinico'), (req, res) => {
    const a = load(req, req.params.id);
    audit(req, 'anamnese_visualizada', 'anamnese', a.id, a.patient_name);
    const { data_enc, ...rest } = a;
    let data = {};
    try { data = JSON.parse(safeDecrypt(data_enc) || '{}'); } catch { data = {}; }
    res.json({ ...rest, data, can_edit: P.can(req.user, 'pacientes.clinico', 'edit') && (req.user.role === 'admin' || !a.author_id || a.author_id === req.user.id) });
  });

  app.post('/api/anamneses', auth, need('pacientes.clinico', 'edit'), (req, res) => {
    const b = req.body || {};
    const p = loadPatient(req, b.patient_id);
    if (!MODELS.includes(b.model)) fail(400, 'Escolha o modelo de anamnese.');
    const r = run('INSERT INTO anamneses (patient_id, author_id, model, data_enc, interview_date, progress) VALUES (?,?,?,?,?,?)',
      p.id, req.user.id, b.model, packData(b.data), str(b.interview_date, 10), pct(b.progress));
    audit(req, 'anamnese_criada', 'anamnese', Number(r.lastInsertRowid), p.name);
    res.json({ id: Number(r.lastInsertRowid) });
  });

  app.put('/api/anamneses/:id', auth, need('pacientes.clinico', 'edit'), (req, res) => {
    const a = load(req, req.params.id);
    canWrite(req, a);
    const b = req.body || {};
    run(`UPDATE anamneses SET data_enc = ?, status = ?, interview_date = ?, progress = ?, updated_at = datetime('now','localtime') WHERE id = ?`,
      'data' in b ? packData(b.data) : a.data_enc,
      ['rascunho', 'concluida'].includes(b.status) ? b.status : a.status,
      'interview_date' in b ? str(b.interview_date, 10) : a.interview_date,
      'progress' in b ? pct(b.progress) : a.progress, a.id);
    // o salvamento automático acontece a cada poucos segundos: registra na auditoria só mudanças de situação
    if (b.status && b.status !== a.status) audit(req, b.status === 'concluida' ? 'anamnese_concluida' : 'anamnese_reaberta', 'anamnese', a.id, a.patient_name);
    res.json({ ok: true, updated_at: get('SELECT updated_at FROM anamneses WHERE id = ?', a.id).updated_at });
  });

  app.delete('/api/anamneses/:id', auth, need('pacientes.clinico', 'edit'), (req, res) => {
    const a = load(req, req.params.id);
    canWrite(req, a);
    run('DELETE FROM anamneses WHERE id = ?', a.id);
    audit(req, 'anamnese_excluida', 'anamnese', a.id, a.patient_name);
    res.json({ ok: true });
  });
};

'use strict';

/**
 * Prontuário integrado:
 *  - gravações de áudio das sessões, ligadas à evolução (cifradas com AES-256-GCM, acesso auditado);
 *  - assinatura (imagem) de cada profissional para os documentos emitidos;
 *  - relatório compilado do paciente (geral ou somente evolução clínica), reunindo todas as sessões do período.
 */
module.exports = function prontuario(app, { express, all, get, run, S, P, audit, fail, str, int, auth, need, loadPatient, loadReport, patientScope, reportVisibility, safeDecrypt }) {
  const MAX_AUDIO = 300 * 1024 * 1024; // ~ 10 h de gravação em qualidade de voz
  const AUDIO_MIME = /^audio\/(webm|ogg|mp4|mpeg|aac|wav|x-m4a|m4a)(;.*)?$/i;
  const hdr = (req, h) => { try { return decodeURIComponent(String(req.get(h) || '')); } catch { return ''; } };
  const canWrite = (req, r) => req.user.role === 'admin' || r.author_id === req.user.id;

  /* ---------- gravações de áudio ---------- */
  const AUDIO_COLS = 'a.id, a.report_id, a.patient_id, a.author_id, a.mime, a.duration_sec, a.size, a.consent, a.label, a.created_at, u.name AS author_name';
  const listAudios = (reportId) => all(`SELECT ${AUDIO_COLS} FROM report_audios a LEFT JOIN users u ON u.id = a.author_id WHERE a.report_id = ? ORDER BY a.id`, reportId);

  app.get('/api/reports/:id/audios', auth, need('relatorios'), (req, res) => {
    const r = loadReport(req, req.params.id);
    res.json(listAudios(r.id));
  });

  app.post('/api/reports/:id/audios', auth, need('relatorios', 'edit'),
    express.raw({ type: 'application/octet-stream', limit: MAX_AUDIO }), (req, res) => {
      const r = loadReport(req, req.params.id);
      if (!canWrite(req, r)) fail(403, 'Apenas o(a) autor(a) da evolução pode anexar gravações.');
      if (!Buffer.isBuffer(req.body) || req.body.length < 200) fail(400, 'A gravação está vazia.');
      const mime = hdr(req, 'X-Audio-Mime') || 'audio/webm';
      if (!AUDIO_MIME.test(mime)) fail(400, 'Formato de áudio não aceito.');
      if (hdr(req, 'X-Audio-Consent') !== '1') fail(400, 'Confirme o consentimento do(a) paciente para a gravação.');
      const dur = Math.max(0, Math.min(36000, int(hdr(req, 'X-Audio-Duration')) || 0));
      const ins = run(`INSERT INTO report_audios (report_id, patient_id, author_id, mime, duration_sec, size, consent, label, data_enc) VALUES (?,?,?,?,?,?,?,?,?)`,
        r.id, r.patient_id, req.user.id, mime.split(';')[0].toLowerCase(), dur, req.body.length, 1, str(hdr(req, 'X-Audio-Label'), 120) || null, S.encryptBuf(req.body));
      const id = Number(ins.lastInsertRowid);
      audit(req, 'audio_gravado', 'report', r.id, `${r.patient_name} · ${Math.round(dur / 60)} min`);
      res.json(get(`SELECT ${AUDIO_COLS} FROM report_audios a LEFT JOIN users u ON u.id = a.author_id WHERE a.id = ?`, id));
    });

  function loadAudio(req, id) {
    const a = get('SELECT * FROM report_audios WHERE id = ?', int(id)) || fail(404, 'Gravação não encontrada.');
    const r = loadReport(req, a.report_id); // aplica as mesmas regras de sigilo da evolução
    return { a, r };
  }

  app.get('/api/audios/:id', auth, need('relatorios'), (req, res) => {
    const { a, r } = loadAudio(req, req.params.id);
    let buf;
    try { buf = S.decryptBuf(a.data_enc); } catch { fail(500, 'Não foi possível abrir a gravação (chave de criptografia diferente?).'); }
    const download = req.query.download === '1';
    // registra uma vez por abertura (o player pede o arquivo em partes)
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.get('Range') || ''));
    if (download || !range || range[1] === '0') audit(req, download ? 'audio_baixado' : 'audio_ouvido', 'report', r.id, r.patient_name);
    const ext = a.mime.includes('ogg') ? 'ogg' : a.mime.includes('mp4') || a.mime.includes('m4a') || a.mime.includes('aac') ? 'm4a' : a.mime.includes('mpeg') ? 'mp3' : a.mime.includes('wav') ? 'wav' : 'webm';
    res.set({ 'Content-Type': a.mime, 'Accept-Ranges': 'bytes', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
    if (download) {
      const name = `${(r.session_date || a.created_at || '').slice(0, 10)} - ${r.patient_name} - sessao.${ext}`.replace(/[\\/:*?"<>|]+/g, ' ');
      res.set('Content-Disposition', `attachment; filename="audio-sessao.${ext}"; filename*=UTF-8''${encodeURIComponent(name)}`);
    }
    if (range && !download) {
      let start = range[1] === '' ? buf.length - Number(range[2]) : Number(range[1]);
      let end = range[1] !== '' && range[2] !== '' ? Number(range[2]) : buf.length - 1;
      start = Math.max(0, start); end = Math.min(buf.length - 1, end);
      if (start > end) { res.status(416).set('Content-Range', `bytes */${buf.length}`); return res.end(); }
      res.status(206).set({ 'Content-Range': `bytes ${start}-${end}/${buf.length}`, 'Content-Length': end - start + 1 });
      return res.end(buf.subarray(start, end + 1));
    }
    res.set('Content-Length', buf.length);
    res.end(buf);
  });

  app.delete('/api/audios/:id', auth, need('relatorios', 'edit'), (req, res) => {
    const { a, r } = loadAudio(req, req.params.id);
    if (!canWrite(req, r)) fail(403, 'Apenas o(a) autor(a) da evolução pode excluir a gravação.');
    run('DELETE FROM report_audios WHERE id = ?', a.id);
    audit(req, 'audio_excluido', 'report', r.id, r.patient_name);
    res.json({ ok: true });
  });

  /* ---------- assinatura do(a) profissional ---------- */
  const SIG = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
  app.get('/api/me/signature', auth, (req, res) => {
    const u = get('SELECT signature_enc FROM users WHERE id = ?', req.user.id);
    res.json({ data_url: u && u.signature_enc ? safeDecrypt(u.signature_enc) : null });
  });
  app.put('/api/me/signature', auth, (req, res) => {
    const d = String((req.body || {}).data_url || '');
    if (!SIG.test(d)) fail(400, 'Envie a assinatura como imagem PNG ou JPG.');
    if (d.length > 700000) fail(413, 'A imagem da assinatura é grande demais (máximo de 500 KB).');
    run('UPDATE users SET signature_enc = ? WHERE id = ?', S.encrypt(d), req.user.id);
    audit(req, 'assinatura_cadastrada', 'user', req.user.id);
    res.json({ ok: true });
  });
  app.delete('/api/me/signature', auth, (req, res) => {
    run('UPDATE users SET signature_enc = NULL WHERE id = ?', req.user.id);
    audit(req, 'assinatura_removida', 'user', req.user.id);
    res.json({ ok: true });
  });

  /* ---------- relatório compilado do paciente ---------- */
  const isoDay = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? String(v) : '');
  /** Reúne tudo o que está registrado do paciente no período (respeitando permissões e sigilo de quem pede). */
  function compileData(req, patientId, { mode, from, to, withPrivate }) {
    const p = loadPatient(req, patientId);
    mode = mode === 'evolucao' ? 'evolucao' : 'geral';
    from = isoDay(from); to = isoDay(to);
    const clin = P.can(req.user, 'pacientes.clinico', 'view');
    const docs = P.can(req.user, 'pacientes.documentos', 'view');

    // atendimentos do período (presença, faltas, modalidade)
    const aw = ['a.patient_id = ?']; const aa = [p.id];
    if (from) { aw.push('substr(a.start, 1, 10) >= ?'); aa.push(from); }
    if (to) { aw.push('substr(a.start, 1, 10) <= ?'); aa.push(to); }
    const appointments = all(`SELECT a.id, a.start, a.end, a.status, a.type, a.modality, u.name AS professional_name
      FROM appointments a LEFT JOIN users u ON u.id = a.professional_id WHERE ${aw.join(' AND ')} ORDER BY a.start`, ...aa);

    // registros clínicos visíveis para quem está gerando
    const v = reportVisibility(req);
    const rw = [v.sql, 'r.patient_id = ?']; const ra = [...v.args, p.id];
    if (from) { rw.push('COALESCE(r.session_date, substr(r.created_at, 1, 10)) >= ?'); ra.push(from); }
    if (to) { rw.push('COALESCE(r.session_date, substr(r.created_at, 1, 10)) <= ?'); ra.push(to); }
    if (mode === 'evolucao') rw.push("r.type = 'evolucao'");
    // registros privados (relatos pessoais) só entram se quem gera pedir e for o(a) autor(a) — nunca de outra pessoa
    if (!withPrivate) rw.push('r.private = 0');
    else rw.push('(r.private = 0 OR r.author_id = ?)'), ra.push(req.user.id);
    const reports = all(`SELECT r.id, r.type, r.title, r.private, r.session_date, r.created_at, r.content_enc, r.author_id,
        u.name AS author_name, u.title AS author_title, u.register_number AS author_register,
        (SELECT COUNT(*) FROM report_audios x WHERE x.report_id = r.id) AS audio_count,
        (SELECT COALESCE(SUM(duration_sec), 0) FROM report_audios x WHERE x.report_id = r.id) AS audio_seconds
      FROM reports r JOIN patients p ON p.id = r.patient_id LEFT JOIN users u ON u.id = r.author_id
      WHERE ${rw.join(' AND ')} ORDER BY COALESCE(r.session_date, r.created_at), r.id`, ...ra)
      .map(({ content_enc, ...r }) => ({ ...r, content: safeDecrypt(content_enc) }));

    // anamneses (somente no relatório geral e para quem tem acesso aos dados clínicos)
    let anamneses = [];
    if (mode === 'geral' && clin) {
      anamneses = all(`SELECT a.id, a.model, a.status, a.interview_date, a.created_at, a.data_enc, u.name AS author_name
        FROM anamneses a LEFT JOIN users u ON u.id = a.author_id WHERE a.patient_id = ? ORDER BY COALESCE(a.interview_date, a.created_at)`, p.id)
        .map(({ data_enc, ...a }) => { let data = {}; try { data = JSON.parse(safeDecrypt(data_enc) || '{}'); } catch { /* ignora */ } return { ...a, data }; });
    }

    const me = get('SELECT name, title, register_number, signature_enc FROM users WHERE id = ?', req.user.id);
    return {
      mode, from, to, generated_at: new Date().toISOString(),
      patient: {
        id: p.id, name: p.name, social_name: p.social_name, birth_date: p.birth_date, gender: p.gender, modality: p.modality, status: p.status,
        guardian_name: p.guardian_name, created_at: p.created_at, professional_name: p.professional_name,
        ...(docs ? { cpf: p.cpf } : {}),
        ...(clin ? { chief_complaint: safeDecrypt(p.chief_complaint), diagnosis: safeDecrypt(p.diagnosis), medications: safeDecrypt(p.medications), history: safeDecrypt(p.history) } : {}),
      },
      professional: { name: me.name, title: me.title, register_number: me.register_number, signature: me.signature_enc ? safeDecrypt(me.signature_enc) : null },
      appointments, reports, anamneses, clinical_access: clin,
    };
  }

  app.get('/api/prontuario/:patientId/compilado', auth, need('relatorios'), (req, res) => {
    const data = compileData(req, req.params.patientId, { mode: req.query.modo, from: req.query.de, to: req.query.ate, withPrivate: req.query.privados === '1' });
    audit(req, 'relatorio_compilado_gerado', 'patient', data.patient.id, `${data.patient.name} · ${data.mode === 'geral' ? 'relatório geral' : 'evolução clínica'}`);
    res.json(data);
  });

  return { compileData };
};

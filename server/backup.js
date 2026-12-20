'use strict';
/**
 * Backup e migração (somente administração).
 *  1. Cópia protegida (.rybackup) — banco completo + chave de criptografia, cifrados com uma senha
 *     escolhida na hora. Serve para restaurar o sistema (neste ou em outro servidor).
 *  2. Exportação para outro sistema (.zip) — tudo em formatos abertos e legíveis: planilhas CSV,
 *     JSON completo e o prontuário de cada paciente em texto (anamneses e relatórios descriptografados).
 *  3. Cópias automáticas diárias do banco em data/backups, com prazo de guarda configurável.
 * Toda ação é confirmada com a senha do administrador e registrada nos logs.
 */
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { DatabaseSync } = require('node:sqlite');
const core = require('./backup-core');

module.exports = function backup(app, { db, all, get, run, S, audit, fail, str, int, auth, adminOnly, DATA_DIR, BRAND_DIR }) {
  const BK_DIR = path.join(DATA_DIR, 'backups');
  const RESTORE_DIR = path.join(DATA_DIR, 'restore');
  fs.mkdirSync(BK_DIR, { recursive: true });
  const VERSION = (() => { try { return require('../package.json').version; } catch { return '1.0.0'; } })();

  const setting = (k) => (get('SELECT value FROM settings WHERE key = ?', k) || {}).value;
  const setSetting = (k, v) => run('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', k, String(v));
  const stamp = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}`; };
  const today = () => stamp().slice(0, 10);
  const tables = () => all("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").map((t) => t.name);
  const counts = (q = all) => Object.fromEntries(['patients', 'appointments', 'anamneses', 'reports', 'transactions', 'users', 'room_bookings']
    .map((t) => { try { return [t, q(`SELECT COUNT(*) AS n FROM ${t}`)[0].n]; } catch { return [t, 0]; } }));

  function confirmAdmin(req, pw) {
    if (!S.verifyPassword(String(pw || ''), req.user.password_hash)) fail(403, 'Senha do administrador incorreta.');
  }

  /* ---------- 3. cópias automáticas ---------- */
  const autoFiles = () => fs.readdirSync(BK_DIR).filter((f) => /^auto-\d{4}-\d{2}-\d{2}.*\.db$/.test(f)).sort().reverse()
    .map((f) => { const st = fs.statSync(path.join(BK_DIR, f)); return { name: f, size: st.size, created_at: st.mtime.toISOString() }; });
  function autoBackup(force = false) {
    if (!force && setting('backup_auto') === '0') return null;
    if (!force && autoFiles().some((f) => f.name.startsWith(`auto-${today()}`))) return null;
    const name = `auto-${stamp()}.db`;
    core.snapshot(db, path.join(BK_DIR, name));
    setSetting('backup_auto_last', new Date().toISOString());
    // prazo de guarda (mínimo de 7 cópias)
    const keepDays = Math.max(7, int(setting('backup_retention_days')) || 30);
    const limit = Date.now() - keepDays * 86400000;
    autoFiles().slice(7).forEach((f) => { if (new Date(f.created_at).getTime() < limit) fs.unlinkSync(path.join(BK_DIR, f.name)); });
    return name;
  }
  const tick = () => { try { autoBackup(); } catch (e) { console.error('Cópia automática falhou:', e.message); } };
  setTimeout(tick, 20000).unref();
  setInterval(tick, 3600000).unref();

  /* ---------- 1. cópia protegida ---------- */
  function buildBundle(password, sourceFile) {
    const tmp = path.join(os.tmpdir(), `clinica-${process.pid}-${Date.now()}.db`);
    try {
      if (sourceFile) fs.copyFileSync(sourceFile, tmp); else core.snapshot(db, tmp);
      const manifest = { app: 'clinica-psi', format: 1, version: VERSION, created_at: new Date().toISOString(), source: sourceFile ? path.basename(sourceFile) : 'atual',
        clinic: setting('clinic_name') || '', counts: (() => { const d = new DatabaseSync(tmp, { readOnly: true }); try { return counts((sql) => d.prepare(sql).all()); } finally { d.close(); } })() };
      const zipBuf = core.zip([
        { name: 'manifest.json', data: JSON.stringify(manifest, null, 2) },
        { name: 'clinica.db', data: fs.readFileSync(tmp) },
        { name: 'secret.key', data: S.keyHex() },
        { name: 'LEIA-ME.txt', data: 'Cópia de segurança do sistema clínico. Para restaurar: Minha clínica → Backup e migração → Restaurar cópia, informando a senha definida ao gerar este arquivo.\n' },
      ]);
      return { buf: core.sealBundle(zipBuf, password), manifest };
    } finally { if (fs.existsSync(tmp)) fs.unlinkSync(tmp); }
  }
  app.post('/api/backup/full', auth, adminOnly, (req, res) => {
    const b = req.body || {};
    confirmAdmin(req, b.admin_password);
    if (String(b.backup_password || '').length < 8) fail(400, 'A senha da cópia precisa ter pelo menos 8 caracteres.');
    let src = null;
    if (b.source) {
      const f = path.basename(String(b.source));
      if (!/^auto-.*\.db$/.test(f) || !fs.existsSync(path.join(BK_DIR, f))) fail(404, 'Cópia automática não encontrada.');
      src = path.join(BK_DIR, f);
    }
    const { buf } = buildBundle(b.backup_password, src);
    setSetting('backup_manual_last', new Date().toISOString());
    audit(req, 'backup_exportado', 'backup', null, src ? path.basename(src) : 'cópia protegida');
    res.set({ 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="copia-seguranca-${stamp()}.rybackup"` });
    res.send(buf);
  });

  /* ---------- 2. exportação legível para outro sistema ---------- */
  const decryptAny = (v) => {
    if (typeof v !== 'string' || !/^v1:[^:]+:[^:]+:/.test(v)) return v;
    try { return S.decrypt(v); } catch { return '[não foi possível descriptografar]'; }
  };
  const SKIP_TABLES = ['sessions'];
  const SKIP_COL = /password|_hash$|token/i;
  function plainRows(t) {
    // gravações de áudio: o conteúdo vai como arquivo separado (pasta do prontuário), não dentro da planilha
    const BLOBLESS = {
      report_audios: 'id, report_id, patient_id, author_id, mime, duration_sec, size, consent, label, created_at',
      pdf_templates: 'id, name, filename, size, pages, fields, patient_fields, defaults_enc, active, created_by, created_at, updated_at',
      pdf_requests: 'id, patient_id, template_id, title, prefill_enc, sent_sha256, status, expires_at, opened_at, returned_at, completed_at, author_id, created_at, updated_at',
      pdf_request_files: 'id, request_id, kind, filename, size, sha256, check_json, uploaded_by, created_at',
    };
    const cols = BLOBLESS[t] || '*';
    return all(`SELECT ${cols} FROM ${t}`).map((r) => {
      const o = {};
      for (const [k, v] of Object.entries(r)) {
        if (SKIP_COL.test(k)) continue;
        if (t === 'settings' && (/_enc$/.test(r.key) || /^brand_/.test(r.key))) continue;
        const nk = k.replace(/_enc$/, '');
        o[nk] = decryptAny(v);
        if ((t === 'anamneses' || t === 'documents') && nk === 'data') { try { o.data = JSON.parse(o.data || '{}'); } catch { /* mantém texto */ } }
      }
      return o;
    }).filter((r) => Object.keys(r).length);
  }
  const csvCell = (v) => { const s = v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v) : String(v); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const toCsv = (rows, cols) => {
    cols = cols || [...new Set(rows.flatMap((r) => Object.keys(r)))].map((k) => [k, k]);
    return `\ufeff${cols.map((c) => csvCell(c[1])).join(';')}\r\n${rows.map((r) => cols.map((c) => csvCell(typeof c[2] === 'function' ? c[2](r) : r[c[0]])).join(';')).join('\r\n')}\r\n`;
  };
  const money = (c) => (c === null || c === undefined ? '' : (Number(c) / 100).toFixed(2).replace('.', ','));
  const safeName = (s) => String(s || '').normalize('NFC').replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'sem-nome';
  const fmtDate = (s) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}${s.length > 10 ? ` ${s.slice(11, 16)}` : ''}` : s || '');

  function anamneseText(a, patientName, authorName) {
    const M = core.anamneseModels()[a.model];
    const d = a.data && typeof a.data === 'object' ? a.data : {};
    const show = (v) => (Array.isArray(v) ? v.join(', ') : v === null || v === undefined ? '' : String(v));
    const L = [];
    L.push((M ? M.title : `Anamnese — ${a.model}`).toUpperCase(), M ? M.subtitle : '', '');
    L.push(`Paciente: ${patientName}`, `Profissional: ${authorName || ''}`, `Data da entrevista: ${fmtDate(a.interview_date || '')}`,
      `Situação: ${a.status === 'concluida' ? 'Concluída' : 'Em andamento'} (${a.progress || 0}% preenchida)`, `Criada em ${fmtDate(a.created_at)} · atualizada em ${fmtDate(a.updated_at)}`, '');
    if (!M) { L.push(JSON.stringify(d, null, 2)); return L.join('\n'); }
    for (const sec of M.sections) {
      const lines = [];
      for (const f of sec.fields) {
        if (f.t === 'sub') { lines.push('', `-- ${f.text} --`); continue; }
        if (f.t === 'info') continue;
        const v = d[f.k];
        if (f.t === 'grid') {
          const rows = f.rows.filter((r) => v && v[r.k] && Object.values(v[r.k]).some((x) => (Array.isArray(x) ? x.length : x)));
          if (rows.length) { lines.push(`${f.l}:`); rows.forEach((r) => lines.push(`  • ${r.l}: ${f.cols.map((c) => (show(v[r.k][c.k]) ? `${c.l}: ${show(v[r.k][c.k])}` : '')).filter(Boolean).join(' | ')}`)); }
          continue;
        }
        if (f.t === 'list') {
          const rows = (Array.isArray(v) ? v : []).filter((r) => Object.values(r || {}).some(Boolean));
          if (rows.length) { lines.push(`${f.l}:`); rows.forEach((r) => lines.push(`  • ${f.cols.map((c) => (r[c.k] ? `${c.l}: ${r[c.k]}` : '')).filter(Boolean).join(' | ')}`)); }
          continue;
        }
        let txt = show(Array.isArray(v) && d[`${f.k}_outro`] ? v.map((x) => (x === 'Outro' ? `Outro: ${d[`${f.k}_outro`]}` : x)) : v === 'Outro' && d[`${f.k}_outro`] ? `Outro: ${d[`${f.k}_outro`]}` : v);
        if (f.t === 'scale' && txt) txt += ' / 10';
        if (f.t === 'date') txt = fmtDate(txt);
        if (d[`${f.k}_det`]) txt += `${txt ? ' — ' : ''}${f.det || 'Detalhe'}: ${d[`${f.k}_det`]}`;
        if (txt) lines.push(`${f.l}: ${txt}`);
      }
      // remove subtítulos sem respostas logo abaixo
      const clean = lines.filter((l, i) => !(l.startsWith('-- ') && (i + 1 >= lines.length || lines[i + 1] === '' || lines[i + 1].startsWith('-- '))));
      const tidy = clean.filter((l, i) => !(l === '' && (i + 1 >= clean.length || clean[i + 1] === '')));
      if (tidy.some((l) => l && !l.startsWith('--'))) L.push(`== ${sec.title} ==`, ...tidy, '');
    }
    return L.join('\n');
  }

  function buildExport(includeClinical) {
    const files = [];
    const t0 = tables().filter((t) => !SKIP_TABLES.includes(t));
    const data = Object.fromEntries(t0.map((t) => [t, plainRows(t)]));
    const CLIN = ['chief_complaint', 'diagnosis', 'medications', 'history'];
    if (!includeClinical) {
      data.patients.forEach((p) => CLIN.forEach((c) => delete p[c]));
      delete data.reports; delete data.anamneses; delete data.report_audios;
      delete data.pdf_request_files; // o PDF devolvido traz a Ficha de Segurança (dados de saúde)
      if (data.documents) data.documents = data.documents.filter((d) => !['laudo', 'encaminhamento'].includes(d.model));
    }
    const byId = (t) => Object.fromEntries((data[t] || []).map((r) => [r.id, r]));
    const P = byId('patients'); const U = byId('users'); const R = byId('rooms'); const SV = byId('services'); const T = byId('room_tenants');
    const pn = (id) => (P[id] ? P[id].name : ''); const un = (id) => (U[id] ? U[id].name : '');

    // nome do arquivo de cada gravação de áudio (o id no nome garante que não se repete)
    const RP = byId('reports');
    for (const a of data.report_audios || []) {
      const ext = /ogg/.test(a.mime) ? 'ogg' : /mp4|aac|m4a/.test(a.mime) ? 'm4a' : /mpeg|mp3/.test(a.mime) ? 'mp3' : /wav/.test(a.mime) ? 'wav' : 'webm';
      const rep = RP[a.report_id] || {};
      a.arquivo = `prontuarios/${String(a.patient_id).padStart(4, '0')} - ${safeName(pn(a.patient_id))}/audios/${(rep.session_date || a.created_at || '').slice(0, 10)} - ${safeName(rep.title || 'sessao')} - audio ${a.id}.${ext}`;
    }
    // JSON completo (todas as tabelas, campos sigilosos já legíveis)
    files.push({ name: 'dados-completos.json', data: JSON.stringify({ app: 'clinica-psi', version: VERSION, generated_at: new Date().toISOString(), clinical_included: includeClinical, tables: data }, null, 2) });
    // tabelas brutas (uma planilha por tabela, nomes de colunas originais)
    for (const t of Object.keys(data)) files.push({ name: `tabelas/${t}.csv`, data: toCsv(data[t]) });

    // planilhas amigáveis
    files.push({ name: 'planilhas/clientes.csv', data: toCsv(data.patients, [['id', 'Código'], ['name', 'Nome'], ['social_name', 'Nome social'], ['birth_date', 'Nascimento', (r) => fmtDate(r.birth_date)],
      ['gender', 'Gênero'], ['cpf', 'CPF'], ['rg', 'RG'], ['phone', 'Telefone'], ['email', 'E-mail'], ['address', 'Endereço'], ['guardian_name', 'Responsável'], ['guardian_phone', 'Tel. responsável'],
      ['emergency_contact', 'Contato de emergência'], ['status', 'Situação'], ['modality', 'Modalidade'], ['professional_id', 'Profissional', (r) => un(r.professional_id)],
      ['session_fee_cents', 'Valor da sessão (R$)', (r) => money(r.session_fee_cents)], ['insurance', 'Convênio'], ['insurance_number', 'Nº carteirinha'], ['billing_mode', 'Forma de cobrança'],
      ['tags', 'Marcadores'], ...(includeClinical ? [['chief_complaint', 'Queixa principal'], ['diagnosis', 'Hipótese diagnóstica'], ['medications', 'Medicações'], ['history', 'Histórico']] : []),
      ['created_at', 'Cadastro em', (r) => fmtDate(r.created_at)]]) });
    files.push({ name: 'planilhas/atendimentos.csv', data: toCsv(data.appointments, [['id', 'Código'], ['start', 'Início', (r) => fmtDate(r.start)], ['end', 'Término', (r) => fmtDate(r.end)],
      ['patient_id', 'Paciente', (r) => pn(r.patient_id)], ['title', 'Título'], ['professional_id', 'Profissional', (r) => un(r.professional_id)], ['type', 'Tipo'], ['modality', 'Modalidade'],
      ['status', 'Situação'], ['room_id', 'Sala', (r) => (R[r.room_id] || {}).name || ''], ['service_id', 'Serviço', (r) => (SV[r.service_id] || {}).name || ''],
      ['confirm_response', 'Resposta à confirmação'], ['notes', 'Observações']]) });
    files.push({ name: 'planilhas/financeiro.csv', data: toCsv(data.transactions, [['id', 'Código'], ['kind', 'Tipo'], ['description', 'Descrição'], ['category', 'Categoria'],
      ['amount_cents', 'Valor (R$)', (r) => money(r.amount_cents)], ['due_date', 'Vencimento', (r) => fmtDate(r.due_date)], ['paid_at', 'Pagamento', (r) => fmtDate(r.paid_at)], ['status', 'Situação'],
      ['method', 'Forma'], ['patient_id', 'Paciente', (r) => pn(r.patient_id)], ['payer', 'Pagador'], ['professional_id', 'Profissional', (r) => un(r.professional_id)],
      ['fiscal_type', 'Documento fiscal'], ['fiscal_status', 'Situação fiscal'], ['fiscal_number', 'Nº documento'], ['fiscal_date', 'Data do documento', (r) => fmtDate(r.fiscal_date)]]) });
    files.push({ name: 'planilhas/equipe.csv', data: toCsv(data.users, [['id', 'Código'], ['name', 'Nome'], ['email', 'E-mail'], ['role', 'Perfil'], ['title', 'Cargo'], ['register_number', 'Registro (CRP)'],
      ['cpf', 'CPF'], ['split_percent', 'Repasse (%)'], ['active', 'Ativo'], ['permissions', 'Permissões'], ['last_login', 'Último acesso', (r) => fmtDate(r.last_login)]]) });
    files.push({ name: 'planilhas/grupos.csv', data: toCsv((data.group_members || []).map((m) => ({ ...m, g: (data.groups || []).find((g) => g.id === m.group_id) || {} })),
      [['g', 'Grupo', (r) => r.g.name], ['g', 'Tipo', (r) => r.g.kind], ['g', 'Horário', (r) => r.g.schedule], ['patient_id', 'Participante', (r) => pn(r.patient_id)]]) });
    files.push({ name: 'planilhas/servicos.csv', data: toCsv(data.services || [], [['name', 'Serviço'], ['description', 'Descrição'], ['duration_min', 'Duração (min)'], ['price_cents', 'Valor (R$)', (r) => money(r.price_cents)], ['modality', 'Modalidade'], ['active', 'Ativo']]) });
    files.push({ name: 'planilhas/salas.csv', data: toCsv(data.rooms || [], [['name', 'Sala'], ['hourly_rate_cents', 'Valor hora (R$)', (r) => money(r.hourly_rate_cents)], ['period_rate_cents', 'Valor período (R$)', (r) => money(r.period_rate_cents)],
      ['period_hours', 'Horas do período'], ['monthly_rate_cents', 'Valor mensal (R$)', (r) => money(r.monthly_rate_cents)], ['sublet', 'Sublocável'], ['active', 'Ativa']]) });
    files.push({ name: 'planilhas/sublocatarios.csv', data: toCsv(data.room_tenants || [], [['name', 'Nome'], ['profession', 'Profissão'], ['document', 'Documento'], ['phone', 'Telefone'], ['email', 'E-mail'], ['color', 'Cor'],
      ['custom_rate_cents', 'Valor combinado/hora (R$)', (r) => money(r.custom_rate_cents)], ['active', 'Ativo'], ['notes', 'Observações']]) });
    files.push({ name: 'planilhas/reservas-de-salas.csv', data: toCsv(data.room_bookings || [], [['start', 'Início', (r) => fmtDate(r.start)], ['end', 'Término', (r) => fmtDate(r.end)], ['room_id', 'Sala', (r) => (R[r.room_id] || {}).name || ''],
      ['tenant_id', 'Sublocatário', (r) => (T[r.tenant_id] || {}).name || ''], ['price_cents', 'Valor (R$)', (r) => money(r.price_cents)], ['price_mode', 'Cobrança'], ['status', 'Situação'], ['payment_status', 'Pagamento'], ['notes', 'Observações']]) });
    files.push({ name: 'planilhas/solicitacoes-de-agendamento.csv', data: toCsv(data.booking_requests || [], [['created_at', 'Recebida em', (r) => fmtDate(r.created_at)], ['name', 'Nome'], ['phone', 'Telefone'], ['email', 'E-mail'],
      ['preferred_start', 'Horário desejado', (r) => fmtDate(r.preferred_start)], ['message', 'Mensagem'], ['status', 'Situação']]) });
    files.push({ name: 'planilhas/logs-do-sistema.csv', data: toCsv(data.audit || [], [['created_at', 'Data', (r) => fmtDate(r.created_at)], ['user_id', 'Usuário', (r) => un(r.user_id)], ['action', 'Ação'], ['entity', 'Item'], ['entity_id', 'Código'], ['detail', 'Detalhe'], ['ip', 'IP']]) });

    // prontuários em texto, uma pasta por paciente
    if (includeClinical) {
      const folder = (pid) => `prontuarios/${String(pid).padStart(4, '0')} - ${safeName(pn(pid))}`;
      const used = new Set(); const uniq = (n) => { let x = n; let i = 2; while (used.has(x)) x = n.replace(/(\.[a-z0-9]+)$/i, ` (${i++})$1`); used.add(x); return x; };
      for (const a of data.anamneses || []) {
        files.push({ name: uniq(`${folder(a.patient_id)}/anamnese-${a.model}-${(a.interview_date || a.created_at || '').slice(0, 10)}.txt`), data: anamneseText(a, pn(a.patient_id), un(a.author_id)) });
      }
      for (const r of data.reports || []) {
        const txt = [`${r.title}`, `Tipo: ${r.type}`, `Paciente: ${pn(r.patient_id)}`, `Profissional: ${un(r.author_id)}`, `Data: ${fmtDate(r.session_date || r.created_at)}`,
          r.private ? 'Registro privado do(a) autor(a)' : '', `Criado em ${fmtDate(r.created_at)} · atualizado em ${fmtDate(r.updated_at)}`, '', String(r.content || '')].filter((x) => x !== '').join('\n');
        files.push({ name: uniq(`${folder(r.patient_id)}/relatorios/${(r.session_date || r.created_at || '').slice(0, 10)} - ${safeName(r.title)}.txt`), data: txt });
      }
      for (const d of data.documents || []) {
        if (!d.patient_id) continue;
        const txt = (d.data && d.data.text) || JSON.stringify(d.data || {}, null, 2);
        files.push({ name: uniq(`${folder(d.patient_id)}/documentos/${(d.doc_date || d.created_at || '').slice(0, 10)} - ${safeName(d.title)}.txt`), data: `${txt}\n` });
      }
      // documentos em PDF assinados pelo paciente (e a via enviada)
      const RQ = byId('pdf_requests');
      for (const f of data.pdf_request_files || []) {
        const r = RQ[f.request_id]; if (!r) continue;
        let buf; try { buf = S.decryptBuf(get('SELECT data_enc FROM pdf_request_files WHERE id = ?', f.id).data_enc); } catch { continue; }
        const tag = f.kind === 'final' ? 'assinado (via final)' : f.uploaded_by ? 'assinado (anexado)' : 'devolvido pelo paciente';
        files.push({ name: uniq(`${folder(r.patient_id)}/documentos/${(f.created_at || '').slice(0, 10)} - ${safeName(r.title)} - ${tag}.pdf`), data: buf });
      }
      for (const a of data.report_audios || []) {
        let audio;
        try { audio = S.decryptBuf(get('SELECT data_enc FROM report_audios WHERE id = ?', a.id).data_enc); } catch { continue; }
        files.push({ name: a.arquivo, data: audio });
      }
      for (const p of data.patients) {
        const clin = CLIN.filter((c) => p[c]);
        if (clin.length) files.push({ name: uniq(`${folder(p.id)}/resumo-clinico.txt`), data: `${p.name}\n\nQueixa principal:\n${p.chief_complaint || ''}\n\nHipótese diagnóstica:\n${p.diagnosis || ''}\n\nMedicações:\n${p.medications || ''}\n\nHistórico:\n${p.history || ''}\n` });
      }
      files.push({ name: 'planilhas/anamneses.csv', data: toCsv(data.anamneses || [], [['patient_id', 'Paciente', (r) => pn(r.patient_id)], ['model', 'Modelo'], ['interview_date', 'Entrevista', (r) => fmtDate(r.interview_date)],
        ['status', 'Situação'], ['progress', 'Preenchimento (%)'], ['author_id', 'Profissional', (r) => un(r.author_id)]]) });
      files.push({ name: 'planilhas/relatorios.csv', data: toCsv(data.reports || [], [['patient_id', 'Paciente', (r) => pn(r.patient_id)], ['type', 'Tipo'], ['title', 'Título'], ['session_date', 'Data', (r) => fmtDate(r.session_date)],
        ['private', 'Privado'], ['author_id', 'Profissional', (r) => un(r.author_id)], ['content', 'Conteúdo']]) });
    }

    // modelos em PDF (contratos etc.)
    for (const t of data.pdf_templates || []) {
      let buf; try { buf = S.decryptBuf(get('SELECT data_enc FROM pdf_templates WHERE id = ?', t.id).data_enc); } catch { continue; }
      files.push({ name: `modelos-pdf/${t.id} - ${safeName(t.name)}.pdf`, data: buf });
    }
    // identidade visual
    for (const r of all("SELECT key, value FROM settings WHERE key LIKE 'brand_%'")) {
      const m = /^data:image\/([a-z+]+);base64,(.*)$/s.exec(r.value || '');
      if (m) files.push({ name: `marca/${r.key.slice(6)}.${m[1].replace('svg+xml', 'svg').replace('jpeg', 'jpg')}`, data: Buffer.from(m[2], 'base64') });
    }
    if (BRAND_DIR && fs.existsSync(BRAND_DIR)) {
      for (const f of fs.readdirSync(BRAND_DIR)) if (fs.statSync(path.join(BRAND_DIR, f)).isFile() && !files.some((x) => x.name.startsWith(`marca/${f.replace(/\.[^.]+$/, '')}.`))) files.push({ name: `marca/${f}`, data: fs.readFileSync(path.join(BRAND_DIR, f)) });
    }

    const c = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
    files.unshift({ name: 'LEIA-ME.txt', data: readme(c, includeClinical) });
    return { buf: core.zip(files), files: files.length };
  }
  function readme(c, clinical) {
    return `EXPORTAÇÃO COMPLETA DOS DADOS — ${setting('clinic_name') || 'Sistema clínico'}
Gerada em ${new Date().toLocaleString('pt-BR')}

Este arquivo reúne todos os dados do sistema em formatos abertos, para guardar ou levar para outro sistema.

CONTEÚDO
  planilhas/          Planilhas prontas (abrem no Excel, LibreOffice e Google Planilhas):
                      clientes, atendimentos, financeiro, equipe, grupos, serviços, salas,
                      sublocatários, reservas de salas, solicitações de agendamento${clinical ? ', anamneses, relatórios' : ''} e logs.
  prontuarios/        ${clinical ? 'Uma pasta por paciente com as anamneses, os relatórios/evoluções e o resumo clínico em texto, e as gravações de áudio das sessões (pasta audios).' : '(não incluído nesta exportação)'}
  tabelas/            Uma planilha por tabela do banco, com os nomes de colunas originais (para importação técnica).
  dados-completos.json Todos os dados em JSON, já legíveis — o formato mais fácil para outro sistema importar.
  marca/              Logotipos da clínica.

QUANTIDADES
  Pacientes: ${c.patients || 0} · Atendimentos: ${c.appointments || 0} · Lançamentos financeiros: ${c.transactions || 0}
  Anamneses: ${clinical ? c.anamneses || 0 : '—'} · Relatórios e evoluções: ${clinical ? c.reports || 0 : '—'} · Reservas de salas: ${c.room_bookings || 0}

DETALHES TÉCNICOS
  · Planilhas CSV em UTF-8, separadas por ponto e vírgula (;). Valores em reais com vírgula decimal.
  · Em "tabelas/" e no JSON, valores em centavos (campos *_cents) e datas no formato AAAA-MM-DD.
  · Senhas de acesso e tokens não são exportados.

ATENÇÃO — SIGILO E LGPD
  ${clinical ? 'Este arquivo contém dados clínicos SIGILOSOS sem criptografia (anamneses, relatórios e evoluções).' : 'Este arquivo contém dados pessoais dos pacientes.'}
  Guarde-o em local protegido, não envie por e-mail ou aplicativos de mensagem e apague as cópias que não forem mais necessárias.
  O prontuário psicológico deve ser guardado por no mínimo 5 anos (Res. CFP nº 001/2009).
`;
  }
  app.post('/api/backup/export', auth, adminOnly, (req, res) => {
    const b = req.body || {};
    confirmAdmin(req, b.admin_password);
    const clinical = b.include_clinical !== false;
    const { buf } = buildExport(clinical);
    setSetting('backup_export_last', new Date().toISOString());
    audit(req, 'exportacao_completa', 'backup', null, clinical ? 'com dados clínicos' : 'sem dados clínicos');
    res.set({ 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="exportacao-completa-${stamp()}.zip"` });
    res.send(buf);
  });

  /* ---------- situação ---------- */
  app.get('/api/backup/status', auth, adminOnly, (req, res) => {
    let pending = null;
    try { pending = JSON.parse(fs.readFileSync(path.join(RESTORE_DIR, 'pending.json'), 'utf8')); } catch { /* nenhuma */ }
    let lastRestore = null;
    try { lastRestore = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'last-restore.json'), 'utf8')); } catch { /* nenhuma */ }
    const dbFile = path.join(DATA_DIR, 'clinica.db');
    res.json({
      auto_enabled: setting('backup_auto') !== '0', retention_days: int(setting('backup_retention_days')) || 30,
      auto_last: setting('backup_auto_last') || null, manual_last: setting('backup_manual_last') || null, export_last: setting('backup_export_last') || null,
      auto_files: autoFiles(), db_size: fs.existsSync(dbFile) ? fs.statSync(dbFile).size : 0, counts: counts(), data_dir: DATA_DIR,
      key_from_env: S.keyFromEnv(), pending_restore: pending, last_restore: lastRestore,
    });
  });
  app.put('/api/backup/settings', auth, adminOnly, (req, res) => {
    const b = req.body || {};
    if ('auto_enabled' in b) setSetting('backup_auto', b.auto_enabled ? '1' : '0');
    if ('retention_days' in b) setSetting('backup_retention_days', Math.min(365, Math.max(7, int(b.retention_days) || 30)));
    audit(req, 'backup_configurado', 'backup');
    res.json({ ok: true });
  });
  app.post('/api/backup/auto-now', auth, adminOnly, (req, res) => {
    const name = autoBackup(true);
    audit(req, 'backup_automatico_manual', 'backup', null, name);
    res.json({ ok: true, name });
  });

  /* ---------- restaurar ---------- */
  // Recebe o arquivo .rybackup como dados binários (exige o cabeçalho X-Restore-Request, que um site de fora não consegue enviar).
  app.post('/api/backup/restore', auth, adminOnly, require('express').raw({ type: 'application/octet-stream', limit: '1gb' }), (req, res) => {
    const dec = (h) => { try { return Buffer.from(String(req.get(h) || ''), 'base64').toString('utf8'); } catch { return ''; } };
    confirmAdmin(req, dec('X-Admin-Password'));
    if (!Buffer.isBuffer(req.body) || !req.body.length) fail(400, 'Envie o arquivo da cópia de segurança.');
    const files = core.unzip(core.openBundle(req.body, dec('X-Backup-Password')));
    if (!files['clinica.db'] || !files['secret.key']) fail(400, 'A cópia está incompleta (faltam o banco de dados ou a chave).');
    let manifest = {}; try { manifest = JSON.parse(files['manifest.json'].toString('utf8')); } catch { /* opcional */ }
    fs.rmSync(RESTORE_DIR, { recursive: true, force: true });
    fs.mkdirSync(RESTORE_DIR, { recursive: true });
    const dbPath = path.join(RESTORE_DIR, 'clinica.db');
    fs.writeFileSync(dbPath, files['clinica.db']);
    const keyHex = files['secret.key'].toString('utf8').trim();
    let summary;
    try {
      if (!/^[0-9a-f]{64}$/i.test(keyHex)) throw new Error('chave inválida');
      const d = new DatabaseSync(dbPath, { readOnly: true });
      try {
        const ok = d.prepare('PRAGMA integrity_check').get();
        if (!ok || Object.values(ok)[0] !== 'ok') throw new Error('banco danificado');
        summary = counts((sql) => d.prepare(sql).all());
        // confere se a chave abre os dados sigilosos da cópia
        for (const q of ["SELECT content_enc AS v FROM reports LIMIT 1", "SELECT data_enc AS v FROM anamneses LIMIT 1", "SELECT chief_complaint AS v FROM patients WHERE chief_complaint LIKE 'v1:%' LIMIT 1"]) {
          let sample = null; try { sample = d.prepare(q).get(); } catch { continue; }
          if (sample && sample.v) { try { S.decrypt(sample.v, Buffer.from(keyHex, 'hex')); } catch { throw new Error('a chave não corresponde aos dados'); } break; }
        }
      } finally { d.close(); }
    } catch (e) {
      fs.rmSync(RESTORE_DIR, { recursive: true, force: true });
      fail(400, `A cópia não pôde ser validada (${e.message}).`);
    }
    fs.writeFileSync(path.join(RESTORE_DIR, 'secret.key'), keyHex, { mode: 0o600 });
    const pending = { staged_at: new Date().toISOString(), by: req.user.name, backup_created_at: manifest.created_at || null, clinic: manifest.clinic || '', counts: summary };
    fs.writeFileSync(path.join(RESTORE_DIR, 'pending.json'), JSON.stringify(pending, null, 2));
    // cópia do estado atual, por segurança, antes da troca
    autoBackup(true);
    audit(req, 'restauracao_agendada', 'backup', null, manifest.created_at || '');
    res.json({ ok: true, pending, key_from_env: S.keyFromEnv() });
  });
  app.post('/api/backup/restore/cancel', auth, adminOnly, (req, res) => {
    fs.rmSync(RESTORE_DIR, { recursive: true, force: true });
    audit(req, 'restauracao_cancelada', 'backup');
    res.json({ ok: true });
  });

  return { buildBundle, buildExport, autoBackup };
};

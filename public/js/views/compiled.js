/* Relatório compilado do paciente: relatório psicológico geral ou registro de evolução clínica (todas as sessões) */
'use strict';
(function () {
  const { esc, icon } = App;
  const Doc = () => App.Doc;
  const d10 = (v) => String(v || '').slice(0, 10);
  const br = (v) => (v ? App.fmtDate(v) : '');
  const cut = (s, n = 260) => { s = String(s || '').replace(/\s+/g, ' ').trim(); return s.length > n ? `${s.slice(0, n - 1).trim()}…` : s; };

  // separa a evolução nos tópicos do modelo (Demanda / Intervenções / Observações / Plano)
  const TOPICS = [
    ['demanda', /^(demanda|tema|queixa|assunto)/i],
    ['intervencoes', /^(interven|técnica|tecnica|procedimento|manejo)/i],
    ['observacoes', /^(observa|impress|análise|analise|percep)/i],
    ['plano', /^(encaminhamento|plano|tarefa|próxima|proxima|combinado)/i],
  ];
  function topics(text) {
    const out = { demanda: [], intervencoes: [], observacoes: [], plano: [], livre: [] };
    let cur = 'livre';
    for (const raw of String(text || '').replace(/\r/g, '').split('\n')) {
      const line = raw.trim().replace(/^\[\d+:\d{2}(:\d{2})?\]\s*/, '');
      const h = /^([^:]{3,70}):\s*(.*)$/.exec(line);
      if (h) {
        const t = TOPICS.find(([, re]) => re.test(h[1].trim()));
        if (t) { cur = t[0]; if (h[2]) out[cur].push(h[2]); continue; }
      }
      if (line) out[cur].push(line.replace(/^\[\d+:\d{2}(:\d{2})?\]\s*/, ''));
    }
    for (const k of Object.keys(out)) out[k] = out[k].join(' ').trim();
    if (!out.observacoes && out.livre) out.observacoes = out.livre;
    return out;
  }

  function frequency(dates) {
    if (dates.length < 3) return '';
    const ds = dates.map((d) => App.parse(d).getTime()).sort((a, b) => a - b);
    const gaps = ds.slice(1).map((t, i) => (t - ds[i]) / 86400000).sort((a, b) => a - b);
    const med = gaps[Math.floor(gaps.length / 2)];
    if (med <= 4) return 'duas ou mais vezes por semana';
    if (med <= 9) return 'semanal';
    if (med <= 18) return 'quinzenal';
    if (med <= 40) return 'mensal';
    return 'esporádica';
  }

  App.route('relatorio-paciente', {
    allowed: () => App.can('relatorios'),
    async render(el, pid) {
      pid = Number(pid);
      const qs = new URLSearchParams((location.hash.split('?')[1]) || '');
      const st = {
        mode: qs.get('modo') === 'evolucao' ? 'evolucao' : 'geral', from: '', to: '', privados: false,
        interessado: '', finalidade: 'Acompanhamento psicológico — solicitação do(a) próprio(a) paciente',
        demanda: null, procedimento: null, analise: null, conclusao: null,
        incl: { frequencia: true, tabela: false, anexo: true, anamnese: true, outros: true },
        assinar: true, local: localStorage.getItem('doc-local') || '',
      };
      let data = null; let sig = null;
      el.innerHTML = `<a class="crumb" href="#/pacientes/${pid}">${icon('chevL', 'sm')} Voltar ao paciente</a>
        <div class="page-head no-print"><div><h1>Relatório do paciente</h1><div class="sub">Reúne automaticamente todas as sessões e registros do período em um documento profissional.</div></div></div>
        <div class="cmp">
          <aside class="cmp-side no-print card card-pad" id="cmp-side"></aside>
          <div class="cmp-main"><div id="cmp-bar"></div><div id="cmp-doc"><div class="empty"><span class="spinner" style="display:inline-block;color:var(--accent)"></span></div></div></div>
        </div>`;

      const side = App.$('#cmp-side');
      const drawSide = () => {
        const geral = st.mode === 'geral';
        const ta = (k, label, rows, hint) => `<div class="field"><label>${label}${hint ? ` <span class="faint" style="font-weight:400">${hint}</span>` : ''}</label><textarea class="textarea" data-k="${k}" rows="${rows}">${esc(st[k] || '')}</textarea></div>`;
        const ck = (k, label) => `<label class="check"><input type="checkbox" data-incl="${k}" ${st.incl[k] ? 'checked' : ''}> <span>${label}</span></label>`;
        side.innerHTML = `
          <div class="seg cmp-mode" role="tablist">
            <button class="${geral ? 'on' : ''}" data-mode="geral">${icon('book', 'sm')} Relatório geral</button>
            <button class="${geral ? '' : 'on'}" data-mode="evolucao">${icon('activity', 'sm')} Evolução clínica</button></div>
          <p class="faint cmp-help">${geral ? 'Relatório psicológico completo (estrutura da Resolução CFP nº 06/2019), com a compilação de todas as sessões em anexo.' : 'Registro de evolução clínica sessão a sessão, com frequência e presença no período.'}</p>
          <div class="cmp-sec"><b>Período</b>
            <div class="grid-2">${App.field('De', 'from', st.from, { type: 'date' })}${App.field('Até', 'to', st.to, { type: 'date' })}</div>
            <div class="chips cmp-chips">${[['all', 'Todo o acompanhamento'], ['3', 'Últimos 3 meses'], ['6', 'Últimos 6 meses'], ['y', 'Este ano']].map(([k, l]) => `<button class="chip" data-per="${k}">${l}</button>`).join('')}</div>
          </div>
          ${geral ? `<div class="cmp-sec"><b>Identificação</b>
            ${App.field('Interessado(a) / solicitante', 'interessado', st.interessado, { ph: 'Ex.: o(a) próprio(a) paciente, Dr(a). …, escola …' })}
            ${App.field('Assunto / finalidade', 'finalidade', st.finalidade)}</div>
          <div class="cmp-sec"><b>Conteúdo</b>
            ${ta('demanda', '2. Descrição da demanda', 4)}
            ${ta('procedimento', '3. Procedimento', 6, '(gerado a partir da agenda)')}
            ${ta('analise', '4. Análise', 10, '(rascunho a partir das evoluções)')}
            <button class="btn sm ghost" id="cmp-redraft">${icon('sparkle', 'sm')} Refazer rascunho a partir das evoluções</button>
            ${ta('conclusao', '5. Conclusão', 5)}</div>` : ''}
          <div class="cmp-sec"><b>Incluir</b>
            ${ck('frequencia', 'Resumo de frequência (sessões, faltas, assiduidade)')}
            ${ck('tabela', 'Tabela com todos os atendimentos do período')}
            ${geral ? ck('anexo', 'Anexo: registro de evolução sessão a sessão') : ''}
            ${geral && data && data.clinical_access ? ck('anamnese', 'Dados da anamnese na demanda e no procedimento') : ''}
            ${geral ? ck('outros', 'Lista de outros documentos emitidos') : ''}
            <label class="check"><input type="checkbox" id="cmp-priv" ${st.privados ? 'checked' : ''}> <span>Incluir meus registros <b>privados</b> ${icon('lock', 'sm')}</span></label>
          </div>
          <div class="cmp-sec"><b>Assinatura</b>
            ${App.field('Local', 'local', st.local, { ph: 'Ex.: São Paulo – SP' })}
            <label class="check"><input type="checkbox" id="cmp-sig" ${st.assinar ? 'checked' : ''}> <span>Inserir a imagem da minha assinatura</span></label>
            <div class="cmp-sigprev">${sig ? `<img src="${esc(sig)}" alt="">` : '<span class="faint">Nenhuma assinatura cadastrada — o documento terá o espaço para assinar.</span>'}</div>
            <button class="btn sm" id="cmp-sigset">${icon('pen', 'sm')} ${sig ? 'Alterar assinatura' : 'Cadastrar assinatura'}</button>
          </div>`;
        side.querySelectorAll('[data-mode]').forEach((b) => { b.onclick = () => { if (st.mode === b.dataset.mode) return; st.mode = b.dataset.mode; history.replaceState(null, '', `#/relatorio-paciente/${pid}?modo=${st.mode}`); load(); }; });
        side.querySelectorAll('[data-per]').forEach((b) => {
          b.onclick = () => {
            const now = new Date(); const k = b.dataset.per;
            if (k === 'all') { st.from = ''; st.to = ''; } else if (k === 'y') { st.from = `${now.getFullYear()}-01-01`; st.to = App.isoDate(now); } else { const d = new Date(now); d.setMonth(d.getMonth() - Number(k)); st.from = App.isoDate(d); st.to = App.isoDate(now); }
            load();
          };
        });
        side.querySelectorAll('input[name=from], input[name=to]').forEach((i) => { i.onchange = () => { st[i.name] = i.value; load(); }; });
        side.querySelectorAll('input[name=interessado], input[name=finalidade], input[name=local]').forEach((i) => { i.oninput = () => { st[i.name] = i.value; if (i.name === 'local') localStorage.setItem('doc-local', i.value); preview(); }; });
        side.querySelectorAll('textarea[data-k]').forEach((t) => { t.oninput = () => { st[t.dataset.k] = t.value; preview(); }; });
        side.querySelectorAll('[data-incl]').forEach((c) => { c.onchange = () => { st.incl[c.dataset.incl] = c.checked; preview(); }; });
        App.$('#cmp-priv').onchange = (e) => { st.privados = e.target.checked; load(); };
        App.$('#cmp-sig').onchange = (e) => { st.assinar = e.target.checked; preview(); };
        App.$('#cmp-sigset').onclick = () => Doc().openSignatureSetup((s) => { sig = s; drawSide(); preview(); });
        const rd = App.$('#cmp-redraft');
        if (rd) rd.onclick = async () => {
          if (st.analise && !await App.confirm('Refazer rascunho', 'O texto atual da Análise será substituído por um novo rascunho gerado a partir das evoluções.', { okText: 'Refazer' })) return;
          st.analise = draftAnalise(); drawSide(); preview();
        };
      };

      /* ---------- textos sugeridos ---------- */
      const P = () => data.patient;
      const pname = () => P().social_name || P().name;
      const evolutions = () => data.reports.filter((r) => r.type === 'evolucao');
      const done = () => data.appointments.filter((a) => a.status === 'realizado');
      const sessionDates = () => { const s = new Set(done().map((a) => d10(a.start))); evolutions().forEach((r) => s.add(d10(r.session_date || r.created_at))); return [...s].sort(); };
      const periodTxt = () => { const ds = sessionDates(); const a = st.from || ds[0]; const b = st.to || ds[ds.length - 1]; return a ? `${br(a)} a ${br(b || App.isoDate(new Date()))}` : 'sem sessões registradas'; };
      const lastAnam = () => (st.incl.anamnese && data.anamneses.length ? data.anamneses[data.anamneses.length - 1] : null);

      function draftDemanda() {
        const a = lastAnam(); const d = (a && a.data) || {};
        const parts = [];
        const motivo = d.motivo || d.queixa || d.motivo_consulta || P().chief_complaint;
        if (motivo) parts.push(`${pname()} buscou atendimento psicológico relatando: ${String(motivo).trim().replace(/\.?$/, '.')}`);
        if (d.inicio) parts.push(`Quanto ao início e à intensidade das dificuldades, refere: ${String(d.inicio).trim().replace(/\.?$/, '.')}`);
        if (d.expectativas) parts.push(`Em relação ao processo terapêutico, expressa como expectativa: ${String(d.expectativas).trim().replace(/\.?$/, '.')}`);
        return parts.join('\n\n') || `[Descreva o motivo da busca pelo atendimento, quem encaminhou e as informações que justificam a elaboração deste documento.]`;
      }
      function draftProcedimento() {
        const ds = sessionDates(); const n = done().length || evolutions().length;
        const mods = [...new Set(done().map((a) => (App.DICT.modality[a.modality] || a.modality || '').toLowerCase()).filter(Boolean))];
        const durs = done().map((a) => (App.parse(a.end) - App.parse(a.start)) / 60000).filter((m) => m > 0).sort((a, b) => a - b);
        const dur = durs.length ? Math.round(durs[Math.floor(durs.length / 2)]) : 0;
        const faltas = data.appointments.filter((a) => a.status === 'faltou').length;
        const freq = frequency(done().map((a) => a.start));
        const L = [];
        L.push(`O presente documento considera o acompanhamento psicológico realizado no período de ${periodTxt()}. Foram realizadas ${n} ${n === 1 ? 'sessão' : 'sessões'} de psicoterapia individual${mods.length ? `, na modalidade ${mods.join(' e ')}` : ''}${freq ? `, com frequência predominantemente ${freq}` : ''}${dur ? ` e duração aproximada de ${dur} minutos cada` : ''}.${faltas ? ` No período, ${faltas === 1 ? 'houve 1 falta registrada' : `houve ${faltas} faltas registradas`}.` : ''}`);
        const rec = ['escuta clínica', 'registro de evolução a cada sessão'];
        const a = lastAnam();
        if (a) rec.unshift(`entrevista inicial semiestruturada (anamnese — modelo ${(App.ANAMNESE[a.model] || {}).label || a.model}, ${br(a.interview_date || a.created_at)})`);
        if (data.reports.some((r) => r.audio_count)) rec.push('gravação em áudio de sessões, mediante consentimento do(a) paciente, utilizada exclusivamente como apoio ao registro clínico');
        L.push(`Como procedimentos e recursos técnicos, foram utilizados: ${rec.join('; ')}.`);
        if ([...ds].length && ds[0]) L.push(`[Acrescente, se houver, testes ou instrumentos aplicados, contatos com outros profissionais e a abordagem teórica que fundamenta o trabalho.]`);
        return L.join('\n\n');
      }
      function draftAnalise() {
        const evs = evolutions();
        if (!evs.length) return '[Não há evoluções registradas no período. Descreva aqui a análise do processo.]';
        const T = { demanda: [], intervencoes: [], observacoes: [], plano: [] };
        for (const r of evs) {
          const t = topics(r.content); const dt = App.fmtDate(r.session_date || r.created_at).slice(0, 5);
          for (const k of Object.keys(T)) if (t[k]) T[k].push(`• ${dt} — ${cut(t[k], 230)}`);
        }
        const L = [`Ao longo de ${evs.length} ${evs.length === 1 ? 'sessão registrada' : 'sessões registradas'}, o processo psicoterapêutico apresentou as temáticas, intervenções e observações sintetizadas a seguir, extraídas dos registros de evolução.`,
          '[Revise e reescreva este rascunho com a sua análise técnica: a evolução do quadro, os recursos e as dificuldades observadas e a resposta às intervenções.]'];
        if (T.demanda.length) L.push(`Temáticas e demandas trabalhadas:\n${T.demanda.join('\n')}`);
        if (T.intervencoes.length) L.push(`Intervenções e técnicas utilizadas:\n${T.intervencoes.join('\n')}`);
        if (T.observacoes.length) L.push(`Observações clínicas relevantes:\n${T.observacoes.join('\n')}`);
        return L.join('\n\n');
      }
      const draftConclusao = () => `Diante do exposto, considera-se que ${pname()} [descreva a evolução observada e a condição atual em relação à demanda inicial].\n\nRecomenda-se [continuidade do acompanhamento psicológico, com frequência …; encaminhamentos; orientações].`;

      /* ---------- modelo do documento ---------- */
      function buildModel() {
        const p = P(); const pr = data.professional; const geral = st.mode === 'geral';
        const age = p.birth_date ? `${App.age(p.birth_date)} anos` : '';
        const B = [];
        const ident = [['Paciente', p.social_name ? `${p.social_name} (nome civil: ${p.name})` : p.name], ['Data de nascimento', p.birth_date ? `${br(p.birth_date)}${age ? ` · ${age}` : ''}` : ''],
          ['Responsável legal', p.guardian_name || ''], ['Período', periodTxt()], ['Profissional', `${pr.name}${pr.register_number ? ` — ${pr.register_number}` : ''}`]];
        const evs = evolutions(); const apps = data.appointments;
        const stats = () => {
          const real = apps.filter((a) => a.status === 'realizado').length; const falt = apps.filter((a) => a.status === 'faltou').length;
          const canc = apps.filter((a) => ['cancelado', 'remarcado'].includes(a.status)).length;
          return { t: 'stats', items: [[real, 'sessões realizadas'], [falt, falt === 1 ? 'falta' : 'faltas'], [canc, 'canceladas / remarcadas'], [`${real + falt ? Math.round(real / (real + falt) * 100) : 0}%`, 'assiduidade'], [evs.length, evs.length === 1 ? 'evolução registrada' : 'evoluções registradas']] };
        };
        const apptTable = () => ({ t: 'table', head: ['Data', 'Horário', 'Atendimento', 'Modalidade', 'Situação'],
          rows: apps.map((a) => [App.fmtDate(a.start), App.fmtTime(a.start), App.DICT.apptType[a.type] || a.type || '', App.DICT.modality[a.modality] || a.modality || '', (App.DICT.apptStatus[a.status] || [a.status])[0]]) });
        const entries = () => {
          const byDay = {}; apps.forEach((a) => { byDay[d10(a.start)] = a; });
          return evs.map((r, i) => {
            const day = d10(r.session_date || r.created_at); const a = byDay[day];
            const meta = [`${App.fmtLong(App.parse(day))} de ${day.slice(0, 4)}`, a ? App.fmtTime(a.start) : '', a ? (App.DICT.modality[a.modality] || '') : '', r.author_name && r.author_name !== pr.name ? r.author_name : ''].filter(Boolean).join(' · ');
            const foot = [r.private ? 'Registro privado do(a) profissional' : '', r.audio_count ? `Áudio da sessão arquivado no prontuário (${App.fmtDur(r.audio_seconds)})` : ''].filter(Boolean).join(' · ');
            return { t: 'entry', head: `Sessão ${i + 1}${r.title && !/^sess[aã]o\s*\d+$/i.test(r.title) ? ` — ${r.title}` : ''}`, meta, text: r.content, foot };
          });
        };

        if (geral) {
          B.push({ t: 'h', text: '1. Identificação' });
          B.push({ t: 'kv', rows: [['Autora / autor', `${pr.name}${pr.title ? `, ${pr.title}` : ''}${pr.register_number ? ` — ${pr.register_number}` : ''}`], ['Interessado(a)', st.interessado || pname()], ['Assunto / finalidade', st.finalidade], ...ident.slice(0, 4)] });
          B.push({ t: 'h', text: '2. Descrição da demanda' }, { t: 'p', text: st.demanda });
          B.push({ t: 'h', text: '3. Procedimento' }, { t: 'p', text: st.procedimento });
          if (st.incl.frequencia) B.push(stats());
          if (st.incl.tabela && apps.length) B.push(apptTable());
          B.push({ t: 'h', text: '4. Análise' }, { t: 'p', text: st.analise });
          B.push({ t: 'h', text: '5. Conclusão' }, { t: 'p', text: st.conclusao });
          const outros = data.reports.filter((r) => r.type !== 'evolucao');
          if (st.incl.outros && outros.length) {
            B.push({ t: 'h', text: 'Documentos e registros do período' });
            B.push({ t: 'table', head: ['Data', 'Tipo', 'Título'], rows: outros.map((r) => [br(r.session_date || r.created_at), App.DICT.reportType[r.type] || r.type, r.title]) });
          }
          if (st.incl.anexo && evs.length) {
            B.push({ t: 'h', text: `Anexo — Registro de evolução sessão a sessão (${evs.length})` });
            B.push({ t: 'note', text: 'Compilação cronológica dos registros de evolução do prontuário no período, que fundamentam este relatório.' });
            B.push(...entries());
          }
        } else {
          B.push({ t: 'h', text: 'Identificação' }, { t: 'kv', rows: ident });
          if (st.incl.frequencia) B.push({ t: 'h', text: 'Frequência no período' }, stats());
          if (st.incl.tabela && apps.length) B.push(apptTable());
          B.push({ t: 'h', text: `Evolução sessão a sessão (${evs.length})` });
          if (evs.length) B.push(...entries()); else B.push({ t: 'p', text: 'Não há evoluções registradas no período selecionado.' });
        }
        const place = `${st.local ? `${st.local}, ` : ''}${Doc().longDate()}.`;
        return {
          title: geral ? 'Relatório Psicológico' : 'Registro de Evolução Clínica',
          subtitle: geral ? 'Documento psicológico · Resolução CFP nº 06/2019' : `Prontuário psicológico · ${periodTxt()}`,
          blocks: B,
          sign: { name: pr.name, title: pr.title || 'Psicóloga', register: pr.register_number, image: st.assinar ? sig : null, place },
          footer: geral
            ? 'Este documento é sigiloso, foi elaborado conforme a Resolução CFP nº 06/2019 e destina-se exclusivamente à finalidade descrita na identificação, não devendo ser utilizado para outros fins. Seu conteúdo reflete a análise técnica do momento em que foi emitido.'
            : 'Registro documental do prontuário psicológico (Resoluções CFP nº 01/2009 e nº 06/2019). Conteúdo sigiloso, de uso restrito ao acompanhamento do(a) paciente.',
          filename: `${geral ? 'Relatorio psicologico' : 'Evolucao clinica'} - ${pname()} - ${App.isoDate(new Date())}`,
        };
      }
      let model = null;
      const preview = App.debounce(() => { if (!data) return; model = buildModel(); App.$('#cmp-doc').innerHTML = Doc().render(model); }, 120);

      App.$('#cmp-bar').innerHTML = Doc().exportBar(App.can('relatorios', 'edit') ? `<button class="btn primary" data-save>${icon('check')} Salvar cópia no prontuário</button>` : '');
      Doc().bindExport(App.$('#cmp-bar'), () => { model = buildModel(); return model; });
      const sv = App.$('#cmp-bar [data-save]');
      if (sv) sv.onclick = async () => {
        model = buildModel();
        try {
          const r = await App.busy(sv, () => App.post('/reports', { patient_id: pid, type: 'relatorio', title: `${model.title} — ${periodTxt()}`, session_date: App.isoDate(new Date()), content: Doc().toText(model) }));
          App.toast('Cópia salva em Relatórios e evoluções do paciente.');
          sv.dataset.saved = r.id;
        } catch (ex) { App.handle(ex); }
      };

      async function load() {
        App.$('#cmp-doc').style.opacity = '.5';
        const q = new URLSearchParams({ modo: st.mode, ...(st.from ? { de: st.from } : {}), ...(st.to ? { ate: st.to } : {}), ...(st.privados ? { privados: '1' } : {}) });
        try {
          [data, sig] = await Promise.all([App.get(`/prontuario/${pid}/compilado?${q}`), Doc().mySignature()]);
        } catch (ex) { App.$('#cmp-doc').innerHTML = App.empty('alert', ex.message); return; }
        if (!st.interessado) st.interessado = data.patient.guardian_name && data.patient.birth_date && App.age(data.patient.birth_date) < 18 ? `${data.patient.guardian_name} (responsável)` : (data.patient.social_name || data.patient.name);
        // textos gerados: refeitos quando o período muda, a menos que já tenham sido editados à mão
        for (const [k, fn] of [['demanda', draftDemanda], ['procedimento', draftProcedimento], ['analise', draftAnalise], ['conclusao', draftConclusao]]) {
          if (st[k] === null || st[k] === st[`_auto_${k}`]) { st[k] = fn(); st[`_auto_${k}`] = st[k]; }
        }
        App.$('#cmp-doc').style.opacity = '';
        drawSide(); model = buildModel(); App.$('#cmp-doc').innerHTML = Doc().render(model);
      }
      await load();
    },
  });

  /** Janela rápida para escolher o tipo de relatório do paciente */
  App.openPatientReportPicker = (p) => {
    App.modal({
      title: 'Emitir relatório do paciente', icon: 'book', size: 'wide',
      body: `<div class="rp-pick-grid">
        <button class="rp-pick" data-m="geral">${icon('book')}<b>Relatório geral</b><span>Relatório psicológico completo — identificação, demanda, procedimento, análise e conclusão — com todas as sessões compiladas em anexo.</span></button>
        <button class="rp-pick" data-m="evolucao">${icon('activity')}<b>Somente evolução clínica</b><span>Registro de evolução sessão a sessão, com frequência e presença no período escolhido.</span></button></div>
        <p class="faint" style="font-size:12.5px;margin:14px 0 0">Você poderá ajustar o período, revisar os textos e então baixar em PDF, Word ou imprimir — com seu logotipo e sua assinatura.</p>`,
      onMount(m, close) { m.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { close(); App.go(`#/relatorio-paciente/${p.id}?modo=${b.dataset.m}`); }; }); },
    });
  };
})();

/* Relatório compilado do paciente: relatório psicológico geral ou registro de evolução clínica (todas as sessões) */
'use strict';
(function () {
  const { esc, icon } = App;
  const Doc = () => App.Doc;
  const d10 = (v) => String(v || '').slice(0, 10);
  const br = (v) => (v ? App.fmtDate(v) : '');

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
        destino: '', fontes: { psiq: false, neuro: false }, cpf: true,
        finalidade: null, historico: null, hipoteses: null, observacoes: null, consideracoes: null, conclusao: null, recomendacoes: null,
        incl: { frequencia: qs.get('modo') === 'evolucao', tabela: false, anexo: false, anamnese: true, outros: false },
        assinar: true, local: localStorage.getItem('doc-local') || (App.state.settings || {}).city || '',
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
          <p class="faint cmp-help">${geral ? 'Relatório psicológico no modelo da clínica, a pedido do(a) paciente (estrutura da Resolução CFP nº 06/2019). Opcional: todas as sessões compiladas em anexo.' : 'Registro de evolução clínica sessão a sessão, com frequência e presença no período.'}</p>
          <div class="cmp-sec"><b>Período</b>
            <div class="grid-2">${App.field('De', 'from', st.from, { type: 'date' })}${App.field('Até', 'to', st.to, { type: 'date' })}</div>
            <div class="chips cmp-chips">${[['all', 'Todo o acompanhamento'], ['3', 'Últimos 3 meses'], ['6', 'Últimos 6 meses'], ['y', 'Este ano']].map(([k, l]) => `<button class="chip" data-per="${k}">${l}</button>`).join('')}</div>
          </div>
          ${geral ? `<div class="cmp-sec"><b>Solicitação</b>
            ${App.field('Para apresentação a (opcional)', 'destino', st.destino, { ph: 'Ex.: médico(a) psiquiatra, perícia do INSS, escola…' })}
            <div class="faint" style="font-size:12px">Informações complementares consideradas:</div>
            <label class="check"><input type="checkbox" data-fonte="psiq" ${st.fontes.psiq ? 'checked' : ''}> <span>Acompanhamento psiquiátrico</span></label>
            <label class="check"><input type="checkbox" data-fonte="neuro" ${st.fontes.neuro ? 'checked' : ''}> <span>Avaliação neuropsicológica</span></label>
            ${data && data.patient.cpf ? `<label class="check"><input type="checkbox" id="cmp-cpf" ${st.cpf ? 'checked' : ''}> <span>Mostrar o CPF na identificação</span></label>` : ''}</div>
          <div class="cmp-sec"><b>Conteúdo</b>
            ${App.state.ia && App.state.ia.enabled ? `<div class="ia-gen">
              <button class="btn primary" id="cmp-ia">${icon('sparkle')} Gerar relatório com IA</button>
              <span class="faint">A IA analisa todas as evoluções, a anamnese e os dados do período e redige as seis seções. Você revisa antes de emitir.</span>
              ${st._ia ? `<div class="ia-done">${icon('check', 'sm')} Texto gerado pela IA a partir de ${st._ia} — revise e ajuste antes de emitir.</div>` : ''}</div>` : ''}
            ${ta('finalidade', '1. Identificação e finalidade do documento', 7)}
            ${ta('historico', '2. Histórico de acompanhamento', 7)}
            ${ta('hipoteses', 'Hipóteses diagnósticas', 3, '(uma por linha — ex.: F41.1 – Transtorno de ansiedade generalizada)')}
            ${ta('observacoes', '3. Observações clínicas', 9)}
            ${ta('consideracoes', '4. Considerações clínicas', 7)}
            ${ta('conclusao', '5. Conclusão', 5)}
            ${ta('recomendacoes', '6. Recomendações', 5)}
            <button class="btn sm ghost" id="cmp-redraft">${icon('layers', 'sm')} Restaurar os textos-modelo</button></div>` : ''}
          <div class="cmp-sec"><b>Incluir</b>
            ${ck('frequencia', 'Resumo de frequência (sessões, faltas, assiduidade)')}
            ${ck('tabela', 'Tabela com todos os atendimentos do período')}
            ${geral ? ck('anexo', 'Anexo: registro de evolução sessão a sessão (compilado)') : ''}
            ${geral && data && data.clinical_access ? ck('anamnese', 'Usar a anamnese nos rascunhos (motivo da procura)') : ''}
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
        side.querySelectorAll('[data-fonte]').forEach((c) => { c.onchange = () => { st.fontes[c.dataset.fonte] = c.checked; redraft(false); }; });
        const cpfc = App.$('#cmp-cpf'); if (cpfc) cpfc.onchange = (e) => { st.cpf = e.target.checked; preview(); };
        side.querySelectorAll('input[name=destino]').forEach((i) => { i.oninput = App.debounce(() => { st.destino = i.value; redraft(false); }, 300); });
        side.querySelectorAll('input[name=local]').forEach((i) => { i.oninput = () => { st[i.name] = i.value; if (i.name === 'local') localStorage.setItem('doc-local', i.value); preview(); }; });
        side.querySelectorAll('textarea[data-k]').forEach((t) => { t.oninput = () => { st[t.dataset.k] = t.value; preview(); }; });
        side.querySelectorAll('[data-incl]').forEach((c) => { c.onchange = () => { st.incl[c.dataset.incl] = c.checked; preview(); }; });
        App.$('#cmp-priv').onchange = (e) => { st.privados = e.target.checked; load(); };
        App.$('#cmp-sig').onchange = (e) => { st.assinar = e.target.checked; preview(); };
        App.$('#cmp-sigset').onclick = () => Doc().openSignatureSetup((s) => { sig = s; drawSide(); preview(); });
        const rd = App.$('#cmp-redraft');
        if (rd) rd.onclick = async () => {
          if (!await App.confirm('Restaurar textos-modelo', 'Todos os textos do relatório voltarão ao modelo padrão da clínica, e o que foi escrito ou gerado será substituído.', { okText: 'Restaurar' })) return;
          st._ia = null; redraft(true); drawSide();
        };
        const gen = App.$('#cmp-ia');
        if (gen) gen.onclick = () => generateIA();
      };

      /* ---------- textos sugeridos ---------- */
      const P = () => data.patient;
      const pname = () => P().social_name || P().name;
      const evolutions = () => data.reports.filter((r) => r.type === 'evolucao');
      const done = () => data.appointments.filter((a) => a.status === 'realizado');
      const sessionDates = () => { const s = new Set(done().map((a) => d10(a.start))); evolutions().forEach((r) => s.add(d10(r.session_date || r.created_at))); return [...s].sort(); };
      const periodTxt = () => { const ds = sessionDates(); const a = st.from || ds[0]; const b = st.to || ds[ds.length - 1]; return a ? `${br(a)} a ${br(b || App.isoDate(new Date()))}` : 'sem sessões registradas'; };
      const lastAnam = () => (st.incl.anamnese && data.anamneses.length ? data.anamneses[data.anamneses.length - 1] : null);

      // concordância: "a paciente" / "o paciente" / "o(a) paciente"
      const G = () => { const g = String(P().gender || ''); return /fem|mulher|menina/i.test(g) ? 'a' : /masc|homem|menino/i.test(g) ? 'o' : 'o(a)'; };
      const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
      const de = () => (G() === 'o(a)' ? 'do(a)' : `d${G()}`);
      const pel = () => (G() === 'o(a)' ? 'pelo(a)' : G() === 'a' ? 'pela' : 'pelo');
      const lc = (t) => String(t || '').trim().replace(/\.+$/, '').replace(/^./, (c) => c.toLowerCase());
      const fontesTxt = () => {
        const f = [st.fontes.psiq && 'do acompanhamento psiquiátrico', st.fontes.neuro && 'da avaliação neuropsicológica previamente realizada'].filter(Boolean);
        return f.length ? ` e integração das informações provenientes ${f.join(' e ')}` : '';
      };
      const sessionsDone = () => done().length || evolutions().length;
      const DRAFTS = {
        finalidade: () => [
          `O presente relatório psicológico tem como finalidade descrever o acompanhamento clínico ${de()} paciente, bem como apresentar observações técnicas acerca de seu funcionamento emocional, cognitivo e comportamental ao longo do processo terapêutico${st.destino ? `, tendo sido elaborado a pedido ${de()} própri${G() === 'o(a)' ? 'o(a)' : G()} paciente para apresentação a ${st.destino.trim()}` : ''}.`,
          `As considerações apresentadas neste documento baseiam-se no acompanhamento psicoterapêutico longitudinal ${de()} paciente, realizado por meio de entrevistas clínicas regulares, observação do funcionamento emocional, cognitivo e comportamental ao longo das sessões, análise da evolução temporal dos sintomas${fontesTxt()}. A análise clínica considerou ainda os relatos ${de()} paciente ao longo do tratamento, bem como os impactos observados em sua funcionalidade emocional, social e ocupacional.`,
        ].join('\n\n'),
        historico: () => {
          const ds = sessionDates(); const first = ds[0]; const last = ds[ds.length - 1];
          const a = lastAnam(); const d = (a && a.data) || {};
          const motivo = d.motivo || P().chief_complaint;
          const ativo = !P().status || P().status === 'ativo';
          const L = [];
          if (first) L.push(ativo ? `${cap(G())} paciente encontra-se em acompanhamento psicológico contínuo desde ${Doc().longDate(first)}.` : `${cap(G())} paciente esteve em acompanhamento psicológico de ${Doc().longDate(first)} a ${Doc().longDate(last)}.`);
          if (motivo) L[L.length ? L.length - 1 : 0] = `${L.length ? `${L[L.length - 1]} ` : ''}O início do acompanhamento ocorreu em contexto de ${lc(motivo)}.`;
          const n = sessionsDone(); const freq = frequency(done().map((x) => x.start));
          const mods = [...new Set(done().map((x) => (App.DICT.modality[x.modality] || x.modality || '').toLowerCase()).filter(Boolean))];
          if (n) L.push(`O acompanhamento ocorre por meio de sessões de psicoterapia individual${mods.length ? `, na modalidade ${mods.join(' e ')}` : ''}${freq ? `, com frequência predominantemente ${freq}` : ''}.`);
          L.push(`[Descreva o contexto em que o acompanhamento teve início, os fatores relatados ${pel()} paciente e a evolução do quadro ao longo do processo terapêutico.]`);
          return L.join('\n\n');
        },
        hipoteses: () => (P().diagnosis ? String(P().diagnosis).split(/\n|;/).map((x) => x.trim().replace(/^[•\-*]\s*/, '')).filter(Boolean).join('\n') : ''),
        observacoes: () => [
          `Durante o acompanhamento psicológico foram observadas manifestações clínicas relevantes envolvendo aspectos emocionais, cognitivos e comportamentais.`,
          `[Descreva, em visão de conjunto, os sintomas mais frequentemente observados ao longo do processo, o funcionamento emocional e cognitivo e as manifestações comportamentais, sem relatar sessão a sessão.]`,
        ].join('\n\n'),
        consideracoes: () => `A análise do acompanhamento psicológico, associada à evolução temporal dos sintomas e aos relatos apresentados ${pel()} paciente ao longo do processo terapêutico, evidencia [descreva a compreensão clínica do quadro, os fatores associados, as intervenções trabalhadas e as repercussões em seu funcionamento].`,
        conclusao: () => `Considerando a avaliação clínica ao longo do acompanhamento psicológico${st.fontes.psiq ? ' e a integração com o acompanhamento psiquiátrico em curso' : ''}, conclui-se que ${G() === 'o(a)' ? 'o(a)' : G()} paciente [descreva o quadro atual e o funcionamento emocional, cognitivo e adaptativo observado no momento].`,
        recomendacoes: () => `Recomenda-se a continuidade do acompanhamento psicológico${st.fontes.psiq ? ', associado à manutenção do tratamento psiquiátrico atualmente em curso' : ''}. [Inclua orientações, encaminhamentos e as condições para reavaliação.]`,
      };
      // refaz os rascunhos que ainda não foram editados à mão
      function redraft(force) {
        for (const k of Object.keys(DRAFTS)) {
          if (force || st[k] === null || st[k] === st[`_auto_${k}`]) { st[k] = DRAFTS[k](); st[`_auto_${k}`] = st[k]; }
        }
        side.querySelectorAll('textarea[data-k]').forEach((t) => { t.value = st[t.dataset.k] || ''; });
        preview();
      }

      /* ---------- relatório redigido pela IA a partir de todo o prontuário ---------- */
      function generateIA() {
        const nEv = evolutions().length; const nAn = st.incl.anamnese ? data.anamneses.length : 0;
        App.modal({
          title: 'Gerar relatório com IA', icon: 'sparkle',
          body: `<p style="margin:0 0 12px">A IA vai analisar <b>${nEv} ${nEv === 1 ? 'evolução' : 'evoluções'}</b>${nAn ? `, <b>${nAn === 1 ? 'a anamnese' : `${nAn} anamneses`}</b>` : ''} e os dados do acompanhamento ${st.from || st.to ? `no período de ${periodTxt()}` : 'de todo o período'} e redigir as seis seções no modelo da clínica, em texto corrido e sem listar as datas das sessões.</p>
            ${App.areaField('Orientações para este relatório (opcional)', 'orientacoes', st._iaOri || '', { rows: 3, ph: 'Ex.: enfatizar a evolução da ansiedade e a adesão ao tratamento; relatório para o médico psiquiatra.' })}
            <div class="ia-note" style="margin-top:12px">${icon('lock', 'sm')} <div>Nome, CPF e contatos do(a) paciente não são enviados. ${st.privados ? 'Seus registros <b>privados</b> serão incluídos na análise, como você marcou.' : 'Registros privados não entram na análise.'} Os textos que já estão nas seções serão substituídos.</div></div>`,
          foot: '<button class="btn" data-close>Cancelar</button><button class="btn primary" id="ia-go"></button>',
          onMount(m, close) {
            const go = m.querySelector('#ia-go'); go.innerHTML = `${icon('sparkle')} Gerar rascunho`;
            go.onclick = async () => {
              st._iaOri = m.querySelector('[name=orientacoes]').value.trim();
              go.disabled = true; go.innerHTML = '<span class="spinner"></span> Analisando o prontuário…';
              try {
                const r = await App.post(`/ia/relatorio/${pid}`, { de: st.from, ate: st.to, privados: st.privados, destino: st.destino, fontes: st.fontes, anamnese: st.incl.anamnese, orientacoes: st._iaOri });
                const x = r.sections;
                for (const k of ['finalidade', 'historico', 'observacoes', 'consideracoes', 'conclusao', 'recomendacoes']) st[k] = String(x[k] || '').trim();
                st.hipoteses = (x.hipoteses || []).map((h) => String(h).trim()).filter(Boolean).join('\n') || st.hipoteses;
                st._ia = `${r.analisados.registros} ${r.analisados.registros === 1 ? 'registro' : 'registros'}${r.analisados.anamneses ? ` e ${r.analisados.anamneses === 1 ? 'a anamnese' : `${r.analisados.anamneses} anamneses`}` : ''}`;
                close(); drawSide(); preview();
                App.toast('Rascunho do relatório gerado. Revise cada seção antes de emitir.');
              } catch (ex) { App.handle(ex); go.disabled = false; go.innerHTML = `${icon('sparkle')} Tentar novamente`; }
            };
          },
        });
      }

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
          B.push({ t: 'idlines', rows: [
            [{ text: 'Paciente: ' }, { text: p.name, b: true }, ...(st.cpf && p.cpf ? [{ text: ` - CPF: ${p.cpf}` }] : [])],
            ...(p.social_name ? [[{ text: 'Nome social: ' }, { text: p.social_name }]] : []),
            ...(p.guardian_name && p.birth_date && App.age(p.birth_date) < 18 ? [[{ text: 'Responsável legal: ' }, { text: p.guardian_name }]] : []),
            [{ text: `${/psic[oó]logo\b/i.test(pr.title || '') ? 'Psicólogo Responsável' : 'Psicóloga Responsável'}: ${pr.name}${Doc().crp(pr.register_number) ? ` – CRP ${Doc().crp(pr.register_number)}` : ''}` }],
          ] });
          B.push({ t: 'h', text: '1. Identificação e finalidade do documento' }, { t: 'p', text: st.finalidade });
          B.push({ t: 'h', text: '2. Histórico de acompanhamento' }, { t: 'p', text: st.historico });
          const hip = String(st.hipoteses || '').split('\n').map((x) => x.trim()).filter(Boolean);
          if (hip.length) B.push({ t: 'list', intro: st.fontes.psiq ? 'Tanto no acompanhamento psicoterapêutico quanto no psiquiátrico complementar foram estabelecidas as seguintes hipóteses diagnósticas:' : 'Ao longo do acompanhamento foram estabelecidas as seguintes hipóteses diagnósticas:', items: hip });
          if (st.incl.frequencia) B.push(stats());
          if (st.incl.tabela && apps.length) B.push(apptTable());
          B.push({ t: 'h', text: '3. Observações clínicas' }, { t: 'p', text: st.observacoes });
          B.push({ t: 'h', text: '4. Considerações clínicas' }, { t: 'p', text: st.consideracoes });
          B.push({ t: 'h', text: '5. Conclusão' }, { t: 'p', text: st.conclusao });
          B.push({ t: 'h', text: '6. Recomendações' }, { t: 'p', text: st.recomendacoes });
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
          subtitle: geral ? '' : `Prontuário psicológico · ${periodTxt()}`,
          blocks: B,
          sign: { name: pr.name, title: Doc().profTitle(pr.title), register: pr.register_number, image: st.assinar ? sig : null, place, closing: geral ? 'Atenciosamente.' : '' },
          footer: geral ? ''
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
          [data, sig] = await Promise.all([App.get(`/prontuario/${pid}/compilado?${q}`), Doc().mySignature(), App.iaStatus()]);
        } catch (ex) { App.$('#cmp-doc').innerHTML = App.empty('alert', ex.message); return; }
        // textos gerados: refeitos quando o período muda, a menos que já tenham sido editados à mão
        for (const k of Object.keys(DRAFTS)) {
          if (st[k] === null || st[k] === st[`_auto_${k}`]) { st[k] = DRAFTS[k](); st[`_auto_${k}`] = st[k]; }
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
        <button class="rp-pick" data-m="geral">${icon('book')}<b>Relatório geral</b><span>Relatório psicológico no modelo da clínica — finalidade, histórico, hipóteses diagnósticas, observações e considerações clínicas, conclusão e recomendações — a partir de todas as sessões registradas.</span></button>
        <button class="rp-pick" data-m="evolucao">${icon('activity')}<b>Somente evolução clínica</b><span>Registro de evolução sessão a sessão, com frequência e presença no período escolhido.</span></button></div>
        <p class="faint" style="font-size:12.5px;margin:14px 0 0">Você poderá ajustar o período, revisar os textos e então baixar em PDF, Word ou imprimir — com seu logotipo e sua assinatura.</p>`,
      onMount(m, close) { m.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => { close(); App.go(`#/relatorio-paciente/${p.id}?modo=${b.dataset.m}`); }; }); },
    });
  };
})();

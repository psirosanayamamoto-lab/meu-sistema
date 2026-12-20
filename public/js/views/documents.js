/* Documentos: modelos (declaração, recibo, NFS-e, encaminhamento, laudo, contrato, relatório), emissão e documentos emitidos */
'use strict';
(function () {
  const { esc, icon } = App;
  const Doc = () => App.Doc;
  const d10 = (v) => String(v || '').slice(0, 10);
  const visibleModels = () => App.DOC_MODELS.filter((m) => App.can(m.perm[0], m.perm[1]));
  const canDocs = () => App.can('relatorios') || visibleModels().length > 0;
  App.canDocuments = canDocs;
  let tplCache = null;
  const templates = async (refresh) => { if (!tplCache || refresh) tplCache = await App.get('/doc-templates').catch(() => ({})); return tplCache; };

  /* escolher o paciente para o relatório psicológico */
  App.openReportPatientChooser = async () => {
    const opts = await App.patientOptions();
    App.modal({
      title: 'Relatório psicológico', icon: 'book',
      body: `${App.selectField('Paciente', 'pid', opts || '<option value="">—</option>')}<p class="faint" style="font-size:12.5px;margin:10px 0 0">Em seguida, escolha entre o relatório geral (modelo da clínica) e o registro de evolução clínica.</p>`,
      foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" id="rpc-go">${icon('arrowR')} Continuar</button>`,
      onMount(m, close) { m.querySelector('#rpc-go').onclick = () => { const id = m.querySelector('[name=pid]').value; if (!id) return App.toast('Escolha o paciente.', 'err'); close(); App.openPatientReportPicker({ id: Number(id) }); }; },
    });
  };

  const cardsHTML = (pid) => {
    const q = pid ? `?paciente=${pid}` : '';
    const cards = [];
    if (App.can('relatorios')) cards.push(`<button class="doc-card" data-rel>${icon('book')}<b>Relatório psicológico</b><span>Relatório geral no modelo da clínica ou evolução clínica, a partir de todo o prontuário — também com IA.</span></button>`);
    for (const m of visibleModels()) cards.push(`<a class="doc-card" href="#/documento/${m.key}${q}">${icon(m.icon)}<b>${esc(m.label)}</b><span>${esc(m.desc)}</span></a>`);
    return `<div class="doc-cards">${cards.join('')}</div>`;
  };
  const bindCards = (root, pid) => { const r = root.querySelector('[data-rel]'); if (r) r.onclick = () => (pid ? App.openPatientReportPicker({ id: pid }) : App.openReportPatientChooser()); };

  /* lista unificada: documentos dos modelos + relatórios/laudos/declarações salvos no prontuário */
  async function issued(pid) {
    const q = pid ? `?patient_id=${pid}` : '';
    const [docs, reps, pdfs] = await Promise.all([
      App.get(`/documents${q}`).catch(() => []),
      App.can('relatorios') ? App.get(`/reports${q}`).catch(() => []) : [],
      App.pdfIssuedRows ? App.pdfIssuedRows(pid) : [],
    ]);
    const rows = docs.map((d) => ({ date: d.doc_date || d10(d.created_at), kind: (App.DOC_BY[d.model] || {}).label || d.model, icon: (App.DOC_BY[d.model] || {}).icon || 'file', title: d.title, patient: d.patient_social_name || d.patient_name, author: d.author_name, href: `#/documento/${d.model}?id=${d.id}` }));
    for (const r of reps.filter((x) => ['relatorio', 'laudo', 'parecer', 'declaracao', 'devolutiva'].includes(x.type))) {
      rows.push({ date: d10(r.session_date || r.created_at), kind: App.DICT.reportType[r.type] || r.type, icon: 'book', title: r.title, patient: r.patient_name, author: r.author_name, href: `#/relatorios/${r.id}`, lock: true });
    }
    rows.push(...pdfs);
    return rows.sort((a, b) => String(b.date).localeCompare(String(a.date)));
  }
  const issuedTable = (rows, { patientCol = true, limit = 0 } = {}) => {
    const list = limit ? rows.slice(0, limit) : rows;
    if (!list.length) return App.empty('file', 'Nenhum documento emitido ainda.');
    return `<div class="table-wrap"><table class="table"><thead><tr><th>Data</th><th>Documento</th>${patientCol ? '<th>Paciente</th>' : ''}<th>Emitido por</th></tr></thead><tbody>
      ${list.map((r) => `<tr class="clickable" data-href="${esc(r.href)}"><td>${App.fmtDate(r.date)}</td><td><span class="doc-kind">${icon(r.icon, 'sm')} ${esc(r.kind)}${r.lock ? ` ${icon('lock', 'sm lock')}` : ''}</span>${r.status ? `<div style="margin-top:4px">${r.status}</div>` : ''}${r.title ? `<div class="faint" style="font-size:12.5px">${esc(r.title)}</div>` : ''}</td>${patientCol ? `<td>${esc(r.patient || '—')}</td>` : ''}<td>${esc(r.author || '')}</td></tr>`).join('')}</tbody></table></div>`;
  };
  const bindRows = (root) => root.addEventListener('click', (e) => { const tr = e.target.closest('tr[data-href]'); if (tr) App.go(tr.dataset.href); });

  App.route('documentos', {
    allowed: canDocs,
    async render(el) {
      el.innerHTML = `${App.pageHead('Documentos', 'Modelos prontos com o seu papel timbrado — preencha, revise e baixe em PDF, Word ou imprima.')}
        ${cardsHTML()}
        ${App.pdfSectionHTML ? App.pdfSectionHTML() : ''}
        <div class="card" style="margin-top:22px"><div class="card-head"><h3>${icon('clock')} Emitidos recentemente</h3><a class="btn sm ghost" href="#/documentos-emitidos">Ver todos ${icon('arrowR', 'sm')}</a></div>
          <div class="card-body" id="doc-recent"><span class="spinner" style="display:inline-block;color:var(--accent)"></span></div></div>`;
      bindCards(el);
      const box = App.$('#doc-recent');
      const recent = async () => { box.innerHTML = issuedTable(await issued(), { limit: 8 }); };
      bindRows(box);
      await Promise.all([recent(), App.bindPdfSection ? App.bindPdfSection(el, null, recent) : null]);
    },
  });

  App.route('documentos-emitidos', {
    allowed: canDocs,
    async render(el) {
      el.innerHTML = `<a class="crumb" href="#/documentos">${icon('chevL', 'sm')} Documentos</a>${App.pageHead('Documentos emitidos', 'Declarações, recibos, notas, encaminhamentos, laudos, contratos (inclusive os assinados pelo link) e relatórios.')}
        <div class="toolbar"><input class="input" id="de-q" placeholder="Buscar por paciente ou documento…" style="max-width:340px"></div><div id="de-list"></div>`;
      const rows = await issued();
      const draw = () => { const q = App.$('#de-q').value.trim().toLowerCase(); App.$('#de-list').innerHTML = issuedTable(rows.filter((r) => !q || `${r.patient} ${r.kind} ${r.title}`.toLowerCase().includes(q))); };
      App.$('#de-q').oninput = draw; draw(); bindRows(App.$('#de-list'));
    },
  });

  /** Aba "Documentos" na ficha do paciente */
  App.renderPatientDocuments = async (box, p) => {
    box.innerHTML = `<div class="card card-pad"><h3 style="margin:0 0 12px;display:flex;gap:8px;align-items:center">${icon('plus')} Emitir documento para ${esc((p.social_name || p.name).split(' ')[0])}</h3>${cardsHTML(p.id)}</div>
      ${App.pdfSectionHTML ? `<div style="margin-top:18px">${App.pdfSectionHTML()}</div>` : ''}
      <div class="card" style="margin-top:18px"><div class="card-head"><h3>${icon('file')} Documentos emitidos</h3></div><div class="card-body" id="pd-list"><span class="spinner" style="display:inline-block;color:var(--accent)"></span></div></div>`;
    bindCards(box, p.id);
    const l = box.querySelector('#pd-list');
    const list = async () => { l.innerHTML = issuedTable(await issued(p.id), { patientCol: false }); };
    bindRows(l);
    await Promise.all([list(), App.bindPdfSection ? App.bindPdfSection(box, p.id, list) : null]);
  };

  /* ===================== editor de documento ===================== */
  App.route('documento', {
    allowed: canDocs,
    async render(el, key) {
      const M = App.DOC_BY[key];
      if (!M) { el.innerHTML = App.empty('alert', 'Modelo de documento desconhecido.'); return; }
      if (!App.can(M.perm[0])) { el.innerHTML = `<a class="crumb" href="#/documentos">${icon('chevL', 'sm')} Documentos</a>${App.restricted(M.label)}`; return; }
      const qs = new URLSearchParams(location.hash.split('?')[1] || '');
      const st = { id: Number(qs.get('id')) || null, pid: Number(qs.get('paciente')) || null, v: {}, T: {}, touched: new Set(), assinar: true, canEdit: App.can(M.perm[0], M.perm[1]), saved: null };
      let saved = null;
      if (st.id) {
        saved = await App.get(`/documents/${st.id}`);
        st.pid = saved.patient_id; st.v = { ...(saved.data.v || {}) }; st.T = { ...(saved.data.T || {}) }; st.canEdit = saved.can_edit;
        Object.keys(st.v).forEach((k) => st.touched.add(k)); st.assinar = saved.data.assinar !== false;
      }
      const tpl = await templates();
      const myT = tpl[key] || {};
      for (const t of M.texts) if (st.T[t.k] === undefined) st.T[t.k] = myT[t.k] ?? t.def;
      const [pOpts, sig] = await Promise.all([App.patientOptions(st.pid), Doc().mySignature()]);
      let ctx = { p: {}, me: App.state.user || {}, s: App.state.settings || {}, appts: [], txs: [], place: Doc().city() };

      el.innerHTML = `<a class="crumb" href="#/documentos">${icon('chevL', 'sm')} Documentos</a>
        <div class="page-head no-print"><div><h1>${icon(M.icon)} ${esc(M.label)}</h1><div class="sub">${esc(M.desc)}</div></div></div>
        <div class="cmp">
          <aside class="cmp-side no-print card card-pad" id="dc-side"></aside>
          <div class="cmp-main"><div id="dc-bar"></div><div id="dc-doc"></div></div>
        </div>`;

      const side = App.$('#dc-side');
      const vars = () => ({ ...App.docVars({ ...ctx, date: (M.docDate && M.docDate(st.v)) || App.isoDate(new Date()) }), ...(M.vars ? M.vars(st.v, ctx) : {}) });
      const applyDefaults = () => { for (const f of M.fields) if (f.def && !st.touched.has(f.k)) st.v[f.k] = f.def(ctx); };

      async function loadPatient() {
        if (!st.pid) { ctx = { ...ctx, p: {}, appts: [], txs: [] }; applyDefaults(); return; }
        const [p, appts, txs] = await Promise.all([
          App.get(`/patients/${st.pid}`),
          App.can('agenda') && M.fields.some((f) => f.t === 'appt' || f.k === 'data') ? App.get(`/appointments?patient_id=${st.pid}`).catch(() => []) : [],
          App.can('financeiro') && M.fields.some((f) => f.t === 'tx') ? App.get(`/transactions?patient_id=${st.pid}&kind=receita`).catch(() => []) : [],
        ]);
        ctx = { ...ctx, p, appts, txs };
        applyDefaults();
      }

      const fieldHTML = (f) => {
        if (f.show && !f.show(st.v)) return '';
        const val = st.v[f.k] ?? '';
        const cls = f.half ? '' : 'span-2';
        if (f.t === 'appt') {
          const list = ctx.appts.filter((a) => a.status !== 'cancelado').slice().reverse().slice(0, 80);
          if (!App.can('agenda')) return '';
          return `<div class="field span-2"><label>${esc(f.l)}</label><select class="select" data-f="${f.k}"><option value="">${list.length ? '— Escolher da agenda —' : 'Nenhum atendimento na agenda'}</option>${list.map((a) => `<option value="${a.id}" ${String(val) === String(a.id) ? 'selected' : ''}>${App.fmtDate(a.start)} · ${App.fmtTime(a.start)}–${App.fmtTime(a.end)} · ${esc((App.DICT.apptStatus[a.status] || [a.status])[0])}</option>`).join('')}</select>${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</div>`;
        }
        if (f.t === 'tx') {
          if (!App.can('financeiro')) return '';
          const list = ctx.txs.filter((t) => t.status !== 'cancelado').slice(0, 80);
          return `<div class="field span-2"><label>${esc(f.l)}</label><select class="select" data-f="${f.k}"><option value="">${list.length ? '— Escolher um lançamento —' : 'Nenhuma receita lançada'}</option>${list.map((t) => `<option value="${t.id}" ${String(val) === String(t.id) ? 'selected' : ''}>${App.fmtDate(t.paid_at || t.due_date)} · ${esc(t.description)} · ${App.money(t.amount_cents)}${t.status === 'pago' ? '' : ' (pendente)'}${t.fiscal_status === 'emitido' ? ' · nota emitida' : ''}</option>`).join('')}</select>${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</div>`;
        }
        if (f.t === 'select') return `<div class="field ${cls}"><label>${esc(f.l)}</label><select class="select" data-f="${f.k}">${f.opts.map(([k, l]) => `<option value="${esc(k)}" ${String(val) === String(k) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></div>`;
        if (f.t === 'area') return `<div class="field span-2"><label>${esc(f.l)}</label><textarea class="textarea" data-f="${f.k}" rows="${f.rows || 3}" placeholder="${esc(f.ph || '')}">${esc(val)}</textarea></div>`;
        const type = { date: 'date', time: 'time', month: 'month', number: 'number' }[f.t] || 'text';
        return `<div class="field ${cls}"><label>${esc(f.l)}</label><input class="input" type="${type}" data-f="${f.k}" value="${esc(val)}" placeholder="${esc(f.ph || (f.t === 'money' ? '0,00' : ''))}" ${f.t === 'money' ? 'inputmode="decimal"' : ''}>${f.hint ? `<span class="hint">${esc(f.hint)}</span>` : ''}</div>`;
      };

      function drawSide() {
        const vv = vars();
        const keys = Object.keys(vv).filter((k) => !/_trecho$/.test(k) && !['o_a', 'do_a', 'ao_a', 'inscrito'].includes(k));
        side.innerHTML = `
          ${M.note ? `<div class="ia-note" style="margin-bottom:14px">${icon('alert', 'sm')}<div>${esc(M.note)}</div></div>` : ''}
          <div class="cmp-sec"><b>Paciente</b>
            ${pOpts ? `<select class="select" id="dc-pid" ${st.id ? 'disabled' : ''}>${pOpts}</select>` : '<p class="faint">Sem acesso ao cadastro de pacientes.</p>'}</div>
          <div class="cmp-sec"><b>Dados do documento</b><div class="grid-2 dc-fields">${M.fields.map(fieldHTML).join('')}</div></div>
          <div class="cmp-sec"><b>Texto</b>
            ${M.texts.map((t) => (t.show && !t.show(st.v) ? '' : `<div class="field"><label>${esc(t.l)}</label><textarea class="textarea" data-t="${t.k}" rows="${t.rows}">${esc(st.T[t.k] || '')}</textarea></div>`)).join('')}
            <details class="dc-vars"><summary>${icon('layers', 'sm')} Campos automáticos que você pode usar no texto</summary>
              <p class="faint">Escreva o nome entre chaves e ele é trocado pelo dado do cadastro:</p>
              <div class="dc-chips">${keys.map((k) => `<button type="button" class="chip" data-ins="{${k}}" title="${esc(vv[k] || '(vazio)')}">{${k}}</button>`).join('')}</div></details>
            <div class="dc-tplbtns">
              <button class="btn sm" id="dc-tpl-save">${icon('check', 'sm')} Salvar este texto como meu modelo</button>
              <button class="btn sm ghost" id="dc-tpl-reset">${icon('chevL', 'sm')} Voltar ao texto padrão</button></div>
          </div>
          ${key === 'nota_fiscal' ? `<div class="cmp-sec"><b>Emitir a nota</b>
            <button class="btn sm" id="nf-copy">${icon('copy', 'sm')} Copiar a descrição do serviço</button>
            <a class="btn sm ghost" href="https://www.gov.br/nfse" target="_blank" rel="noopener">${icon('share', 'sm')} Abrir o Emissor Nacional da NFS-e</a>
            ${App.can('financeiro', 'edit') ? `<button class="btn sm primary" id="nf-reg" ${st.v.tx && st.v.numero ? '' : 'disabled'}>${icon('check', 'sm')} Registrar a nota no financeiro</button><span class="faint" style="font-size:12px">Escolha o lançamento e informe o nº da nota para marcá-la como emitida.</span>` : ''}</div>` : ''}
          ${M.build(st.v, {}, ctx).sign !== null ? `<div class="cmp-sec"><b>Assinatura</b>
            ${App.field('Local', 'local', ctx.place, { ph: 'Ex.: São Paulo – SP' })}
            <label class="check"><input type="checkbox" id="dc-sig" ${st.assinar ? 'checked' : ''}> <span>Inserir a imagem da minha assinatura</span></label>
            <div class="cmp-sigprev">${sig ? `<img src="${esc(sig)}" alt="">` : '<span class="faint">Nenhuma assinatura cadastrada — o documento terá o espaço para assinar.</span>'}</div>
            <button class="btn sm" id="dc-sigset">${icon('pen', 'sm')} ${sig ? 'Alterar assinatura' : 'Cadastrar assinatura'}</button></div>` : ''}`;
        bindSide();
      }

      let lastTA = null;
      function bindSide() {
        const ps = App.$('#dc-pid');
        if (ps) ps.onchange = async () => { st.pid = Number(ps.value) || null; App.$('#dc-doc').style.opacity = '.5'; await loadPatient(); App.$('#dc-doc').style.opacity = ''; drawSide(); preview(); };
        side.querySelectorAll('[data-f]').forEach((i) => {
          const f = M.fields.find((x) => x.k === i.dataset.f);
          const ev = i.tagName === 'SELECT' ? 'onchange' : 'oninput';
          i[ev] = () => {
            st.v[f.k] = i.value; st.touched.add(f.k);
            if (f.t === 'appt' && i.value) {
              const a = ctx.appts.find((x) => String(x.id) === i.value);
              if (a) { Object.assign(st.v, { data: d10(a.start), inicio: App.fmtTime(a.start), fim: App.fmtTime(a.end) }); ['data', 'inicio', 'fim'].forEach((k) => st.touched.add(k)); }
              drawSide();
            } else if (f.t === 'tx' && i.value) {
              const t = ctx.txs.find((x) => String(x.id) === i.value);
              if (t) {
                const fill = { valor: (t.amount_cents / 100).toFixed(2).replace('.', ','), data: d10(t.paid_at || t.due_date), forma: t.method || '', competencia: d10(t.due_date).slice(0, 7) };
                if (key === 'recibo' && t.description) {
                  const nm = (ctx.p.name || '').trim(); let d = t.description.trim();
                  if (nm) for (const sep of [' — ', ' – ', ' - ']) if (d.endsWith(sep + nm)) d = d.slice(0, -(sep + nm).length);
                  fill.referente = d.charAt(0).toLowerCase() + d.slice(1);
                }
                if (key === 'nota_fiscal' && t.fiscal_number) fill.numero = t.fiscal_number;
                for (const [k, v] of Object.entries(fill)) if (M.fields.some((x) => x.k === k)) { st.v[k] = v; st.touched.add(k); }
              }
              drawSide();
            } else if (f.t === 'select' || f.show || M.fields.some((x) => x.show)) {
              if (i.tagName === 'SELECT') drawSide();
            }
            const nr = App.$('#nf-reg'); if (nr) nr.disabled = !(st.v.tx && st.v.numero);
            preview();
          };
        });
        side.querySelectorAll('textarea[data-t]').forEach((t) => { t.oninput = () => { st.T[t.dataset.t] = t.value; preview(); }; t.onfocus = () => { lastTA = t; }; });
        side.querySelectorAll('[data-ins]').forEach((b) => {
          b.onclick = () => {
            const t = lastTA || side.querySelector('textarea[data-t]'); if (!t) return;
            const a = t.selectionStart ?? t.value.length; t.setRangeText(b.dataset.ins, a, t.selectionEnd ?? a, 'end'); t.focus(); st.T[t.dataset.t] = t.value; preview();
          };
        });
        App.$('#dc-tpl-save').onclick = async (e) => {
          try { await App.busy(e.currentTarget, () => App.put(`/doc-templates/${key}`, { texts: st.T })); await templates(true); App.toast('Texto salvo como seu modelo. Os próximos documentos já começam com ele.'); } catch (ex) { App.handle(ex); }
        };
        App.$('#dc-tpl-reset').onclick = async () => {
          if (!await App.confirm('Voltar ao texto padrão', 'O texto deste documento volta ao modelo original do sistema e o seu modelo salvo é apagado.', { okText: 'Voltar ao padrão' })) return;
          await App.del(`/doc-templates/${key}`).catch(() => {}); await templates(true);
          for (const t of M.texts) st.T[t.k] = t.def; drawSide(); preview();
        };
        const loc = side.querySelector('input[name=local]');
        if (loc) loc.oninput = () => { ctx.place = loc.value; localStorage.setItem('doc-local', loc.value); preview(); };
        const sc = App.$('#dc-sig'); if (sc) sc.onchange = () => { st.assinar = sc.checked; preview(); };
        const ss = App.$('#dc-sigset'); if (ss) ss.onclick = () => Doc().openSignatureSetup(async () => { App.dispatch(); });
        const cp = App.$('#nf-copy');
        if (cp) cp.onclick = async () => { const t = App.fillTpl(st.T.descricao, vars()); try { await navigator.clipboard.writeText(t); App.toast('Descrição copiada. Cole no campo "Discriminação do serviço" do emissor.'); } catch { App.toast('Não foi possível copiar automaticamente.', 'err'); } };
        const nr = App.$('#nf-reg');
        if (nr) nr.onclick = async () => {
          try {
            await App.busy(nr, () => App.put(`/transactions/${st.v.tx}/fiscal`, { fiscal_status: 'emitido', fiscal_type: 'nota_fiscal', fiscal_number: st.v.numero, fiscal_date: st.v.data }));
            App.toast(`Nota nº ${st.v.numero} registrada no financeiro.`);
          } catch (ex) { App.handle(ex); }
        };
      }

      function buildModel() {
        const vv = vars();
        const T = Object.fromEntries(Object.entries(st.T).map(([k, t]) => [k, App.fillTpl(t, vv)]));
        const b = M.build(st.v, T, ctx);
        const me = ctx.me;
        const date = (M.docDate && M.docDate(st.v)) || App.isoDate(new Date());
        const sign = b.sign === null ? null : {
          name: me.name, title: Doc().profTitle(me.title), register: me.register_number, image: st.assinar ? sig : null,
          place: `${ctx.place ? `${ctx.place}, ` : ''}${Doc().longDate(d10(date))}.`, ...b.sign,
        };
        const pn = ctx.p.name || 'paciente';
        return { title: M.title(st.v), subtitle: M.subtitle ? M.subtitle(st.v) : '', blocks: b.blocks, sign, filename: `${M.label} - ${pn} - ${d10(date)}` };
      }
      let model = null;
      const preview = App.debounce(() => { model = buildModel(); App.$('#dc-doc').innerHTML = Doc().render(model); }, 100);

      App.$('#dc-bar').innerHTML = Doc().exportBar(st.canEdit ? `${st.id ? `<button class="btn ghost danger" data-del>${icon('trash')}</button>` : ''}<button class="btn primary" data-save>${icon('check')} ${st.id ? 'Salvar alterações' : 'Salvar em documentos emitidos'}</button>` : '');
      Doc().bindExport(App.$('#dc-bar'), () => { model = buildModel(); return model; });
      const sv = App.$('#dc-bar [data-save]');
      if (sv) sv.onclick = async () => {
        if (!st.pid) return App.toast('Escolha o paciente.', 'err');
        model = buildModel();
        const body = {
          patient_id: st.pid, model: key, title: M.docTitle(st.v, ctx).trim(), doc_date: d10((M.docDate && M.docDate(st.v)) || App.isoDate(new Date())),
          transaction_id: st.v.tx || null, appointment_id: st.v.appt || null, data: { v: st.v, T: st.T, assinar: st.assinar, text: Doc().toText(model) },
        };
        try {
          const r = await App.busy(sv, () => (st.id ? App.put(`/documents/${st.id}`, body) : App.post('/documents', body)));
          if (!st.id) { st.id = r.id; history.replaceState(null, '', `#/documento/${key}?id=${r.id}`); App.dispatch(); }
          App.toast('Documento salvo em Documentos emitidos.');
        } catch (ex) { App.handle(ex); }
      };
      const dl = App.$('#dc-bar [data-del]');
      if (dl) dl.onclick = async () => {
        if (!await App.confirm('Excluir documento', 'O registro deste documento será excluído. As cópias já baixadas ou impressas não são afetadas.', { okText: 'Excluir', danger: true })) return;
        try { await App.del(`/documents/${st.id}`); App.toast('Documento excluído.'); App.go('#/documentos-emitidos'); } catch (ex) { App.handle(ex); }
      };

      await loadPatient();
      if (saved) Object.assign(st.v, saved.data.v || {});
      drawSide(); model = buildModel(); App.$('#dc-doc').innerHTML = Doc().render(model);
    },
  });
})();

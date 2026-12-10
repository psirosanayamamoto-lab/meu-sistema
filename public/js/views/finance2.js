/* Financeiro: receitas/despesas, extrato, fluxo de caixa, cobranças, documento fiscal, repasses, recibos */
'use strict';
(function () {
  const { esc, icon, money } = App;
  const today = () => App.isoDate(new Date());
  const thisMonth = () => today().slice(0, 7);
  const crumbFin = '<a href="#/financeiro">Financeiro</a>';

  App.docHead = () => {
    const s = App.state.settings; const logo = App.brand('document');
    return `<div class="rd-head">${logo ? `<img class="wide" src="${esc(logo)}" alt="">` : `<img src="img/logo.svg" alt=""><div><div class="serif" style="font-size:22px;font-weight:600">${esc(s.clinic_name)}</div><div class="faint brand-caps" style="color:var(--gold)">${esc(s.tagline)}</div></div>`}
      <div style="margin-left:auto;text-align:right;font-size:12px" class="faint">${[s.phone, s.email, s.address].filter(Boolean).map(esc).join('<br>')}</div></div>`;
  };

  /* ---------- Receitas / Despesas ---------- */
  App.route('lancamentos', {
    allowed: () => App.can('financeiro'),
    async render(el, kind = 'receita') {
      kind = kind === 'despesa' ? 'despesa' : 'receita';
      let month = thisMonth(); let status = '';
      const canEdit = App.can('financeiro', 'edit');
      el.innerHTML = `${App.pageHead(kind === 'receita' ? 'Receitas' : 'Despesas', kind === 'receita' ? 'Tudo o que a clínica recebe ou tem a receber.' : 'Contas pagas e a pagar da clínica.',
        `${App.monthInput('lc-month', month)}${canEdit ? `<button class="btn primary" id="lc-new">${icon('plus')} ${kind === 'receita' ? 'Nova receita' : 'Nova despesa'}</button>` : ''}`, crumbFin)}
        <div class="grid cols-3" id="lc-kpis"></div>
        <div class="card" style="margin-top:20px"><div class="card-head"><h3>${icon('layers')} Lançamentos</h3>
          <div class="seg" id="lc-st"><button class="on" data-s="">Todos</button><button data-s="pago">${kind === 'receita' ? 'Recebidos' : 'Pagos'}</button><button data-s="pendente">${kind === 'receita' ? 'A receber' : 'A pagar'}</button></div></div>
          <div class="table-wrap" id="lc-list"></div></div>`;
      App.$('#lc-month').onchange = (e) => { month = e.target.value || month; load(); };
      App.$('#lc-st').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; status = b.dataset.s; App.$$('#lc-st button').forEach((x) => x.classList.toggle('on', x === b)); load(); };
      const nb = App.$('#lc-new'); if (nb) nb.onclick = () => App.openTransaction({ kind, due_date: today() }, load);
      async function load() {
        const [from, to] = App.monthBounds(month);
        const q = new URLSearchParams({ from, to, kind }); if (status) q.set('status', status);
        const list = await App.get(`/transactions?${q}`);
        const all = status ? await App.get(`/transactions?from=${from}&to=${to}&kind=${kind}`) : list;
        const sum = (f) => all.filter(f).reduce((s, t) => s + t.amount_cents, 0);
        App.$('#lc-kpis').innerHTML = App.kpis([
          { i: 'check', c: kind === 'receita' ? 'var(--teal)' : 'var(--rose)', v: money(sum((t) => t.status === 'pago')), l: kind === 'receita' ? 'Recebido no mês' : 'Pago no mês' },
          { i: 'clock', c: 'var(--amber)', v: money(sum((t) => t.status === 'pendente')), l: kind === 'receita' ? 'A receber' : 'A pagar' },
          { i: 'alert', c: 'var(--rose)', v: money(sum((t) => t.status === 'pendente' && t.due_date < today())), l: 'Em atraso' },
        ]);
        App.$('#lc-list').innerHTML = App.txTable(list, kind === 'receita');
        App.bindTxTable(App.$('#lc-list'), list, load);
      }
      await load();
    },
  });

  /* ---------- Extrato ---------- */
  App.route('extrato', {
    allowed: () => App.can('financeiro'),
    async render(el) {
      const [f0, t0] = App.monthBounds(thisMonth());
      el.innerHTML = `${App.pageHead('Extrato', 'Movimentações efetivadas, com saldo acumulado.', `<button class="btn" id="ex-csv">${icon('upload')} Exportar CSV</button><button class="btn" id="ex-print">${icon('print')} Imprimir</button>`, crumbFin)}
        <div class="toolbar no-print">${App.rangeInputs(f0, t0)}</div>
        <div class="grid cols-3" id="ex-kpis"></div>
        <div class="card table-wrap" style="margin-top:20px" id="ex-list"></div>`;
      let data = null;
      const load = async () => {
        data = await App.get(`/finance/statement?from=${App.$('#r-from').value}&to=${App.$('#r-to').value}`);
        const inn = data.rows.filter((r) => r.kind === 'receita').reduce((s, r) => s + r.amount_cents, 0);
        const out = data.rows.filter((r) => r.kind === 'despesa').reduce((s, r) => s + r.amount_cents, 0);
        App.$('#ex-kpis').innerHTML = App.kpis([
          { i: 'layers', c: 'var(--sky)', v: money(data.opening), l: `Saldo anterior a ${App.fmtDate(data.from)}` },
          { i: 'trend', c: 'var(--teal)', v: `${money(inn)} <small class="faint" style="font-size:14px">− ${money(out)}</small>`, l: 'Entradas e saídas no período' },
          { i: 'wallet', c: data.closing >= 0 ? 'var(--accent)' : 'var(--rose)', v: money(data.closing), l: `Saldo em ${App.fmtDate(data.to)}` },
        ]);
        App.$('#ex-list').innerHTML = data.rows.length ? `<table class="table"><thead><tr><th>Data</th><th>Descrição</th><th class="hide-sm">Forma</th><th class="num">Valor</th><th class="num">Saldo</th></tr></thead><tbody>
          <tr class="muted-row"><td>${App.fmtDate(data.from)}</td><td colspan="2"><i>Saldo anterior</i></td><td></td><td class="num">${money(data.opening)}</td></tr>
          ${data.rows.map((t) => `<tr><td>${App.fmtDate(t.paid_at)}</td><td><b style="font-weight:600">${esc(t.description)}</b><div class="faint" style="font-size:12px">${esc(t.category || '')}${t.patient_name ? ` · ${esc(t.patient_name)}` : ''}</div></td>
            <td class="hide-sm">${esc(App.DICT.method[t.method] || '—')}</td>
            <td class="num" style="font-weight:600;color:${t.kind === 'despesa' ? 'var(--rose)' : 'var(--teal)'}">${t.kind === 'despesa' ? '−' : '+'} ${money(t.amount_cents)}</td>
            <td class="num" style="font-weight:700">${money(t.balance)}</td></tr>`).join('')}</tbody></table>` : App.empty('layers', 'Nenhuma movimentação no período.');
      };
      el.querySelector('.toolbar').onchange = load;
      App.$('#ex-print').onclick = () => window.print();
      App.$('#ex-csv').onclick = () => App.tableCsv(data.rows, [['paid_at', 'Data', (r) => App.fmtDate(r.paid_at)], ['description', 'Descrição'], ['category', 'Categoria'], ['patient_name', 'Paciente'],
        ['amount_cents', 'Valor', (r) => ((r.kind === 'despesa' ? -1 : 1) * r.amount_cents / 100).toFixed(2).replace('.', ',')], ['balance', 'Saldo', (r) => (r.balance / 100).toFixed(2).replace('.', ',')]], 'extrato.csv');
      await load();
    },
  });

  /* ---------- Fluxo de caixa ---------- */
  App.route('fluxo-caixa', {
    allowed: () => App.can('financeiro'),
    async render(el) {
      const y = new Date().getFullYear();
      el.innerHTML = `${App.pageHead('Fluxo de caixa', 'Realizado e previsto, mês a mês, com saldo projetado.', '', crumbFin)}
        <div class="toolbar">${App.rangeInputs(`${y}-01-01`, `${y}-12-31`)}<div class="seg" id="fc-by"><button class="on" data-b="month">Mensal</button><button data-b="day">Diário</button></div></div>
        <div class="card"><div class="card-head"><h3>${icon('trend')} Entradas × saídas</h3></div><div class="card-body" id="fc-chart"></div></div>
        <div class="card table-wrap" style="margin-top:20px" id="fc-list"></div>`;
      let by = 'month';
      App.$('#fc-by').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; by = b.dataset.b; App.$$('#fc-by button').forEach((x) => x.classList.toggle('on', x === b)); load(); };
      const load = async () => {
        const d = await App.get(`/finance/cashflow?from=${App.$('#r-from').value}&to=${App.$('#r-to').value}&by=${by}`);
        const lab = (p) => (p.length === 7 ? App.monthLabel(p) : App.fmtDate(p).slice(0, 5));
        App.$('#fc-chart').innerHTML = d.rows.length ? `<div class="cf-chart">${App.vbars(d.rows.slice(-24).map((r) => ({ label: lab(r.period), a: r.in_real, b: r.in_prev })), [{ key: 'a', label: 'Entradas realizadas', color: 'var(--accent)' }, { key: 'b', label: 'Entradas previstas', color: 'var(--accent-2)' }], money)}</div>` : App.empty('trend', 'Sem movimentações no período.');
        App.$('#fc-list').innerHTML = d.rows.length ? `<table class="table"><thead><tr><th>Período</th><th class="num">Entradas</th><th class="num hide-sm">A receber</th><th class="num">Saídas</th><th class="num hide-sm">A pagar</th><th class="num">Resultado</th><th class="num">Saldo projetado</th></tr></thead><tbody>
          <tr class="muted-row"><td colspan="6"><i>Saldo inicial</i></td><td class="num">${money(d.opening)}</td></tr>
          ${d.rows.map((r) => `<tr><td><b style="font-weight:600;text-transform:capitalize">${r.period.length === 7 ? `${App.MONTHS[Number(r.period.slice(5)) - 1]} ${r.period.slice(0, 4)}` : App.fmtDate(r.period)}</b></td>
            <td class="num" style="color:var(--teal)">${money(r.in_real)}</td><td class="num hide-sm faint">${money(r.in_prev)}</td>
            <td class="num" style="color:var(--rose)">${money(r.out_real)}</td><td class="num hide-sm faint">${money(r.out_prev)}</td>
            <td class="num" style="font-weight:600;color:${r.net >= 0 ? 'var(--teal)' : 'var(--rose)'}">${money(r.net)}</td><td class="num" style="font-weight:700">${money(r.accumulated)}</td></tr>`).join('')}</tbody></table>` : '';
      };
      el.querySelector('.toolbar').onchange = load;
      await load();
    },
  });

  /* ---------- Cobranças geradas ---------- */
  App.route('cobrancas', {
    allowed: () => App.can('financeiro'),
    async render(el) {
      let month = thisMonth(); let st = 'pendente';
      const canEdit = App.can('financeiro', 'edit');
      el.innerHTML = `${App.pageHead('Cobranças geradas', 'Cobranças de sessões, mensalidades e pacotes.',
        `${App.monthInput('cb-month', month)}${canEdit ? `<button class="btn primary" id="cb-gen">${icon('sparkle')} Gerar cobranças do mês</button>` : ''}`, crumbFin)}
        <div class="grid cols-3" id="cb-kpis"></div>
        <div class="card" style="margin-top:20px"><div class="card-head"><h3>${icon('wallet')} Cobranças</h3>
          <div class="seg" id="cb-st"><button data-s="" >Todas</button><button class="on" data-s="pendente">Em aberto</button><button data-s="pago">Pagas</button></div></div>
          <div class="table-wrap" id="cb-list"></div></div>`;
      App.$('#cb-month').onchange = (e) => { month = e.target.value || month; load(); };
      App.$('#cb-st').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st = b.dataset.s; App.$$('#cb-st button').forEach((x) => x.classList.toggle('on', x === b)); load(); };
      const gen = App.$('#cb-gen');
      if (gen) gen.onclick = async () => {
        if (!await App.confirm('Gerar cobranças', `Serão criadas as cobranças de ${App.MONTHS[Number(month.slice(5)) - 1]} conforme a configuração de cada cliente: sessões realizadas ainda sem cobrança, mensalidades e pacotes. Nada é duplicado.`, { okText: 'Gerar agora' })) return;
        try { const r = await App.busy(gen, () => App.post('/billing/generate', { month })); App.toast(r.created ? `${r.created} cobrança(s) geradas · ${money(r.total_cents)}` : 'Nenhuma cobrança nova para gerar.'); load(); } catch (ex) { App.handle(ex); }
      };
      async function load() {
        const [from, to] = App.monthBounds(month);
        const allRows = await App.get(`/transactions?from=${from}&to=${to}&kind=receita&billing=1`);
        const list = st ? allRows.filter((t) => t.status === st) : allRows;
        const sum = (f) => allRows.filter(f).reduce((s, t) => s + t.amount_cents, 0);
        App.$('#cb-kpis').innerHTML = App.kpis([
          { i: 'layers', v: money(sum(() => true)), l: `${allRows.length} cobrança(s) no mês` },
          { i: 'check', c: 'var(--teal)', v: money(sum((t) => t.status === 'pago')), l: 'Recebido' },
          { i: 'clock', c: 'var(--amber)', v: money(sum((t) => t.status === 'pendente')), l: 'Em aberto' },
        ]);
        App.$('#cb-list').innerHTML = App.txTable(list);
        App.bindTxTable(App.$('#cb-list'), list, load);
      }
      await load();
    },
  });

  /* ---------- Configuração de cobrança por cliente ---------- */
  App.route('cobrancas-config', {
    allowed: () => App.can('financeiro'),
    async render(el) {
      const canEdit = App.can('financeiro', 'edit');
      el.innerHTML = `${App.pageHead('Configuração por cliente', 'Defina valor, forma de cobrança, vencimento e convênio de cada cliente.', '', crumbFin)}
        <div class="toolbar"><div class="input-icon">${icon('search')}<input class="input" id="cc-q" placeholder="Buscar cliente…"></div></div>
        <div class="card table-wrap" id="cc-list"></div>`;
      let rows = [];
      const draw = () => {
        const q = App.$('#cc-q').value.toLowerCase();
        const vis = rows.filter((p) => `${p.name} ${p.social_name || ''}`.toLowerCase().includes(q));
        App.$('#cc-list').innerHTML = vis.length ? `<table class="table"><thead><tr><th>Cliente</th><th>Forma</th><th class="num">Valor sessão</th><th class="num hide-sm">Mensal / pacote</th><th class="hide-sm">Vencimento</th><th class="hide-sm">Pagador</th></tr></thead><tbody>
          ${vis.map((p) => `<tr class="${canEdit ? 'clickable' : ''}" data-p="${p.id}"><td><b style="font-weight:600">${esc(p.social_name || p.name)}</b><div class="faint" style="font-size:12px">${esc(p.professional_name || '')}</div></td>
            <td><span class="badge plain" style="--c:${p.billing_mode === 'isento' ? 'var(--text-3)' : p.billing_mode === 'sessao' || !p.billing_mode ? 'var(--accent)' : 'var(--sky)'}">${esc(App.DICT.billingMode[p.billing_mode || 'sessao'])}</span></td>
            <td class="num">${money(p.session_fee_cents)}</td><td class="num hide-sm">${p.billing_amount_cents ? money(p.billing_amount_cents) : '<span class="faint">—</span>'}</td>
            <td class="hide-sm">${p.billing_due_day ? `Dia ${p.billing_due_day}` : '<span class="faint">Na data da sessão</span>'}</td>
            <td class="hide-sm">${esc(p.insurance || 'Particular')}</td></tr>`).join('')}</tbody></table>` : App.empty('users', 'Nenhum cliente ativo.');
      };
      const load = async () => { rows = await App.get('/billing/config'); draw(); };
      App.$('#cc-q').oninput = draw;
      App.$('#cc-list').onclick = (e) => {
        const tr = e.target.closest('[data-p]'); if (!tr || !canEdit) return;
        const p = rows.find((x) => x.id === Number(tr.dataset.p));
        App.modal({
          title: `Cobrança — ${p.social_name || p.name}`, icon: 'wallet',
          body: `<form id="cc-form" class="grid-2">
            ${App.selectField('Forma de cobrança', 'billing_mode', App.options(App.DICT.billingMode, p.billing_mode || 'sessao'), { cls: 'span-2' })}
            ${App.field('Valor da sessão (R$)', 'session_fee', ((p.session_fee_cents || 0) / 100).toFixed(2), { type: 'number', attrs: 'step="0.01" min="0"' })}
            ${App.field('Valor mensal / pacote (R$)', 'billing_amount', p.billing_amount_cents ? (p.billing_amount_cents / 100).toFixed(2) : '', { type: 'number', attrs: 'step="0.01" min="0"', hint: 'Vazio no pacote = sessões do mês × valor da sessão.' })}
            ${App.field('Dia de vencimento', 'billing_due_day', p.billing_due_day, { type: 'number', attrs: 'min="1" max="28"', ph: 'Vazio = data da sessão' })}
            ${App.field('Convênio / pagador', 'insurance', p.insurance, { ph: 'Particular' })}
            ${App.field('Nº da carteirinha', 'insurance_number', p.insurance_number, { cls: 'span-2' })}
          </form>`,
          foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" id="cc-save">${icon('check')} Salvar</button>`,
          onMount(m, close) {
            m.querySelector('#cc-save').onclick = async (ev) => {
              try { await App.busy(ev.currentTarget, () => App.put(`/billing/config/${p.id}`, App.formData(m.querySelector('#cc-form')))); close(); App.toast('Configuração salva.'); load(); } catch (ex) { App.handle(ex); }
            };
          },
        });
      };
      await load();
    },
  });

  /* ---------- Documento fiscal (Receita Saúde / Nota fiscal) ---------- */
  const FISCAL_INFO = {
    receita_saude: { title: 'Receita Saúde', link: 'https://www.gov.br/receitafederal/pt-br/assuntos/meu-imposto-de-renda/receita-saude', linkText: 'Abrir Receita Saúde (gov.br)',
      text: 'Recibos de saúde emitidos pelo app Receita Saúde (obrigatório para psicólogos pessoa física desde 2025). Aqui você controla quais pagamentos já tiveram o recibo emitido.' },
    nota_fiscal: { title: 'Nota fiscal', link: 'https://www.gov.br/nfse/pt-br', linkText: 'Abrir Emissor Nacional NFS-e',
      text: 'Notas fiscais de serviço (pessoa jurídica). Registre o número de cada nota emitida para manter tudo conciliado.' },
  };
  App.route('fiscal', {
    allowed: () => App.can('financeiro'),
    async render(el, type = 'receita_saude') {
      const info = FISCAL_INFO[type] || FISCAL_INFO.receita_saude; type = FISCAL_INFO[type] ? type : 'receita_saude';
      const [f0, t0] = App.monthBounds(thisMonth());
      let st = 'pendente';
      const canEdit = App.can('financeiro', 'edit');
      el.innerHTML = `${App.pageHead(info.title, 'Controle de emissão dos documentos fiscais.', `<a class="btn" href="${info.link}" target="_blank" rel="noopener">${icon('arrowR')} ${info.linkText}</a>`, `${crumbFin} › Documento fiscal`)}
        <div class="info-banner">${icon('alert')}<span>${esc(info.text)}</span></div>
        <div class="toolbar">${App.rangeInputs(f0, t0)}<div class="seg" id="fs-st"><button class="on" data-s="pendente">A emitir</button><button data-s="emitido">Emitidos</button><button data-s="">Todos</button></div></div>
        <div class="grid cols-3" id="fs-kpis"></div>
        <div class="card table-wrap" style="margin-top:20px" id="fs-list"></div>`;
      App.$('#fs-st').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st = b.dataset.s; App.$$('#fs-st button').forEach((x) => x.classList.toggle('on', x === b)); load(); };
      el.querySelector('.toolbar').onchange = () => load();
      let rows = [];
      async function load() {
        const q = new URLSearchParams({ from: App.$('#r-from').value, to: App.$('#r-to').value, type });
        rows = await App.get(`/fiscal?${q}`);
        const mine = rows.filter((t) => t.fiscal_status === 'emitido' ? t.fiscal_type === type : true);
        const vis = st ? mine.filter((t) => (t.fiscal_status || 'pendente') === st) : mine;
        const sum = (f) => mine.filter(f).reduce((s, t) => s + t.amount_cents, 0);
        App.$('#fs-kpis').innerHTML = App.kpis([
          { i: 'wallet', v: money(sum(() => true)), l: `${mine.length} pagamento(s) recebido(s)` },
          { i: 'clock', c: 'var(--amber)', v: money(sum((t) => (t.fiscal_status || 'pendente') === 'pendente')), l: 'A emitir' },
          { i: 'check', c: 'var(--teal)', v: money(sum((t) => t.fiscal_status === 'emitido')), l: 'Emitidos' },
        ]);
        App.$('#fs-list').innerHTML = vis.length ? `<table class="table"><thead><tr><th>Pagamento</th><th>Cliente</th><th class="hide-sm">CPF</th><th class="num">Valor</th><th>Documento</th>${canEdit ? '<th></th>' : ''}</tr></thead><tbody>
          ${vis.map((t) => `<tr data-t="${t.id}"><td>${App.fmtDate(t.paid_at)}<div class="faint" style="font-size:12px">${esc(t.description)}</div></td><td>${esc(t.patient_name || t.payer || '—')}</td>
            <td class="hide-sm">${t.patient_cpf ? esc(t.patient_cpf) : '<span class="badge plain" style="--c:var(--rose)">sem CPF</span>'}</td><td class="num" style="font-weight:600">${money(t.amount_cents)}</td>
            <td>${t.fiscal_status === 'emitido' ? `<span class="badge" style="--c:var(--teal)">Nº ${esc(t.fiscal_number || 's/n')}</span><div class="faint" style="font-size:12px">${App.fmtDate(t.fiscal_date)}</div>` : '<span class="badge" style="--c:var(--amber)">A emitir</span>'}</td>
            ${canEdit ? `<td class="num">${t.fiscal_status === 'emitido' ? `<button class="btn sm ghost" data-undo>Desfazer</button>` : `<button class="btn sm" data-emit>${icon('check', 'sm')} Registrar emissão</button>`}</td>` : ''}</tr>`).join('')}</tbody></table>` : App.empty('file', st === 'pendente' ? 'Nenhum documento pendente no período. 🎉' : 'Nada por aqui.');
      }
      App.$('#fs-list').onclick = async (e) => {
        const tr = e.target.closest('[data-t]'); if (!tr) return;
        const t = rows.find((x) => x.id === Number(tr.dataset.t));
        if (e.target.closest('[data-undo]')) { try { await App.put(`/transactions/${t.id}/fiscal`, { fiscal_status: 'pendente' }); load(); } catch (ex) { App.handle(ex); } return; }
        if (!e.target.closest('[data-emit]')) return;
        App.modal({
          title: `Registrar ${info.title}`, icon: 'file',
          body: `<form id="fs-form" class="grid-2"><p class="span-2 muted" style="margin:0">${esc(t.patient_name || '')} · ${money(t.amount_cents)} · pago em ${App.fmtDate(t.paid_at)}</p>
            ${App.field(type === 'nota_fiscal' ? 'Número da nota' : 'Número / código do recibo', 'fiscal_number', '', { attrs: 'autofocus' })}
            ${App.field('Data de emissão', 'fiscal_date', today(), { type: 'date' })}</form>`,
          foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" id="fs-save">${icon('check')} Salvar</button>`,
          onMount(m, close) {
            m.querySelector('#fs-save').onclick = async (ev) => {
              try { await App.busy(ev.currentTarget, () => App.put(`/transactions/${t.id}/fiscal`, { ...App.formData(m.querySelector('#fs-form')), fiscal_status: 'emitido', fiscal_type: type })); close(); App.toast('Emissão registrada.'); load(); } catch (ex) { App.handle(ex); }
            };
          },
        });
      };
      await load();
    },
  });

  /* ---------- Repasses ---------- */
  App.route('repasses', {
    allowed: () => App.can('financeiro'),
    async render(el, kind = 'convenio') {
      if (kind === 'profissionais' || kind === 'salas') {
        let month = thisMonth();
        el.innerHTML = `${App.pageHead(kind === 'salas' ? 'Alocação de sala' : 'Repasse a profissionais', kind === 'salas' ? 'Horas de uso de cada sala por profissional e valor a cobrar.' : 'Valores recebidos por profissional e divisão conforme o percentual de repasse.',
          `${App.monthInput('rp-month', month)}<button class="btn" id="rp-print">${icon('print')} Imprimir</button>`, `${crumbFin} › Repasses`)}
          <div class="card table-wrap" id="rp-list"></div>
          <p class="faint" style="font-size:12.5px;margin-top:12px">${kind === 'salas' ? 'Valor/hora de cada sala em Minha clínica › Salas. As salas são escolhidas no agendamento.' : 'O percentual de repasse é definido no cadastro de cada profissional (Equipe e acessos).'}</p>`;
        App.$('#rp-month').onchange = (e) => { month = e.target.value || month; load(); };
        App.$('#rp-print').onclick = () => window.print();
        async function load() {
          const d = await App.get(`/repasses/${kind}?month=${month}`);
          if (kind === 'salas') {
            const tot = d.rows.reduce((s, r) => s + r.amount, 0);
            App.$('#rp-list').innerHTML = d.rows.length ? `<table class="table"><thead><tr><th>Profissional</th><th>Sala</th><th class="num">Reservas</th><th class="num">Horas</th><th class="num">Valor/hora</th><th class="num">Total</th></tr></thead><tbody>
              ${d.rows.map((r) => `<tr><td><span class="dot" style="background:${esc(r.professional_color || 'var(--accent)')}"></span> ${esc(r.professional_name || '—')}</td><td>${esc(r.room_name)}</td><td class="num">${r.bookings}</td>
                <td class="num">${(r.minutes / 60).toFixed(1).replace('.', ',')} h</td><td class="num">${money(r.hourly_rate_cents)}</td><td class="num" style="font-weight:700">${money(r.amount)}</td></tr>`).join('')}
              <tr class="total-row"><td colspan="5">Total do mês</td><td class="num">${money(tot)}</td></tr></tbody></table>` : App.empty('home', 'Nenhuma sala utilizada neste mês.');
          } else {
            App.$('#rp-list').innerHTML = d.rows.length ? `<table class="table"><thead><tr><th>Profissional</th><th class="num">Sessões</th><th class="num">Recebido</th><th class="num">Repasse</th><th class="num">Profissional</th><th class="num">Clínica</th></tr></thead><tbody>
              ${d.rows.map((r) => `<tr><td><span class="dot" style="background:${esc(r.color || 'var(--accent)')}"></span> <b style="font-weight:600">${esc(r.name)}</b><div class="faint" style="font-size:12px">${esc(r.title || '')}</div></td>
                <td class="num">${r.sessions}</td><td class="num">${money(r.received)}</td><td class="num">${r.split_percent ? `${String(r.split_percent).replace('.', ',')}%` : '<span class="faint">—</span>'}</td>
                <td class="num" style="font-weight:700;color:var(--accent)">${money(r.professional_amount)}</td><td class="num">${money(r.clinic_amount)}</td></tr>`).join('')}</tbody></table>` : App.empty('users', 'Sem recebimentos no mês.');
          }
        }
        return load();
      }
      // convênio
      const y = new Date().getFullYear();
      el.innerHTML = `${App.pageHead('Repasse de convênio', 'Atendimentos faturados por convênio: recebidos e pendentes.', '', `${crumbFin} › Repasses`)}
        <div class="toolbar">${App.rangeInputs(`${y}-01-01`, today())}</div>
        <div class="grid cols-3" id="cv-sum"></div>
        <div class="card table-wrap" style="margin-top:20px" id="cv-list"></div>`;
      const load = async () => {
        const d = await App.get(`/repasses/convenio?from=${App.$('#r-from').value}&to=${App.$('#r-to').value}`);
        App.$('#cv-sum').innerHTML = d.summary.length ? d.summary.map((g) => `<div class="card kpi" style="--c:var(--sky)"><div class="k-ico">${icon('shield')}</div>
          <div class="k-val">${money(g.total)}</div><div class="k-lab"><b>${esc(g.payer)}</b> · ${g.count} atendimento(s)<br>${money(g.received)} recebido · <span style="color:var(--amber)">${money(g.pending)} pendente</span></div></div>`).join('')
          : `<div class="card card-pad" style="grid-column:1/-1">${App.empty('shield', 'Nenhum atendimento de convênio no período. O convênio é definido no cadastro do cliente (Configuração por cliente).')}</div>`;
        App.$('#cv-list').innerHTML = d.rows.length ? App.txTable(d.rows) : '';
        App.bindTxTable(App.$('#cv-list'), d.rows, load);
      };
      el.querySelector('.toolbar').onchange = load;
      await load();
    },
  });

  /* ---------- Recibo de um pagamento ---------- */
  App.route('recibo', {
    allowed: () => App.can('financeiro'),
    async render(el, id) {
      const d = await App.get(`/receipts/${id}`);
      const t = d.tx; const p = d.patient || {}; const pr = d.professional || {};
      el.innerHTML = `${App.pageHead('Recibo', `${t.description}`, `<button class="btn primary" id="rc-print">${icon('print')} Imprimir / PDF</button>`, crumbFin)}
        <article class="report-doc receipt">${App.docHead()}
          <h2>Recibo <span class="rc-val">${money(t.amount_cents)}</span></h2>
          <div class="rd-content" style="white-space:normal">Recebi de <b>${esc(p.guardian_name || p.name || t.payer || '')}</b>${p.cpf ? `, CPF ${esc(p.cpf)}` : ''}, a importância de <b>${money(t.amount_cents)}</b> (${esc(App.extenso(t.amount_cents))}),
            referente a <b>${esc(t.description)}</b>${p.guardian_name && p.name ? `, em favor de ${esc(p.name)}` : ''}${t.method ? `, pago via ${esc(App.DICT.method[t.method] || t.method)}` : ''}.</div>
          <p style="margin-top:30px">${esc(App.state.settings.city || '')}${App.state.settings.city ? ', ' : ''}${App.fmtLong(App.parse(t.paid_at || t.due_date)).replace(/^\w+, /, '')} de ${(t.paid_at || t.due_date).slice(0, 4)}.</p>
          <div class="rd-sign"><hr>${esc(pr.name || '')}<br>${esc(pr.title || 'Psicóloga')}${pr.register_number ? ` · ${esc(pr.register_number)}` : ''}${pr.cpf ? `<br>CPF ${esc(pr.cpf)}` : ''}</div>
        </article>`;
      App.$('#rc-print').onclick = () => window.print();
    },
  });

  /* ---------- Recibo anual (IRPF) ---------- */
  App.route('recibo-anual', {
    allowed: () => App.can('financeiro'),
    async render(el, pid0) {
      const pOpts = await App.patientOptions(pid0);
      const y = new Date().getFullYear();
      el.innerHTML = `${App.pageHead('Recibo anual (IRPF)', 'Declaração anual de pagamentos para o Imposto de Renda do cliente.', `<button class="btn primary" id="ra-print" disabled>${icon('print')} Imprimir / PDF</button>`, 'Relatórios')}
        <div class="toolbar no-print">${pOpts ? `<select class="select" id="ra-p" style="width:auto;min-width:260px">${pOpts}</select>` : ''}
          <select class="select" id="ra-y" style="width:auto">${[y, y - 1, y - 2, y - 3].map((v) => `<option ${v === y - 1 ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
        <div id="ra-doc">${App.empty('file', 'Escolha o cliente e o ano para gerar a declaração.')}</div>`;
      const load = async () => {
        const pid = App.$('#ra-p') && App.$('#ra-p').value; if (!pid) return;
        const d = await App.get(`/insights/recibo-anual?patient_id=${pid}&year=${App.$('#ra-y').value}`);
        const pr = d.professional || {};
        App.$('#ra-print').disabled = false;
        App.$('#ra-doc').innerHTML = `<article class="report-doc">${App.docHead()}
          <h2>Declaração de pagamentos — ${d.year}</h2>
          <div class="rd-meta"><span><b>Cliente:</b> ${esc(d.patient.name)}</span>${d.patient.cpf ? `<span><b>CPF:</b> ${esc(d.patient.cpf)}</span>` : '<span class="no-print" style="color:var(--rose)">CPF não cadastrado</span>'}${d.patient.guardian_name ? `<span><b>Responsável:</b> ${esc(d.patient.guardian_name)}</span>` : ''}</div>
          <div class="rd-content" style="white-space:normal">Declaro, para fins de comprovação junto à Receita Federal, que recebi de <b>${esc(d.patient.guardian_name || d.patient.name)}</b> a importância total de <b>${money(d.total)}</b> (${esc(App.extenso(d.total))}),
            referente a serviços de psicologia prestados${d.patient.guardian_name ? ` a ${esc(d.patient.name)}` : ''} no ano-calendário de ${d.year}, conforme discriminado abaixo.</div>
          ${d.payments.length ? `<table class="table doc-table"><thead><tr><th>Data</th><th>Descrição</th><th class="num">Valor</th></tr></thead><tbody>
            ${d.payments.map((x) => `<tr><td>${App.fmtDate(x.paid_at)}</td><td>${esc(x.description)}</td><td class="num">${money(x.amount_cents)}</td></tr>`).join('')}
            <tr class="total-row"><td colspan="2">Total</td><td class="num">${money(d.total)}</td></tr></tbody></table>` : '<p class="faint">Nenhum pagamento registrado neste ano.</p>'}
          <p style="margin-top:26px">${esc(App.state.settings.city || '')}${App.state.settings.city ? ', ' : ''}${App.fmtDate(today())}.</p>
          <div class="rd-sign"><hr>${esc(pr.name || '')}<br>${esc(pr.title || 'Psicóloga')}${pr.register_number ? ` · ${esc(pr.register_number)}` : ''}${pr.cpf ? `<br>CPF ${esc(pr.cpf)}` : ''}</div></article>`;
      };
      el.querySelector('.toolbar').onchange = load;
      App.$('#ra-print').onclick = () => window.print();
      if (pid0) await load();
    },
  });
})();

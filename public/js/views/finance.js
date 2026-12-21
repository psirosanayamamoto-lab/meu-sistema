/* Financeiro */
'use strict';
(function () {
  const { esc, icon } = App;
  const CATS = { receita: ['Sessões', 'Avaliações', 'Consultoria empresarial', 'Palestras e treinamentos', 'Supervisão', 'Outros'], despesa: ['Aluguel', 'Condomínio', 'Luz', 'Água', 'Contadora', 'Limpeza do consultório', 'Internet e telefone', 'Materiais e testes', 'Impostos', 'Supervisão / formação', 'Marketing', 'Software', 'Outros'] };
  let month = App.isoDate(new Date()).slice(0, 7);

  App.txTable = (list, showPatient = true) => (list.length ? `<table class="table"><thead><tr><th>Data</th><th>Descrição</th>${showPatient ? '<th class="hide-sm">Paciente</th>' : ''}<th class="hide-sm">Forma</th><th>Situação</th><th class="num">Valor</th>${App.can('financeiro', 'edit') ? '<th></th>' : ''}</tr></thead><tbody>
    ${list.map((t) => `<tr class="clickable" data-tx="${t.id}"><td>${App.fmtDate(t.due_date)}</td>
      <td><b style="font-weight:600">${esc(t.description)}</b><div class="faint" style="font-size:12px">${esc(t.category || '')}</div></td>
      ${showPatient ? `<td class="hide-sm">${esc(t.patient_name || '—')}</td>` : ''}
      <td class="hide-sm">${esc(App.DICT.method[t.method] || '—')}</td>
      <td>${App.badge(App.DICT.txStatus, t.status === 'pendente' && t.due_date < App.isoDate(new Date()) ? 'pendente' : t.status)}${t.status === 'pendente' && t.due_date < App.isoDate(new Date()) ? ' <span class="badge plain" style="--c:var(--rose)">vencido</span>' : ''}</td>
      <td class="num" style="font-weight:700;color:${t.kind === 'despesa' ? 'var(--rose)' : 'var(--teal)'}">${t.kind === 'despesa' ? '−' : '+'} ${App.money(t.amount_cents)}</td>
      ${App.can('financeiro', 'edit') ? `<td class="num">${t.status === 'pendente' ? `<button class="btn sm" data-pay="${t.id}">${icon('check', 'sm')} Baixar</button>` : t.kind === 'receita' && t.status === 'pago' ? `<a class="btn sm ghost" href="#/recibo/${t.id}" title="Emitir recibo">${icon('print', 'sm')} Recibo</a>` : ''}</td>` : ''}</tr>`).join('')}</tbody></table>`
    : App.empty('wallet', 'Nenhum lançamento.'));

  App.bindTxTable = (root, list, reload) => {
    root.onclick = async (e) => {
      const pay = e.target.closest('[data-pay]');
      if (pay) {
        e.stopPropagation();
        try { await App.put(`/transactions/${pay.dataset.pay}`, { status: 'pago', paid_at: App.isoDate(new Date()) }); App.toast('Pagamento registrado.'); reload(); } catch (ex) { App.handle(ex); }
        return;
      }
      if (e.target.closest('a[href^="#/recibo"]')) return;
      const tr = e.target.closest('[data-tx]');
      if (tr && App.can('financeiro', 'edit')) App.openTransaction(list.find((t) => t.id === Number(tr.dataset.tx)), reload);
    };
  };

  App.route('financeiro', {
    allowed: () => App.can('financeiro'),
    async render(el) {
      let kind = '';
      el.innerHTML = `
        <div class="page-head"><div><h1>Financeiro</h1><div class="sub">Receitas, despesas e fluxo de caixa.</div></div>
          <div class="actions"><input class="input" type="month" id="fi-month" value="${month}" style="width:auto">
          ${App.can('financeiro', 'edit') ? `<button class="btn primary" id="fi-new">${icon('plus')} Lançamento</button>` : ''}</div></div>
        <div class="grid cols-4" id="fi-kpis"></div>
        <div class="grid cols-main" style="margin-top:20px">
          <div class="card"><div class="card-head"><h3>${icon('layers')} Lançamentos do mês</h3>
            <div class="seg" id="fi-kind"><button class="on" data-k="">Todos</button><button data-k="receita">Receitas</button><button data-k="despesa">Despesas</button></div></div>
            <div class="table-wrap" id="fi-list"></div></div>
          <div class="card"><div class="card-head"><h3>${icon('trend')} Últimos 6 meses</h3></div>
            <div class="card-body"><div class="bars" id="fi-chart"></div>
            <div class="legend" style="justify-content:center"><span><i style="background:var(--accent)"></i>Receitas recebidas</span><span><i style="background:var(--gold)"></i>Despesas pagas</span></div></div></div>
        </div>`;
      App.$('#fi-month').onchange = (e) => { month = e.target.value || month; load(); };
      const nb = App.$('#fi-new'); if (nb) nb.onclick = () => App.openTransaction({ due_date: `${month}-${App.pad(new Date().getDate())}` }, load);
      App.$('#fi-kind').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; kind = b.dataset.k; App.$$('#fi-kind button').forEach((x) => x.classList.toggle('on', x === b)); load(); };

      async function load() {
        const [y, m] = month.split('-').map(Number);
        const last = new Date(y, m, 0).getDate();
        const q = new URLSearchParams({ from: `${month}-01`, to: `${month}-${last}` }); if (kind) q.set('kind', kind);
        const [sum, list] = await Promise.all([App.get(`/finance/summary?month=${month}`), App.get(`/transactions?${q}`)]);
        if (!App.$('#fi-kpis')) return;
        const balance = sum.received - sum.paid;
        App.$('#fi-kpis').innerHTML = [
          { c: 'var(--teal)', i: 'trend', v: App.money(sum.received), l: `Recebido · ${App.money(sum.receivable)} a receber` },
          { c: 'var(--rose)', i: 'wallet', v: App.money(sum.paid), l: `Despesas pagas · ${App.money(sum.payable)} a pagar` },
          { c: balance >= 0 ? 'var(--accent)' : 'var(--rose)', i: 'layers', v: App.money(balance), l: 'Saldo realizado do mês' },
          { c: 'var(--amber)', i: 'alert', v: App.money(sum.overdue.v), l: `${sum.overdue.n} recebimento(s) em atraso` },
        ].map((k) => `<div class="card kpi" style="--c:${k.c}"><div class="k-ico">${icon(k.i)}</div><div class="k-val">${k.v}</div><div class="k-lab">${k.l}</div></div>`).join('');
        App.$('#fi-list').innerHTML = App.txTable(list);
        App.bindTxTable(App.$('#fi-list'), list, load);
        // gráfico 6 meses
        const months = [...Array(6)].map((_, i) => { const d = new Date(y, m - 6 + i, 1); return `${d.getFullYear()}-${App.pad(d.getMonth() + 1)}`; });
        const data = months.map((mm) => sum.series.find((s) => s.month === mm) || { month: mm, receitas: 0, despesas: 0 });
        const max = Math.max(1, ...data.flatMap((d) => [d.receitas, d.despesas]));
        App.$('#fi-chart').innerHTML = data.map((d) => `<div class="bar-g"><div class="bar-pair">
          <div class="bar in" style="height:0" data-h="${d.receitas / max * 100}" title="Receitas: ${App.money(d.receitas)}"></div>
          <div class="bar out" style="height:0" data-h="${d.despesas / max * 100}" title="Despesas: ${App.money(d.despesas)}"></div></div>
          <small>${App.MONTHS[Number(d.month.slice(5)) - 1].slice(0, 3)}</small></div>`).join('');
        requestAnimationFrame(() => App.$$('#fi-chart .bar').forEach((b) => { b.style.height = `${b.dataset.h}%`; }));
      }
      await load();
    },
  });

  App.openTransaction = async (t, onSaved) => {
    t = t || {};
    const editing = !!t.id;
    const kind = t.kind || 'receita';
    const pOpts = App.can('pacientes') ? await App.patientOptions(t.patient_id) : null;
    const body = `<form id="tx-form" class="grid-2">
      <div class="field span-2"><div class="seg" id="tx-kind" style="width:100%;display:grid;grid-template-columns:1fr 1fr">
        <button type="button" data-k="receita" class="${kind === 'receita' ? 'on' : ''}">${icon('trend', 'sm')} Receita</button>
        <button type="button" data-k="despesa" class="${kind === 'despesa' ? 'on' : ''}">${icon('wallet', 'sm')} Despesa</button></div>
        <input type="hidden" name="kind" value="${kind}"></div>
      ${App.field('Descrição *', 'description', t.description, { cls: 'span-2', attrs: 'required' })}
      ${App.field('Valor (R$) *', 'amount', t.amount_cents !== undefined ? (t.amount_cents / 100).toFixed(2) : '', { type: 'number', attrs: 'required step="0.01" min="0"' })}
      ${App.field('Data / vencimento *', 'due_date', t.due_date || App.isoDate(new Date()), { type: 'date', attrs: 'required' })}
      <div class="field"><label>Categoria</label><input class="input" name="category" list="tx-cats" value="${esc(t.category || '')}"><datalist id="tx-cats"></datalist></div>
      ${App.selectField('Forma de pagamento', 'method', App.options(App.DICT.method, t.method, '—'))}
      ${pOpts ? App.selectField('Paciente (opcional)', 'patient_id', pOpts) : ''}
      ${App.selectField('Situação', 'status', App.options(Object.fromEntries(Object.entries(App.DICT.txStatus).map(([k, v]) => [k, v[0]])), t.status || 'pendente'))}
    </form>`;
    App.modal({
      title: editing ? 'Editar lançamento' : 'Novo lançamento', icon: 'wallet', body,
      foot: `${editing ? `<button class="btn danger left" id="tx-del">${icon('trash')} Excluir</button>` : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="tx-save">${icon('check')} Salvar</button>`,
      onMount(m, close) {
        const f = m.querySelector('#tx-form');
        const setCats = (k) => { m.querySelector('#tx-cats').innerHTML = CATS[k].map((c) => `<option value="${esc(c)}">`).join(''); };
        setCats(kind);
        m.querySelector('#tx-kind').onclick = (e) => {
          const b = e.target.closest('button'); if (!b) return;
          f.querySelector('[name=kind]').value = b.dataset.k; setCats(b.dataset.k);
          m.querySelectorAll('#tx-kind button').forEach((x) => x.classList.toggle('on', x === b));
        };
        m.querySelector('#tx-save').onclick = async () => {
          if (!f.reportValidity()) return;
          const d = App.formData(f);
          try {
            await App.busy(m.querySelector('#tx-save'), () => (editing ? App.put(`/transactions/${t.id}`, d) : App.post('/transactions', d)));
            close(); App.toast('Lançamento salvo.'); onSaved && onSaved();
          } catch (ex) { App.handle(ex); }
        };
        const del = m.querySelector('#tx-del');
        if (del) del.onclick = async () => {
          if (!await App.confirm('Excluir lançamento', 'Deseja excluir este lançamento?', { okText: 'Excluir', danger: true })) return;
          try { await App.del(`/transactions/${t.id}`); close(); App.toast('Lançamento excluído.'); onSaved && onSaved(); } catch (ex) { App.handle(ex); }
        };
      },
    });
  };
})();

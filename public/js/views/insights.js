/* Relatórios gerenciais: dashboards de clientes, sessões, relacionamento, atendimento e financeiro */
'use strict';
(function () {
  const { esc, icon, money } = App;
  const P = App.PALETTE;
  const card = (title, ic, body, cls = '') => `<div class="card ${cls}"><div class="card-head"><h3>${icon(ic)} ${esc(title)}</h3></div><div class="card-body">${body}</div></div>`;
  const WD = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const GENDER = { ...App.DICT.gender, nao_informado: 'Não informado' };

  const VIEWS = {
    async clientes(el) {
      const d = await App.get('/insights/clientes');
      const st = Object.fromEntries(d.by_status.map((x) => [x.k, x.n]));
      el.innerHTML = `<div class="grid cols-4">${App.kpis([
        { i: 'users', v: d.total, l: 'Clientes cadastrados' },
        { i: 'heart', c: 'var(--teal)', v: st.ativo || 0, l: 'Em atendimento' },
        { i: 'clock', c: 'var(--amber)', v: st.espera || 0, l: 'Lista de espera' },
        { i: 'check', c: 'var(--sky)', v: st.alta || 0, l: 'Altas' },
      ])}</div>
      <div class="grid cols-2" style="margin-top:20px">
        ${card('Novos clientes por mês', 'trend', App.vbars(d.new_by_month.map((x) => ({ label: App.monthLabel(x.k), n: x.n })), [{ key: 'n', label: 'Novos cadastros', color: 'var(--accent)' }]))}
        ${card('Situação', 'layers', App.donut(d.by_status.map((x, i) => ({ label: App.DICT.patientStatus[x.k]?.[0] || x.k, value: x.n, color: [P[0], P[1], P[2], P[8]][i % 4] }))))}
        ${card('Faixa etária (ativos)', 'user', App.hbars(d.by_age.map((x) => ({ label: x.k, value: x.n }))))}
        ${card('Modalidade', 'video', App.donut(d.by_modality.map((x, i) => ({ label: App.DICT.modality[x.k] || x.k, value: x.n, color: P[i] }))))}
        ${card('Gênero', 'users', App.hbars(d.by_gender.map((x, i) => ({ label: GENDER[x.k] || x.k, value: x.n, color: P[i % P.length] }))))}
        ${card('Por profissional (ativos)', 'shield', App.hbars(d.by_professional.map((x) => ({ label: x.k, value: x.n, color: x.color }))))}
        ${card('Convênio / particular', 'wallet', App.hbars(d.by_insurance.map((x, i) => ({ label: x.k, value: x.n, color: P[(i + 2) % P.length] }))))}
      </div>`;
    },

    async sessoes(el, opts = {}) {
      const months = opts.months || 6;
      const d = await App.get(`/insights/sessoes?months=${months}`);
      const t = d.totals || {}; const att = (t.done || 0) + (t.missed || 0);
      el.innerHTML = `<div class="toolbar"><div class="seg" id="in-m">${[3, 6, 12].map((m) => `<button data-m="${m}" class="${m === months ? 'on' : ''}">${m} meses</button>`).join('')}</div></div>
      <div class="grid cols-4">${App.kpis([
        { i: 'check', c: 'var(--teal)', v: t.done || 0, l: 'Sessões realizadas' },
        { i: 'alert', c: 'var(--rose)', v: t.missed || 0, l: 'Faltas' },
        { i: 'x', c: 'var(--text-3)', v: t.cancelled || 0, l: 'Cancelamentos' },
        { i: 'trend', c: 'var(--gold)', v: `${att ? Math.round(t.done / att * 100) : 0}%`, l: 'Comparecimento' },
      ])}</div>
      <div class="grid cols-2" style="margin-top:20px">
        ${card('Sessões por mês', 'calendar', App.vbars(d.by_month.map((x) => ({ label: App.monthLabel(x.k), done: x.done, missed: x.missed, cancelled: x.cancelled })),
          [{ key: 'done', label: 'Realizadas', color: 'var(--accent)' }, { key: 'missed', label: 'Faltas', color: 'var(--rose)' }, { key: 'cancelled', label: 'Canceladas', color: 'var(--gold-soft)' }]), 'span-2')}
        ${card('Dias da semana mais procurados', 'calendar', App.hbars(d.by_weekday.map((x) => ({ label: WD[Number(x.k)], value: x.n }))))}
        ${card('Horários mais procurados', 'clock', App.hbars(d.by_hour.map((x) => ({ label: `${x.k}h`, value: x.n, color: 'var(--gold)' }))))}
      </div>`;
      el.querySelector('#in-m').onclick = (e) => { const b = e.target.closest('button'); if (b) VIEWS.sessoes(el, { months: Number(b.dataset.m) }); };
    },

    async atendimento(el, opts = {}) {
      const months = opts.months || 3;
      const d = await App.get(`/insights/sessoes?months=${months}`);
      el.innerHTML = `<div class="toolbar"><div class="seg" id="in-m">${[1, 3, 6, 12].map((m) => `<button data-m="${m}" class="${m === months ? 'on' : ''}">${m === 1 ? 'Mês atual' : `${m} meses`}</button>`).join('')}</div></div>
      <div class="grid cols-2">
        ${card('Atendimentos por profissional', 'users', d.by_professional.length ? `<table class="table"><thead><tr><th>Profissional</th><th class="num">Realizadas</th><th class="num">Faltas</th><th class="num">Comparecimento</th></tr></thead><tbody>
          ${d.by_professional.map((x) => `<tr><td><span class="dot" style="background:${esc(x.color || 'var(--accent)')}"></span> ${esc(x.k)}</td><td class="num">${x.done}</td><td class="num">${x.missed}</td><td class="num">${x.done + x.missed ? Math.round(x.done / (x.done + x.missed) * 100) : 0}%</td></tr>`).join('')}</tbody></table>` : App.empty('users', 'Sem dados.'), 'span-2 flush')}
        ${card('Tipos de atendimento', 'layers', App.hbars(d.by_type.map((x, i) => ({ label: App.DICT.apptType[x.k] || x.k, value: x.n, color: P[i % P.length] }))))}
        ${card('Presencial × online', 'video', App.donut(d.by_modality.map((x, i) => ({ label: App.DICT.modality[x.k] || x.k, value: x.n, color: P[i] }))))}
      </div>`;
      el.querySelector('#in-m').onclick = (e) => { const b = e.target.closest('button'); if (b) VIEWS.atendimento(el, { months: Number(b.dataset.m) }); };
    },

    async relacionamento(el) {
      const d = await App.get('/insights/relacionamento');
      const list = (rows, sub, empty) => (rows.length ? `<div class="rel-list">${rows.map((r) => `<a class="rel-item" href="#/pacientes/${r.id}"><span class="avatar sm" style="--c:${P[r.id % P.length]}">${esc(App.initials(r.social_name || r.name))}</span>
        <span class="grow"><b>${esc(r.social_name || r.name)}</b><small>${sub(r)}</small></span>${icon('chevR', 'sm')}</a>`).join('')}</div>` : App.empty('check', empty));
      el.innerHTML = `<div class="grid cols-4">${App.kpis([
        { i: 'alert', c: 'var(--amber)', v: d.no_return.length, l: 'Ativos sem retorno agendado' },
        { i: 'x', c: 'var(--rose)', v: d.frequent_absence.length, l: 'Com faltas frequentes' },
        { i: 'clock', c: 'var(--sky)', v: d.waiting.length, l: 'Na lista de espera' },
        { i: 'gift', c: 'var(--gold)', v: d.birthdays ? d.birthdays.length : '—', l: 'Aniversários (30 dias)' },
      ])}</div>
      <div class="grid cols-2" style="margin-top:20px">
        ${card('Sem retorno agendado', 'calendar', list(d.no_return, (r) => (r.last_session ? `Última sessão: ${App.fmtDate(r.last_session)}` : 'Nenhuma sessão realizada') + (r.professional_name ? ` · ${esc(r.professional_name)}` : ''), 'Todos os clientes ativos têm retorno agendado.'))}
        ${card('Faltas frequentes (60 dias)', 'alert', list(d.frequent_absence, (r) => `${r.recent_missed} falta(s) recentes`, 'Nenhum cliente com faltas frequentes.'))}
        ${card('Lista de espera', 'clock', list(d.waiting, (r) => `Aguardando desde ${App.fmtDate(r.created_at)}`, 'Ninguém na lista de espera.'))}
        ${d.birthdays ? card('Aniversariantes', 'gift', list(d.birthdays, (r) => (r.days === 0 ? '🎉 Hoje!' : `${App.fmtDate(r.next).slice(0, 5)} · em ${r.days} dia(s)`), 'Nenhum aniversário nos próximos 30 dias.')) : ''}
      </div>`;
    },

    async pagamentos(el) {
      const [f0, t0] = App.monthBounds(App.isoDate(new Date()).slice(0, 7));
      el.innerHTML = `<div class="toolbar">${App.rangeInputs(f0, t0)}<div class="seg" id="pg-f"><button class="on" data-f="">Todas</button><button data-f="pago">Pagas</button><button data-f="pendente">A receber</button><button data-f="sem_cobranca">Sem cobrança</button></div></div>
        <div class="grid cols-4" id="pg-k"></div><div class="card table-wrap" style="margin-top:20px" id="pg-l"></div>`;
      let f = ''; let d;
      const draw = () => {
        const rows = f ? d.rows.filter((r) => r.pay === f) : d.rows;
        App.$('#pg-l').innerHTML = rows.length ? `<table class="table"><thead><tr><th>Sessão</th><th>Cliente</th><th class="hide-sm">Profissional</th><th class="num">Valor</th><th>Pagamento</th>${App.can('financeiro', 'edit') ? '<th></th>' : ''}</tr></thead><tbody>
          ${rows.map((a) => `<tr data-a="${a.id}"><td>${App.fmtDateTime(a.start)}</td><td><b style="font-weight:600">${esc(a.patient_social_name || a.patient_name)}</b></td><td class="hide-sm">${esc(a.professional_name || '')}</td>
            <td class="num">${money(a.amount_cents)}</td><td>${App.badge(App.DICT.payStatus, a.pay)}</td>
            ${App.can('financeiro', 'edit') ? `<td class="num">${a.pay === 'pago' || a.pay === 'mensal' ? '' : `<button class="btn sm" data-pay>${icon('wallet', 'sm')} ${a.pay === 'pendente' ? 'Receber' : 'Cobrar'}</button>`}</td>` : ''}</tr>`).join('')}</tbody></table>` : App.empty('wallet', 'Nenhuma sessão.');
      };
      const load = async () => {
        d = await App.get(`/insights/pagamentos?from=${App.$('#r-from').value}&to=${App.$('#r-to').value}`);
        App.$('#pg-k').innerHTML = App.kpis([
          { i: 'calendar', v: d.totals.n, l: 'Sessões realizadas' },
          { i: 'check', c: 'var(--teal)', v: money(d.totals.pago), l: 'Pagas' },
          { i: 'clock', c: 'var(--amber)', v: money(d.totals.pendente), l: 'A receber' },
          { i: 'alert', c: 'var(--rose)', v: money(d.totals.sem_cobranca), l: 'Ainda sem cobrança' },
        ]);
        draw();
      };
      el.querySelector('.toolbar').onchange = load;
      App.$('#pg-f').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; f = b.dataset.f; App.$$('#pg-f button').forEach((x) => x.classList.toggle('on', x === b)); draw(); };
      App.$('#pg-l').onclick = (e) => { const tr = e.target.closest('[data-a]'); if (tr && e.target.closest('[data-pay]')) App.chargeSession(d.rows.find((x) => x.id === Number(tr.dataset.a)), load); };
      await load();
    },

    async 'financeiro-paciente'(el, opts = {}) {
      const y = opts.year || String(new Date().getFullYear());
      const d = await App.get(`/insights/financeiro-paciente?year=${y}`);
      const tot = (k) => d.rows.reduce((s, r) => s + r[k], 0);
      el.innerHTML = `<div class="toolbar"><select class="select" id="fp-y" style="width:auto">${[0, 1, 2, 3].map((i) => { const v = String(new Date().getFullYear() - i); return `<option ${v === y ? 'selected' : ''}>${v}</option>`; }).join('')}</select>
        <button class="btn" id="fp-csv">${icon('upload')} Exportar CSV</button></div>
        <div class="grid cols-3">${App.kpis([{ i: 'layers', v: money(tot('billed')), l: `Faturado em ${y}` }, { i: 'check', c: 'var(--teal)', v: money(tot('received')), l: `Recebido em ${y}` }, { i: 'clock', c: 'var(--amber)', v: money(tot('pending')), l: 'Em aberto (total)' }])}</div>
        <div class="card table-wrap" style="margin-top:20px">${d.rows.length ? `<table class="table"><thead><tr><th>Cliente</th><th class="num">Sessões</th><th class="num">Faturado</th><th class="num">Recebido</th><th class="num">Em aberto</th><th></th></tr></thead><tbody>
          ${d.rows.map((r) => `<tr><td><a href="#/pacientes/${r.id}"><b style="font-weight:600">${esc(r.social_name || r.name)}</b></a><div class="faint" style="font-size:12px">${esc(r.insurance || 'Particular')}${r.professional_name ? ` · ${esc(r.professional_name)}` : ''}</div></td>
            <td class="num">${r.sessions}</td><td class="num">${money(r.billed)}</td><td class="num" style="color:var(--teal);font-weight:600">${money(r.received)}</td>
            <td class="num" style="color:${r.pending ? 'var(--amber)' : 'inherit'}">${money(r.pending)}</td><td class="num"><a class="btn sm ghost" href="#/recibo-anual/${r.id}" title="Recibo anual">${icon('print', 'sm')}</a></td></tr>`).join('')}</tbody></table>` : App.empty('wallet', 'Sem movimentação no ano.')}</div>`;
      el.querySelector('#fp-y').onchange = (e) => VIEWS['financeiro-paciente'](el, { year: e.target.value });
      el.querySelector('#fp-csv').onclick = () => App.tableCsv(d.rows, [['name', 'Cliente'], ['sessions', 'Sessões'], ['billed', 'Faturado', (r) => (r.billed / 100).toFixed(2).replace('.', ',')], ['received', 'Recebido', (r) => (r.received / 100).toFixed(2).replace('.', ',')], ['pending', 'Em aberto', (r) => (r.pending / 100).toFixed(2).replace('.', ',')]], `financeiro-por-paciente-${y}.csv`);
    },
  };
  const META = {
    clientes: ['Dashboard de clientes', 'Perfil da sua carteira de clientes.', 'indicadores'],
    sessoes: ['Agendamento e sessões', 'Volume, comparecimento e horários de maior procura.', 'indicadores'],
    relacionamento: ['Relacionamento com cliente', 'Quem precisa de um contato: sem retorno, faltas, espera e aniversários.', 'indicadores'],
    atendimento: ['Atendimento', 'Produtividade por profissional, tipos e modalidades.', 'indicadores'],
    pagamentos: ['Pagamento de sessões', 'Situação de pagamento de cada sessão realizada.', 'financeiro'],
    'financeiro-paciente': ['Financeiro por paciente', 'Faturado, recebido e em aberto de cada cliente no ano.', 'financeiro'],
  };

  App.route('indicadores', {
    allowed: () => App.can('indicadores') || App.can('financeiro'),
    async render(el, kind = 'clientes') {
      const m = META[kind] || META.clientes; kind = META[kind] ? kind : 'clientes';
      if (!App.can(m[2])) { el.innerHTML = App.restricted(m[0]); return; }
      el.innerHTML = `${App.pageHead(m[0], m[1], '', 'Relatórios')}<div id="in-body"></div>`;
      await VIEWS[kind](App.$('#in-body'));
    },
  });
})();

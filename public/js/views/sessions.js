/* Agenda › Sessões por dia, Solicitações de agendamento · Relatórios › Sessões */
'use strict';
(function () {
  const { esc, icon } = App;
  const name = (a) => a.patient_social_name || a.patient_name || a.title || a.group_name || 'Compromisso';

  /* ---------- Sessões por dia ---------- */
  let day = App.isoDate(new Date());
  App.route('sessoes-dia', {
    allowed: () => App.can('agenda'),
    async render(el) {
      const canEdit = App.can('agenda', 'edit'); const canFin = App.can('financeiro', 'edit'); const canMsg = App.can('mensagens', 'edit');
      el.innerHTML = `${App.pageHead('Sessões por dia', 'Confirme presenças, registre faltas e pagamentos em poucos cliques.',
        `<div class="day-nav"><button class="btn icon-only" id="sd-prev" title="Dia anterior">${icon('chevL')}</button>
          <input class="input" type="date" id="sd-date" value="${day}" style="width:auto">
          <button class="btn icon-only" id="sd-next" title="Próximo dia">${icon('chevR')}</button>
          <button class="btn" id="sd-today">Hoje</button></div>
          ${canEdit ? `<button class="btn primary" id="sd-new">${icon('plus')} Agendar</button>` : ''}`, '<a href="#/agenda">Agenda</a>')}
        <div class="grid cols-4" id="sd-kpis"></div>
        <div class="card" style="margin-top:20px"><div class="card-head"><h3 id="sd-title"></h3></div><div id="sd-list"></div></div>`;
      const shift = (n) => { const d = App.parse(day); d.setDate(d.getDate() + n); day = App.isoDate(d); App.$('#sd-date').value = day; load(); };
      App.$('#sd-prev').onclick = () => shift(-1); App.$('#sd-next').onclick = () => shift(1);
      App.$('#sd-today').onclick = () => { day = App.isoDate(new Date()); App.$('#sd-date').value = day; load(); };
      App.$('#sd-date').onchange = (e) => { day = e.target.value || day; load(); };
      const nb = App.$('#sd-new'); if (nb) nb.onclick = () => App.openAppointment({ start: `${day}T09:00` }, load);

      async function load() {
        const next = App.parse(day); next.setDate(next.getDate() + 1);
        const list = await App.get(`/appointments?from=${day}&to=${App.isoDate(next)}`);
        if (!App.$('#sd-list')) return;
        App.$('#sd-title').innerHTML = `${icon('calendar')} ${esc(App.fmtLong(App.parse(day)))}`;
        const c = (s) => list.filter((a) => a.status === s).length;
        App.$('#sd-kpis').innerHTML = App.kpis([
          { i: 'calendar', v: list.filter((a) => !['cancelado', 'remarcado'].includes(a.status)).length, l: 'Atendimentos no dia' },
          { i: 'check', c: 'var(--teal)', v: c('realizado'), l: 'Realizados' },
          { i: 'alert', c: 'var(--rose)', v: c('faltou'), l: 'Faltas' },
          { i: 'wallet', c: 'var(--gold)', v: list.filter((a) => a.payment_status === 'pago').length, l: 'Pagamentos registrados' },
        ]);
        App.$('#sd-list').innerHTML = list.length ? `<div class="day-list">${list.map((a) => `
          <div class="dl-row ${a.status}" data-a="${a.id}">
            <div class="dl-time"><b>${App.fmtTime(a.start)}</b><small>${App.fmtTime(a.end)}</small></div>
            <div class="dl-bar" style="background:${esc(a.professional_color || 'var(--accent)')}"></div>
            <div class="dl-main"><b>${esc(name(a))}</b>
              <div class="faint">${esc(App.DICT.apptType[a.type] || '')} · ${esc(App.DICT.modality[a.modality] || '')}${a.room_name ? ` · ${esc(a.room_name)}` : ''}${a.professional_name ? ` · ${esc(a.professional_name)}` : ''}</div>
              ${a.patient_id && App.confirmTag ? `<div class="dl-conf">${App.confirmTag(a)}${canMsg && ['agendado', 'confirmado'].includes(a.status) && !a.confirm_response && a.start > App.isoLocal(new Date()) ? `<button class="btn sm ghost wa-link" data-wa title="Enviar confirmação pelo WhatsApp">${icon('whatsapp', 'sm')} Enviar</button>` : ''}</div>` : ''}</div>
            <div class="dl-status">${canEdit ? `<div class="seg mini">${['confirmado', 'realizado', 'faltou', 'cancelado'].map((s) => `<button data-st="${s}" class="${a.status === s ? 'on' : ''}" title="${App.DICT.apptStatus[s][0]}">${App.DICT.apptStatus[s][0]}</button>`).join('')}</div>` : App.badge(App.DICT.apptStatus, a.status)}</div>
            <div class="dl-pay">${a.patient_id ? (a.payment_status === 'pago' ? App.badge(App.DICT.payStatus, 'pago')
              : canFin ? `<button class="btn sm" data-pay>${icon('wallet', 'sm')} ${a.payment_status ? 'Receber' : 'Cobrar'}</button>` : a.payment_status ? App.badge(App.DICT.payStatus, a.payment_status) : '') : ''}</div>
          </div>`).join('')}</div>` : App.empty('calendar', 'Nenhum atendimento neste dia.');
        App.$('#sd-list').onclick = async (e) => {
          const row = e.target.closest('[data-a]'); if (!row) return;
          const a = list.find((x) => x.id === Number(row.dataset.a));
          const st = e.target.closest('[data-st]');
          if (st) {
            try { await App.put(`/appointments/${a.id}/status`, { status: st.dataset.st }); App.toast(`Marcado como ${App.DICT.apptStatus[st.dataset.st][0].toLowerCase()}.`); load(); } catch (ex) { App.handle(ex); }
            return;
          }
          if (e.target.closest('[data-pay]')) return App.chargeSession(a, load);
          if (e.target.closest('[data-wa]')) return App.sendConfirmation(a, 'whatsapp', load);
          App.openAppointment(a, load);
        };
      }
      await load();
    },
  });

  /* ---------- Solicitações de agendamento (página pública) ---------- */
  App.route('solicitacoes', {
    allowed: () => App.can('agenda', 'edit'),
    async render(el) {
      let st = 'pendente';
      el.innerHTML = `${App.pageHead('Solicitações de agendamento', 'Pedidos recebidos pela sua página de agendamento online.',
        `<a class="btn" href="/agendar" target="_blank" rel="noopener">${icon('arrowR')} Ver página pública</a>`, '<a href="#/agenda">Agenda</a>')}
        <div class="toolbar"><div class="seg" id="rq-st"><button class="on" data-s="pendente">Pendentes</button><button data-s="aprovada">Aprovadas</button><button data-s="recusada">Recusadas</button><button data-s="">Todas</button></div></div>
        <div id="rq-list"></div>`;
      App.$('#rq-st').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st = b.dataset.s; App.$$('#rq-st button').forEach((x) => x.classList.toggle('on', x === b)); load(); };
      async function load() {
        const list = await App.get(`/booking-requests${st ? `?status=${st}` : ''}`);
        App.refreshBadges();
        App.$('#rq-list').innerHTML = list.length ? `<div class="grid cols-2">${list.map((r) => `
          <div class="card req-card" data-r="${r.id}">
            <div class="rq-head"><div class="avatar" style="--c:var(--gold)">${esc(App.initials(r.name))}</div>
              <div><b>${esc(r.name)}</b><div class="faint">${esc(r.service_name || 'Serviço')} · ${esc(App.DICT.modality[r.modality] || 'Sem preferência')}</div></div>
              ${App.badge(App.DICT.bookingStatus, r.status)}</div>
            <div class="rq-when">${icon('calendar')} <b>${esc(App.fmtLong(App.parse(r.preferred_start)))}</b>, às ${App.fmtTime(r.preferred_start)}</div>
            <div class="rq-contact">${r.phone ? `<span>${icon('phone', 'sm')} ${esc(r.phone)}</span>` : ''}${r.email ? `<span>${icon('mail', 'sm')} ${esc(r.email)}</span>` : ''}</div>
            ${r.message ? `<p class="rq-msg">“${esc(r.message)}”</p>` : ''}
            <div class="rq-foot"><small class="faint">Recebida em ${App.fmtDateTime(r.created_at)}${r.handled_by_name ? ` · tratada por ${esc(r.handled_by_name)}` : ''}</small>
              ${r.status === 'pendente' ? `<span><button class="btn sm" data-rej>${icon('x', 'sm')} Recusar</button> <button class="btn sm primary" data-ok>${icon('check', 'sm')} Aprovar e agendar</button></span>`
                : r.patient_id ? `<a class="btn sm" href="#/pacientes/${r.patient_id}">${icon('user', 'sm')} Ver cadastro</a>` : ''}</div>
          </div>`).join('')}</div>` : `<div class="card card-pad">${App.empty('mail', st === 'pendente' ? 'Nenhuma solicitação pendente. Tudo em dia!' : 'Nada por aqui.')}</div>`;
        App.$('#rq-list').onclick = async (e) => {
          const card = e.target.closest('[data-r]'); if (!card) return;
          const r = list.find((x) => x.id === Number(card.dataset.r));
          if (e.target.closest('[data-rej]')) {
            if (!await App.confirm('Recusar solicitação', `Recusar o pedido de ${r.name}? Lembre-se de avisar a pessoa pelo contato informado.`, { okText: 'Recusar', danger: true })) return;
            try { await App.post(`/booking-requests/${r.id}/reject`); App.toast('Solicitação recusada.'); load(); } catch (ex) { App.handle(ex); }
          }
          if (e.target.closest('[data-ok]')) approve(r, load);
        };
      }
      await load();
    },
  });

  async function approve(r, onDone) {
    const pOpts = App.can('pacientes') ? await App.patientOptions(null) : null;
    const seesAll = App.isAdmin() || App.state.user.permissions.scope === 'all';
    App.modal({
      title: 'Aprovar solicitação', icon: 'calendar',
      body: `<form id="ap-req" class="grid-2">
        <p class="span-2 muted" style="margin:0">${esc(r.name)} pediu <b>${esc(r.service_name || 'atendimento')}</b>. Confira o horário e vincule a um cadastro existente ou crie um novo.</p>
        ${pOpts !== null ? App.selectField('Paciente', 'patient_id', pOpts.replace(/<option value="">[^<]*<\/option>/, '<option value="">➕ Criar novo cadastro com os dados do pedido</option>'), { cls: 'span-2' }) : ''}
        ${App.field('Data e horário', 'start', r.preferred_start, { type: 'datetime-local', attrs: 'step="300"' })}
        ${seesAll ? App.selectField('Profissional', 'professional_id', App.profOptions(null)) : ''}
      </form>`,
      foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" id="ap-go">${icon('check')} Confirmar agendamento</button>`,
      onMount(m, close) {
        const go = async (force) => {
          try {
            const out = await App.busy(m.querySelector('#ap-go'), () => App.post(`/booking-requests/${r.id}/approve`, { ...App.formData(m.querySelector('#ap-req')), force }));
            App.invalidatePatients(); close(); App.toast('Agendamento criado. Avise a pessoa para confirmar.'); onDone();
            if (out.patient_id) App.go(`#/pacientes/${out.patient_id}`);
          } catch (ex) {
            if (ex.status === 409 && await App.confirm('Horário ocupado', `${ex.message} Agendar mesmo assim?`, { okText: 'Agendar mesmo assim' })) return go(true);
            if (ex.status !== 409) App.handle(ex);
          }
        };
        m.querySelector('#ap-go').onclick = () => go(false);
      },
    });
  }

  /* ---------- Relatórios › Sessões (lista com filtros e exportação) ---------- */
  App.route('sessoes', {
    allowed: () => App.can('agenda'),
    async render(el) {
      const [f0, t0] = App.monthBounds(App.isoDate(new Date()).slice(0, 7));
      el.innerHTML = `${App.pageHead('Sessões', 'Histórico de atendimentos com filtros por período, situação e profissional.',
        `<button class="btn" id="ss-csv">${icon('upload')} Exportar CSV</button>`, 'Relatórios')}
        <div class="toolbar">${App.rangeInputs(f0, t0)}
          <select class="select" id="ss-st" style="width:auto">${App.options(Object.fromEntries(Object.entries(App.DICT.apptStatus).map(([k, v]) => [k, v[0]])), '', 'Todas as situações')}</select>
          ${App.isAdmin() || App.state.user.permissions.scope === 'all' ? `<select class="select" id="ss-pr" style="width:auto">${App.profOptions(null, 'Todos os profissionais')}</select>` : ''}</div>
        <div class="grid cols-4" id="ss-kpis"></div>
        <div class="card table-wrap" style="margin-top:20px" id="ss-list"></div>`;
      let rows = [];
      const load = async () => {
        const q = new URLSearchParams({ from: App.$('#r-from').value, to: App.$('#r-to').value });
        if (App.$('#ss-st').value) q.set('status', App.$('#ss-st').value);
        if (App.$('#ss-pr') && App.$('#ss-pr').value) q.set('professional_id', App.$('#ss-pr').value);
        rows = await App.get(`/insights/sessoes-lista?${q}`);
        const c = (s) => rows.filter((a) => a.status === s).length;
        const done = c('realizado'); const miss = c('faltou');
        App.$('#ss-kpis').innerHTML = App.kpis([
          { i: 'calendar', v: rows.length, l: 'Registros no período' },
          { i: 'check', c: 'var(--teal)', v: done, l: 'Sessões realizadas' },
          { i: 'alert', c: 'var(--rose)', v: miss, l: 'Faltas' },
          { i: 'trend', c: 'var(--gold)', v: `${done + miss ? Math.round(done / (done + miss) * 100) : 0}%`, l: 'Taxa de comparecimento' },
        ]);
        App.$('#ss-list').innerHTML = rows.length ? `<table class="table"><thead><tr><th>Data</th><th>Cliente / compromisso</th><th class="hide-sm">Profissional</th><th class="hide-sm">Tipo</th><th>Situação</th><th class="hide-sm">Pagamento</th></tr></thead><tbody>
          ${rows.map((a) => `<tr class="clickable" data-a="${a.id}"><td>${App.fmtDateTime(a.start)}</td><td><b style="font-weight:600">${esc(name(a))}</b></td>
            <td class="hide-sm"><span class="dot" style="background:${esc(a.professional_color || 'var(--accent)')}"></span> ${esc(a.professional_name || '—')}</td>
            <td class="hide-sm">${esc(App.DICT.apptType[a.type] || '')}</td><td>${App.badge(App.DICT.apptStatus, a.status)}</td>
            <td class="hide-sm">${a.payment_status ? App.badge(App.DICT.payStatus, a.payment_status) : '<span class="faint">—</span>'}</td></tr>`).join('')}</tbody></table>` : App.empty('calendar', 'Nenhuma sessão no período.');
        App.$('#ss-list').onclick = (e) => { const tr = e.target.closest('[data-a]'); if (tr) App.openAppointment(rows.find((x) => x.id === Number(tr.dataset.a)), load); };
      };
      el.querySelector('.toolbar').onchange = load;
      App.$('#ss-csv').onclick = () => App.tableCsv(rows, [['start', 'Data/hora', (a) => App.fmtDateTime(a.start)], ['n', 'Cliente', name], ['professional_name', 'Profissional'],
        ['type', 'Tipo', (a) => App.DICT.apptType[a.type]], ['status', 'Situação', (a) => App.DICT.apptStatus[a.status]?.[0]], ['payment_status', 'Pagamento', (a) => App.DICT.payStatus[a.payment_status]?.[0] || '']], 'sessoes.csv');
      await load();
    },
  });
})();

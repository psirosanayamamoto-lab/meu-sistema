/* Agenda: semana / dia / lista */
'use strict';
(function () {
  const { esc, icon } = App;
  const H0 = 7; const H1 = 22; const SLOT = 32; // px por 30 min
  const st = { view: localStorage.getItem('agenda-view') || 'week', ref: new Date(), prof: '' };

  let patientCache = null;
  App.patientOptions = async (sel) => {
    if (!App.can('pacientes')) return null;
    if (!patientCache) patientCache = await App.get('/patients');
    return '<option value="">— Selecione —</option>' + patientCache.filter((p) => p.status !== 'inativo' || p.id === Number(sel))
      .map((p) => `<option value="${p.id}" ${Number(sel) === p.id ? 'selected' : ''}>${esc(p.social_name ? `${p.social_name} (${p.name})` : p.name)}</option>`).join('');
  };
  App.invalidatePatients = () => { patientCache = null; };

  function startOfWeek(d) { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; }
  function addDays(d, n) { const x = new Date(d); x.setDate(x.getDate() + n); return x; }
  const sameDay = (a, b) => App.isoDate(a) === App.isoDate(b);

  function range() {
    if (st.view === 'day') { const s = new Date(st.ref); s.setHours(0, 0, 0, 0); return [s, addDays(s, 1)]; }
    if (st.view === 'list') { const s = new Date(st.ref); s.setHours(0, 0, 0, 0); return [s, addDays(s, 30)]; }
    const s = startOfWeek(st.ref); return [s, addDays(s, 7)];
  }
  function title([s, e]) {
    const last = addDays(e, -1);
    if (st.view === 'day') return App.fmtLong(s).replace(/^./, (c) => c.toUpperCase());
    if (st.view === 'list') return `Próximos 30 dias`;
    return s.getMonth() === last.getMonth() ? `${s.getDate()} – ${last.getDate()} de ${App.MONTHS[s.getMonth()]}` : `${s.getDate()} ${App.MONTHS[s.getMonth()].slice(0, 3)} – ${last.getDate()} ${App.MONTHS[last.getMonth()].slice(0, 3)}`;
  }

  App.route('agenda', {
    allowed: () => App.can('agenda'),
    async render(el) {
      const seesAll = App.isAdmin() || App.state.user.permissions.scope === 'all';
      el.innerHTML = `
        <div class="page-head"><div><h1>Agenda</h1><div class="sub">Clique em um horário livre para agendar. Clique em um atendimento para ver ou alterar.</div></div>
          <div class="actions">${App.can('agenda', 'edit') ? `<button class="btn primary" id="ag-new">${icon('plus')} Novo agendamento</button>` : ''}</div></div>
        <div class="cal-head">
          <button class="btn icon-only" id="ag-prev" title="Anterior">${icon('chevL')}</button>
          <button class="btn" id="ag-today">Hoje</button>
          <button class="btn icon-only" id="ag-next" title="Próximo">${icon('chevR')}</button>
          <div class="range" id="ag-range"></div>
          <div style="flex:1"></div>
          ${seesAll ? `<select class="select" id="ag-prof" style="width:auto;min-width:200px">${App.profOptions(st.prof, 'Todos os profissionais')}</select>` : ''}
          <div class="seg" id="ag-view">${[['day', 'Dia'], ['week', 'Semana'], ['list', 'Lista']].map(([v, l]) => `<button data-v="${v}" class="${st.view === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        </div>
        <div class="card calendar" id="ag-cal"></div>
        <div class="legend">${Object.entries(App.DICT.apptStatus).map(([, [l, c]]) => `<span><i style="background:${c}"></i>${l}</span>`).join('')}</div>`;

      const shift = (dir) => { st.ref = addDays(st.ref, dir * (st.view === 'day' ? 1 : st.view === 'list' ? 30 : 7)); draw(); };
      App.$('#ag-prev').onclick = () => shift(-1);
      App.$('#ag-next').onclick = () => shift(1);
      App.$('#ag-today').onclick = () => { st.ref = new Date(); draw(); };
      App.$('#ag-view').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st.view = b.dataset.v; localStorage.setItem('agenda-view', st.view); App.$$('#ag-view button').forEach((x) => x.classList.toggle('on', x === b)); draw(); };
      const pf = App.$('#ag-prof'); if (pf) pf.onchange = () => { st.prof = pf.value; draw(); };
      const nb = App.$('#ag-new'); if (nb) nb.onclick = () => App.openAppointment(null, draw);

      async function draw() {
        const r = range();
        App.$('#ag-range').textContent = title(r);
        const q = new URLSearchParams({ from: App.isoDate(r[0]), to: App.isoDate(r[1]) });
        if (st.prof) q.set('professional_id', st.prof);
        const items = await App.get(`/appointments?${q}`);
        const cal = App.$('#ag-cal');
        if (!cal) return;
        if (st.view === 'list') return drawList(cal, items);
        const days = st.view === 'day' ? [r[0]] : [...Array(7)].map((_, i) => addDays(r[0], i));
        const today = new Date();
        const cols = `64px repeat(${days.length}, 1fr)`;
        const hours = [...Array(H1 - H0)].map((_, i) => H0 + i);
        cal.innerHTML = `
          <div class="cal-days" style="grid-template-columns:${cols}"><div></div>${days.map((d) => `
            <div class="cal-day-h ${sameDay(d, today) ? 'today' : ''}">${App.WEEKDAYS[d.getDay()].slice(0, 3)}<b>${d.getDate()}</b></div>`).join('')}</div>
          <div class="cal-scroll"><div class="cal-body" style="grid-template-columns:${cols}">
            <div class="cal-hours">${hours.map((h) => `<div class="cal-hour">${App.pad(h)}:00</div>`).join('')}</div>
            ${days.map((d) => `<div class="cal-col ${sameDay(d, today) ? 'today' : ''}" data-day="${App.isoDate(d)}">
              ${hours.flatMap((h) => [0, 30].map((m) => `<div class="cal-slot" data-t="${App.pad(h)}:${App.pad(m)}"></div>`)).join('')}
              ${layout(items.filter((a) => a.start.slice(0, 10) === App.isoDate(d))).map(evHtml).join('')}
              ${sameDay(d, today) && today.getHours() >= H0 && today.getHours() < H1 ? `<div class="now-line" style="top:${((today.getHours() - H0) * 60 + today.getMinutes()) / 30 * SLOT}px"></div>` : ''}
            </div>`).join('')}
          </div></div>`;
        const sc = cal.querySelector('.cal-scroll');
        sc.scrollTop = Math.max(0, ((Math.max(today.getHours(), 8) - H0 - 1) * 2) * SLOT);
        cal.onclick = (e) => {
          const ev = e.target.closest('.cal-event');
          if (ev) return App.openAppointment(items.find((a) => a.id === Number(ev.dataset.id)), draw);
          const slot = e.target.closest('.cal-slot');
          if (slot && App.can('agenda', 'edit')) App.openAppointment({ start: `${slot.parentElement.dataset.day}T${slot.dataset.t}` }, draw);
        };
      }

      function layout(list) {
        // distribui atendimentos sobrepostos lado a lado
        const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start));
        const lanes = [];
        sorted.forEach((a) => {
          let i = lanes.findIndex((end) => end <= a.start);
          if (i < 0) { i = lanes.length; lanes.push(a.end); } else lanes[i] = a.end;
          a._lane = i;
        });
        sorted.forEach((a) => { a._lanes = Math.max(1, ...sorted.filter((b) => b.start < a.end && b.end > a.start).map((b) => b._lane + 1)); });
        return sorted;
      }
      function evHtml(a) {
        const s = App.parse(a.start); const e = App.parse(a.end);
        const top = ((s.getHours() - H0) * 60 + s.getMinutes()) / 30 * SLOT;
        const h = Math.max(22, (e - s) / 6e4 / 30 * SLOT - 2);
        const w = 100 / a._lanes;
        const color = a.status === 'faltou' ? 'var(--rose)' : (a.professional_color || 'var(--accent)');
        return `<div class="cal-event st-${a.status}" data-id="${a.id}" title="${esc(a.patient_name || a.title || '')}"
          style="--c:${esc(color)};top:${top}px;height:${h}px;left:calc(${a._lane * w}% + 4px);width:calc(${w}% - 8px);right:auto">
          <b>${a.modality === 'online' ? '◉ ' : ''}${esc(a.patient_social_name || a.patient_name || a.title || 'Compromisso')}</b>
          <span>${App.fmtTime(a.start)}–${App.fmtTime(a.end)} · ${esc((App.DICT.apptStatus[a.status] || [''])[0])}${a.confirm_response === 'confirmado' ? ' ✓' : a.confirm_response === 'remarcar' ? ' · remarcar' : ''}</span></div>`;
      }
      function drawList(cal, items) {
        if (!items.length) { cal.innerHTML = App.empty('calendar', 'Nenhum atendimento nos próximos 30 dias.'); return; }
        let html = ''; let day = '';
        items.forEach((a) => {
          const d = a.start.slice(0, 10);
          if (d !== day) { day = d; html += `<div class="pl-group" style="padding:16px 22px 6px">${esc(App.fmtLong(App.parse(d)))}</div>`; }
          html += `<div class="tl-item" data-id="${a.id}" style="--c:${(App.DICT.apptStatus[a.status] || [])[1]}">
            <div class="tl-time">${App.fmtTime(a.start)}<small>${App.fmtTime(a.end)}</small></div><div class="tl-dot"></div>
            <div><b>${esc(a.patient_social_name || a.patient_name || a.title || 'Compromisso')}</b><div class="faint" style="font-size:12.5px">${esc(App.DICT.apptType[a.type] || '')} · ${esc(a.professional_name || '')}</div></div>
            <div class="tl-tags">${a.confirm_response && App.DICT.confirmResp ? App.badge(App.DICT.confirmResp, a.confirm_response) : ''}${App.badge(App.DICT.apptStatus, a.status)}</div></div>`;
        });
        cal.innerHTML = `<div class="timeline">${html}</div>`;
        cal.onclick = (e) => { const it = e.target.closest('[data-id]'); if (it) App.openAppointment(items.find((a) => a.id === Number(it.dataset.id)), draw); };
      }
      await draw();
    },
  });

  /* ---------- Modal de agendamento ---------- */
  /* listas auxiliares (serviços, salas, grupos) com cache curto */
  let lkCache = null; let lkAt = 0;
  App.lookups = async (force) => {
    if (!force && lkCache && Date.now() - lkAt < 60e3) return lkCache;
    const safe = (p) => App.get(p).catch(() => []);
    const [services, rooms, groups] = await Promise.all([safe('/services'), safe('/rooms'), App.can('pacientes') ? safe('/groups') : []]);
    lkCache = { services, rooms, groups }; lkAt = Date.now(); return lkCache;
  };
  App.invalidateLookups = () => { lkCache = null; };

  /* Cobrança rápida da sessão: pago agora ou a receber */
  App.chargeSession = (a, onSaved) => {
    App.modal({
      title: 'Pagamento da sessão', icon: 'wallet',
      body: `<form id="ch-form" class="grid-2">
        <div class="span-2 muted" style="font-size:13.5px">${esc(a.patient_name || '')} · ${App.fmtDateTime(a.start)}</div>
        ${App.field('Valor (R$)', 'amount', ((a.patient_fee_cents || 0) / 100).toFixed(2), { type: 'number', attrs: 'step="0.01" min="0"' })}
        ${App.selectField('Forma de pagamento', 'method', App.options(App.DICT.method, 'pix'))}
        ${App.field('Data do pagamento', 'paid_at', App.isoDate(new Date()), { type: 'date' })}
      </form>`,
      foot: `<button class="btn" data-close>Cancelar</button><button class="btn" id="ch-pend">${icon('clock')} Lançar a receber</button><button class="btn primary" id="ch-paid">${icon('check')} Pago</button>`,
      onMount(m, close) {
        const go = (status) => async (e) => {
          try { await App.busy(e.currentTarget, () => App.post(`/appointments/${a.id}/charge`, { ...App.formData(m.querySelector('#ch-form')), status })); close(); App.toast(status === 'pago' ? 'Pagamento registrado.' : 'Cobrança lançada.'); onSaved && onSaved(); } catch (ex) { App.handle(ex); }
        };
        m.querySelector('#ch-paid').onclick = go('pago'); m.querySelector('#ch-pend').onclick = go('pendente');
      },
    });
  };

  App.openAppointment = async (appt, onSaved) => {
    appt = appt || {};
    const editing = !!appt.id;
    const canEdit = App.can('agenda', 'edit');
    const seesAll = App.isAdmin() || App.state.user.permissions.scope === 'all';
    const start = App.parse(appt.start) || (() => { const d = new Date(); d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0); return d; })();
    const dur = appt.end ? Math.round((App.parse(appt.end) - App.parse(appt.start)) / 6e4) : 50;
    const pOpts = await App.patientOptions(appt.patient_id);
    const lk = await App.lookups();
    const opt = (list, sel, blank) => `<option value="">${esc(blank)}</option>` + list.filter((x) => x.active !== 0 || x.id === sel).map((x) => `<option value="${x.id}" ${x.id === sel ? 'selected' : ''}>${esc(x.name)}</option>`).join('');
    const dis = canEdit ? '' : 'disabled';

    const body = `<form id="ap-form" class="grid-2">
      ${pOpts !== null ? App.selectField('Paciente', 'patient_id', pOpts, { cls: 'span-2', attrs: dis })
        : (appt.patient_name ? `<div class="field span-2"><label>Paciente</label><div class="input" style="background:var(--surface-2)">${esc(appt.patient_name)}</div></div>` : '')}
      ${App.field('Título (opcional — para compromissos sem paciente)', 'title', appt.title, { cls: 'span-2', ph: 'Ex.: Supervisão clínica, reunião…', attrs: dis })}
      ${App.field('Data', 'date', App.isoDate(start), { type: 'date', attrs: `required ${dis}` })}
      <div class="grid-2" style="gap:10px">
        ${App.field('Início', 'time', `${App.pad(start.getHours())}:${App.pad(start.getMinutes())}`, { type: 'time', attrs: `required step="300" ${dis}` })}
        ${App.selectField('Duração', 'duration', [30, 40, 45, 50, 60, 90, 120].map((m) => `<option value="${m}" ${m === dur ? 'selected' : ''}>${m} min</option>`).join('') + (![30, 40, 45, 50, 60, 90, 120].includes(dur) ? `<option value="${dur}" selected>${dur} min</option>` : ''), { attrs: dis })}
      </div>
      ${App.selectField('Tipo', 'type', App.options(App.DICT.apptType, appt.type || 'sessao'), { attrs: dis })}
      ${App.selectField('Modalidade', 'modality', App.options(App.DICT.modality, appt.modality || 'presencial'), { attrs: dis })}
      ${seesAll ? App.selectField('Profissional', 'professional_id', App.profOptions(appt.professional_id || App.state.user.id), { attrs: dis }) : ''}
      ${App.selectField('Situação', 'status', App.options(Object.fromEntries(Object.entries(App.DICT.apptStatus).map(([k, v]) => [k, v[0]])), appt.status || 'agendado'), { attrs: dis })}
      ${lk.services.length ? App.selectField('Serviço', 'service_id', opt(lk.services, appt.service_id, '—'), { attrs: dis }) : ''}
      ${lk.rooms.length ? App.selectField('Sala', 'room_id', opt(lk.rooms, appt.room_id, 'Sem sala / online'), { attrs: dis }) : ''}
      ${lk.groups.length ? App.selectField('Grupo (atendimento em grupo)', 'group_id', opt(lk.groups, appt.group_id, '— Nenhum —'), { attrs: dis }) : ''}
      ${!editing && canEdit ? App.selectField('Repetir semanalmente', 'repeat_weeks', [0, 4, 8, 12, 24, 52].map((n) => `<option value="${n}">${n ? `Por mais ${n} semanas` : 'Não repetir'}</option>`).join('')) : ''}
      ${App.areaField('Observações administrativas', 'notes', appt.notes, { cls: 'span-2', rows: 2, ph: 'Não registre aqui conteúdo clínico — use Relatórios.' })}
    </form>`;
    const foot = `${editing && canEdit ? `<button class="btn danger left" id="ap-del">${icon('trash')} Excluir</button>` : ''}
      ${editing && appt.patient_id && App.can('mensagens', 'edit') && App.confirmTag && ['agendado', 'confirmado'].includes(appt.status) && appt.start > App.isoLocal(new Date()) ? `<button class="btn wa ${canEdit ? '' : 'left'}" id="ap-wa" title="Enviar confirmação pelo WhatsApp">${icon('whatsapp')} Confirmação</button>` : ''}
      ${editing && appt.patient_id && App.can('relatorios', 'edit') ? `<button class="btn ${canEdit ? '' : 'left'}" id="ap-rep">${icon('file')} Registrar evolução</button>` : ''}
      ${editing && appt.patient_id && App.can('financeiro', 'edit') && appt.payment_status !== 'pago' ? `<button class="btn ${canEdit ? '' : 'left'}" id="ap-charge">${icon('wallet')} ${appt.payment_status ? 'Registrar pagamento' : 'Cobrar sessão'}</button>` : ''}
      <button class="btn" data-close>${canEdit ? 'Cancelar' : 'Fechar'}</button>
      ${canEdit ? `<button class="btn primary" id="ap-save">${icon('check')} ${editing ? 'Salvar' : 'Agendar'}</button>` : ''}`;

    App.modal({
      title: editing ? 'Atendimento' : 'Novo agendamento', icon: 'calendar', body, foot, size: 'wide',
      onMount(m, close) {
        const f = m.querySelector('#ap-form');
        if (!canEdit) f.querySelectorAll('textarea').forEach((t) => { t.disabled = true; });
        const save = async (force = false) => {
          const d = App.formData(f);
          const s = App.parse(`${d.date}T${d.time}`);
          const e = new Date(s.getTime() + Number(d.duration) * 6e4);
          const payload = { ...d, start: App.isoLocal(s), end: App.isoLocal(e), force };
          if (!payload.patient_id && !payload.title && !appt.patient_id) return App.toast('Selecione um paciente ou informe um título.', 'err');
          if (pOpts === null && appt.patient_id) payload.patient_id = appt.patient_id;
          try {
            await App.busy(m.querySelector('#ap-save'), () => (editing ? App.put(`/appointments/${appt.id}`, payload) : App.post('/appointments', payload)));
            close(); App.toast(editing ? 'Atendimento atualizado.' : 'Atendimento agendado.'); onSaved && onSaved();
          } catch (ex) {
            if (ex.status === 409 && await App.confirm('Horário ocupado', `${ex.message} Deseja agendar mesmo assim?`, { okText: 'Agendar mesmo assim' })) return save(true);
            if (ex.status !== 409) App.handle(ex);
          }
        };
        const sb = m.querySelector('#ap-save'); if (sb) sb.onclick = () => save();
        const wa = m.querySelector('#ap-wa'); if (wa) wa.onclick = () => App.sendConfirmation(appt, 'whatsapp', () => { close(); onSaved && onSaved(); });
        const del = m.querySelector('#ap-del');
        if (del) del.onclick = async () => {
          if (!await App.confirm('Excluir atendimento', 'Este agendamento será removido definitivamente. Para manter histórico, prefira marcar como "Cancelado".', { okText: 'Excluir', danger: true })) return;
          try { await App.del(`/appointments/${appt.id}`); close(); App.toast('Atendimento excluído.'); onSaved && onSaved(); } catch (ex) { App.handle(ex); }
        };
        const svcSel = f.querySelector('[name=service_id]');
        if (svcSel) svcSel.onchange = () => {
          const sv = lk.services.find((x) => x.id === Number(svcSel.value)); const dSel = f.querySelector('[name=duration]');
          if (sv && dSel) { if (![...dSel.options].some((o) => Number(o.value) === sv.duration_min)) dSel.insertAdjacentHTML('beforeend', `<option value="${sv.duration_min}">${sv.duration_min} min</option>`); dSel.value = sv.duration_min; }
        };
        const ch = m.querySelector('#ap-charge');
        if (ch) ch.onclick = () => { close(); App.chargeSession(appt, onSaved); };
        const rep = m.querySelector('#ap-rep');
        if (rep) rep.onclick = () => { close(); App.openReportEditor({ patient_id: appt.patient_id, session_date: appt.start.slice(0, 10), type: 'evolucao' }); };
      },
    });
  };
})();

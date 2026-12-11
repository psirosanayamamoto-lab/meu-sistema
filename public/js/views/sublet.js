/* Sublocação de salas: agenda por sala, sublocatários com cor própria e fechamento mensal */
'use strict';
(function () {
  const { esc, icon, money } = App;
  const H0 = 7; const H1 = 23; const SLOT = 26; // meia hora
  const MODES = { hora: 'Por hora', periodo: 'Por período (turno)', mensal: 'Mensal', combinado: 'Valor combinado' };
  const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  const monday = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x; };
  const sameDay = (a, b) => App.isoDate(a) === App.isoDate(b);
  const hrs = (s, e) => Math.max(0, (App.parse(e) - App.parse(s)) / 36e5);
  const fmtH = (h) => `${String(Math.round(h * 10) / 10).replace('.', ',')}h`;
  const short = (n) => { const p = String(n || '').trim().split(/\s+/); return p.length > 1 ? `${p[0]} ${p[p.length - 1][0]}.` : p[0]; };
  const money0 = (c) => (c == null ? '—' : money(c));
  const canEdit = () => App.can('salas', 'edit');

  /* dados de apoio (salas e sublocatários) */
  let cache = null; let cacheAt = 0;
  async function base(force) {
    if (!force && cache && Date.now() - cacheAt < 30e3) return cache;
    const [rooms, tenants] = await Promise.all([App.get('/sublet/rooms'), App.get('/sublet/tenants')]);
    cache = { rooms, tenants }; cacheAt = Date.now(); return cache;
  }
  App.invalidateSublet = () => { cache = null; };

  /* janela de escolha (3 botões) */
  const choose = (title, text, buttons) => new Promise((resolve) => {
    let done = false;
    const m = App.modal({ title, icon: 'door', body: `<p class="muted" style="margin:0">${esc(text)}</p>`,
      foot: `<button class="btn" data-close>Voltar</button>${buttons.map((b, i) => `<button class="btn ${b.primary ? 'primary' : ''}" data-i="${i}">${esc(b.label)}</button>`).join('')}` });
    m.querySelector('.modal-foot').addEventListener('click', (e) => { const b = e.target.closest('[data-i]'); if (!b) return; done = true; m.close(); resolve(buttons[b.dataset.i].value); });
    const obs = new MutationObserver(() => { if (!m.isConnected) { obs.disconnect(); if (!done) resolve(null); } });
    obs.observe(App.$('#modal-root'), { childList: true });
  });
  const askScope = (bk, verb) => (bk.series_id ? choose(`${verb} reserva`, 'Esta reserva faz parte de uma série semanal. O que deseja alterar?',
    [{ label: 'Só esta', value: 'one' }, { label: 'Esta e as próximas', value: 'future', primary: true }]) : Promise.resolve('one'));

  /* ---------- formulário de reserva ---------- */
  App.openRoomBooking = async (bk, onSaved) => {
    const { rooms, tenants } = await base();
    const editing = !!bk.id; const edit = canEdit();
    const active = tenants.filter((t) => t.active || t.id === bk.tenant_id);
    const showMoney = rooms.length && rooms[0].hourly_rate_cents !== undefined;
    if (!rooms.length) return App.toast('Nenhuma sala disponível para sublocação. Cadastre em Salas e valores.', 'err');
    const date = bk.start ? bk.start.slice(0, 10) : App.isoDate(new Date());
    const st = bk.start ? bk.start.slice(11, 16) : '08:00';
    const en = bk.end ? bk.end.slice(11, 16) : `${App.pad(Math.min(22, Number(st.slice(0, 2)) + 1))}:${st.slice(3)}`;
    const tOpts = (sel) => `<option value="">Escolha…</option>${active.map((t) => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)}${t.profession ? ` — ${esc(t.profession)}` : ''}</option>`).join('')}`;
    const body = `<form id="rb-form" class="grid-2">
      <div class="field span-2"><label>Quem vai sublocar *</label><div class="rb-tenant"><span class="rb-dot" id="rb-dot"></span>
        <select class="select" name="tenant_id" required ${edit ? '' : 'disabled'}>${tOpts(bk.tenant_id)}</select>
        ${edit ? `<button type="button" class="btn" id="rb-newt">${icon('plus', 'sm')} Novo</button>` : ''}</div></div>
      <div class="field span-2"><label>Sala *</label><div class="rb-rooms" id="rb-rooms">${rooms.map((r) => `<label class="rb-room"><input type="radio" name="room_id" value="${r.id}" ${r.id === (bk.room_id || rooms[0].id) ? 'checked' : ''} ${edit ? '' : 'disabled'}><span>${icon('door', 'sm')} ${esc(r.name)}</span></label>`).join('')}</div></div>
      ${App.field('Data *', 'date', date, { type: 'date', attrs: `required ${edit ? '' : 'disabled'}` })}
      <div class="grid-2" style="gap:10px">${App.field('Início *', 'start_time', st, { type: 'time', attrs: `step="900" required ${edit ? '' : 'disabled'}` })}${App.field('Término *', 'end_time', en, { type: 'time', attrs: `step="900" required ${edit ? '' : 'disabled'}` })}</div>
      ${!editing && edit ? `${App.selectField('Repetir', 'repeat', '<option value="0">Não se repete</option><option value="1">Toda semana</option>')}
        <div class="field" id="rb-weeks" hidden><label>Por quantas semanas</label><input class="input" type="number" name="repeat_weeks" min="2" max="52" value="12"><span class="hint" id="rb-until"></span></div>` : ''}
      ${showMoney ? `<div class="rb-price span-2">
        ${App.selectField('Forma de cobrança', 'price_mode', App.options(MODES, bk.price_mode || 'hora'), { attrs: edit ? '' : 'disabled' })}
        <div class="field"><label>Valor (R$)</label><input class="input" type="number" name="price" step="0.01" min="0" value="${bk.price_cents != null ? (bk.price_cents / 100).toFixed(2) : ''}" ${edit ? '' : 'disabled'}>
          <span class="hint" id="rb-calc"></span></div>
        ${App.selectField('Pagamento', 'payment_status', App.options({ pendente: 'A receber', pago: 'Pago' }, bk.payment_status || 'pendente'), { attrs: edit ? '' : 'disabled' })}
      </div>` : ''}
      ${App.areaField('Observações', 'notes', bk.notes || '', { rows: 2, ph: 'Ex.: precisa de maca, chega 15 min antes…' })}
      ${editing && bk.transaction_id ? '<p class="faint span-2" style="margin:0;font-size:12.5px">Esta reserva já foi lançada no financeiro.</p>' : ''}
    </form>`;
    const paid = bk.payment_status === 'pago';
    const foot = `${editing && edit ? `<button class="btn danger left" id="rb-del" ${paid ? 'disabled title="Reserva paga não pode ser excluída"' : ''}>${icon('trash')}</button>
        <button class="btn left" id="rb-cancel" ${paid ? 'disabled' : ''}>${icon('x')} Cancelar reserva</button>` : ''}
      <button class="btn" data-close>${edit ? 'Fechar' : 'Fechar'}</button>
      ${edit ? `<button class="btn primary" id="rb-save">${icon('check')} ${editing ? 'Salvar' : 'Reservar'}</button>` : ''}`;
    App.modal({
      title: editing ? `Reserva · ${bk.room_name}` : 'Nova reserva de sala', icon: 'door', body, foot, size: 'wide',
      onMount(m, close) {
        const f = m.querySelector('#rb-form');
        let manual = !!bk.price_manual;
        const val = () => App.formData(f);
        const roomOf = () => rooms.find((r) => r.id === Number(f.querySelector('[name=room_id]:checked')?.value));
        const tenantOf = () => active.find((t) => t.id === Number(f.tenant_id.value));
        const dot = () => { const t = tenantOf(); m.querySelector('#rb-dot').style.background = t ? t.color : 'var(--surface-3)'; };
        const calc = () => {
          if (!showMoney) return;
          const d = val(); const r = roomOf(); const t = tenantOf(); const h = hrs(`${d.date}T${d.start_time}`, `${d.date}T${d.end_time}`);
          const hint = m.querySelector('#rb-calc'); const priceIn = f.price;
          if (d.price_mode === 'combinado') { manual = true; hint.textContent = 'Valor combinado: digite o valor.'; return; }
          let v = 0; let txt = '';
          if (d.price_mode === 'periodo') { v = r.period_rate_cents || 0; txt = `Turno de até ${r.period_hours || 4}h na ${r.name}`; }
          else if (d.price_mode === 'mensal') { v = r.monthly_rate_cents || 0; txt = `Valor mensal da ${r.name}`; }
          else { const rate = t && t.custom_rate_cents != null ? t.custom_rate_cents : r.hourly_rate_cents || 0; v = Math.round(rate * h); txt = `${fmtH(h)} × ${money(rate)}${t && t.custom_rate_cents != null ? ' (valor combinado com este sublocatário)' : ''}`; }
          if (!manual) priceIn.value = (v / 100).toFixed(2);
          hint.innerHTML = manual ? `Valor ajustado à mão · <a href="#" id="rb-recalc">recalcular (${money(v)})</a>` : esc(txt);
          const rc = hint.querySelector('#rb-recalc'); if (rc) rc.onclick = (e) => { e.preventDefault(); manual = false; calc(); };
        };
        const until = () => {
          const w = m.querySelector('#rb-weeks'); if (!w) return;
          w.hidden = f.repeat.value === '0';
          const n = Number(f.repeat_weeks.value) || 0; const d = App.parse(f.date.value);
          if (d && n) m.querySelector('#rb-until').textContent = `Última reserva em ${App.fmtDate(App.isoDate(addDays(d, 7 * (n - 1))))}`;
        };
        f.addEventListener('input', (e) => { if (e.target.name === 'price') { manual = true; calc(); return; } if (e.target.name === 'tenant_id') dot(); until(); calc(); });
        f.addEventListener('change', (e) => { if (e.target.name === 'tenant_id') dot(); until(); calc(); });
        dot(); until(); if (!editing || !bk.price_manual) calc(); else calc();
        const nt = m.querySelector('#rb-newt');
        if (nt) nt.onclick = () => App.openTenant(null, async (t) => {
          await base(true); const fresh = cache.tenants.find((x) => x.id === t.id); if (fresh) active.push(fresh);
          f.tenant_id.innerHTML = tOpts(t.id); dot(); calc();
        });
        const payload = () => {
          const d = val();
          return { ...d, room_id: roomOf().id, price_manual: manual, repeat_weeks: d.repeat === '1' ? Math.max(2, Number(d.repeat_weeks) || 2) - 1 : 0 };
        };
        const sb = m.querySelector('#rb-save');
        if (sb) sb.onclick = async () => {
          if (!f.reportValidity()) return;
          const p = payload();
          if (p.end_time <= p.start_time) return App.toast('O término precisa ser depois do início.', 'err');
          let scope = 'one';
          if (editing) { scope = await askScope(bk, 'Alterar'); if (!scope) return; }
          const send = (extra = {}) => (editing ? App.put(`/sublet/bookings/${bk.id}`, { ...p, scope, ...extra }) : App.post('/sublet/bookings', { ...p, ...extra }));
          try {
            const out = await App.busy(sb, () => send());
            close(); App.toast(editing ? 'Reserva atualizada.' : out.created > 1 ? `${out.created} reservas criadas.` : 'Sala reservada.'); onSaved && onSaved();
          } catch (ex) {
            if (ex.status !== 409) return App.handle(ex);
            const d = ex.data || {};
            const opts = [];
            if (!d.noSkip && d.total > 1 && d.busy && d.busy.length < d.total) opts.push({ label: `Reservar só as ${d.total - d.busy.length} datas livres`, value: 'skip', primary: true });
            opts.push({ label: 'Reservar mesmo assim', value: 'all' });
            const how = await choose('Sala ocupada', ex.message, opts);
            if (!how) return;
            try { const out = await App.busy(sb, () => send({ on_conflict: how })); close(); App.toast(out && out.skipped ? `${out.created} reservas criadas; ${out.skipped} datas ocupadas foram puladas.` : 'Reserva salva.'); onSaved && onSaved(); } catch (e2) { App.handle(e2); }
          }
        };
        const cb = m.querySelector('#rb-cancel');
        if (cb) cb.onclick = async () => {
          const scope = await askScope(bk, 'Cancelar'); if (!scope) return;
          if (scope === 'one' && !await App.confirm('Cancelar reserva', `Cancelar a reserva de ${bk.tenant_name} em ${App.fmtDateTime(bk.start)}? O horário fica livre na agenda.`, { okText: 'Cancelar reserva', danger: true })) return;
          try { await App.post(`/sublet/bookings/${bk.id}/cancel`, { scope }); close(); App.toast('Reserva cancelada.'); onSaved && onSaved(); } catch (ex) { App.handle(ex); }
        };
        const db = m.querySelector('#rb-del');
        if (db) db.onclick = async () => {
          const scope = await askScope(bk, 'Excluir'); if (!scope) return;
          if (scope === 'one' && !await App.confirm('Excluir reserva', 'A reserva será apagada (não fica no histórico). Prefira “Cancelar reserva” se quiser manter o registro.', { okText: 'Excluir', danger: true })) return;
          try { await App.del(`/sublet/bookings/${bk.id}`, { scope }); close(); App.toast('Reserva excluída.'); onSaved && onSaved(); } catch (ex) { App.handle(ex); }
        };
      },
    });
  };

  /* ---------- Agenda das salas ---------- */
  App.route('salas-agenda', {
    allowed: () => App.can('salas'),
    async render(el, date0) {
      const st = {
        view: localStorage.getItem('sl-view') || (innerWidth < 760 ? 'list' : 'week'),
        ref: /^\d{4}-\d{2}-\d{2}$/.test(date0 || '') ? App.parse(date0) : new Date(),
        room: localStorage.getItem('sl-room') || '', tenant: '',
      };
      const { rooms } = await base(true);
      el.innerHTML = `${App.pageHead('Agenda das salas', 'Reservas de sublocação por sala. Cada sublocatário tem a sua cor; os atendimentos da clínica aparecem em cinza.',
        canEdit() ? `<button class="btn primary" id="sl-new">${icon('plus')} Reservar sala</button>` : '', 'Sublocação de salas')}
        <div class="grid cols-4" id="sl-kpis"></div>
        <div class="cal-head" style="margin-top:20px">
          <button class="btn icon-only" id="sl-prev" title="Anterior">${icon('chevL')}</button>
          <button class="btn" id="sl-today">Hoje</button>
          <button class="btn icon-only" id="sl-next" title="Próximo">${icon('chevR')}</button>
          <div class="range" id="sl-range"></div>
          <div style="flex:1"></div>
          <select class="select" id="sl-room" style="width:auto;min-width:170px"><option value="">Todas as salas</option>${rooms.map((r) => `<option value="${r.id}" ${String(r.id) === st.room ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>
          <div class="seg" id="sl-view">${[['day', 'Dia'], ['week', 'Semana'], ['list', 'Lista']].map(([v, l]) => `<button data-v="${v}" class="${st.view === v ? 'on' : ''}">${l}</button>`).join('')}</div>
        </div>
        <div class="card calendar" id="sl-cal"></div>
        <div class="legend sl-legend" id="sl-legend"></div>`;
      const range = () => (st.view === 'day' ? [new Date(st.ref.getFullYear(), st.ref.getMonth(), st.ref.getDate()), null] : [monday(st.ref), null])
        .map((d, i, a) => (i ? addDays(a[0], st.view === 'day' ? 0 : 6) : d));
      const shift = (n) => { st.ref = addDays(st.ref, n * (st.view === 'day' ? 1 : 7)); draw(); };
      App.$('#sl-prev').onclick = () => shift(-1); App.$('#sl-next').onclick = () => shift(1);
      App.$('#sl-today').onclick = () => { st.ref = new Date(); draw(); };
      App.$('#sl-room').onchange = (e) => { st.room = e.target.value; localStorage.setItem('sl-room', st.room); draw(); };
      App.$('#sl-view').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; st.view = b.dataset.v; localStorage.setItem('sl-view', st.view); App.$$('#sl-view button').forEach((x) => x.classList.toggle('on', x === b)); draw(); };
      const nb = App.$('#sl-new'); if (nb) nb.onclick = () => App.openRoomBooking({ start: `${App.isoDate(st.view === 'day' ? st.ref : new Date())}T08:00`, room_id: Number(st.room) || undefined }, draw);
      App.$('#sl-legend').onclick = (e) => { const t = e.target.closest('[data-t]'); if (!t) return; st.tenant = st.tenant === t.dataset.t ? '' : t.dataset.t; paintFocus(); };
      function paintFocus() {
        App.$$('#sl-cal [data-tn]').forEach((x) => x.classList.toggle('dim', !!st.tenant && x.dataset.tn !== st.tenant));
        App.$$('#sl-legend [data-t]').forEach((x) => x.classList.toggle('on', x.dataset.t === st.tenant));
      }

      let data = null;
      async function draw() {
        const [a, b] = range();
        App.$('#sl-range').textContent = st.view === 'day' ? App.fmtLong(a).replace(/^./, (c) => c.toUpperCase())
          : `${a.getDate()} de ${App.MONTHS[a.getMonth()]}${a.getMonth() !== b.getMonth() ? '' : ''} – ${b.getDate()} de ${App.MONTHS[b.getMonth()]}`;
        const q = new URLSearchParams({ from: App.isoDate(a), to: App.isoDate(b) }); if (st.room) q.set('room_id', st.room);
        data = await App.get(`/sublet/bookings?${q}`);
        const cal = App.$('#sl-cal'); if (!cal) return;
        const shown = rooms.filter((r) => !st.room || String(r.id) === st.room);
        const days = st.view === 'day' ? [a] : [...Array(7)].map((_, i) => addDays(a, i));
        kpis(days, shown);
        legend();
        if (st.view === 'list') return drawList(cal, days);
        const cols = days.flatMap((d) => shown.map((r) => ({ d, r })));
        const many = cols.length > 8;
        const tpl = `56px repeat(${cols.length}, minmax(${many ? 50 : 90}px, 1fr))`;
        const today = new Date(); const hours = [...Array(H1 - H0)].map((_, i) => H0 + i);
        const ev = (x, clinic) => {
          const s = App.parse(x.start); const e = App.parse(x.end);
          const top = Math.max(0, ((s.getHours() - H0) * 60 + s.getMinutes()) / 30 * SLOT);
          const h = Math.max(20, (e - s) / 6e4 / 30 * SLOT - 2);
          if (clinic) return `<div class="cal-event sl-clinic" style="top:${top}px;height:${h}px" title="Atendimento da clínica · ${esc(x.professional_name || '')} · ${App.fmtTime(x.start)}–${App.fmtTime(x.end)}">${many ? '' : `<b>Clínica · ${esc(short(x.professional_name))}</b>${h > 34 ? `<span>${App.fmtTime(x.start)}–${App.fmtTime(x.end)}</span>` : ''}`}</div>`;
          return `<div class="cal-event sl-ev ${many ? 'compact' : ''} ${x.payment_status === 'pago' ? 'paid' : ''}" data-b="${x.id}" data-tn="${x.tenant_id}" style="--c:${esc(x.tenant_color)};top:${top}px;height:${h}px"
            title="${esc(x.tenant_name)} · ${esc(x.room_name)} · ${App.fmtTime(x.start)}–${App.fmtTime(x.end)}${x.price_cents != null ? ` · ${money(x.price_cents)}${x.payment_status === 'pago' ? ' (pago)' : ''}` : ''}">
            ${many ? `<b class="sl-ini">${esc(App.initials(x.tenant_name))}</b>${h > 50 ? `<span class="sl-mini">${App.fmtTime(x.start)}<br>${App.fmtTime(x.end)}</span>` : ''}`
              : `<b>${esc(x.tenant_name)}</b>${h > 34 ? `<span>${App.fmtTime(x.start)}–${App.fmtTime(x.end)}</span>` : ''}${x.payment_status === 'pago' ? `<i class="sl-paid" title="Pago">${icon('check', 'sm')}</i>` : ''}`}</div>`;
        };
        cal.innerHTML = `<div class="sl-scroll-x"><div class="sl-inner" style="min-width:${56 + cols.length * (many ? 50 : 90)}px">
          <div class="cal-days sl-days" style="grid-template-columns:56px ${days.map(() => `repeat(${shown.length}, minmax(${many ? 50 : 90}px, 1fr))`).join(' ')}">
            <div></div>${days.map((d) => `<div class="cal-day-h ${sameDay(d, today) ? 'today' : ''}" style="grid-column:span ${shown.length}">${App.WEEKDAYS[d.getDay()].slice(0, 3)}<b>${d.getDate()}</b></div>`).join('')}
            <div></div>${cols.map(({ r }, i) => `<div class="sl-room-h ${i % shown.length === 0 ? 'first' : ''}" title="${esc(r.name)}">${esc(many ? r.name.replace(/^Sala\s*/i, '') : r.name)}</div>`).join('')}
          </div>
          <div class="cal-scroll"><div class="cal-body" style="grid-template-columns:${tpl}">
            <div class="cal-hours">${hours.map((h) => `<div class="cal-hour" style="height:${SLOT * 2}px">${App.pad(h)}:00</div>`).join('')}</div>
            ${cols.map(({ d, r }, i) => {
              const day = App.isoDate(d);
              const bk = data.bookings.filter((x) => x.room_id === r.id && x.start.slice(0, 10) === day);
              const cl = data.clinic.filter((x) => x.room_id === r.id && x.start.slice(0, 10) === day);
              return `<div class="cal-col sl-col ${sameDay(d, today) ? 'today' : ''} ${i % shown.length === 0 ? 'first' : ''}" data-day="${day}" data-room="${r.id}">
                ${hours.flatMap((h) => [0, 30].map((mm) => `<div class="cal-slot" style="height:${SLOT}px" data-t="${App.pad(h)}:${App.pad(mm)}"></div>`)).join('')}
                ${cl.map((x) => ev(x, true)).join('')}${bk.map((x) => ev(x)).join('')}
                ${sameDay(d, today) && today.getHours() >= H0 && today.getHours() < H1 ? `<div class="now-line" style="top:${((today.getHours() - H0) * 60 + today.getMinutes()) / 30 * SLOT}px"></div>` : ''}
              </div>`;
            }).join('')}
          </div></div></div></div>`;
        const sc = cal.querySelector('.cal-scroll'); sc.scrollTop = Math.max(0, (Math.max(today.getHours(), 8) - H0 - 1) * 2 * SLOT);
        cal.onclick = (e) => {
          const b = e.target.closest('[data-b]');
          if (b) return App.openRoomBooking(data.bookings.find((x) => x.id === Number(b.dataset.b)), draw);
          const slot = e.target.closest('.cal-slot');
          if (slot && canEdit()) { const col = slot.parentElement; App.openRoomBooking({ start: `${col.dataset.day}T${slot.dataset.t}`, room_id: Number(col.dataset.room) }, draw); }
        };
        paintFocus();
      }
      function drawList(cal, days) {
        const html = days.map((d) => {
          const day = App.isoDate(d);
          const items = [...data.bookings.filter((x) => x.start.slice(0, 10) === day).map((x) => ({ ...x, k: 'b' })),
            ...data.clinic.filter((x) => x.start.slice(0, 10) === day).map((x) => ({ ...x, k: 'c' }))].sort((x, y) => x.start.localeCompare(y.start));
          if (!items.length) return '';
          return `<div class="pl-group" style="padding:16px 22px 6px">${esc(App.fmtLong(d))}</div>${items.map((x) => (x.k === 'c'
            ? `<div class="sl-li clinic"><span class="sl-li-t">${App.fmtTime(x.start)}<small>${App.fmtTime(x.end)}</small></span><i style="background:#9aa093"></i><div class="grow"><b>Atendimento da clínica</b><small>${esc(roomName(x.room_id))} · ${esc(x.professional_name || '')}</small></div></div>`
            : `<div class="sl-li" data-b="${x.id}" data-tn="${x.tenant_id}"><span class="sl-li-t">${App.fmtTime(x.start)}<small>${App.fmtTime(x.end)}</small></span><i style="background:${esc(x.tenant_color)}"></i>
              <div class="grow"><b>${esc(x.tenant_name)}</b><small>${esc(x.room_name)}${x.tenant_profession ? ` · ${esc(x.tenant_profession)}` : ''}</small></div>
              ${x.price_cents != null ? `<span class="sl-li-v">${money(x.price_cents)}${x.payment_status === 'pago' ? '<span class="badge" style="--c:var(--teal)">Pago</span>' : '<span class="badge" style="--c:var(--amber)">A receber</span>'}</span>` : ''}</div>`)).join('')}`;
        }).join('');
        cal.innerHTML = html || `<div class="card-pad">${App.empty('door', 'Nenhuma reserva neste período.')}</div>`;
        cal.onclick = (e) => { const b = e.target.closest('[data-b]'); if (b) App.openRoomBooking(data.bookings.find((x) => x.id === Number(b.dataset.b)), draw); };
        paintFocus();
      }
      const roomName = (id) => (rooms.find((r) => r.id === id) || {}).name || '';
      function kpis(days, shown) {
        const h = data.bookings.reduce((s, x) => s + hrs(x.start, x.end), 0);
        const open = days.filter((d) => d.getDay() !== 0).length * 15 * shown.length;
        const tot = data.bookings.reduce((s, x) => s + (x.price_cents || 0), 0);
        const people = new Set(data.bookings.map((x) => x.tenant_id)).size;
        App.$('#sl-kpis').innerHTML = App.kpis([
          { i: 'calendar', v: data.bookings.length, l: st.view === 'day' ? 'Reservas no dia' : 'Reservas na semana' },
          { i: 'clock', c: 'var(--sky)', v: fmtH(h), l: 'Horas sublocadas' },
          { i: 'activity', c: 'var(--teal)', v: `${open ? Math.round((h / open) * 100) : 0}%`, l: 'Ocupação (7h–22h, seg–sáb)' },
          data.money ? { i: 'wallet', c: 'var(--gold)', v: money(tot), l: 'Valor previsto' } : { i: 'users', c: 'var(--gold)', v: people, l: 'Sublocatários no período' },
        ]);
      }
      function legend() {
        const seen = new Map(); data.bookings.forEach((x) => seen.set(String(x.tenant_id), x));
        App.$('#sl-legend').innerHTML = `${[...seen.values()].sort((x, y) => x.tenant_name.localeCompare(y.tenant_name)).map((x) => `<button type="button" data-t="${x.tenant_id}"><i style="background:${esc(x.tenant_color)}"></i>${esc(x.tenant_name)}</button>`).join('')}
          <span><i class="sl-clinic-i"></i>Atendimentos da clínica</span>${seen.size ? '<small class="faint">Clique em um nome para destacar.</small>' : ''}`;
      }
      await draw();
    },
  });

  /* ---------- Sublocatários ---------- */
  App.openTenant = async (t, onSaved) => {
    t = t || { active: 1 };
    const [colors, profs] = await Promise.all([App.get(`/sublet/colors${t.id ? `?except=${t.id}` : ''}`), App.isAdmin() ? App.get('/professionals') : Promise.resolve(App.state.professionals || [])]);
    const usedBy = new Map(colors.used.filter((u) => u.id !== t.id).map((u) => [u.color.toLowerCase(), u.name]));
    let color = (t.color || colors.suggestion).toLowerCase();
    const showMoney = App.can('salas', 'edit') && (App.isAdmin() || App.can('financeiro'));
    const sw = () => `${colors.palette.map((c) => { const by = usedBy.get(c); return `<button type="button" class="tc-sw ${c === color ? 'on' : ''} ${by ? 'used' : ''}" data-c="${c}" style="--c:${c}" title="${by ? `Já usada por ${esc(by)}` : 'Disponível'}" ${by ? 'disabled' : ''}></button>`; }).join('')}
      <label class="tc-sw custom" title="Outra cor"><input type="color" id="tc-custom" value="${color}">${icon('plus', 'sm')}</label>`;
    App.modal({
      title: t.id ? 'Editar sublocatário' : 'Novo sublocatário', icon: 'users', size: 'wide',
      body: `<form id="tn-form" class="grid-2">
        <div class="tn-hero span-2"><span class="tn-av" id="tn-av" style="--c:${color}">${esc(App.initials(t.name || '?'))}</span>
          <div class="grow"><div class="label">Cor na agenda</div><div class="tc-row" id="tc-row">${sw()}</div><small class="faint">As cores riscadas já identificam outra pessoa.</small></div></div>
        ${App.field('Nome *', 'name', t.name, { attrs: 'required', ph: 'Nome de quem vai sublocar' })}
        ${App.field('Profissão / especialidade', 'profession', t.profession, { ph: 'Ex.: Psicóloga, Fonoaudióloga' })}
        ${App.field('Telefone / WhatsApp', 'phone', t.phone)}
        ${App.field('E-mail', 'email', t.email, { type: 'email' })}
        ${App.field('CPF / CNPJ', 'document', t.document)}
        ${App.selectField('É usuário(a) do sistema?', 'user_id', `<option value="">Não</option>${profs.map((p) => `<option value="${p.id}" ${p.id === t.user_id ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}`)}
        ${showMoney ? App.field('Valor por hora combinado (R$)', 'custom_rate', t.custom_rate_cents != null ? (t.custom_rate_cents / 100).toFixed(2) : '', { type: 'number', attrs: 'step="0.01" min="0"', hint: 'Opcional. Vazio = usa o valor/hora de cada sala.' }) : ''}
        <label class="check" style="align-self:end;padding-bottom:10px"><input type="checkbox" name="active" ${t.active ? 'checked' : ''}> Ativo</label>
        ${App.areaField('Observações', 'notes', t.notes || '', { rows: 2 })}
      </form>`,
      foot: `${t.id ? `<button class="btn danger left" id="tn-del">${icon('trash')} Excluir</button>` : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="tn-save">${icon('check')} Salvar</button>`,
      onMount(m, close) {
        const f = m.querySelector('#tn-form');
        const paint = () => { m.querySelector('#tc-row').innerHTML = sw(); m.querySelector('#tn-av').style.setProperty('--c', color); bindCustom(); };
        const bindCustom = () => { m.querySelector('#tc-custom').oninput = (e) => { color = e.target.value.toLowerCase(); m.querySelector('#tn-av').style.setProperty('--c', color); m.querySelectorAll('.tc-sw.on').forEach((x) => x.classList.remove('on')); }; };
        bindCustom();
        m.querySelector('#tc-row').onclick = (e) => { const b = e.target.closest('[data-c]'); if (!b || b.disabled) return; color = b.dataset.c; paint(); };
        f.name.addEventListener('input', () => { m.querySelector('#tn-av').textContent = App.initials(f.name.value || '?'); });
        m.querySelector('#tn-save').onclick = async (e) => {
          if (!f.reportValidity()) return;
          const d = { ...App.formData(f), color };
          try { const out = await App.busy(e.currentTarget, () => (t.id ? App.put(`/sublet/tenants/${t.id}`, d) : App.post('/sublet/tenants', d))); App.invalidateSublet(); close(); App.toast('Sublocatário salvo.'); onSaved && onSaved(out); } catch (ex) { App.handle(ex); }
        };
        const del = m.querySelector('#tn-del');
        if (del) del.onclick = async () => {
          if (!await App.confirm('Excluir sublocatário', `Excluir ${t.name}? As reservas futuras também serão apagadas. Se já houver pagamentos, o cadastro só é desativado.`, { okText: 'Excluir', danger: true })) return;
          try { const out = await App.del(`/sublet/tenants/${t.id}`); App.invalidateSublet(); close(); App.toast(out.deactivated ? 'Cadastro desativado (há pagamentos registrados).' : 'Sublocatário excluído.'); onSaved && onSaved(); } catch (ex) { App.handle(ex); }
        };
      },
    });
  };
  App.route('sublocatarios', {
    allowed: () => App.can('salas'),
    async render(el) {
      el.innerHTML = `${App.pageHead('Sublocatários', 'Profissionais e parceiros que sublocam as salas. Cada um recebe uma cor exclusiva na agenda.',
        canEdit() ? `<button class="btn primary" id="tn-new">${icon('plus')} Novo sublocatário</button>` : '', 'Sublocação de salas')}
        <div class="grid cols-3" id="tn-list"></div>`;
      const load = async () => {
        const { tenants } = await base(true);
        App.$('#tn-list').innerHTML = tenants.length ? tenants.map((t) => `<div class="card tn-card ${t.active ? '' : 'off'}" data-t="${t.id}" style="--c:${esc(t.color)}">
          <div class="tn-top"><span class="tn-av" style="--c:${esc(t.color)}">${esc(App.initials(t.name))}</span>
            <div class="grow"><b>${esc(t.name)}</b><small class="faint">${esc(t.profession || 'Sublocatário(a)')}${t.active ? '' : ' · inativo'}</small></div></div>
          <div class="tn-meta">${t.phone ? `<span>${icon('phone', 'sm')} ${esc(t.phone)}</span>` : ''}${t.user_name ? `<span>${icon('user', 'sm')} Usuário: ${esc(t.user_name)}</span>` : ''}
            ${t.custom_rate_cents != null ? `<span>${icon('wallet', 'sm')} ${money(t.custom_rate_cents)}/h combinado</span>` : ''}
            <span>${icon('calendar', 'sm')} ${t.upcoming} reserva${t.upcoming === 1 ? '' : 's'} futura${t.upcoming === 1 ? '' : 's'}</span></div>
        </div>`).join('') : `<div class="card card-pad" style="grid-column:1/-1">${App.empty('users', 'Nenhum sublocatário cadastrado ainda.')}</div>`;
        App.$('#tn-list').onclick = (e) => { const c = e.target.closest('[data-t]'); if (!c || !canEdit()) return; App.openTenant(tenants.find((x) => x.id === Number(c.dataset.t)), load); };
      };
      const nb = App.$('#tn-new'); if (nb) nb.onclick = () => App.openTenant(null, load);
      await load();
    },
  });

  /* ---------- Fechamento do mês ---------- */
  App.route('salas-fechamento', {
    allowed: () => App.can('salas'),
    async render(el, m0) {
      let month = /^\d{4}-\d{2}$/.test(m0 || '') ? m0 : App.isoDate(new Date()).slice(0, 7);
      const canClose = canEdit() && App.can('financeiro', 'edit');
      el.innerHTML = `${App.pageHead('Fechamento do mês', 'Quanto cada sublocatário usou e deve no mês. Lance no financeiro com um clique.',
        `<div class="day-nav"><button class="btn icon-only" id="fc-prev">${icon('chevL')}</button>${App.monthInput('fc-month', month)}<button class="btn icon-only" id="fc-next">${icon('chevR')}</button></div>
         <button class="btn" id="fc-csv">${icon('download')} Planilha</button>`, 'Sublocação de salas')}
        <div class="grid cols-4" id="fc-kpis"></div>
        <div class="card" style="margin-top:20px"><div class="card-head"><h3>${icon('users')} Por sublocatário</h3></div><div class="table-wrap" id="fc-tenants"></div></div>
        <div class="card" style="margin-top:20px"><div class="card-head"><h3>${icon('door')} Uso das salas</h3></div><div class="card-pad" id="fc-rooms"></div></div>`;
      const go = (n) => { const [y, mm] = month.split('-').map(Number); const d = new Date(y, mm - 1 + n, 1); month = `${d.getFullYear()}-${App.pad(d.getMonth() + 1)}`; App.$('#fc-month').value = month; load(); };
      App.$('#fc-prev').onclick = () => go(-1); App.$('#fc-next').onclick = () => go(1);
      App.$('#fc-month').onchange = (e) => { if (e.target.value) { month = e.target.value; load(); } };
      let d = null;
      async function load() {
        d = await App.get(`/sublet/summary?month=${month}`);
        const sum = (k) => d.tenants.reduce((s, t) => s + (t[k] || 0), 0);
        App.$('#fc-kpis').innerHTML = App.kpis([
          { i: 'clock', c: 'var(--sky)', v: fmtH(sum('hours')), l: 'Horas sublocadas' },
          { i: 'calendar', v: sum('count'), l: 'Reservas no mês' },
          ...(d.money ? [{ i: 'check', c: 'var(--teal)', v: money(sum('paid')), l: 'Recebido' }, { i: 'wallet', c: 'var(--amber)', v: money(sum('pending')), l: 'A receber' }]
            : [{ i: 'users', c: 'var(--gold)', v: d.tenants.length, l: 'Sublocatários' }]),
        ]);
        App.$('#fc-tenants').innerHTML = d.tenants.length ? `<table class="table"><thead><tr><th>Sublocatário</th><th class="num">Reservas</th><th class="num">Horas</th>
          ${d.money ? '<th class="num">Total</th><th class="num">Pago</th><th class="num">A receber</th><th>Financeiro</th>' : ''}<th></th></tr></thead><tbody>
          ${d.tenants.map((t) => `<tr data-t="${t.tenant_id}"><td><span class="tn-dot" style="--c:${esc(t.color)}"></span><b style="font-weight:600">${esc(t.name)}</b>${t.profession ? `<div class="faint" style="font-size:12px;margin-left:18px">${esc(t.profession)}</div>` : ''}</td>
            <td class="num">${t.count}</td><td class="num">${fmtH(t.hours)}</td>
            ${d.money ? `<td class="num"><b>${money0(t.total)}</b></td><td class="num">${money0(t.paid)}</td><td class="num">${t.pending ? `<span style="color:var(--amber);font-weight:600">${money(t.pending)}</span>` : money0(0)}</td>
            <td>${t.launched >= t.total && t.total ? '<span class="badge" style="--c:var(--teal)">Lançado</span>' : t.launched ? '<span class="badge" style="--c:var(--sky)">Parcial</span>' : '<span class="badge plain">Não lançado</span>'}</td>` : ''}
            <td class="num" style="white-space:nowrap"><button class="btn sm ghost" data-det>${icon('eye', 'sm')} Reservas</button>${canClose && t.launched < t.total ? `<button class="btn sm" data-close-m>${icon('wallet', 'sm')} Lançar</button>` : ''}</td></tr>`).join('')}
          </tbody></table>` : `<div class="card-pad">${App.empty('door', 'Nenhuma reserva neste mês.')}</div>`;
        App.$('#fc-rooms').innerHTML = App.hbars(d.rooms.map((r) => ({ label: r.name, value: r.occupancy, color: 'var(--accent)', extra: `${fmtH(r.hours)}${r.total != null ? ` · ${money(r.total)}` : ''}` })), (v) => `${String(v).replace('.', ',')}%`);
      }
      App.$('#fc-tenants').onclick = (e) => {
        const tr = e.target.closest('[data-t]'); if (!tr) return;
        const t = d.tenants.find((x) => x.tenant_id === Number(tr.dataset.t));
        if (e.target.closest('[data-close-m]')) return closeMonth(t);
        if (e.target.closest('[data-det]')) return details(t);
      };
      App.$('#fc-csv').onclick = () => App.tableCsv(d.tenants, [['name', 'Sublocatário'], ['profession', 'Profissão'], ['count', 'Reservas'], ['hours', 'Horas', (t) => String(Math.round(t.hours * 10) / 10).replace('.', ',')],
        ...(d.money ? [['total', 'Total (R$)', (t) => (t.total / 100).toFixed(2).replace('.', ',')], ['paid', 'Pago (R$)', (t) => (t.paid / 100).toFixed(2).replace('.', ',')], ['pending', 'A receber (R$)', (t) => (t.pending / 100).toFixed(2).replace('.', ',')]] : [])], `sublocacao-${month}.csv`);
      function closeMonth(t) {
        const [y, mm] = month.split('-').map(Number);
        App.modal({
          title: `Lançar no financeiro · ${t.name}`, icon: 'wallet',
          body: `<form id="cm-form" class="grid-2"><p class="muted span-2" style="margin:0">Cria uma receita de <b>${money(t.total - t.launched)}</b> referente às reservas de ${App.MONTHS[mm - 1]} de ${y} ainda não lançadas, na categoria “Sublocação de salas”.</p>
            ${App.field('Vencimento', 'due_date', `${month}-${App.pad(new Date(y, mm, 0).getDate())}`, { type: 'date' })}
            ${App.selectField('Forma de pagamento', 'method', App.options({ pix: 'Pix', transferencia: 'Transferência', dinheiro: 'Dinheiro', cartao: 'Cartão', boleto: 'Boleto' }, 'pix', '—'))}
            <label class="check span-2"><input type="checkbox" name="paid" ${t.pending ? '' : 'checked'}> Já recebi este valor (marca tudo como pago)</label></form>`,
          foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" id="cm-ok">${icon('check')} Lançar</button>`,
          onMount(m, close) {
            m.querySelector('#cm-ok').onclick = async (e) => {
              try { await App.busy(e.currentTarget, () => App.post('/sublet/close', { ...App.formData(m.querySelector('#cm-form')), month, tenant_id: t.tenant_id })); close(); App.toast('Lançado no financeiro.'); load(); } catch (ex) { App.handle(ex); }
            };
          },
        });
      }
      async function details(t) {
        const [from, to] = App.monthBounds(month);
        const r = await App.get(`/sublet/bookings?from=${from}&to=${to}&tenant_id=${t.tenant_id}`);
        const list = r.bookings.filter((b) => b.start.slice(0, 7) === month);
        const m = App.modal({
          title: `${t.name} · ${App.monthLabel(month)}`, icon: 'calendar', size: 'wide',
          body: `<div class="table-wrap"><table class="table"><thead><tr><th>Data</th><th>Sala</th><th>Horário</th>${r.money ? '<th class="num">Valor</th><th>Pagamento</th>' : ''}</tr></thead><tbody>
            ${list.map((b) => `<tr data-b="${b.id}"><td>${App.fmtDate(b.start.slice(0, 10))} <small class="faint">${App.WEEKDAYS[App.parse(b.start).getDay()].slice(0, 3)}</small></td><td>${esc(b.room_name)}</td><td>${App.fmtTime(b.start)}–${App.fmtTime(b.end)}</td>
              ${r.money ? `<td class="num">${money(b.price_cents)}${b.price_manual ? ' <small class="faint">(manual)</small>' : ''}</td><td>${canEdit()
                ? `<button class="btn sm ${b.payment_status === 'pago' ? '' : 'ghost'}" data-pay="${b.payment_status === 'pago' ? 0 : 1}">${b.payment_status === 'pago' ? `${icon('check', 'sm')} Pago` : 'Marcar pago'}</button>`
                : App.badge({ pago: ['Pago', 'var(--teal)'], pendente: ['A receber', 'var(--amber)'] }, b.payment_status)}</td>` : ''}</tr>`).join('')}</tbody></table></div>`,
          foot: '<button class="btn" data-close>Fechar</button>',
        });
        m.querySelector('tbody').onclick = async (e) => {
          const b = e.target.closest('[data-pay]'); if (!b) return;
          const id = Number(b.closest('[data-b]').dataset.b);
          try { await App.post(`/sublet/bookings/${id}/pay`, { paid: b.dataset.pay === '1' }); m.close(); load(); details(t); } catch (ex) { App.handle(ex); }
        };
      }
      await load();
    },
  });

  /* ---------- Salas e valores (administração) ---------- */
  App.route('salas', {
    allowed: () => App.isAdmin(),
    async render(el) {
      el.innerHTML = `${App.pageHead('Salas e valores', 'Defina quanto custa sublocar cada sala. Os valores podem ser alterados a qualquer momento; cada reserva também aceita valor manual.',
        `<button class="btn primary" id="rm-new">${icon('plus')} Nova sala</button>`, 'Sublocação de salas')}
        <div class="grid cols-3" id="rm-list"></div>`;
      const load = async () => {
        const list = await App.get('/rooms');
        App.$('#rm-list').innerHTML = list.length ? list.map((r) => `<div class="card rm-card ${r.active ? '' : 'off'}" data-r="${r.id}">
          <div class="rm-top"><span class="rm-ico">${icon('door')}</span><div class="grow"><b>${esc(r.name)}</b><small class="faint">${esc(r.description || (r.sublet ? 'Disponível para sublocação' : 'Uso exclusivo da clínica'))}</small></div>
            ${r.active ? (r.sublet ? '<span class="badge" style="--c:var(--teal)">Subloca</span>' : '<span class="badge plain">Só clínica</span>') : '<span class="badge">Inativa</span>'}</div>
          <div class="rm-prices"><div><small>Hora</small><b>${money0(r.hourly_rate_cents)}</b></div><div><small>Período (${r.period_hours || 4}h)</small><b>${r.period_rate_cents ? money(r.period_rate_cents) : '—'}</b></div><div><small>Mensal</small><b>${r.monthly_rate_cents ? money(r.monthly_rate_cents) : '—'}</b></div></div>
          <button class="btn sm" data-edit>${icon('edit', 'sm')} Alterar valores</button></div>`).join('') : `<div class="card card-pad" style="grid-column:1/-1">${App.empty('door', 'Nenhuma sala cadastrada.')}</div>`;
        App.$('#rm-list').onclick = (e) => { const c = e.target.closest('[data-r]'); if (c) open(list.find((x) => x.id === Number(c.dataset.r))); };
      };
      const reais = (c) => (c ? (c / 100).toFixed(2) : '');
      const open = (r) => {
        r = r || { active: 1, sublet: 1, period_hours: 4 };
        App.modal({
          title: r.id ? r.name : 'Nova sala', icon: 'door', size: 'wide',
          body: `<form id="rm-form" class="grid-2">${App.field('Nome *', 'name', r.name, { attrs: 'required', ph: 'Ex.: Sala Zen' })}
            ${App.field('Descrição', 'description', r.description, { ph: 'Ex.: ampla, com tatame' })}
            <div class="span-2 rm-fields">
              ${App.field('Valor por hora (R$)', 'hourly_rate', reais(r.hourly_rate_cents), { type: 'number', attrs: 'step="0.01" min="0"' })}
              ${App.field('Valor do período (R$)', 'period_rate', reais(r.period_rate_cents), { type: 'number', attrs: 'step="0.01" min="0"' })}
              ${App.field('Horas do período', 'period_hours', r.period_hours || 4, { type: 'number', attrs: 'min="1" max="12"' })}
              ${App.field('Valor mensal (R$)', 'monthly_rate', reais(r.monthly_rate_cents), { type: 'number', attrs: 'step="0.01" min="0"' })}
            </div>
            <label class="check"><input type="checkbox" name="sublet" ${r.sublet ? 'checked' : ''}> Disponível para sublocação</label>
            <label class="check"><input type="checkbox" name="active" ${r.active ? 'checked' : ''}> Sala ativa</label>
            ${r.id ? `<label class="switch-row span-2"><input type="checkbox" name="apply_future"><span><b>Aplicar os novos valores às reservas futuras</b><small class="faint">Recalcula as reservas a partir de hoje que ainda não foram pagas nem lançadas e não têm valor manual. Sem marcar, o novo valor vale só para as próximas reservas.</small></span></label>` : ''}</form>`,
          foot: `${r.id ? `<button class="btn danger left" id="rm-del">${icon('trash')} Excluir</button>` : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="rm-save">${icon('check')} Salvar</button>`,
          onMount(m, close) {
            const f = m.querySelector('#rm-form');
            m.querySelector('#rm-save').onclick = async (e) => {
              if (!f.reportValidity()) return;
              const d = App.formData(f); const { hourly_rate: _h, ...info } = d;
              try {
                const out = await App.busy(e.currentTarget, async () => {
                  const id = r.id || (await App.post('/rooms', info)).id;
                  if (r.id) await App.put(`/rooms/${id}`, info);
                  return App.put(`/sublet/rooms/${id}/prices`, d);
                });
                App.invalidateLookups && App.invalidateLookups(); App.invalidateSublet(); close();
                App.toast(out.updated ? `Valores salvos. ${out.updated} reserva(s) futura(s) recalculada(s).` : 'Sala salva.'); load();
              } catch (ex) { App.handle(ex); }
            };
            const del = m.querySelector('#rm-del');
            if (del) del.onclick = async () => { if (!await App.confirm('Excluir sala', `Excluir ${r.name}? Reservas dela também serão apagadas. Se houver pagamentos, a sala é apenas desativada.`, { okText: 'Excluir', danger: true })) return; try { const o = await App.del(`/rooms/${r.id}`); App.invalidateLookups && App.invalidateLookups(); App.invalidateSublet(); close(); App.toast(o.deactivated ? 'Sala desativada (há pagamentos registrados).' : 'Sala excluída.'); load(); } catch (ex) { App.handle(ex); } };
          },
        });
      };
      App.$('#rm-new').onclick = () => open(null);
      await load();
    },
  });
})();

/* Página pública de agendamento online */
'use strict';
(function () {
  const { esc, icon, money } = App;
  const MOD = { ambos: 'Presencial ou online', presencial: 'Presencial', online: 'Online' };
  let data; let svc = null; let date = null; let time = null;

  async function load(serviceId) {
    const q = serviceId ? `?service_id=${serviceId}` : '';
    const res = await fetch(`/api/public/booking${q}`);
    data = await res.json();
  }

  function render() {
    const s = data; const logo = App.brand('cover', s);
    document.title = `${s.clinic_name} — Agendar atendimento`;
    App.updateFavicon(s);
    App.applyFont(s.font_theme || 'editorial');
    App.$('#pub-root').innerHTML = `
      <header class="pub-hero">
        <div class="orb o1"></div><div class="orb o2"></div>
        <div class="pub-hero-in">
          ${logo ? `<img class="pub-logo" src="${esc(logo)}" alt="${esc(s.clinic_name)}">` : `<div class="brand-name">${esc(s.clinic_name)}</div><div class="brand-caps">${esc(s.tagline)}</div>`}
          <h1>${s.enabled ? 'Agende seu atendimento' : 'Entre em contato'}</h1>
          <p>${esc(s.enabled ? s.intro : 'No momento, os agendamentos são feitos diretamente com a nossa equipe.')}</p>
          <div class="pub-contacts">${s.phone ? `<a href="tel:${esc(s.phone.replace(/[^\d+]/g, ''))}">${icon('phone', 'sm')} ${esc(s.phone)}</a>` : ''}${s.email ? `<a href="mailto:${esc(s.email)}">${icon('mail', 'sm')} ${esc(s.email)}</a>` : ''}</div>
        </div>
      </header>
      <main class="pub-main">
        ${s.about ? `<section class="pub-card pub-about"><h2>Sobre</h2><div>${esc(s.about).replace(/\n/g, '<br>')}</div></section>` : ''}
        ${s.enabled ? `
        <section class="pub-card">
          <div class="pub-step"><span>1</span><h2>Escolha o serviço</h2></div>
          <div class="pub-svcs">${s.services.map((x) => `<button type="button" class="pub-svc ${x.id === s.service_id ? 'on' : ''}" data-s="${x.id}">
            <b>${esc(x.name)}</b>${x.description ? `<small>${esc(x.description)}</small>` : ''}
            <span class="pub-svc-meta">${icon('clock', 'sm')} ${x.duration_min} min · ${esc(MOD[x.modality] || '')}</span>${x.price_cents ? `<b class="pub-price">${money(x.price_cents)}</b>` : ''}</button>`).join('') || '<p class="faint">Nenhum serviço disponível no momento.</p>'}</div>
        </section>
        <section class="pub-card">
          <div class="pub-step"><span>2</span><h2>Escolha dia e horário</h2></div>
          ${s.days.length ? `<div class="pub-days" id="pub-days">${s.days.map((d) => { const dt = App.parse(d.date); return `<button type="button" class="pub-day ${d.date === date ? 'on' : ''}" data-d="${d.date}">
            <small>${App.WEEKDAYS[dt.getDay()].slice(0, 3)}</small><b>${dt.getDate()}</b><small>${App.MONTHS[dt.getMonth()].slice(0, 3)}</small></button>`; }).join('')}</div>
            <div class="pub-times" id="pub-times">${date ? (s.days.find((d) => d.date === date) || { slots: [] }).slots.map((t) => `<button type="button" class="pub-time ${t === time ? 'on' : ''}" data-t="${t}">${t}</button>`).join('') : '<p class="faint">Selecione um dia para ver os horários.</p>'}</div>`
            : '<p class="faint">Não há horários livres nos próximos dias. Entre em contato pelos canais acima.</p>'}
        </section>
        <section class="pub-card ${time ? '' : 'dim'}" id="pub-form-card">
          <div class="pub-step"><span>3</span><h2>Seus dados</h2></div>
          <form id="pub-form" class="grid-2" autocomplete="on">
            <div class="field span-2"><label>Nome completo *</label><input class="input" name="name" required maxlength="120" autocomplete="name"></div>
            <div class="field"><label>Telefone / WhatsApp *</label><input class="input" name="phone" type="tel" maxlength="40" autocomplete="tel"></div>
            <div class="field"><label>E-mail</label><input class="input" name="email" type="email" maxlength="160" autocomplete="email"></div>
            ${svc && svc.modality === 'ambos' ? `<div class="field span-2"><label>Preferência</label><div class="seg" id="pub-mod" style="display:grid;grid-template-columns:1fr 1fr"><button type="button" class="on" data-m="presencial">Presencial</button><button type="button" data-m="online">Online</button></div><input type="hidden" name="modality" value="presencial"></div>`
              : `<input type="hidden" name="modality" value="${svc ? (svc.modality === 'online' ? 'online' : 'presencial') : ''}">`}
            <div class="field span-2"><label>Mensagem (opcional)</label><textarea class="textarea" name="message" rows="3" maxlength="600" placeholder="Se quiser, conte brevemente o que procura. Evite detalhes íntimos — conversaremos com cuidado no atendimento."></textarea></div>
            <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
            <label class="check span-2"><input type="checkbox" name="consent"> Autorizo o uso destes dados apenas para retorno sobre o meu agendamento (LGPD).</label>
            <div class="span-2 pub-summary" id="pub-summary">${time ? `${icon('calendar')} <span><b>${esc(svc ? svc.name : '')}</b> · ${esc(App.fmtLong(App.parse(date)))}, às ${time}</span>` : ''}</div>
            <button type="submit" class="btn primary lg span-2" ${time ? '' : 'disabled'}>${icon('check')} Solicitar agendamento</button>
          </form>
        </section>` : ''}
        <footer class="pub-foot">${esc(s.clinic_name)} · ${esc(s.tagline)}<br><small>Seus dados são tratados com sigilo, conforme o Código de Ética do Psicólogo e a LGPD.</small></footer>
      </main>`;
    bind();
  }

  function bind() {
    svc = (data.services || []).find((x) => x.id === data.service_id) || null;
    const root = App.$('#pub-root');
    root.onclick = async (e) => {
      const sb = e.target.closest('[data-s]');
      if (sb) { date = null; time = null; await load(sb.dataset.s); render(); return; }
      const db = e.target.closest('[data-d]');
      if (db) { date = db.dataset.d; time = null; render(); App.$('#pub-times').scrollIntoView({ behavior: 'smooth', block: 'nearest' }); return; }
      const tb = e.target.closest('[data-t]');
      if (tb) { time = tb.dataset.t; render(); App.$('#pub-form-card').scrollIntoView({ behavior: 'smooth', block: 'start' }); return; }
      const mb = e.target.closest('#pub-mod button');
      if (mb) { App.$$('#pub-mod button').forEach((x) => x.classList.toggle('on', x === mb)); App.$('[name=modality]').value = mb.dataset.m; }
    };
    const f = App.$('#pub-form');
    if (f) f.onsubmit = async (e) => {
      e.preventDefault();
      const d = App.formData(f);
      if (!d.name.trim() || (!d.phone.trim() && !d.email.trim())) return App.toast('Informe seu nome e um telefone ou e-mail.', 'err');
      if (!d.consent) return App.toast('Para continuar, autorize o uso dos dados para contato.', 'err');
      const btn = f.querySelector('[type=submit]');
      try {
        await App.busy(btn, async () => {
          const res = await fetch('/api/public/booking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...d, service_id: svc && svc.id, date, time }) });
          const out = await res.json().catch(() => ({}));
          if (!res.ok) { const err = new Error(out.error || 'Não foi possível enviar.'); err.status = res.status; throw err; }
        });
        App.$('.pub-main').innerHTML = `<section class="pub-card pub-done"><div class="pub-done-ico">${icon('check', 'lg')}</div><h2>Solicitação enviada!</h2>
          <p>Recebemos seu pedido para <b>${esc(App.fmtLong(App.parse(date)))}, às ${time}</b>. Em breve entraremos em contato para confirmar.</p>
          <p class="faint">Obrigada pela confiança.</p></section>`;
        window.scrollTo({ top: 0, behavior: 'smooth' });
      } catch (ex) {
        App.toast(ex.message, 'err');
        if (ex.status === 409) { time = null; await load(svc && svc.id); render(); }
      }
    };
  }

  (async () => {
    try { await load(); render(); } catch { App.$('#pub-root').innerHTML = '<p style="padding:40px;text-align:center">Página indisponível no momento.</p>'; }
  })();
})();

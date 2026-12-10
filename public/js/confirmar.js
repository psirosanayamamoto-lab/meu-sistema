/* Página pública: o paciente confirma, pede para remarcar ou cancela o atendimento */
'use strict';
(function () {
  const { esc, icon } = App;
  const token = location.pathname.split('/').pop();
  let d;

  const MSG = {
    confirmado: ['check', 'Presença confirmada!', 'Obrigada por confirmar. Até breve! 🌿'],
    remarcar: ['calendar', 'Pedido de remarcação enviado', 'Recebemos seu pedido. Em breve entraremos em contato para combinar um novo horário.'],
    cancelar: ['x', 'Atendimento cancelado', 'Seu cancelamento foi registrado. Se quiser agendar outro horário, fale conosco.'],
  };

  function render() {
    const logo = App.brand('cover', d);
    App.applyFont(d.font_theme || 'marca'); App.updateFavicon(d);
    document.title = `${d.clinic_name} — Confirmação`;
    const dt = d.start ? App.parse(d.start) : null;
    let body;
    if (d.error) body = `<section class="pub-card pub-done"><div class="pub-done-ico" style="--c:var(--rose)">${icon('alert', 'lg')}</div><h2>Link indisponível</h2><p>${esc(d.error)}</p>${d.phone ? `<p>Fale conosco: <b>${esc(d.phone)}</b></p>` : ''}</section>`;
    else if (d.response && MSG[d.response] && !d.changing) {
      const m = MSG[d.response];
      body = `<section class="pub-card pub-done"><div class="pub-done-ico">${icon(m[0], 'lg')}</div><h2>${m[1]}</h2><p>${m[2]}</p>
        <div class="cf-when">${icon('calendar')} <span><b>${esc(App.fmtLong(dt).replace(/^./, (c) => c.toUpperCase()))}</b>, às ${App.fmtTime(d.start)}</span></div>
        ${!d.expired && d.response !== 'cancelar' ? '<button class="btn ghost" id="cf-change">Mudar minha resposta</button>' : ''}</section>`;
    } else if (d.expired) body = `<section class="pub-card pub-done"><div class="pub-done-ico">${icon('clock', 'lg')}</div><h2>Este atendimento já passou</h2><p>Para um novo horário, fale com a clínica${d.phone ? `: <b>${esc(d.phone)}</b>` : ''}.</p></section>`;
    else body = `<section class="pub-card cf-card">
        <p class="hc-greet">Olá, ${esc(d.patient)}</p>
        <h2>Confirme seu atendimento</h2>
        <div class="cf-when big">${icon('calendar')}<span><b>${esc(App.fmtLong(dt).replace(/^./, (c) => c.toUpperCase()))}</b><br>às <b>${App.fmtTime(d.start)}</b> · ${d.modality === 'online' ? 'Online' : 'Presencial'}${d.professional ? ` · com ${esc(d.professional)}` : ''}</span></div>
        <div class="cf-actions">
          <button class="btn primary lg" data-a="confirmar">${icon('check')} Confirmo minha presença</button>
          <button class="btn lg" data-a="remarcar">${icon('calendar')} Preciso remarcar</button>
          <button class="btn lg ghost cf-cancel" data-a="cancelar">${icon('x')} Não poderei ir — cancelar</button>
        </div>
        <div class="field" id="cf-note-wrap" hidden><label>Quer deixar um recado? (opcional)</label><textarea class="textarea" id="cf-note" rows="2" maxlength="300" placeholder="Ex.: prefiro horários à tarde"></textarea>
          <button class="btn primary" id="cf-send" style="margin-top:10px">Enviar</button></div>
      </section>`;
    App.$('#pub-root').innerHTML = `<header class="pub-hero cf-hero"><div class="orb o1"></div><div class="orb o2"></div>
        <div class="pub-hero-in">${logo ? `<img class="pub-logo" src="${esc(logo)}" alt="${esc(d.clinic_name)}">` : `<div class="brand-name">${esc(d.clinic_name)}</div>`}</div></header>
      <main class="pub-main cf-main">${body}<footer class="pub-foot">${esc(d.clinic_name)} · ${esc(d.tagline || '')}</footer></main>`;
    bind();
  }

  async function answer(a, note) {
    const res = await fetch(`/api/public/confirm/${encodeURIComponent(token)}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ answer: a, note }) });
    const out = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(out.error || 'Não foi possível registrar.');
    d.response = out.response; d.changing = false; render();
  }

  function bind() {
    const ch = App.$('#cf-change'); if (ch) ch.onclick = () => { d.changing = true; render(); };
    let pending = null;
    App.$$('[data-a]').forEach((b) => {
      b.onclick = async () => {
        const a = b.dataset.a;
        if (a === 'confirmar') { try { await App.busy(b, () => answer(a)); } catch (e) { App.toast(e.message, 'err'); } return; }
        if (a === 'cancelar' && !confirm('Deseja mesmo cancelar este atendimento?')) return;
        pending = a; App.$$('[data-a]').forEach((x) => x.classList.toggle('sel', x === b));
        App.$('#cf-note-wrap').hidden = false; App.$('#cf-note').focus();
      };
    });
    const send = App.$('#cf-send');
    if (send) send.onclick = async () => { try { await App.busy(send, () => answer(pending, App.$('#cf-note').value)); } catch (e) { App.toast(e.message, 'err'); } };
  }

  (async () => {
    try { const r = await fetch(`/api/public/confirm/${encodeURIComponent(token)}`); d = await r.json(); render(); }
    catch { App.$('#pub-root').innerHTML = '<p style="padding:40px;text-align:center">Página indisponível no momento.</p>'; }
  })();
})();

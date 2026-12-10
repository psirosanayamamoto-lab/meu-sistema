/* Mensagens: confirmações de consulta, aniversariantes (cartão), modelos e envio, logs de notificações, central de avisos */
'use strict';
(function () {
  const { esc, icon } = App;
  const RESP = { confirmado: ['Confirmou', 'var(--teal)'], remarcar: ['Pediu remarcação', 'var(--amber)'], cancelar: ['Cancelou', 'var(--rose)'] };
  App.DICT.confirmResp = RESP;
  const tomorrow = () => { const d = new Date(); d.setDate(d.getDate() + 1); return App.isoDate(d); };
  const openWa = (url) => { const w = window.open(url, '_blank'); if (w) { try { w.opener = null; } catch { /* ok */ } } else { const a = document.createElement('a'); a.href = url; a.target = '_blank'; a.rel = 'noopener'; document.body.appendChild(a); a.click(); a.remove(); } };
  const tag = (a) => (a.confirm_response ? App.badge(RESP, a.confirm_response)
    : a.confirm_sent_at ? `<span class="badge" style="--c:var(--sky)">Aguardando resposta</span>` : '<span class="badge plain">Não enviada</span>');
  App.confirmTag = tag;

  /* envio da confirmação de um atendimento (usado também na agenda e em sessões por dia) */
  App.sendConfirmation = async (a, channel = 'whatsapp', onDone) => {
    try {
      const out = await App.post(`/messages/confirmations/${a.id}`, { channel });
      if (out.wa_url) openWa(out.wa_url); else App.toast('E-mail de confirmação enviado.');
      onDone && onDone();
    } catch (ex) { App.handle(ex); }
  };

  /* ---------- Confirmações de consulta ---------- */
  App.route('confirmacoes', {
    allowed: () => App.can('mensagens'),
    async render(el, date0) {
      let date = /^\d{4}-\d{2}-\d{2}$/.test(date0 || '') ? date0 : tomorrow();
      const canEdit = App.can('mensagens', 'edit');
      el.innerHTML = `${App.pageHead('Confirmações de consulta', 'Envie o lembrete com link de confirmação. Quando o paciente responde, a agenda é atualizada e você é avisada.',
        `<div class="day-nav"><button class="btn icon-only" id="cf-prev">${icon('chevL')}</button><input class="input" type="date" id="cf-date" value="${date}" style="width:auto"><button class="btn icon-only" id="cf-next">${icon('chevR')}</button></div>
         ${canEdit ? `<button class="btn primary" id="cf-seq">${icon('whatsapp')} Enviar em sequência</button>` : ''}`, 'Mensagens')}
        <div class="grid cols-4" id="cf-kpis"></div>
        <div class="card" style="margin-top:20px"><div class="card-head"><h3 id="cf-title"></h3><small class="faint" id="cf-auto"></small></div><div id="cf-list"></div></div>`;
      let rows = []; let emailReady = false;
      const go = (n) => { const d = App.parse(date); d.setDate(d.getDate() + n); date = App.isoDate(d); App.$('#cf-date').value = date; load(); };
      App.$('#cf-prev').onclick = () => go(-1); App.$('#cf-next').onclick = () => go(1);
      App.$('#cf-date').onchange = (e) => { date = e.target.value || date; load(); };
      async function load() {
        const d = await App.get(`/messages/confirmations?date=${date}`);
        if (!App.$('#cf-list')) return;
        rows = d.rows; emailReady = d.email_ready;
        const n = (f) => rows.filter(f).length;
        App.$('#cf-title').innerHTML = `${icon('calendar')} ${esc(App.fmtLong(App.parse(date)))}`;
        App.$('#cf-auto').textContent = emailReady ? 'E-mail configurado' : 'E-mail não configurado — envio por WhatsApp';
        App.$('#cf-kpis').innerHTML = App.kpis([
          { i: 'check', c: 'var(--teal)', v: n((a) => a.confirm_response === 'confirmado'), l: 'Confirmados pelo paciente' },
          { i: 'clock', c: 'var(--sky)', v: n((a) => a.confirm_sent_at && !a.confirm_response), l: 'Aguardando resposta' },
          { i: 'alert', c: 'var(--amber)', v: n((a) => !a.confirm_sent_at && !a.confirm_response), l: 'Ainda não enviados' },
          { i: 'calendar', c: 'var(--rose)', v: n((a) => ['remarcar', 'cancelar'].includes(a.confirm_response)), l: 'Remarcar ou cancelar' },
        ]);
        App.$('#cf-list').innerHTML = rows.length ? `<div class="day-list">${rows.map((a) => `
          <div class="dl-row cf-row ${a.status === 'cancelado' ? 'cancelado' : ''}" data-a="${a.id}">
            <div class="dl-time"><b>${App.fmtTime(a.start)}</b><small>${App.fmtTime(a.end)}</small></div>
            <div class="dl-bar" style="background:${esc(a.professional_color || 'var(--accent)')}"></div>
            <div class="dl-main"><b>${esc(a.patient_social_name || a.patient_name)}</b>
              <div class="faint">${esc(a.professional_name || '')} · ${esc(App.DICT.modality[a.modality] || '')}${a.phone ? ` · ${esc(a.phone)}` : ''}</div>
              ${a.confirm_note ? `<div class="cf-note">“${esc(a.confirm_note)}”</div>` : ''}</div>
            <div class="dl-status">${tag(a)}${a.last_sent ? `<div class="faint" style="font-size:11.5px;margin-top:4px">Enviado ${App.relDay(a.last_sent.created_at)} · ${a.last_sent.channel === 'email' ? 'e-mail' : 'WhatsApp'}</div>` : ''}</div>
            <div class="dl-pay cf-acts">${canEdit ? `
              <button class="btn sm wa" data-ch="whatsapp" ${a.phone && a.status !== 'cancelado' ? '' : `disabled title="${a.phone ? 'Atendimento cancelado' : 'Sem telefone cadastrado'}"`}>${icon('whatsapp', 'sm')} WhatsApp</button>
              <button class="btn sm" data-ch="email" ${a.email && emailReady ? '' : `disabled title="${a.email ? 'Configure o e-mail em Modelos e envio' : 'Sem e-mail cadastrado'}"`}>${icon('mail', 'sm')}</button>
              <button class="btn sm ghost" data-more title="Registrar resposta manualmente">${icon('more', 'sm')}</button>` : ''}</div>
          </div>`).join('')}</div>` : App.empty('calendar', 'Nenhum atendimento com paciente neste dia.');
      }
      App.$('#cf-list').onclick = async (e) => {
        const row = e.target.closest('[data-a]'); if (!row) return;
        const a = rows.find((x) => x.id === Number(row.dataset.a));
        const ch = e.target.closest('[data-ch]');
        if (ch) return App.sendConfirmation(a, ch.dataset.ch, load);
        const more = e.target.closest('[data-more]');
        if (more) {
          e.stopPropagation();
          App.dropdown(more.parentElement, [
            { label: 'Paciente confirmou', icon: 'check', run: () => manual(a, 'confirmado') },
            { label: 'Pediu para remarcar', icon: 'calendar', run: () => manual(a, 'remarcar') },
            { label: 'Cancelou', icon: 'x', run: () => manual(a, 'cancelar') },
            { label: 'Limpar resposta', icon: 'trash', run: () => manual(a, '') },
          ]);
        }
      };
      const manual = async (a, r) => { try { await App.put(`/messages/confirmations/${a.id}/response`, { response: r }); App.toast('Resposta registrada.'); load(); } catch (ex) { App.handle(ex); } };
      const seq = App.$('#cf-seq');
      if (seq) seq.onclick = () => {
        const queue = rows.filter((a) => a.phone && !a.confirm_response && !a.confirm_sent_at);
        if (!queue.length) return App.toast('Todos os pacientes com telefone já receberam a confirmação.');
        let i = 0;
        const m = App.modal({ title: 'Envio em sequência', icon: 'whatsapp', body: '<div id="sq-body"></div>', foot: '<button class="btn" data-close>Fechar</button><button class="btn" id="sq-skip">Pular</button><button class="btn primary wa-solid" id="sq-go"></button>' });
        const draw = () => {
          if (i >= queue.length) { m.querySelector('#sq-body').innerHTML = `<div class="empty">${icon('check')}<div>Pronto! ${queue.length} confirmação(ões) preparadas.</div></div>`; m.querySelector('#sq-go').hidden = true; m.querySelector('#sq-skip').hidden = true; load(); return; }
          const a = queue[i];
          m.querySelector('#sq-body').innerHTML = `<div class="sq-step">${i + 1} de ${queue.length}</div><div class="sq-who"><b>${esc(a.patient_social_name || a.patient_name)}</b><span>${App.fmtTime(a.start)} · ${esc(a.phone)}</span></div>
            <p class="faint" style="font-size:13px;margin:12px 0 0">O WhatsApp abrirá com a mensagem pronta. Toque em enviar e volte aqui para o próximo.</p>`;
          m.querySelector('#sq-go').innerHTML = `${icon('whatsapp')} Abrir WhatsApp`;
        };
        m.querySelector('#sq-go').onclick = async () => { await App.sendConfirmation(queue[i], 'whatsapp'); i++; draw(); };
        m.querySelector('#sq-skip').onclick = () => { i++; draw(); };
        draw();
      };
      await load();
      const timer = setInterval(() => { if (!App.$('#cf-list')) return clearInterval(timer); load(); }, 30e3);
    },
  });

  /* ---------- Aniversariantes ---------- */
  App.route('aniversarios', {
    allowed: () => App.can('mensagens') && App.can('pacientes.documentos'),
    async render(el) {
      let days = 7;
      const canEdit = App.can('mensagens', 'edit');
      el.innerHTML = `${App.pageHead('Aniversariantes', 'Envie parabéns por WhatsApp, e-mail ou um cartão personalizado com a sua identidade visual.',
        `<div class="seg" id="bd-d"><button data-d="0">Hoje</button><button data-d="7" class="on">7 dias</button><button data-d="30">30 dias</button><button data-d="366">Ano todo</button></div>`, 'Mensagens')}
        <div class="grid cols-3" id="bd-list"></div>`;
      let rows = []; let emailReady = false;
      App.$('#bd-d').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; days = Number(b.dataset.d); App.$$('#bd-d button').forEach((x) => x.classList.toggle('on', x === b)); load(); };
      async function load() {
        const d = await App.get(`/messages/birthdays?days=${days}`); rows = d.rows; emailReady = d.email_ready;
        App.$('#bd-list').innerHTML = rows.length ? rows.map((p) => `<div class="card bd-card ${p.days === 0 ? 'today' : ''}" data-p="${p.id}">
          <div class="bd-top"><div class="bd-date"><b>${p.next.slice(8, 10)}</b><small>${App.MONTHS[Number(p.next.slice(5, 7)) - 1].slice(0, 3)}</small></div>
            <div class="grow"><b>${esc(p.social_name || p.name)}</b><small class="faint">${p.days === 0 ? '🎉 Hoje' : p.days === 1 ? 'Amanhã' : `Em ${p.days} dias`} · completa ${p.age} anos</small></div>
            ${p.sent ? `<span class="badge" style="--c:var(--teal)" title="${esc(App.fmtDateTime(p.sent.created_at))}">Enviado</span>` : ''}</div>
          ${canEdit ? `<div class="bd-acts">
            <button class="btn sm wa" data-ch="whatsapp" ${p.phone ? '' : 'disabled title="Sem telefone"'}>${icon('whatsapp', 'sm')} WhatsApp</button>
            <button class="btn sm" data-ch="email" ${p.email && emailReady ? '' : `disabled title="${p.email ? 'Configure o e-mail' : 'Sem e-mail'}"`}>${icon('mail', 'sm')} E-mail</button>
            <button class="btn sm gold-ghost" data-ch="cartao">${icon('gift', 'sm')} Cartão</button></div>` : ''}
        </div>`).join('') : `<div class="card card-pad" style="grid-column:1/-1">${App.empty('gift', days === 0 ? 'Nenhum aniversário hoje.' : 'Nenhum aniversário no período.')}</div>`;
      }
      App.$('#bd-list').onclick = async (e) => {
        const b = e.target.closest('[data-ch]'); if (!b) return;
        const p = rows.find((x) => x.id === Number(b.closest('[data-p]').dataset.p));
        if (b.dataset.ch === 'cartao') return App.birthdayCard(p, load);
        try { const out = await App.busy(b, () => App.post(`/messages/birthdays/${p.id}`, { channel: b.dataset.ch })); if (out.wa_url) openWa(out.wa_url); else App.toast('Parabéns enviados por e-mail.'); load(); } catch (ex) { App.handle(ex); }
      };
      await load();
    },
  });

  /* ---------- Cartão de aniversário (imagem com a identidade visual) ---------- */
  const wrap = (ctx, text, maxW) => {
    const out = [];
    for (const para of String(text).split('\n')) {
      if (!para.trim()) { out.push(''); continue; }
      let line = '';
      for (const w of para.split(' ')) { const t = line ? `${line} ${w}` : w; if (ctx.measureText(t).width > maxW && line) { out.push(line); line = w; } else line = t; }
      out.push(line);
    }
    return out;
  };
  const loadImg = (src) => new Promise((r) => { if (!src) return r(null); const i = new Image(); i.onload = () => r(i); i.onerror = () => r(null); i.src = src; });
  async function drawCard(canvas, p, message) {
    const W = 1080; const H = 1350; canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');
    try { await Promise.all([document.fonts.load('80px Marcellus'), document.fonts.load('500 34px Montserrat'), document.fonts.load('600 26px Montserrat')]); } catch { /* segue */ }
    const g = ctx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#6a7e5e'); g.addColorStop(0.55, '#55674a'); g.addColorStop(1, '#3d4a35');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const glow = (x, y, r, c) => { const rg = ctx.createRadialGradient(x, y, 0, x, y, r); rg.addColorStop(0, c); rg.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = rg; ctx.fillRect(0, 0, W, H); };
    glow(160, 140, 520, 'rgba(160,184,145,.35)'); glow(980, 1250, 620, 'rgba(212,185,133,.30)');
    // constelação
    let seed = p.id * 9301 + 49297; const rnd = () => { seed = (seed * 9301 + 49297) % 233280; return seed / 233280; };
    const pts = Array.from({ length: 46 }, () => [rnd() * W, rnd() * H]);
    ctx.lineWidth = 1.2;
    pts.forEach((a, i) => pts.slice(i + 1).forEach((b) => { const d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (d < 190) { ctx.strokeStyle = `rgba(239,227,194,${(1 - d / 190) * 0.18})`; ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); } }));
    pts.forEach((a) => { ctx.fillStyle = 'rgba(239,227,194,.7)'; ctx.beginPath(); ctx.arc(a[0], a[1], 2.4, 0, 7); ctx.fill(); });
    // moldura
    ctx.strokeStyle = 'rgba(214,186,132,.55)'; ctx.lineWidth = 2; ctx.strokeRect(46, 46, W - 92, H - 92);
    ctx.strokeStyle = 'rgba(214,186,132,.25)'; ctx.lineWidth = 1; ctx.strokeRect(62, 62, W - 124, H - 124);
    // símbolo
    const mark = await loadImg(App.brand('coverMark') || App.brand('sidebar'));
    if (mark) { const s = 190; ctx.drawImage(mark, W / 2 - s / 2, 120, s, s * (mark.height / mark.width)); }
    ctx.textAlign = 'center';
    ctx.fillStyle = '#d6ba84'; ctx.font = '600 26px Montserrat'; ctx.letterSpacing = '10px';
    ctx.fillText('FELIZ ANIVERSÁRIO', W / 2 + 5, 400); ctx.letterSpacing = '0px';
    const nm = (p.social_name || p.name).split(' ')[0];
    let size = 120; ctx.font = `${size}px Marcellus`; while (ctx.measureText(nm).width > W - 220 && size > 60) { size -= 6; ctx.font = `${size}px Marcellus`; }
    const tg = ctx.createLinearGradient(W / 2 - 300, 0, W / 2 + 300, 0); tg.addColorStop(0, '#f6efd8'); tg.addColorStop(1, '#d6ba84');
    ctx.fillStyle = tg; ctx.fillText(nm, W / 2, 530);
    ctx.strokeStyle = 'rgba(214,186,132,.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(W / 2 - 140, 590); ctx.lineTo(W / 2 - 30, 590); ctx.moveTo(W / 2 + 30, 590); ctx.lineTo(W / 2 + 140, 590); ctx.stroke();
    ctx.fillStyle = '#d6ba84'; ctx.font = '30px Marcellus'; ctx.fillText('✦', W / 2, 601);
    ctx.fillStyle = '#eef0de'; ctx.font = '400 33px Montserrat';
    const lines = wrap(ctx, message, W - 260).slice(0, 12);
    let y = 680; for (const l of lines) { ctx.fillText(l, W / 2, y); y += l ? 52 : 30; }
    const s = App.state.settings;
    const logo = await loadImg(App.brand('sidebarWide'));
    if (logo) { const lw = 380; const lh = lw * (logo.height / logo.width); ctx.drawImage(logo, W / 2 - lw / 2, H - 120 - lh, lw, lh); }
    else { ctx.fillStyle = '#efe3c2'; ctx.font = '40px Marcellus'; ctx.fillText(s.clinic_name, W / 2, H - 150); }
  }
  App.birthdayCard = async (p, onDone) => {
    const settings = await App.get('/messages/settings').catch(() => ({}));
    const prof = App.state.user.name;
    const first = (p.social_name || p.name).split(' ')[0];
    let msg = 'Que este novo ciclo seja leve, cheio de saúde, afeto e boas descobertas. É uma alegria fazer parte da sua caminhada.\n\nCom carinho,\n' + prof;
    if (settings.msg_birthday) msg = settings.msg_birthday.replace(/^.*\{nome\}.*\n+/, '').replace('{assinatura}', prof).replace(/\{nome\}/g, first).replace(/\{profissional\}/g, prof).replace(/\{clinica\}/g, App.state.settings.clinic_name);
    App.modal({
      title: `Cartão para ${first}`, icon: 'gift', size: 'wide',
      body: `<div class="card-maker"><canvas id="bc-canvas"></canvas><div class="grid" style="gap:12px;align-content:start">
        ${App.areaField('Mensagem do cartão', 'msg', msg, { rows: 9 })}
        <button class="btn" id="bc-redraw">${icon('sparkle')} Atualizar cartão</button>
        <p class="faint" style="font-size:12.5px;margin:0">No celular, “Compartilhar” abre direto o WhatsApp com a imagem. No computador, baixe o cartão e anexe na conversa.</p></div></div>`,
      foot: `<button class="btn" data-close>Fechar</button><button class="btn" id="bc-dl">${icon('download')} Baixar imagem</button><button class="btn primary" id="bc-share">${icon('share')} Compartilhar</button>`,
      async onMount(m) {
        const cv = m.querySelector('#bc-canvas'); const ta = m.querySelector('[name=msg]');
        await drawCard(cv, p, ta.value);
        m.querySelector('#bc-redraw').onclick = () => drawCard(cv, p, ta.value);
        const blob = () => new Promise((r) => cv.toBlob(r, 'image/png'));
        const fname = `aniversario-${first.toLowerCase()}.png`;
        const logIt = () => App.post(`/messages/birthdays/${p.id}`, { channel: 'cartao' }).then(() => onDone && onDone()).catch(() => {});
        m.querySelector('#bc-dl').onclick = async () => { const a = document.createElement('a'); a.href = URL.createObjectURL(await blob()); a.download = fname; a.click(); logIt(); };
        m.querySelector('#bc-share').onclick = async () => {
          const file = new File([await blob()], fname, { type: 'image/png' });
          if (navigator.canShare && navigator.canShare({ files: [file] })) { try { await navigator.share({ files: [file], text: `Feliz aniversário, ${first}! 🎉` }); logIt(); } catch { /* cancelado */ } }
          else { m.querySelector('#bc-dl').click(); App.toast('Imagem baixada. Anexe-a na conversa do WhatsApp.'); }
        };
      },
    });
  };

  /* ---------- Modelos e envio ---------- */
  const VARS = [['{nome}', 'primeiro nome'], ['{data}', 'dd/mm'], ['{hora}', 'hh:mm'], ['{quando}', 'hoje/amanhã/dia'], ['{modalidade}', 'presencial/online'], ['{profissional}', 'nome do profissional'], ['{link}', 'link de confirmação'], ['{clinica}', 'nome da clínica'], ['{assinatura}', 'profissional + clínica']];
  App.route('mensagens-modelos', {
    allowed: () => App.can('mensagens'),
    async render(el) {
      const s = await App.get('/messages/settings');
      const canEdit = App.can('mensagens', 'edit'); const admin = App.isAdmin();
      el.innerHTML = `${App.pageHead('Modelos e envio', 'Personalize os textos e ative o envio automático por e-mail.', canEdit ? `<button class="btn primary" id="mm-save">${icon('check')} Salvar</button>` : '', 'Mensagens')}
        <form id="mm-form" class="grid cols-2" ${canEdit ? '' : 'inert'}>
          <div class="card card-pad grid" style="gap:12px;align-content:start">
            <h3 style="margin:0">${icon('calendar')} Confirmação de consulta</h3>
            ${App.field('Assunto do e-mail', 'msg_confirm_subject', s.msg_confirm_subject)}
            ${App.areaField('Mensagem', 'msg_confirm', s.msg_confirm, { rows: 10 })}
            <div class="mm-prev" data-prev="msg_confirm"></div>
          </div>
          <div class="card card-pad grid" style="gap:12px;align-content:start">
            <h3 style="margin:0">${icon('gift')} Aniversário</h3>
            ${App.field('Assunto do e-mail', 'msg_birthday_subject', s.msg_birthday_subject)}
            ${App.areaField('Mensagem', 'msg_birthday', s.msg_birthday, { rows: 10 })}
            <div class="mm-prev" data-prev="msg_birthday"></div>
          </div>
          <div class="card card-pad span-2"><div class="label" style="margin-bottom:8px">Campos automáticos — clique para inserir no texto</div>
            <div class="chip-row" id="mm-vars">${VARS.map(([v, d]) => `<button type="button" class="chip" data-v="${v}" title="${d}">${v} <small class="faint">${d}</small></button>`).join('')}</div></div>
          ${admin ? `
          <div class="card card-pad grid" style="gap:12px;align-content:start">
            <h3 style="margin:0">${icon('clock')} Envio automático por e-mail</h3>
            <label class="switch-row"><input type="checkbox" name="auto_confirm_email" ${s.auto_confirm_email ? 'checked' : ''}><span><b>Confirmação de consulta automática</b><small class="faint">Enviada sozinha para quem tem e-mail, antes de cada atendimento agendado.</small></span></label>
            ${App.selectField('Antecedência', 'confirm_hours', [12, 24, 36, 48].map((h) => `<option value="${h}" ${h === s.confirm_hours ? 'selected' : ''}>${h} horas antes</option>`).join(''))}
            <label class="switch-row"><input type="checkbox" name="auto_birthday_email" ${s.auto_birthday_email ? 'checked' : ''}><span><b>Parabéns automático</b><small class="faint">Enviado às 8h do dia do aniversário, uma vez por ano.</small></span></label>
            ${App.field('Endereço público do sistema', 'public_url', s.public_url, { ph: s.public_url_auto || 'https://sistema.suaclinica.com.br', hint: 'Usado nos links enviados aos pacientes. Vazio = endereço detectado automaticamente.' })}
          </div>
          <div class="card card-pad grid" style="gap:12px;align-content:start">
            <h3 style="margin:0">${icon('mail')} Servidor de e-mail ${s.email_ready ? '<span class="badge" style="--c:var(--teal)">Configurado</span>' : '<span class="badge">Não configurado</span>'}</h3>
            <p class="faint" style="margin:0;font-size:12.5px">Gmail: servidor <b>smtp.gmail.com</b>, porta <b>465</b>, seu e-mail e uma <b>senha de app</b> (Conta Google › Segurança › Senhas de app).</p>
            <div class="grid-2">${App.field('Servidor (SMTP)', 'smtp_host', s.smtp.host, { ph: 'smtp.gmail.com' })}${App.field('Porta', 'smtp_port', s.smtp.port, { type: 'number' })}
            ${App.field('Usuário', 'smtp_user', s.smtp.user, { ph: 'voce@gmail.com', attrs: 'autocomplete="off"' })}${App.field('Senha', 'smtp_pass', '', { type: 'password', ph: s.smtp.has_pass ? '•••••• (salva)' : '', attrs: 'autocomplete="new-password"' })}
            ${App.field('Remetente', 'smtp_from', s.smtp.from, { ph: 'contato@suaclinica.com.br' })}<label class="check" style="align-self:end;padding-bottom:10px"><input type="checkbox" name="smtp_secure" ${s.smtp.secure ? 'checked' : ''}> Conexão segura (SSL)</label></div>
            <button type="button" class="btn" id="mm-test">${icon('send')} Enviar e-mail de teste para mim</button>
          </div>` : ''}
        </form>`;
      const f = App.$('#mm-form'); let focused = f.querySelector('[name=msg_confirm]');
      f.addEventListener('focusin', (e) => { if (e.target.matches('textarea, input[name$=subject]')) focused = e.target; });
      const sample = { '{nome}': 'Ana', '{data}': '12/03', '{hora}': '14:00', '{quando}': 'amanhã', '{modalidade}': 'presencial', '{profissional}': App.state.user.name, '{link}': `${location.origin}/c/exemplo`, '{clinica}': App.state.settings.clinic_name, '{assinatura}': [App.state.user.name, App.state.settings.clinic_name !== App.state.user.name ? App.state.settings.clinic_name : App.state.settings.tagline].filter(Boolean).join('\n'), '{nome_completo}': 'Ana Beatriz Moreira', '{dia_semana}': 'quinta-feira' };
      const preview = () => App.$$('[data-prev]').forEach((p) => { const t = f.querySelector(`[name=${p.dataset.prev}]`).value.replace(/\{\w+\}/g, (m) => sample[m] ?? m); p.innerHTML = `<div class="wa-bubble">${esc(t).replace(/\n/g, '<br>')}<small>${App.fmtTime(App.isoLocal(new Date()))} ✓✓</small></div>`; });
      f.addEventListener('input', preview); preview();
      App.$('#mm-vars').onclick = (e) => {
        const b = e.target.closest('[data-v]'); if (!b || !focused) return;
        const v = b.dataset.v; const st = focused.selectionStart ?? focused.value.length;
        focused.value = focused.value.slice(0, st) + v + focused.value.slice(focused.selectionEnd ?? st); focused.focus(); focused.selectionStart = focused.selectionEnd = st + v.length; preview();
      };
      const collect = () => {
        const d = App.formData(f);
        const out = { msg_confirm: d.msg_confirm, msg_birthday: d.msg_birthday, msg_confirm_subject: d.msg_confirm_subject, msg_birthday_subject: d.msg_birthday_subject };
        if (admin) Object.assign(out, { auto_confirm_email: d.auto_confirm_email, auto_birthday_email: d.auto_birthday_email, confirm_hours: d.confirm_hours, public_url: d.public_url,
          smtp: { host: d.smtp_host, port: d.smtp_port, user: d.smtp_user, pass: d.smtp_pass, from: d.smtp_from, secure: d.smtp_secure } });
        return out;
      };
      const sv = App.$('#mm-save');
      if (sv) sv.onclick = async () => { try { await App.busy(sv, () => App.put('/messages/settings', collect())); App.toast('Configurações salvas.'); App.dispatch(); } catch (ex) { App.handle(ex); } };
      const tb = App.$('#mm-test');
      if (tb) tb.onclick = async () => {
        try { await App.busy(tb, async () => { await App.put('/messages/settings', collect()); return App.post('/messages/test-email', {}); }); App.toast(`E-mail de teste enviado para ${App.state.user.email}.`); } catch (ex) { App.handle(ex); }
      };
    },
  });

  /* ---------- Logs de notificações ---------- */
  App.route('logs-notificacoes', {
    allowed: () => App.can('mensagens'),
    async render(el) {
      const K = { confirmacao: 'Confirmação', aniversario: 'Aniversário', resposta: 'Resposta do paciente' };
      el.innerHTML = `${App.pageHead('Logs de notificações', 'Todas as mensagens enviadas aos pacientes e as respostas recebidas.', '', 'Minha clínica')}
        <div class="toolbar"><div class="seg" id="lg-k"><button class="on" data-k="">Todas</button><button data-k="confirmacao">Confirmações</button><button data-k="resposta">Respostas</button><button data-k="aniversario">Aniversários</button></div></div>
        <div class="card table-wrap" id="lg-list"></div>`;
      const load = async (k = '') => {
        const rows = await App.get(`/messages/log${k ? `?kind=${k}` : ''}`);
        App.$('#lg-list').innerHTML = rows.length ? `<table class="table"><thead><tr><th>Data</th><th>Tipo</th><th>Paciente</th><th>Canal</th><th>Situação</th><th class="hide-sm">Por</th></tr></thead><tbody>
          ${rows.map((r) => `<tr><td>${App.fmtDateTime(r.created_at)}</td><td>${esc(K[r.kind] || r.kind)}${r.appt_start ? `<div class="faint" style="font-size:12px">Sessão ${App.fmtDateTime(r.appt_start)}</div>` : ''}</td>
            <td>${esc(r.patient_social_name || r.patient_name || '—')}</td><td>${r.channel === 'whatsapp' ? `${icon('whatsapp', 'sm')} WhatsApp` : r.channel === 'email' ? `${icon('mail', 'sm')} E-mail` : r.channel === 'cartao' ? `${icon('gift', 'sm')} Cartão` : `${icon('arrowR', 'sm')} Link`}</td>
            <td>${r.kind === 'resposta' ? App.badge(RESP, r.status) : `<span class="badge" style="--c:${/falhou/.test(r.status) ? 'var(--rose)' : 'var(--teal)'}">${esc(r.status)}</span>`}${r.detail ? `<div class="faint" style="font-size:12px">${esc(r.detail)}</div>` : ''}</td>
            <td class="hide-sm">${esc(r.user_name || (r.kind === 'resposta' ? 'Paciente' : 'Automático'))}</td></tr>`).join('')}</tbody></table>` : App.empty('mail', 'Nenhuma mensagem registrada ainda.');
      };
      App.$('#lg-k').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; App.$$('#lg-k button').forEach((x) => x.classList.toggle('on', x === b)); load(b.dataset.k); };
      await load();
    },
  });

  /* ---------- Central de avisos (sino) ---------- */
  let lastUnread = null;
  App.pollNotifications = async () => {
    if (!App.state.user || !App.$('#bell-btn')) return;
    try {
      const d = await App.get('/notifications');
      const dot = App.$('#bell-count'); dot.hidden = !d.unread; dot.textContent = d.unread > 9 ? '9+' : d.unread;
      if (lastUnread !== null && d.unread > lastUnread && d.items[0]) { App.toast(d.items[0].title); App.refreshBadges && App.refreshBadges(); if (/^#\/(confirmacoes|sessoes-dia|agenda|painel)/.test(location.hash)) App.dispatch(); }
      lastUnread = d.unread; App.state.notifs = d.items;
    } catch { /* ignora */ }
  };
  App.openNotifications = async (host) => {
    App.$$('.dd-menu').forEach((m) => m.remove());
    const d = await App.get('/notifications');
    const m = document.createElement('div'); m.className = 'dd-menu notif-menu';
    m.innerHTML = `<div class="nm-head"><b>Avisos</b>${d.unread ? '<button class="btn sm ghost" id="nm-all">Marcar todos como lidos</button>' : ''}</div>
      <div class="nm-list">${d.items.length ? d.items.map((n) => `<a class="nm-item ${n.read_at ? '' : 'unread'}" href="${esc(n.link || '#/painel')}" data-n="${n.id}">
        <span class="nm-ico ${n.kind}">${icon(n.kind === 'confirmacao' ? 'check' : 'alert', 'sm')}</span><span class="grow"><b>${esc(n.title)}</b><small>${esc(n.body || '')}</small><small class="faint">${App.relDay(n.created_at)}</small></span></a>`).join('')
        : `<div class="empty" style="padding:26px">${icon('bell')}<div>Nenhum aviso por enquanto.</div></div>`}</div>`;
    host.appendChild(m);
    m.onclick = async (e) => {
      e.stopPropagation();
      if (e.target.closest('#nm-all')) { await App.post('/notifications/read'); m.remove(); lastUnread = 0; App.pollNotifications(); return; }
      const it = e.target.closest('[data-n]'); if (it) { App.post('/notifications/read', { id: Number(it.dataset.n) }).then(App.pollNotifications); m.remove(); }
    };
    setTimeout(() => document.addEventListener('click', function off() { m.remove(); document.removeEventListener('click', off); }), 0);
  };
  setInterval(() => App.pollNotifications(), 30e3);
})();

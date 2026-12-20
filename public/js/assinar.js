/* Página pública: o paciente baixa o documento em PDF, preenche, assina e devolve pelo mesmo link */
'use strict';
(function () {
  const { esc, icon } = App;
  const token = location.pathname.split('/').pop();
  const api = (s = '') => `/api/public/doc/${encodeURIComponent(token)}${s}`;
  let d;
  const fmt = (s) => (s ? App.fmtDate(String(s).slice(0, 10)) : '');

  function shell(body) {
    const logo = App.brand('cover', d);
    App.applyFont(d.font_theme || 'marca'); App.updateFavicon(d);
    document.title = `${d.clinic_name || 'Documento'} — ${d.title || 'Documento para assinatura'}`;
    App.$('#pub-root').innerHTML = `<header class="pub-hero cf-hero"><div class="orb o1"></div><div class="orb o2"></div>
        <div class="pub-hero-in">${logo ? `<img class="pub-logo" src="${esc(logo)}" alt="${esc(d.clinic_name)}">` : `<div class="brand-name">${esc(d.clinic_name || '')}</div>`}</div></header>
      <main class="pub-main cf-main">${body}<footer class="pub-foot">${esc(d.clinic_name || '')}${d.tagline ? ` · ${esc(d.tagline)}` : ''}</footer></main>`;
  }

  const done = (ico, title, text, color) => `<section class="pub-card pub-done"><div class="pub-done-ico" ${color ? `style="--c:${color};color:${color}"` : ''}>${icon(ico, 'lg')}</div><h2>${title}</h2><p>${text}</p>${d.phone ? `<p class="faint">Dúvidas: <b>${esc(d.phone)}</b></p>` : ''}</section>`;

  function render(received) {
    if (d.error) return shell(done('alert', 'Link indisponível', esc(d.error), 'var(--rose)'));
    if (d.reason === 'concluido') return shell(done('check', 'Documento recebido e registrado', `O documento <b>${esc(d.title)}</b> já foi conferido e guardado. Obrigada!`));
    if (d.reason === 'cancelado') return shell(done('alert', 'Este envio foi cancelado', 'Se você ainda precisa assinar este documento, peça um novo link.', 'var(--rose)'));
    if (d.reason === 'expirado') return shell(done('clock', 'Este link expirou', 'Por segurança, o link tem prazo de validade. Peça um novo link para concluir.'));
    if (received) {
      return shell(`<section class="pub-card pub-done"><div class="pub-done-ico">${icon('check', 'lg')}</div><h2>Documento enviado!</h2>
        <p>Recebemos o seu arquivo. Ele fica guardado com segurança e a sua psicóloga vai conferir.</p>
        <div class="as-checks">
          <span class="${received.signed_digital ? 'ok' : ''}">${icon(received.signed_digital ? 'check' : 'pen', 'sm')} ${received.signed_digital ? 'Assinatura digital identificada' : 'Sem assinatura digital — tudo bem se você assinou à mão e digitalizou'}</span>
          ${received.accepted === false ? `<span class="warn">${icon('alert', 'sm')} A caixa “Li, compreendi e concordo” não foi marcada. Se esqueceu, marque e envie de novo.</span>` : received.accepted ? `<span class="ok">${icon('check', 'sm')} Concordância com os termos marcada</span>` : ''}
        </div>
        <button class="btn ghost" id="as-again">${icon('upload', 'sm')} Enviar uma nova versão</button></section>`);
    }
    shell(`<section class="pub-card as-card">
        <p class="hc-greet">Olá, ${esc(d.patient || '')}</p>
        <h2>${esc(d.title)}</h2>
        <p class="as-lead">${d.professional ? `${esc(d.professional)} enviou este documento para você ler, preencher e assinar.` : 'Este documento foi enviado para você ler, preencher e assinar.'}
          ${d.expires_at ? `<span class="faint">Link válido até ${fmt(d.expires_at)}.</span>` : ''}</p>
        ${d.returned_at ? `<div class="as-info">${icon('check', 'sm')}<span>Recebemos um arquivo seu em ${fmt(d.returned_at)}. Se precisar corrigir algo, envie uma nova versão no passo 4.</span></div>` : ''}
        <ol class="as-steps">
          <li><b>Baixe o documento</b>
            <p>Ele já vem com alguns dados preenchidos.</p>
            <a class="btn primary" href="${api('/file')}" id="as-dl">${icon('download')} Baixar o PDF</a></li>
          <li><b>Leia e preencha</b>
            <p>Abra o arquivo no <b>Adobe Acrobat Reader</b> (gratuito, no celular ou no computador) e preencha os campos em destaque, as rubricas de cada página e a Ficha de Segurança. Marque “Li, compreendi e concordo” e <b>salve</b> o arquivo.</p></li>
          <li><b>Assine</b>
            <div class="as-opts">
              <div class="as-opt rec"><span class="as-tag">Recomendado · gratuito</span><b>Assinatura gov.br</b>
                <p>Entre em <a href="https://assinador.iti.br" target="_blank" rel="noopener">assinador.iti.br</a> com sua conta gov.br, envie o PDF preenchido, posicione a assinatura e baixe o arquivo assinado. Tem validade jurídica (Lei 14.063/2020).</p></div>
              <div class="as-opt"><b>Assinatura à mão</b>
                <p>Imprima, assine e digitalize em PDF (por exemplo, com o app de scanner do celular).</p></div>
            </div></li>
          <li><b>Envie de volta por aqui</b>
            <label class="as-drop" id="as-drop"><input type="file" accept="application/pdf,.pdf" id="as-file" hidden>
              ${icon('upload')}<span id="as-fname">Toque para escolher o PDF assinado</span></label>
            <button class="btn primary lg" id="as-send" disabled>${icon('send')} Enviar documento</button></li>
        </ol>
        <p class="as-privacy">${icon('lock', 'sm')} O arquivo é enviado com segurança e guardado com criptografia. Só a sua psicóloga tem acesso.</p>
      </section>`);
    bind();
  }

  function bind() {
    const inp = App.$('#as-file'); const send = App.$('#as-send');
    if (!inp) { const ag = App.$('#as-again'); if (ag) ag.onclick = () => render(); return; }
    inp.onchange = () => {
      const f = inp.files[0];
      App.$('#as-fname').textContent = f ? `${f.name} · ${(f.size / 1048576).toFixed(1).replace('.', ',')} MB` : 'Toque para escolher o PDF assinado';
      App.$('#as-drop').classList.toggle('on', !!f); send.disabled = !f;
    };
    send.onclick = async () => {
      const f = inp.files[0]; if (!f) return;
      if (f.size > 25 * 1048576) return App.toast('O arquivo passa de 25 MB. Tente salvar o PDF em tamanho menor.', 'err');
      if (!/\.pdf$/i.test(f.name) && f.type !== 'application/pdf') return App.toast('Escolha o arquivo em PDF.', 'err');
      try {
        const out = await App.busy(send, async () => {
          const r = await fetch(api('/return'), { method: 'POST', headers: { 'Content-Type': 'application/pdf', 'X-Pdf-Upload': '1' }, body: f });
          const j = await r.json().catch(() => ({}));
          if (!r.ok) throw new Error(j.error || 'Não foi possível enviar. Tente novamente.');
          return j;
        });
        d.returned_at = new Date().toISOString();
        render(out);
      } catch (e) { App.toast(e.message, 'err'); }
    };
  }

  (async () => {
    try { const r = await fetch(api()); d = await r.json(); render(); }
    catch { App.$('#pub-root').innerHTML = '<p style="padding:40px;text-align:center">Página indisponível no momento.</p>'; }
  })();
})();

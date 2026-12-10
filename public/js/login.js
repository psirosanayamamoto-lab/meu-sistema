/* Tela de capa + login + configuração inicial */
'use strict';
(function () {
  const { esc, icon } = App;

  function network() {
    // Rede de "conexões" sutil e animada — remete a vínculos e desenvolvimento
    const pts = [[8, 18], [22, 9], [35, 24], [18, 38], [48, 14], [62, 30], [44, 46], [76, 16], [88, 34], [70, 52], [56, 66], [84, 70], [30, 62], [14, 78], [40, 86], [66, 88], [92, 90]];
    const lines = [];
    pts.forEach((a, i) => pts.forEach((b, j) => { if (j > i && Math.hypot(a[0] - b[0], a[1] - b[1]) < 22) lines.push([a, b]); }));
    return `<svg class="cover-network" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      ${lines.map(([a, b]) => `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" vector-effect="non-scaling-stroke"/>`).join('')}
      ${pts.map((p, i) => `<circle cx="${p[0]}" cy="${p[1]}" r=".45" style="animation-delay:${(i * 0.37).toFixed(2)}s"/>`).join('')}
    </svg>`;
  }

  App.renderLogin = async function renderLogin() {
    let pub = { clinic_name: 'Rosana Yamamoto', tagline: 'Psicologia & Consultoria', brand: {}, cover_quote: '', needs_setup: false };
    try { pub = await App.api('/public', { allow401: true }); } catch { /* usa padrão */ }
    App.applyAccent(pub.accent);
    App.state.settings = App.state.settings || { font_theme: pub.font_theme };
    App.applyFont(localStorage.getItem('font_theme') || pub.font_theme || 'editorial');
    App.updateFavicon(pub);
    document.title = `${pub.clinic_name} — Acesso`;
    const coverLogo = App.brand('cover', pub);
    const mobileLogo = App.logoSrc('mobile', pub);
    const setup = pub.needs_setup;

    App.$('#root').innerHTML = `
    <div class="auth">
      <section class="cover">
        <div class="orb o1"></div><div class="orb o2"></div><div class="orb o3"></div>
        <div class="cover-grid"></div>${network()}
        <div class="brand">
          ${coverLogo ? '' : `<img class="brand-logo" src="${esc(App.logoSrc('sidebar', pub))}" alt="">`}
          ${coverLogo ? '' : `<div><div class="brand-name">${esc(pub.clinic_name)}</div><div class="brand-tag brand-caps">${esc(pub.tagline)}</div></div>`}
        </div>
        <div class="cover-hero">
          ${coverLogo ? `<img class="cover-logo-main" src="${esc(coverLogo)}" alt="${esc(pub.clinic_name)}">` : ''}
          <span class="eyebrow" style="margin-top:${coverLogo ? '30px' : '0'}">${icon('sparkle', 'sm')} Ambiente clínico digital</span>
          <h1>Escuta, cuidado e <em>desenvolvimento humano</em> em um só lugar.</h1>
          <p>${esc(pub.cover_quote)}</p>
          <div class="cover-features">
            <span>${icon('calendar', 'sm')} Agenda inteligente</span>
            <span>${icon('users', 'sm')} Prontuário integrado</span>
            <span>${icon('lock', 'sm')} Relatórios criptografados</span>
            <span>${icon('shield', 'sm')} Acessos sob sua autorização</span>
          </div>
        </div>
        <div class="cover-foot"><span>© ${new Date().getFullYear()} ${esc(pub.clinic_name)}</span><span>Em conformidade com a LGPD e o Código de Ética Profissional do Psicólogo</span></div>
      </section>

      <section class="auth-panel">
        <button class="btn ghost icon-only auth-theme" id="theme-btn" title="Alternar tema">${icon('moon')}</button>
        <div class="auth-card">
          ${pub.brand && pub.brand.horizontal_claro ? `<div class="brand mobile-brand">
            <img class="mobile-wordmark only-light" src="${esc(pub.brand.horizontal_claro)}" alt="${esc(pub.clinic_name)}">
            <img class="mobile-wordmark only-dark" src="${esc(pub.brand.horizontal || pub.brand.horizontal_claro)}" alt="${esc(pub.clinic_name)}"></div>` : `
          <div class="brand mobile-brand"><img class="brand-logo" src="${esc(mobileLogo)}" alt="">
            <div><div class="brand-name">${esc(pub.clinic_name)}</div><div class="brand-tag brand-caps">${esc(pub.tagline)}</div></div></div>`}
          ${setup ? `
          <h2>Configuração inicial</h2>
          <p class="sub">Crie a conta de administração. Ela terá acesso total e poderá liberar o acesso de colaboradores e parceiros.</p>
          <form id="auth-form" autocomplete="on">
            ${App.field('Nome da clínica / consultório', 'clinic_name', pub.clinic_name)}
            ${App.field('Seu nome completo', 'name', '', { attrs: 'required autocomplete="name"' })}
            ${App.field('E-mail de acesso', 'email', '', { type: 'email', attrs: 'required autocomplete="username"' })}
            <div class="grid-2">
              ${App.field('Senha', 'password', '', { type: 'password', attrs: 'required autocomplete="new-password" minlength="8"' })}
              ${App.field('Confirmar senha', 'confirm', '', { type: 'password', attrs: 'required autocomplete="new-password"' })}
            </div>
            <div class="form-error" id="err"></div>
            <button class="btn primary lg block" type="submit">Criar acesso e entrar ${icon('arrowR')}</button>
          </form>` : `
          <h2>Bem-vinda de volta</h2>
          <p class="sub">Acesse com seu e-mail e senha pessoais.</p>
          <form id="auth-form" autocomplete="on">
            <div class="field"><label>E-mail</label>
              <div class="input-icon">${icon('mail')}<input class="input" type="email" name="email" required autocomplete="username" placeholder="voce@exemplo.com"></div></div>
            <div class="field"><label>Senha</label>
              <div class="input-icon">${icon('key')}<input class="input" type="password" name="password" required autocomplete="current-password" placeholder="••••••••">
              <button type="button" class="btn ghost icon-only toggle-pw" title="Mostrar senha">${icon('eye')}</button></div></div>
            <div class="auth-row">
              <label class="check"><input type="checkbox" name="remember"> Manter conectado por 7 dias</label>
            </div>
            <div class="form-error" id="err"></div>
            <button class="btn primary lg block" type="submit">Entrar ${icon('arrowR')}</button>
          </form>
          <div class="auth-secure">${icon('shield')}<span>Esqueceu a senha? Solicite a redefinição à administração. Cada acesso é pessoal, registrado e limitado às funções liberadas para o seu perfil.</span></div>`}
        </div>
      </section>
    </div>`;

    const themeBtn = App.$('#theme-btn');
    const syncThemeIcon = () => { themeBtn.innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'); };
    syncThemeIcon();
    themeBtn.onclick = () => { App.toggleTheme(); syncThemeIcon(); };

    const tp = App.$('.toggle-pw');
    if (tp) tp.onclick = () => {
      const inp = tp.previousElementSibling; const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password'; tp.innerHTML = icon(show ? 'eyeOff' : 'eye');
    };

    const form = App.$('#auth-form');
    form.onsubmit = async (e) => {
      e.preventDefault();
      const err = App.$('#err'); err.textContent = '';
      const d = App.formData(form);
      const btn = form.querySelector('button[type=submit]');
      try {
        await App.busy(btn, async () => {
          if (setup) {
            if (d.password !== d.confirm) throw new Error('As senhas não conferem.');
            await App.post('/setup', d);
          }
          await App.post('/login', { email: d.email, password: d.password, remember: d.remember });
        });
        await App.boot();
      } catch (ex) {
        err.textContent = ex.message;
        form.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-6px)' }, { transform: 'translateX(6px)' }, { transform: 'translateX(0)' }], { duration: 280 });
      }
    };
  };
})();

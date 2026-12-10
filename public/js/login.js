/* Página inicial: capa interativa + login + configuração inicial */
'use strict';
(function () {
  const { esc, icon } = App;
  const reduce = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  let stopScene = null;

  /* Constelação interativa: pontos que flutuam e se conectam — e se aproximam do cursor.
     Metáfora de vínculos, conexões e desenvolvimento humano. */
  function constellation(canvas, host) {
    const ctx = canvas.getContext('2d');
    let w = 0; let h = 0; let pts = []; let raf = 0;
    const mouse = { x: -9999, y: -9999, on: false };
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      w = host.clientWidth; h = host.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr; canvas.style.width = `${w}px`; canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = Math.round(Math.min(110, (w * h) / 15000));
      pts = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, vx: (Math.random() - 0.5) * 0.22, vy: (Math.random() - 0.5) * 0.22, r: Math.random() * 1.4 + 0.6, p: Math.random() * Math.PI * 2 }));
    };
    const LINK = 130; const REACH = 190;
    const frame = (t) => {
      ctx.clearRect(0, 0, w, h);
      for (const p of pts) {
        if (mouse.on) {
          const dx = mouse.x - p.x; const dy = mouse.y - p.y; const d = Math.hypot(dx, dy);
          if (d < REACH && d > 1) { p.vx += dx / d * 0.012; p.vy += dy / d * 0.012; }
        }
        p.vx *= 0.985; p.vy *= 0.985;
        if (Math.abs(p.vx) < 0.05) p.vx += (Math.random() - 0.5) * 0.02;
        if (Math.abs(p.vy) < 0.05) p.vy += (Math.random() - 0.5) * 0.02;
        p.x += p.vx; p.y += p.vy;
        if (p.x < -20) p.x = w + 20; if (p.x > w + 20) p.x = -20; if (p.y < -20) p.y = h + 20; if (p.y > h + 20) p.y = -20;
      }
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i];
        for (let j = i + 1; j < pts.length; j++) {
          const b = pts[j]; const d = Math.hypot(a.x - b.x, a.y - b.y);
          if (d < LINK) { ctx.strokeStyle = `rgba(239,227,194,${(1 - d / LINK) * 0.16})`; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
        }
        if (mouse.on) {
          const d = Math.hypot(a.x - mouse.x, a.y - mouse.y);
          if (d < REACH) { ctx.strokeStyle = `rgba(214,186,132,${(1 - d / REACH) * 0.55})`; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(mouse.x, mouse.y); ctx.stroke(); }
        }
        const tw = 0.55 + Math.sin(t / 900 + a.p) * 0.35;
        ctx.fillStyle = `rgba(239,227,194,${tw})`; ctx.beginPath(); ctx.arc(a.x, a.y, a.r, 0, Math.PI * 2); ctx.fill();
      }
      if (mouse.on) { const g = ctx.createRadialGradient(mouse.x, mouse.y, 0, mouse.x, mouse.y, 120); g.addColorStop(0, 'rgba(214,186,132,.16)'); g.addColorStop(1, 'rgba(214,186,132,0)'); ctx.fillStyle = g; ctx.fillRect(mouse.x - 120, mouse.y - 120, 240, 240); }
      if (!reduce()) raf = requestAnimationFrame(frame);
    };
    const move = (e) => { const r = host.getBoundingClientRect(); mouse.x = e.clientX - r.left; mouse.y = e.clientY - r.top; mouse.on = true; };
    const leave = () => { mouse.on = false; };
    resize();
    window.addEventListener('resize', resize); host.addEventListener('pointermove', move); host.addEventListener('pointerleave', leave);
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }

  App.renderLogin = async function renderLogin() {
    if (stopScene) { stopScene(); stopScene = null; }
    let pub = { clinic_name: 'Rosana Yamamoto', tagline: 'Psicologia & Consultoria', brand: {}, cover_quote: '', needs_setup: false };
    try { pub = await App.api('/public', { allow401: true }); } catch { /* usa padrão */ }
    App.applyAccent(pub.accent);
    App.state.settings = App.state.settings || { font_theme: pub.font_theme };
    App.applyFont(localStorage.getItem('font_theme') || pub.font_theme || 'marca');
    App.updateFavicon(pub);
    document.title = `${pub.clinic_name} — Acesso`;
    const b = pub.brand || {};
    const coverLogo = b.vertical || b.horizontal || b.selo || b.simbolo;
    const mark = b.simbolo || b.selo || b.simbolo_claro;
    const setup = pub.needs_setup;
    const hour = new Date().getHours();
    const greet = hour < 12 ? 'Bom dia' : hour < 18 ? 'Boa tarde' : 'Boa noite';

    App.$('#root').innerHTML = `
    <div class="home" id="home">
      <canvas class="home-canvas" id="home-canvas" aria-hidden="true"></canvas>
      <div class="home-orb h1" data-depth="18"></div><div class="home-orb h2" data-depth="-26"></div><div class="home-orb h3" data-depth="12"></div>
      ${mark ? `<img class="home-watermark" data-depth="-10" src="${esc(mark)}" alt="" aria-hidden="true">` : ''}

      <header class="home-top">
        <span class="home-caps">${esc(pub.tagline)}</span>
        <nav>
          <a class="home-link" href="/agendar">${icon('calendar', 'sm')} <span>Agendar atendimento</span></a>
          <button class="home-icon" id="theme-btn" title="Alternar tema claro/escuro"></button>
        </nav>
      </header>

      <main class="home-main">
        <section class="home-hero">
          ${coverLogo ? `<img class="home-logo rise" style="--d:.05s" src="${esc(coverLogo)}" alt="${esc(pub.clinic_name)}">`
            : `<div class="rise" style="--d:.05s"><div class="brand-name">${esc(pub.clinic_name)}</div><div class="brand-caps">${esc(pub.tagline)}</div></div>`}
          <div class="home-rule rise" style="--d:.2s"><span></span>${icon('sparkle', 'sm')}<span></span></div>
          <h1 class="rise" style="--d:.3s">Um espaço para <span class="home-word" id="home-word">acolher</span></h1>
          <p class="home-lead rise" style="--d:.45s">${esc(pub.cover_quote || 'Escuta, cuidado e desenvolvimento humano em um só lugar.')}</p>
          <ul class="home-feats rise" style="--d:.6s">
            <li>${icon('calendar')}<span><b>Agenda</b>sessões e confirmações</span></li>
            <li>${icon('lock')}<span><b>Sigilo</b>prontuário criptografado</span></li>
            <li>${icon('shield')}<span><b>Acessos</b>sob sua autorização</span></li>
          </ul>
        </section>

        <section class="home-card rise" style="--d:.2s" id="home-card">
          <div class="hc-glow" aria-hidden="true"></div>
          ${mark ? `<img class="hc-mark" src="${esc(mark)}" alt="">` : ''}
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
          <p class="hc-greet">${greet}</p>
          <h2>Acesse sua área</h2>
          <p class="sub">Entre com seu e-mail e senha pessoais.</p>
          <form id="auth-form" autocomplete="on">
            <label class="fl"><input type="email" name="email" required autocomplete="username" placeholder=" "><span>E-mail</span>${icon('mail')}</label>
            <label class="fl"><input type="password" name="password" required autocomplete="current-password" placeholder=" "><span>Senha</span>${icon('key')}
              <button type="button" class="toggle-pw" title="Mostrar senha">${icon('eye')}</button></label>
            <label class="check"><input type="checkbox" name="remember"> Manter conectado por 7 dias</label>
            <div class="form-error" id="err"></div>
            <button class="btn primary lg block hc-btn" type="submit"><span>Entrar</span>${icon('arrowR')}</button>
          </form>
          <p class="hc-note">${icon('shield', 'sm')} Esqueceu a senha? Solicite à administração. Cada acesso é pessoal e registrado.</p>`}
        </section>
      </main>

      <footer class="home-foot"><span>© ${new Date().getFullYear()} ${esc(pub.clinic_name)}</span><span>LGPD · Código de Ética Profissional do Psicólogo</span></footer>
    </div>`;

    const home = App.$('#home');
    stopScene = constellation(App.$('#home-canvas'), home);

    /* parallax suave das camadas com o movimento do mouse */
    if (!reduce()) {
      const layers = App.$$('[data-depth]', home);
      home.addEventListener('pointermove', (e) => {
        const x = e.clientX / innerWidth - 0.5; const y = e.clientY / innerHeight - 0.5;
        layers.forEach((l) => { const d = Number(l.dataset.depth); l.style.translate = `${x * d}px ${y * d}px`; });
      });
    }
    /* brilho que acompanha o cursor no cartão de acesso */
    const card = App.$('#home-card');
    card.addEventListener('pointermove', (e) => { const r = card.getBoundingClientRect(); card.style.setProperty('--mx', `${e.clientX - r.left}px`); card.style.setProperty('--my', `${e.clientY - r.top}px`); });

    /* palavra que se alterna no título */
    const words = ['acolher', 'escutar', 'compreender', 'cuidar', 'transformar'];
    const wEl = App.$('#home-word'); let wi = 0;
    if (wEl && !reduce()) {
      const timer = setInterval(() => {
        if (!wEl.isConnected) { clearInterval(timer); return; }
        wEl.classList.add('out');
        setTimeout(() => { wi = (wi + 1) % words.length; wEl.textContent = words[wi]; wEl.classList.remove('out'); }, 420);
      }, 2800);
    }

    const themeBtn = App.$('#theme-btn');
    const syncThemeIcon = () => { themeBtn.innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'); };
    syncThemeIcon();
    themeBtn.onclick = () => { App.toggleTheme(); syncThemeIcon(); };

    const tp = App.$('.toggle-pw');
    if (tp) tp.onclick = (e) => {
      e.preventDefault();
      const inp = tp.parentElement.querySelector('input'); const show = inp.type === 'password';
      inp.type = show ? 'text' : 'password'; tp.innerHTML = icon(show ? 'eyeOff' : 'eye'); inp.focus();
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
        if (stopScene) { stopScene(); stopScene = null; }
        home.classList.add('leaving');
        await new Promise((r) => setTimeout(r, reduce() ? 0 : 380));
        await App.boot();
      } catch (ex) {
        err.textContent = ex.message;
        card.animate([{ transform: 'translateX(0)' }, { transform: 'translateX(-7px)' }, { transform: 'translateX(7px)' }, { transform: 'translateX(0)' }], { duration: 300 });
      }
    };
  };
})();

/* Estrutura principal: menu lateral, barra superior, paleta de comandos */
'use strict';
(function () {
  const { esc, icon } = App;

  App.NAV = [
    { group: 'Principal', items: [
      { id: 'painel', label: 'Painel', icon: 'home', perm: 'dashboard', key: 'G P' },
      { id: 'agenda', label: 'Agenda', icon: 'calendar', perm: 'agenda', key: 'G A' },
    ] },
    { group: 'Clínico', items: [
      { id: 'pacientes', label: 'Pacientes', icon: 'users', perm: 'pacientes', key: 'G C' },
      { id: 'relatorios', label: 'Relatórios', icon: 'file', perm: 'relatorios', lock: true, key: 'G R' },
    ] },
    { group: 'Gestão', items: [
      { id: 'financeiro', label: 'Financeiro', icon: 'wallet', perm: 'financeiro', key: 'G F' },
    ] },
    { group: 'Administração', admin: true, items: [
      { id: 'equipe', label: 'Equipe e acessos', icon: 'shield', admin: true },
      { id: 'auditoria', label: 'Auditoria', icon: 'activity', admin: true },
      { id: 'configuracoes', label: 'Identidade e ajustes', icon: 'settings', admin: true },
    ] },
  ];
  const visible = (it) => (it.admin ? App.isAdmin() : App.can(it.perm));

  App.ACTIONS = [
    { label: 'Novo agendamento', icon: 'calendar', perm: ['agenda', 'edit'], run: () => App.openAppointment() },
    { label: 'Novo paciente', icon: 'user', perm: ['pacientes', 'edit'], run: () => App.openPatientForm() },
    { label: 'Nova evolução / relatório', icon: 'file', perm: ['relatorios', 'edit'], run: () => App.openReportEditor() },
    { label: 'Novo lançamento financeiro', icon: 'wallet', perm: ['financeiro', 'edit'], run: () => App.openTransaction() },
    { label: 'Liberar acesso a colaborador', icon: 'shield', admin: true, run: () => App.openUserForm() },
  ];
  const actionAllowed = (a) => (a.admin ? App.isAdmin() : App.can(a.perm[0], a.perm[1]));

  App.renderShell = function renderShell() {
    const u = App.state.user; const s = App.state.settings;
    App.$('#root').innerHTML = `
    <div class="shell" id="shell">
      <aside class="sidebar">
        <a class="sb-brand ${App.brand('sidebarWide') ? 'wide' : ''}" href="#/painel" title="${esc(s.clinic_name)}">
          ${App.brand('sidebarWide') ? `<img class="sb-wordmark" src="${esc(App.brand('sidebarWide'))}" alt="${esc(s.clinic_name)}">` : `
          <span class="mark"><img src="${esc(App.logoSrc('sidebar'))}" alt=""></span>
          <div><div class="n">${esc(s.clinic_name)}</div><div class="t">${esc(s.tagline)}</div></div>`}
        </a>
        <nav class="sb-nav">
          ${App.NAV.map((g) => {
            const items = g.items.filter(visible);
            if (!items.length) return '';
            return `<div class="sb-group">${esc(g.group)}</div>` + items.map((it) =>
              `<a class="sb-link" href="#/${it.id}" data-nav="${it.id}">${icon(it.icon)}<span>${esc(it.label)}</span>${it.lock ? `<span class="lock" title="Área sigilosa">${icon('lock', 'sm')}</span>` : ''}</a>`).join('');
          }).join('')}
        </nav>
        <div class="sb-user">
          <div class="avatar" style="--c:${esc(u.color)}">${esc(App.initials(u.name))}</div>
          <div class="who"><b>${esc(u.name)}</b><span>${u.role === 'admin' ? 'Administração' : esc(u.title || 'Colaborador(a)')}</span></div>
          <button class="btn ghost icon-only" id="logout-btn" title="Sair">${icon('logout')}</button>
        </div>
      </aside>
      <div class="main">
        <header class="topbar">
          <button class="btn ghost icon-only menu-btn" id="menu-btn" title="Menu">${icon('menu')}</button>
          <button class="search-trigger" id="search-btn">${icon('search')}<span>Buscar paciente ou função…</span><kbd>Ctrl</kbd><kbd>K</kbd></button>
          <div class="spacer"></div>
          ${App.ACTIONS.some(actionAllowed) ? `<div class="dropdown" id="new-dd">
            <button class="btn primary" id="new-btn">${icon('plus')}<span class="hide-sm">Novo</span></button>
          </div>` : ''}
          <button class="btn ghost icon-only" id="theme-btn" title="Alternar tema claro/escuro">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button>
          <div class="dropdown" id="user-dd">
            <button class="btn ghost" id="user-btn" style="padding:5px 8px 5px 5px"><span class="avatar sm" style="--c:${esc(u.color)}">${esc(App.initials(u.name))}</span><span class="hide-sm">${esc(u.name.split(' ')[0])}</span></button>
          </div>
        </header>
        <main class="content" id="content"></main>
      </div>
    </div>`;

    App.$('#logout-btn').onclick = App.logout;
    App.$('#menu-btn').onclick = () => App.$('#shell').classList.toggle('nav-open');
    App.$('#shell').addEventListener('click', (e) => {
      if (e.target.closest('.sb-link') || e.target === App.$('#shell')) App.$('#shell').classList.remove('nav-open');
    });
    App.$('#search-btn').onclick = App.openPalette;
    App.$('#theme-btn').onclick = (e) => { App.toggleTheme(); e.currentTarget.innerHTML = icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon'); };

    const newBtn = App.$('#new-btn');
    if (newBtn) newBtn.onclick = (e) => {
      e.stopPropagation();
      App.dropdown(App.$('#new-dd'), App.ACTIONS.filter(actionAllowed).map((a) => ({ label: a.label, icon: a.icon, run: a.run })));
    };
    App.$('#user-btn').onclick = (e) => {
      e.stopPropagation();
      App.dropdown(App.$('#user-dd'), [
        { label: 'Minha conta e senha', icon: 'key', run: () => App.go('#/conta') },
        { label: 'Alternar tema', icon: 'moon', run: () => App.$('#theme-btn').click() },
        { label: 'Sair', icon: 'logout', run: App.logout },
      ]);
    };
  };

  App.dropdown = (host, items) => {
    App.$$('.dd-menu').forEach((m) => m.remove());
    const m = document.createElement('div');
    m.className = 'dd-menu';
    m.innerHTML = items.map((it, i) => `<button data-i="${i}">${icon(it.icon)}${esc(it.label)}</button>`).join('');
    host.appendChild(m);
    m.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; m.remove(); items[b.dataset.i].run(); };
    setTimeout(() => document.addEventListener('click', function off() { m.remove(); document.removeEventListener('click', off); }), 0);
  };

  App.highlightNav = (name) => App.$$('.sb-link').forEach((a) => a.classList.toggle('active', a.dataset.nav === name));

  App.logout = async () => {
    try { await App.post('/logout'); } catch { /* ignora */ }
    App.state.user = null; location.hash = ''; App.renderLogin();
  };

  /* ---------- Paleta de comandos (Ctrl+K) ---------- */
  App.openPalette = () => {
    if (App.$('.palette')) return;
    const nav = App.NAV.flatMap((g) => g.items.filter(visible).map((it) => ({ group: 'Ir para', label: it.label, icon: it.icon, hint: g.group, run: () => App.go(`#/${it.id}`) })));
    const acts = App.ACTIONS.filter(actionAllowed).map((a) => ({ group: 'Ações rápidas', label: a.label, icon: a.icon, run: a.run }));
    const base = [...acts, ...nav, { group: 'Ir para', label: 'Minha conta e senha', icon: 'key', run: () => App.go('#/conta') }];
    let patients = null; let sel = 0; let results = base;

    const m = App.modal({ title: '', body: '', size: 'palette' });
    m.innerHTML = `<div class="palette-input">${icon('search', 'lg')}<input placeholder="Digite o nome de um paciente ou uma função…" autocomplete="off"><kbd>Esc</kbd></div>
      <div class="palette-list"></div>
      <div class="palette-foot"><span><kbd>↑</kbd> <kbd>↓</kbd> navegar</span><span><kbd>Enter</kbd> abrir</span><span><kbd>Esc</kbd> fechar</span></div>`;
    const input = m.querySelector('input'); const list = m.querySelector('.palette-list');
    const norm = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

    const draw = () => {
      let html = ''; let g = null;
      results.forEach((r, i) => {
        if (r.group !== g) { g = r.group; html += `<div class="pl-group">${esc(g)}</div>`; }
        html += `<div class="pl-item ${i === sel ? 'sel' : ''}" data-i="${i}"><span class="ico">${icon(r.icon)}</span><span class="grow">${esc(r.label)}</span>${r.hint ? `<small>${esc(r.hint)}</small>` : ''}</div>`;
      });
      list.innerHTML = html || App.empty('search', 'Nada encontrado.');
      const s = list.querySelector('.sel'); if (s) s.scrollIntoView({ block: 'nearest' });
    };
    const filter = async () => {
      const q = norm(input.value.trim());
      if (q && App.can('pacientes') && patients === null) { patients = []; try { patients = await App.get('/patients'); } catch { /* sem acesso */ } }
      const pr = q ? (patients || []).filter((p) => norm(`${p.name} ${p.social_name || ''}`).includes(q)).slice(0, 6)
        .map((p) => ({ group: 'Pacientes', label: p.social_name ? `${p.social_name} (${p.name})` : p.name, icon: 'user', hint: App.DICT.patientStatus[p.status]?.[0], run: () => App.go(`#/pacientes/${p.id}`) })) : [];
      results = [...pr, ...base.filter((b) => !q || norm(b.label).includes(q))];
      sel = 0; draw();
    };
    input.oninput = App.debounce(filter, 120);
    input.onkeydown = (e) => {
      if (e.key === 'ArrowDown') { sel = Math.min(sel + 1, results.length - 1); draw(); e.preventDefault(); }
      if (e.key === 'ArrowUp') { sel = Math.max(sel - 1, 0); draw(); e.preventDefault(); }
      if (e.key === 'Enter' && results[sel]) { m.close(); results[sel].run(); }
    };
    list.onclick = (e) => { const it = e.target.closest('.pl-item'); if (it) { m.close(); results[it.dataset.i].run(); } };
    list.onmousemove = (e) => { const it = e.target.closest('.pl-item'); if (it && Number(it.dataset.i) !== sel) { sel = Number(it.dataset.i); draw(); } };
    draw(); setTimeout(() => input.focus(), 30);
  };

  document.addEventListener('keydown', (e) => {
    if (!App.state.user) return;
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); App.openPalette(); }
    else if (e.key === '/' && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !App.$('.overlay')) { e.preventDefault(); App.openPalette(); }
  });
})();

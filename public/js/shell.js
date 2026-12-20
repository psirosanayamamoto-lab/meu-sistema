/* Estrutura principal: menu lateral, barra superior, paleta de comandos */
'use strict';
(function () {
  const { esc, icon } = App;

  /* Menu principal — itens com "href" são telas; com "act" são ações rápidas.
     perm: [chave, nível]; admin: somente administração. */
  App.NAV = [
    { id: 'painel', label: 'Painel', icon: 'home', href: 'painel', perm: ['dashboard'] },
    { id: 'clientes', label: 'Clientes', icon: 'users', items: [
      { label: 'Cadastrar cliente', act: () => App.openPatientForm(null, (r) => r && r.id && App.go(`#/pacientes/${r.id}`)), perm: ['pacientes', 'edit'] },
      { label: 'Listar clientes', href: 'pacientes', perm: ['pacientes'] },
      { label: 'Listar grupos', href: 'grupos', perm: ['pacientes'] },
    ] },
    { id: 'agenda', label: 'Agenda', icon: 'calendar', items: [
      { label: 'Agenda geral', href: 'agenda', perm: ['agenda'] },
      { label: 'Sessões por dia', href: 'sessoes-dia', perm: ['agenda'] },
      { label: 'Solicitações de agendamento', href: 'solicitacoes', perm: ['agenda', 'edit'], badge: 'booking' },
    ] },
    { id: 'salas-g', label: 'Sublocação de salas', icon: 'door', items: [
      { label: 'Agenda das salas', href: 'salas-agenda', perm: ['salas'] },
      { label: 'Nova reserva', act: () => App.openRoomBooking({}, () => App.dispatch()), perm: ['salas', 'edit'] },
      { label: 'Sublocatários', href: 'sublocatarios', perm: ['salas'] },
      { label: 'Fechamento do mês', href: 'salas-fechamento', perm: ['salas'] },
      { label: 'Salas e valores', href: 'salas', admin: true },
    ] },
    { id: 'mensagens', label: 'Mensagens', icon: 'send', items: [
      { label: 'Confirmações de consulta', href: 'confirmacoes', perm: ['mensagens'] },
      { label: 'Aniversariantes', href: 'aniversarios', perm: ['mensagens'] },
      { label: 'Modelos e envio', href: 'mensagens-modelos', perm: ['mensagens'] },
    ] },
    { id: 'prontuario', label: 'Prontuário', icon: 'file', lock: true, items: [
      { label: 'Anamneses', href: 'anamneses', perm: ['pacientes.clinico'], lock: true },
      { label: 'Nova anamnese', act: () => App.openNewAnamnese(), perm: ['pacientes.clinico', 'edit'] },
      { label: 'Evoluções e relatórios', href: 'relatorios', perm: ['relatorios'], lock: true },
    ] },
    { id: 'documentos-g', label: 'Documentos', icon: 'clipboard', items: [
      { label: 'Emitir documento', href: 'documentos', show: () => App.canDocuments && App.canDocuments() },
      { label: 'Relatório psicológico', act: () => App.openReportPatientChooser(), perm: ['relatorios'] },
      { label: 'Documentos emitidos', href: 'documentos-emitidos', show: () => App.canDocuments && App.canDocuments() },
    ] },
    { id: 'financeiro', label: 'Financeiro', icon: 'wallet', items: [
      { section: 'Transações' },
      { label: 'Painel financeiro', href: 'financeiro', perm: ['financeiro'] },
      { label: 'Receitas', href: 'lancamentos/receita', perm: ['financeiro'] },
      { label: 'Despesas', href: 'lancamentos/despesa', perm: ['financeiro'] },
      { label: 'Extrato', href: 'extrato', perm: ['financeiro'] },
      { label: 'Fluxo de caixa', href: 'fluxo-caixa', perm: ['financeiro'] },
      { section: 'Cobranças' },
      { label: 'Cobranças geradas', href: 'cobrancas', perm: ['financeiro'] },
      { label: 'Configuração por cliente', href: 'cobrancas-config', perm: ['financeiro'] },
      { section: 'Documento fiscal' },
      { label: 'Receita Saúde', href: 'fiscal/receita_saude', perm: ['financeiro'] },
      { label: 'Nota fiscal', href: 'fiscal/nota_fiscal', perm: ['financeiro'] },
      { section: 'Repasses' },
      { label: 'Repasse de convênio', href: 'repasses/convenio', perm: ['financeiro'] },
      { label: 'Repasse a profissionais', href: 'repasses/profissionais', perm: ['financeiro'] },
      { label: 'Alocação de sala', href: 'repasses/salas', perm: ['financeiro'] },
    ] },
    { id: 'relatorios-g', label: 'Relatórios', icon: 'activity', items: [
      { section: 'Dashboards' },
      { label: 'Clientes', href: 'indicadores/clientes', perm: ['indicadores'] },
      { label: 'Agendamento e sessões', href: 'indicadores/sessoes', perm: ['indicadores'] },
      { label: 'Relacionamento com cliente', href: 'indicadores/relacionamento', perm: ['indicadores'] },
      { section: 'Financeiro' },
      { label: 'Pagamento de sessões', href: 'indicadores/pagamentos', perm: ['financeiro'] },
      { label: 'Recibo anual (IRPF)', href: 'recibo-anual', perm: ['financeiro'] },
      { label: 'Financeiro por paciente', href: 'indicadores/financeiro-paciente', perm: ['financeiro'] },
      { section: 'Sessões' },
      { label: 'Anotações de sessões', href: 'relatorios', perm: ['relatorios'], lock: true },
      { label: 'Sessões', href: 'sessoes', perm: ['agenda'] },
      { label: 'Atendimento', href: 'indicadores/atendimento', perm: ['indicadores'] },
    ] },
    { id: 'marketing', label: 'Marketing', icon: 'sparkle', items: [
      { label: 'Meus serviços', href: 'servicos', perm: ['marketing'] },
      { label: 'Página pública', href: 'pagina-publica', perm: ['marketing'] },
      { label: 'Agendamento online', href: 'agendamento-online', perm: ['marketing'] },
    ] },
    { id: 'clinica', label: 'Minha clínica', icon: 'settings', items: [
      { label: 'Meus dados', href: 'conta' },
      { label: 'Aparência e fontes', href: 'aparencia' },
      { label: 'Identidade visual', href: 'configuracoes', admin: true },
      { label: 'Equipe e acessos', href: 'equipe', admin: true },
      { label: 'Backup e migração', href: 'backup', admin: true },
      { label: 'Exportar registros', href: 'exportar', admin: true },
      { label: 'Importar registros', href: 'importar', admin: true },
      { label: 'Logs de notificações', href: 'logs-notificacoes', perm: ['mensagens'] },
      { label: 'Logs do sistema', href: 'auditoria', admin: true },
    ] },
  ];
  const visible = (it) => (it.admin ? App.isAdmin() : it.show ? it.show() : !it.perm || App.can(it.perm[0], it.perm[1]));
  /* itens visíveis de um grupo, sem títulos de seção vazios */
  const groupItems = (g) => {
    const out = []; let sec = null;
    for (const it of g.items) {
      if (it.section) { sec = it; continue; }
      if (!visible(it)) continue;
      if (sec) { out.push(sec); sec = null; }
      out.push(it);
    }
    return out;
  };
  App.navFlat = () => App.NAV.flatMap((g) => (g.items ? groupItems(g).filter((i) => i.href).map((i) => ({ ...i, group: g.label, icon: g.icon })) : visible(g) ? [{ ...g }] : []));
  App.firstRoute = () => (App.navFlat().find((i) => i.href) || { href: 'conta' }).href;

  App.ACTIONS = [
    { label: 'Novo agendamento', icon: 'calendar', perm: ['agenda', 'edit'], run: () => App.openAppointment() },
    { label: 'Novo paciente', icon: 'user', perm: ['pacientes', 'edit'], run: () => App.openPatientForm() },
    { label: 'Reservar sala (sublocação)', icon: 'door', perm: ['salas', 'edit'], run: () => App.openRoomBooking({}, () => App.dispatch()) },
    { label: 'Nova anamnese', icon: 'clipboard', perm: ['pacientes.clinico', 'edit'], run: () => App.openNewAnamnese() },
    { label: 'Nova evolução / relatório', icon: 'file', perm: ['relatorios', 'edit'], run: () => App.openReportEditor() },
    { label: 'Emitir documento (declaração, recibo, contrato…)', icon: 'clipboard', run: () => App.go('#/documentos') },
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
        <nav class="sb-nav" id="sb-nav">${App.renderNav()}</nav>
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
          <div class="dropdown" id="bell-dd"><button class="btn ghost icon-only bell-btn" id="bell-btn" title="Avisos">${icon('bell')}<span class="bell-count" id="bell-count" hidden></span></button></div>
          <button class="btn ghost icon-only" id="theme-btn" title="Alternar tema claro/escuro">${icon(document.documentElement.dataset.theme === 'dark' ? 'sun' : 'moon')}</button>
          <div class="dropdown" id="user-dd">
            <button class="btn ghost" id="user-btn" style="padding:5px 8px 5px 5px"><span class="avatar sm" style="--c:${esc(u.color)}">${esc(App.initials(u.name))}</span><span class="hide-sm">${esc(u.name.split(' ')[0])}</span></button>
          </div>
        </header>
        <main class="content" id="content"></main>
      </div>
    </div>`;

    App.bindNav(); App.refreshBadges();
    App.$('#logout-btn').onclick = App.logout;
    App.$('#menu-btn').onclick = () => App.$('#shell').classList.toggle('nav-open');
    App.$('#shell').addEventListener('click', (e) => {
      if (e.target.closest('a.sb-link, a.sb-sub') || e.target === App.$('#shell')) App.$('#shell').classList.remove('nav-open');
    });
    App.$('#search-btn').onclick = App.openPalette;
    App.$('#bell-btn').onclick = (e) => { e.stopPropagation(); App.openNotifications(App.$('#bell-dd')); };
    setTimeout(() => App.pollNotifications && App.pollNotifications(), 300);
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

  App.renderNav = () => {
    const open = localStorage.getItem('nav_open') || '';
    return App.NAV.map((g) => {
      if (!g.items) return visible(g) ? `<a class="sb-link top" href="#/${g.href}" data-nav="${g.href}">${icon(g.icon)}<span>${esc(g.label)}</span>${g.lock ? `<span class="lock" title="Área sigilosa">${icon('lock', 'sm')}</span>` : ''}</a>` : '';
      const items = groupItems(g); if (!items.length) return '';
      return `<div class="sb-acc ${open === g.id ? 'open' : ''}" data-acc="${g.id}">
        <button class="sb-link sb-acc-head" type="button">${icon(g.icon)}<span>${esc(g.label)}</span>${items.some((i) => i.badge) ? '<span class="sb-badge" data-badge-group hidden></span>' : ''}<svg class="icon sm chev" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg></button>
        <div class="sb-acc-body"><div>${items.map((it) => (it.section ? `<div class="sb-sec">${esc(it.section)}</div>`
          : it.act ? `<button type="button" class="sb-sub" data-act="${esc(it.label)}">${icon('plus', 'sm')}<span>${esc(it.label)}</span></button>`
          : `<a class="sb-sub" href="#/${it.href}" data-nav="${it.href}"><span>${esc(it.label)}</span>${it.lock ? icon('lock', 'sm lock') : ''}${it.badge ? '<span class="sb-badge" data-badge hidden></span>' : ''}</a>`)).join('')}</div></div></div>`;
    }).join('');
  };
  App.bindNav = () => {
    const nav = App.$('#sb-nav');
    nav.onclick = (e) => {
      const head = e.target.closest('.sb-acc-head');
      if (head) {
        const acc = head.parentElement; const willOpen = !acc.classList.contains('open');
        App.$$('.sb-acc', nav).forEach((x) => x.classList.toggle('open', willOpen && x === acc));
        localStorage.setItem('nav_open', willOpen ? acc.dataset.acc : '');
        return;
      }
      const act = e.target.closest('[data-act]');
      if (act) {
        const it = App.NAV.flatMap((g) => g.items || []).find((i) => i.label === act.dataset.act);
        if (it) it.act();
        App.$('#shell').classList.toggle('nav-open', false);
      }
    };
  };
  App.refreshBadges = async () => {
    if (!App.can('agenda', 'edit')) return;
    try {
      const { pending } = await App.get('/booking-requests/count');
      App.$$('[data-badge],[data-badge-group]').forEach((b) => { b.hidden = !pending; b.textContent = pending; });
    } catch { /* ignora */ }
  };
  App.highlightNav = () => {
    const path = location.hash.replace(/^#\/?/, '') || 'painel';
    let best = null;
    App.$$('#sb-nav [data-nav]').forEach((a) => {
      a.classList.toggle('active', false);
      const n = a.dataset.nav;
      if ((path === n || path.startsWith(`${n}/`)) && (!best || n.length > best.dataset.nav.length)) best = a;
    });
    if (best) {
      best.classList.add('active');
      const acc = best.closest('.sb-acc');
      if (acc) { App.$$('.sb-acc').forEach((x) => x.classList.toggle('open', x === acc)); localStorage.setItem('nav_open', acc.dataset.acc); }
    }
  };

  App.logout = async () => {
    try { await App.post('/logout'); } catch { /* ignora */ }
    App.state.user = null; location.hash = ''; App.renderLogin();
  };

  /* ---------- Paleta de comandos (Ctrl+K) ---------- */
  App.openPalette = () => {
    if (App.$('.palette')) return;
    const nav = App.navFlat().map((it) => ({ group: 'Ir para', label: it.label, icon: it.icon, hint: it.group && it.group !== it.label ? it.group : '', run: () => App.go(`#/${it.href}`) }));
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

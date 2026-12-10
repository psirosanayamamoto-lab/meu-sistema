/* Painel inicial */
'use strict';
(function () {
  const { esc, icon } = App;

  function greeting() {
    const h = new Date().getHours();
    return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite';
  }

  App.route('painel', {
    allowed: () => App.can('dashboard'),
    async render(el) {
      const d = await App.get('/dashboard');
      const now = new Date();
      const quick = [
        App.can('agenda', 'edit') && `<button class="btn" data-q="appt">${icon('calendar')} Agendar</button>`,
        App.can('pacientes', 'edit') && `<button class="btn" data-q="pat">${icon('user')} Novo paciente</button>`,
        App.can('relatorios', 'edit') && `<button class="btn" data-q="rep">${icon('file')} Registrar evolução</button>`,
        App.can('financeiro', 'edit') && `<button class="btn" data-q="tx">${icon('wallet')} Lançamento</button>`,
      ].filter(Boolean).join('');

      const kpis = [];
      if (d.today) kpis.push({ c: 'var(--olive)', i: 'calendar', v: d.today.filter((a) => !['cancelado', 'remarcado'].includes(a.status)).length, l: 'Atendimentos hoje' });
      if (d.week_count !== undefined) kpis.push({ c: 'var(--sky)', i: 'clock', v: d.week_count, l: 'Próximos 7 dias' });
      if (d.patients_active !== undefined) kpis.push({ c: 'var(--teal)', i: 'users', v: d.patients_active, l: `Pacientes ativos${d.patients_waiting ? ` · ${d.patients_waiting} em espera` : ''}` });
      if (d.month_revenue !== undefined) kpis.push({ c: 'var(--gold)', i: 'trend', v: App.money(d.month_revenue), l: `Recebido no mês · ${App.money(d.receivable)} a receber` });
      else if (d.month_done !== undefined) kpis.push({ c: 'var(--gold)', i: 'check', v: d.month_done, l: `Sessões realizadas no mês${d.month_missed ? ` · ${d.month_missed} faltas` : ''}` });

      el.innerHTML = `
        <div class="hero-card">
          <div class="date">${esc(App.fmtLong(now))}</div>
          <h2>${greeting()}, ${esc(d.greeting_name)}.</h2>
          <p>${d.today ? (d.today.length ? `Você tem <b>${d.today.length}</b> compromisso(s) na agenda de hoje.` : 'Sua agenda de hoje está livre.') : 'Que seu dia seja leve e produtivo.'}</p>
          ${quick ? `<div class="quick">${quick}<button class="btn" data-q="k">${icon('search')} Buscar <kbd style="background:rgba(255,255,255,.1);color:#fff;border-color:rgba(255,255,255,.2)">Ctrl K</kbd></button></div>` : ''}
        </div>

        ${kpis.length ? `<div class="grid cols-4" style="margin-top:20px">${kpis.map((k) => `
          <div class="card kpi" style="--c:${k.c}"><div class="k-ico">${icon(k.i)}</div><div class="k-val">${esc(k.v)}</div><div class="k-lab">${esc(k.l)}</div></div>`).join('')}</div>` : ''}

        <div class="grid cols-main" style="margin-top:20px">
          ${d.today ? `<div class="card">
            <div class="card-head"><h3>${icon('clock')} Agenda de hoje</h3><a class="btn sm ghost" href="#/agenda">Ver agenda ${icon('chevR', 'sm')}</a></div>
            <div class="timeline">${d.today.length ? d.today.map((a) => `
              <div class="tl-item" data-appt="${a.id}" style="--c:${(App.DICT.apptStatus[a.status] || [])[1] || 'var(--accent)'}">
                <div class="tl-time">${App.fmtTime(a.start)}<small>${App.fmtTime(a.end)}</small></div>
                <div class="tl-dot"></div>
                <div style="min-width:0"><b>${esc(a.patient_social_name || a.patient_name || a.title || 'Compromisso')}</b>
                  <div class="faint" style="font-size:12.5px">${esc(App.DICT.apptType[a.type] || a.type)} · ${a.modality === 'online' ? 'Online' : 'Presencial'}${App.isAdmin() || App.state.user.permissions.scope === 'all' ? ` · ${esc(a.professional_name || '')}` : ''}</div></div>
                ${App.badge(App.DICT.apptStatus, a.status)}
              </div>`).join('') : App.empty('calendar', 'Nenhum atendimento marcado para hoje.')}</div>
          </div>` : '<div></div>'}

          <div class="grid" style="align-content:start">
            ${d.birthdays ? `<div class="card">
              <div class="card-head"><h3>${icon('gift')} Aniversariantes do mês</h3>${App.can('mensagens', 'edit') ? `<a class="btn sm ghost" href="#/aniversarios">${icon('send', 'sm')} Enviar parabéns</a>` : ''}</div>
              <div class="list">${d.birthdays.length ? d.birthdays.map((p) => `
                <div class="list-item" data-pat="${p.id}"><div class="avatar sm" style="--c:var(--gold)">${esc(App.initials(p.social_name || p.name))}</div>
                <div class="grow"><div class="t">${esc(p.social_name || p.name)}</div><div class="s">${App.fmtDate(p.birth_date).slice(0, 5)} · completa ${now.getFullYear() - App.parse(p.birth_date).getFullYear()} anos</div></div></div>`).join('') : App.empty('gift', 'Nenhum aniversariante neste mês.')}</div>
            </div>` : ''}
            ${d.recent_reports ? `<div class="card">
              <div class="card-head"><h3>${icon('lock')} Últimos registros clínicos</h3><a class="btn sm ghost" href="#/relatorios">Todos</a></div>
              <div class="list">${d.recent_reports.length ? d.recent_reports.map((r) => `
                <div class="list-item" data-rep="${r.id}"><span style="color:var(--gold)">${icon('file')}</span>
                <div class="grow"><div class="t">${esc(r.title)}</div><div class="s">${esc(r.patient_name)} · ${App.fmtDate(r.session_date || r.created_at)}</div></div></div>`).join('') : App.empty('file', 'Nenhum registro ainda.')}</div>
            </div>` : ''}
          </div>
        </div>`;

      el.onclick = (e) => {
        const q = e.target.closest('[data-q]');
        if (q) ({ appt: () => App.openAppointment(), pat: () => App.openPatientForm(), rep: () => App.openReportEditor(), tx: () => App.openTransaction(), k: App.openPalette })[q.dataset.q]();
        const a = e.target.closest('[data-appt]'); if (a) App.openAppointment(d.today.find((x) => x.id === Number(a.dataset.appt)), () => App.dispatch());
        const p = e.target.closest('[data-pat]'); if (p && App.can('pacientes')) App.go(`#/pacientes/${p.dataset.pat}`);
        const r = e.target.closest('[data-rep]'); if (r) App.go(`#/relatorios/${r.dataset.rep}`);
      };
    },
  });

  /* Minha conta */
  App.route('conta', {
    async render(el) {
      const u = App.state.user;
      el.innerHTML = `
        <div class="page-head"><div><h1>Minha conta</h1><div class="sub">Seus dados de acesso e segurança.</div></div></div>
        <div class="grid cols-2">
          <div class="card card-pad">
            <div style="display:flex;gap:16px;align-items:center;margin-bottom:20px">
              <div class="avatar lg" style="--c:${esc(u.color)}">${esc(App.initials(u.name))}</div>
              <div><div class="serif" style="font-size:26px;font-weight:600">${esc(u.name)}</div><div class="muted">${esc(u.email)}</div>
              <div style="margin-top:6px">${u.role === 'admin' ? '<span class="badge" style="--c:var(--gold)">Administração · acesso total</span>' : `<span class="badge" style="--c:var(--sky)">${esc(u.title || 'Colaborador(a)')}</span>`}</div></div>
            </div>
            ${u.role !== 'admin' ? `<div class="label" style="margin-bottom:10px">Funções liberadas para você</div>
              <div class="perm-dots">${App.permSummary(u.permissions)}</div>` : '<p class="muted" style="margin:0">Como administração, você tem acesso a todas as funções e controla as permissões da equipe.</p>'}
          </div>
          <form class="card card-pad" id="pw-form" style="display:grid;gap:14px">
            <h3 style="margin:0;display:flex;gap:10px;align-items:center">${icon('key')} Alterar senha</h3>
            ${u.must_change_password ? '<div class="sensitive-banner">' + icon('alert') + '<span>Sua senha foi definida pela administração. Crie agora uma senha pessoal.</span></div>' : ''}
            ${App.field('Senha atual', 'current', '', { type: 'password', attrs: 'required autocomplete="current-password"' })}
            ${App.field('Nova senha', 'next', '', { type: 'password', attrs: 'required minlength="8" autocomplete="new-password"', hint: 'Mínimo de 8 caracteres, com letras e números.' })}
            ${App.field('Confirmar nova senha', 'confirm', '', { type: 'password', attrs: 'required autocomplete="new-password"' })}
            <div><button class="btn primary" type="submit">Salvar nova senha</button></div>
          </form>
        </div>`;
      const f = App.$('#pw-form');
      f.onsubmit = async (e) => {
        e.preventDefault();
        const d = App.formData(f);
        if (d.next !== d.confirm) return App.toast('As senhas não conferem.', 'err');
        try {
          await App.busy(f.querySelector('button'), () => App.post('/me/password', d));
          App.state.user.must_change_password = false;
          App.toast('Senha alterada com sucesso.'); f.reset();
        } catch (ex) { App.handle(ex); }
      };
    },
  });
})();

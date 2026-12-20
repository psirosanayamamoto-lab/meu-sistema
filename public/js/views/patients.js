/* Pacientes: lista, ficha e formulário com permissões por grupo de campos */
'use strict';
(function () {
  const { esc, icon } = App;
  const st = { status: 'ativo', q: '' };

  App.route('pacientes', {
    allowed: () => App.can('pacientes'),
    async render(el, id) {
      if (id) return renderProfile(el, Number(id));
      el.innerHTML = `
        <div class="page-head"><div><h1>Pacientes</h1><div class="sub" id="pt-count"></div></div>
          <div class="actions">${App.can('pacientes', 'edit') ? `<button class="btn primary" id="pt-new">${icon('plus')} Novo paciente</button>` : ''}</div></div>
        <div class="toolbar">
          <div class="input-icon">${icon('search')}<input class="input" id="pt-q" placeholder="Buscar por nome…" value="${esc(st.q)}"></div>
          <div class="chip-row" id="pt-st">${[['', 'Todos'], ...Object.entries(App.DICT.patientStatus).map(([k, v]) => [k, v[0]])].map(([k, l]) => `<button class="chip ${st.status === k ? 'on' : ''}" data-s="${k}">${esc(l)}</button>`).join('')}</div>
        </div>
        <div class="card table-wrap" id="pt-list"></div>`;
      const nb = App.$('#pt-new'); if (nb) nb.onclick = () => App.openPatientForm(null, (p) => App.go(`#/pacientes/${p.id}`));
      App.$('#pt-q').oninput = App.debounce((e) => { st.q = e.target.value; load(); }, 200);
      App.$('#pt-st').onclick = (e) => { const c = e.target.closest('.chip'); if (!c) return; st.status = c.dataset.s; App.$$('#pt-st .chip').forEach((x) => x.classList.toggle('on', x === c)); load(); };

      async function load() {
        const q = new URLSearchParams(); if (st.q) q.set('q', st.q); if (st.status) q.set('status', st.status);
        const list = await App.get(`/patients?${q}`);
        const cnt = App.$('#pt-count'); if (!cnt) return;
        cnt.textContent = `${list.length} paciente(s) ${st.status ? `· ${App.DICT.patientStatus[st.status][0].toLowerCase()}` : ''}`;
        const showContact = App.can('pacientes.contato');
        App.$('#pt-list').innerHTML = list.length ? `<table class="table"><thead><tr>
            <th>Paciente</th>${showContact ? '<th class="hide-sm">Contato</th>' : ''}<th class="hide-sm">Profissional</th><th>Próxima sessão</th><th>Situação</th></tr></thead><tbody>
          ${list.map((p) => `<tr class="clickable" data-id="${p.id}">
            <td><div class="cell-user"><div class="avatar" style="--c:${esc(p.professional_color || 'var(--accent)')}">${esc(App.initials(p.social_name || p.name))}</div>
              <div><b>${esc(p.social_name || p.name)}</b><span>${p.social_name ? esc(p.name) + ' · ' : ''}${p.birth_date ? `${App.age(p.birth_date)} anos · ` : ''}${esc(App.DICT.modality[p.modality] || '')}</span></div></div></td>
            ${showContact ? `<td class="hide-sm">${esc(p.phone || '—')}<div class="faint" style="font-size:12.5px">${esc(p.email || '')}</div></td>` : ''}
            <td class="hide-sm">${esc(p.professional_name || '—')}</td>
            <td>${p.next_session ? esc(App.relDay(p.next_session)) : '<span class="faint">—</span>'}</td>
            <td>${App.badge(App.DICT.patientStatus, p.status)}</td></tr>`).join('')}</tbody></table>`
          : App.empty('users', st.q ? 'Nenhum paciente encontrado com esse nome.' : 'Nenhum paciente cadastrado nesta situação.');
        App.$('#pt-list').onclick = (e) => { const tr = e.target.closest('tr[data-id]'); if (tr) App.go(`#/pacientes/${tr.dataset.id}`); };
      }
      await load();
    },
  });

  const val = (v) => (v === null || v === undefined || v === '' ? '<span class="faint">—</span>' : esc(v));

  async function renderProfile(el, id) {
    const p = await App.get(`/patients/${id}`);
    const tabs = [
      ['geral', 'Visão geral', 'user', true],
      ['anamnese', 'Anamnese', 'brain', App.can('pacientes.clinico'), true],
      ['sessoes', 'Atendimentos', 'calendar', App.can('agenda')],
      ['relatorios', 'Relatórios e evoluções', 'file', App.can('relatorios'), true],
      ['documentos', 'Documentos', 'clipboard', App.canDocuments && App.canDocuments()],
      ['financeiro', 'Financeiro', 'wallet', App.can('financeiro')],
    ].filter((t) => t[3]);
    let tab = sessionStorage.getItem('pt-tab') || 'geral';
    if (!tabs.some((t) => t[0] === tab)) tab = 'geral';

    el.innerHTML = `
      <a class="crumb" href="#/pacientes">${icon('chevL', 'sm')} Pacientes</a>
      <div class="page-head">
        <div style="display:flex;gap:18px;align-items:center">
          <div class="avatar lg" style="--c:${esc(p.professional_color || 'var(--accent)')}">${esc(App.initials(p.social_name || p.name))}</div>
          <div><h1>${esc(p.social_name || p.name)}</h1>
            <div class="sub" style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${App.badge(App.DICT.patientStatus, p.status)}
              ${p.social_name ? `<span>Nome civil: ${esc(p.name)}</span>` : ''}${p.birth_date ? `<span>· ${App.age(p.birth_date)} anos</span>` : ''}
              <span>· ${esc(p.professional_name || 'Sem profissional vinculado')}</span></div></div>
        </div>
        <div class="actions">
          ${App.can('agenda', 'edit') ? `<button class="btn" id="pf-appt">${icon('calendar')} Agendar</button>` : ''}
          ${App.can('relatorios', 'edit') ? `<button class="btn" id="pf-rep">${icon('file')} Nova evolução</button>` : ''}
          ${App.can('relatorios') ? `<button class="btn" id="pf-comp">${icon('book')} Emitir relatório</button>` : ''}
          ${App.can('pacientes', 'edit') ? `<button class="btn primary" id="pf-edit">${icon('edit')} Editar cadastro</button>` : ''}
        </div>
      </div>
      <div class="tabs" id="pf-tabs">${tabs.map(([k, l, i, , lock]) => `<button class="tab ${k === tab ? 'on' : ''}" data-t="${k}">${icon(i, 'sm')} ${esc(l)} ${lock ? icon('lock', 'sm lock') : ''}</button>`).join('')}</div>
      <div id="pf-body"></div>`;

    const reload = () => App.dispatch();
    const b = (sel, fn) => { const x = App.$(sel); if (x) x.onclick = fn; };
    b('#pf-edit', () => App.openPatientForm(p, reload));
    b('#pf-appt', () => App.openAppointment({ patient_id: p.id, start: null }, reload));
    b('#pf-rep', () => App.openReportEditor({ patient_id: p.id, type: 'evolucao' }));
    b('#pf-comp', () => App.openPatientReportPicker(p));
    App.$('#pf-tabs').onclick = (e) => { const t = e.target.closest('.tab'); if (!t) return; tab = t.dataset.t; sessionStorage.setItem('pt-tab', tab); App.$$('#pf-tabs .tab').forEach((x) => x.classList.toggle('on', x === t)); show(); };

    async function show() {
      const body = App.$('#pf-body');
      if (tab === 'geral') {
        body.innerHTML = `<div class="grid cols-2">
          <div class="card card-pad"><h3 style="margin:0 0 18px;display:flex;gap:10px;align-items:center">${icon('user')} Identificação</h3>
            <div class="dl">
              <div><span>Nome civil</span><b>${val(p.name)}</b></div><div><span>Nome social</span><b>${val(p.social_name)}</b></div>
              <div><span>Gênero</span><b>${val(App.DICT.gender[p.gender])}</b></div><div><span>Modalidade</span><b>${val(App.DICT.modality[p.modality])}</b></div>
              <div><span>Profissional</span><b>${val(p.professional_name)}</b></div><div><span>Cadastro</span><b>${App.fmtDate(p.created_at)}</b></div>
              ${p.tags ? `<div style="grid-column:1/-1"><span>Marcadores</span><b>${p.tags.split(',').map((t) => `<span class="badge plain" style="--c:var(--gold);margin:2px 4px 0 0">${esc(t.trim())}</span>`).join('')}</b></div>` : ''}
            </div>
            <div style="margin-top:22px">${App.can('pacientes.documentos') ? `<div class="label" style="margin-bottom:10px">Documentos</div><div class="dl">
              <div><span>Nascimento</span><b>${p.birth_date ? App.fmtDate(p.birth_date) : val()}</b></div><div><span>CPF</span><b>${val(p.cpf)}</b></div><div><span>RG</span><b>${val(p.rg)}</b></div></div>` : App.restricted('Documentos pessoais')}</div>
          </div>
          <div class="grid" style="align-content:start">
            <div class="card card-pad"><h3 style="margin:0 0 18px;display:flex;gap:10px;align-items:center">${icon('phone')} Contato</h3>
              ${App.can('pacientes.contato') ? `<div class="dl">
                <div><span>Telefone</span><b>${val(p.phone)}</b></div><div><span>E-mail</span><b>${val(p.email)}</b></div>
                <div style="grid-column:1/-1"><span>Endereço</span><b>${val(p.address)}</b></div>
                <div><span>Responsável</span><b>${val(p.guardian_name)}</b></div><div><span>Tel. responsável</span><b>${val(p.guardian_phone)}</b></div>
                <div style="grid-column:1/-1"><span>Contato de emergência</span><b>${val(p.emergency_contact)}</b></div></div>` : App.restricted('Contato e endereço')}
            </div>
            ${App.can('financeiro') ? `<div class="card card-pad"><h3 style="margin:0 0 8px;display:flex;gap:10px;align-items:center">${icon('wallet')} Valor da sessão</h3><div class="k-val" style="font-size:26px;font-weight:700">${App.money(p.session_fee_cents)}</div></div>` : ''}
          </div></div>`;
      } else if (tab === 'documentos') {
        await App.renderPatientDocuments(body, p);
      } else if (tab === 'anamnese') {
        await App.flushAnamnese();
        const anams = await App.get(`/anamneses?patient_id=${p.id}`);
        const canAn = App.can('pacientes.clinico', 'edit');
        body.innerHTML = `<div class="sensitive-banner">${icon('lock')}<span>Informações sigilosas, armazenadas com criptografia. Cada visualização é registrada na auditoria.</span></div>
          <div class="card" style="margin-bottom:20px"><div class="card-head"><h3>${icon('clipboard')} Anamneses</h3>
            ${canAn ? `<button class="btn sm primary" id="an-new">${icon('plus', 'sm')} Nova anamnese</button>` : ''}</div>
            ${anams.length ? App.anamneseList(anams, false) : `<div class="card-pad an-empty">${icon('clipboard')}<div><b>Nenhuma anamnese ainda.</b><br><span class="faint">Modelos Adulto, Infantil e Pessoa idosa, com respostas em um toque e os dados do cadastro já preenchidos.</span></div>
              ${canAn ? `<button class="btn" id="an-new2">${icon('plus')} Começar anamnese ${esc((App.ANAMNESE[App.anamneseModelFor(p.birth_date ? App.age(p.birth_date) : null)] || {}).label || '')}</button>` : ''}</div>`}</div>
          <div class="card card-pad"><h3 style="margin:0 0 16px;display:flex;gap:10px;align-items:center">${icon('brain')} Resumo clínico</h3><div class="dl" style="grid-template-columns:1fr">
            <div><span>Queixa principal / demanda</span><b>${val(p.chief_complaint)}</b></div>
            <div><span>Hipótese diagnóstica / CID</span><b>${val(p.diagnosis)}</b></div>
            <div><span>Medicações em uso</span><b>${val(p.medications)}</b></div>
            <div><span>Histórico e anamnese</span><b>${val(p.history)}</b></div></div>
            ${App.can('pacientes.clinico', 'edit') && App.can('pacientes', 'edit') ? `<button class="btn" style="margin-top:20px" id="an-edit">${icon('edit')} Editar resumo clínico</button>` : ''}</div>`;
        b('#an-edit', () => App.openPatientForm(p, reload, 'clinico'));
        b('#an-new', () => App.openNewAnamnese(p)); b('#an-new2', () => App.openNewAnamnese(p));
        App.bindAnamneseList(body);
      } else if (tab === 'sessoes') {
        const list = await App.get(`/appointments?patient_id=${p.id}`);
        list.reverse();
        const done = list.filter((a) => a.status === 'realizado').length; const miss = list.filter((a) => a.status === 'faltou').length;
        body.innerHTML = `<div class="grid cols-3" style="margin-bottom:20px">
            <div class="card kpi" style="--c:var(--teal)"><div class="k-val">${done}</div><div class="k-lab">Sessões realizadas</div></div>
            <div class="card kpi" style="--c:var(--rose)"><div class="k-val">${miss}</div><div class="k-lab">Faltas</div></div>
            <div class="card kpi" style="--c:var(--accent)"><div class="k-val">${done + miss ? Math.round(done / (done + miss) * 100) : 0}%</div><div class="k-lab">Assiduidade</div></div></div>
          <div class="card"><div class="timeline">${list.length ? list.map((a) => `<div class="tl-item" data-id="${a.id}" style="--c:${(App.DICT.apptStatus[a.status] || [])[1]}">
            <div class="tl-time">${App.fmtDate(a.start).slice(0, 5)}<small>${App.fmtTime(a.start)}</small></div><div class="tl-dot"></div>
            <div><b>${esc(App.DICT.apptType[a.type] || a.type)}</b><div class="faint" style="font-size:12.5px">${esc(a.professional_name || '')} · ${esc(App.DICT.modality[a.modality] || '')}</div></div>
            ${App.badge(App.DICT.apptStatus, a.status)}</div>`).join('') : App.empty('calendar', 'Nenhum atendimento registrado.')}</div></div>`;
        App.$('#pf-body .timeline').onclick = (e) => { const it = e.target.closest('[data-id]'); if (it) App.openAppointment(list.find((a) => a.id === Number(it.dataset.id)), show); };
      } else if (tab === 'relatorios') {
        const list = await App.get(`/reports?patient_id=${p.id}`);
        const evs = list.filter((r) => r.type === 'evolucao').length;
        body.innerHTML = `<div class="sensitive-banner">${icon('lock')}<span>Conteúdo sigiloso. Relatórios marcados como privados são visíveis apenas ao(à) autor(a) e à administração.</span></div>
          <div class="card card-pad comp-cta">
            <div class="grow"><b>${icon('book', 'sm')} Prontuário integrado</b><div class="faint">${evs} ${evs === 1 ? 'evolução registrada' : 'evoluções registradas'} · emita um documento que reúne todas as sessões do período.</div></div>
            <a class="btn" href="#/relatorio-paciente/${p.id}?modo=evolucao">${icon('activity', 'sm')} Evolução clínica</a>
            <a class="btn primary" href="#/relatorio-paciente/${p.id}?modo=geral">${icon('book', 'sm')} Relatório geral</a></div>
          <div class="card">${App.reportList(list, false)}</div>`;
        App.bindReportList(App.$('#pf-body'));
      } else if (tab === 'financeiro') {
        const list = await App.get(`/transactions?patient_id=${p.id}`);
        body.innerHTML = `<div class="card table-wrap">${App.txTable(list, false)}</div>
          ${App.can('financeiro', 'edit') ? `<button class="btn" style="margin-top:14px" id="tx-new">${icon('plus')} Novo lançamento para este paciente</button>` : ''}`;
        b('#tx-new', () => App.openTransaction({ patient_id: p.id, kind: 'receita', amount_cents: p.session_fee_cents, description: `Sessão — ${p.social_name || p.name}`, category: 'Sessões' }, show));
        App.bindTxTable(App.$('#pf-body'), list, show);
      }
    }
    await show();
  }

  /* ---------- Formulário ---------- */
  App.openPatientForm = (p, onSaved, focus) => {
    p = p || {};
    const editing = !!p.id;
    const seesAll = App.isAdmin() || App.state.user.permissions.scope === 'all';
    const group = (key, label, html) => {
      if (!App.can(key)) return `<div class="span-2">${App.restricted(label)}</div>`;
      if (!App.can(key, 'edit')) return `<fieldset disabled style="display:contents">${html}</fieldset><div class="span-2 faint" style="font-size:12px">${icon('eye', 'sm')} Somente leitura para o seu perfil.</div>`;
      return html;
    };
    const body = `<form id="pt-form" class="grid-2">
      <div class="form-section">Identificação</div>
      ${App.field('Nome civil completo *', 'name', p.name, { attrs: 'required' })}
      ${App.field('Nome social', 'social_name', p.social_name, { hint: 'Será usado na agenda e nas listas.' })}
      ${App.selectField('Gênero', 'gender', App.options(App.DICT.gender, p.gender, '—'))}
      ${App.selectField('Situação', 'status', App.options(Object.fromEntries(Object.entries(App.DICT.patientStatus).map(([k, v]) => [k, v[0]])), p.status || 'ativo'))}
      ${App.selectField('Modalidade', 'modality', App.options(App.DICT.modality, p.modality || 'presencial'))}
      ${seesAll ? App.selectField('Profissional responsável', 'professional_id', App.profOptions(p.professional_id || App.state.user.id, '— Nenhum —')) : ''}
      ${App.field('Marcadores', 'tags', p.tags, { cls: seesAll ? 'span-2' : '', ph: 'Ex.: TCC, infantil, avaliação neuropsicológica' })}

      <div class="form-section">${icon('user', 'sm')} Documentos</div>
      ${group('pacientes.documentos', 'Documentos pessoais', `
        ${App.field('Data de nascimento', 'birth_date', p.birth_date, { type: 'date' })}
        ${App.field('CPF', 'cpf', p.cpf, { ph: '000.000.000-00' })}
        ${App.field('RG', 'rg', p.rg)}`)}

      <div class="form-section">${icon('phone', 'sm')} Contato</div>
      ${group('pacientes.contato', 'Contato e endereço', `
        ${App.field('Telefone / WhatsApp', 'phone', p.phone, { type: 'tel' })}
        ${App.field('E-mail', 'email', p.email, { type: 'email' })}
        ${App.field('Endereço', 'address', p.address, { cls: 'span-2' })}
        ${App.field('Responsável (menores)', 'guardian_name', p.guardian_name)}
        ${App.field('Telefone do responsável', 'guardian_phone', p.guardian_phone, { type: 'tel' })}
        ${App.field('Contato de emergência', 'emergency_contact', p.emergency_contact, { cls: 'span-2', ph: 'Nome, vínculo e telefone' })}`)}

      ${App.can('financeiro') ? `<div class="form-section">${icon('wallet', 'sm')} Financeiro</div>
        ${group('financeiro', 'Financeiro', `
          ${App.field('Valor da sessão (R$)', 'session_fee_cents', p.session_fee_cents ? (p.session_fee_cents / 100).toFixed(2) : '', { type: 'number', attrs: 'step="0.01" min="0"' })}
          ${App.selectField('Forma de cobrança', 'billing_mode', App.options(App.DICT.billingMode, p.billing_mode || 'sessao'))}
          ${App.field('Valor mensal / pacote (R$)', 'billing_amount_cents', p.billing_amount_cents ? (p.billing_amount_cents / 100).toFixed(2) : '', { type: 'number', attrs: 'step="0.01" min="0"', hint: 'Usado em mensalidade ou pacote.' })}
          ${App.field('Dia de vencimento', 'billing_due_day', p.billing_due_day, { type: 'number', attrs: 'min="1" max="28"', ph: '1 a 28' })}
          ${App.field('Convênio / pagador', 'insurance', p.insurance, { ph: 'Deixe vazio se particular', attrs: 'list="ins-list"' })}
          ${App.field('Nº da carteirinha', 'insurance_number', p.insurance_number)}
          <datalist id="ins-list"><option value="Unimed"><option value="Bradesco Saúde"><option value="SulAmérica"><option value="Amil"><option value="Porto Seguro Saúde"><option value="Cassi"></datalist>`)}` : ''}

      <div class="form-section" id="sec-clinico">${icon('lock', 'sm')} Anamnese — sigiloso</div>
      ${group('pacientes.clinico', 'Dados clínicos (anamnese)', `
        ${App.areaField('Queixa principal / demanda', 'chief_complaint', p.chief_complaint, { cls: 'span-2', rows: 3 })}
        ${App.field('Hipótese diagnóstica / CID', 'diagnosis', p.diagnosis, { cls: 'span-2' })}
        ${App.areaField('Medicações em uso', 'medications', p.medications, { cls: 'span-2', rows: 2 })}
        ${App.areaField('Histórico e anamnese', 'history', p.history, { cls: 'span-2', rows: 6 })}`)}
    </form>`;
    App.modal({
      title: editing ? 'Editar cadastro' : 'Novo paciente', icon: 'user', size: 'wide', body,
      foot: `${editing && App.isAdmin() ? `<button class="btn danger left" id="pt-del">${icon('trash')} Excluir</button>` : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="pt-save">${icon('check')} Salvar</button>`,
      onMount(m, close) {
        if (focus === 'clinico') setTimeout(() => m.querySelector('#sec-clinico').scrollIntoView({ behavior: 'smooth' }), 100);
        const f = m.querySelector('#pt-form');
        m.querySelector('#pt-save').onclick = async () => {
          if (!f.reportValidity()) return;
          const d = {};
          f.querySelectorAll('[name]').forEach((x) => { if (!x.closest('fieldset[disabled]')) d[x.name] = x.value; });
          try {
            const saved = await App.busy(m.querySelector('#pt-save'), () => (editing ? App.put(`/patients/${p.id}`, d) : App.post('/patients', d)));
            App.invalidatePatients(); close(); App.toast('Cadastro salvo.'); onSaved && onSaved(saved);
          } catch (ex) { App.handle(ex); }
        };
        const del = m.querySelector('#pt-del');
        if (del) del.onclick = async () => {
          if (!await App.confirm('Excluir paciente', 'Todos os atendimentos e relatórios deste paciente serão excluídos permanentemente. Considere marcar como "Inativo" para manter o prontuário (guarda mínima de 5 anos — Res. CFP 01/2009).', { okText: 'Excluir definitivamente', danger: true })) return;
          try { await App.del(`/patients/${p.id}`); App.invalidatePatients(); close(); App.toast('Paciente excluído.'); App.go('#/pacientes'); } catch (ex) { App.handle(ex); }
        };
      },
    });
  };
})();

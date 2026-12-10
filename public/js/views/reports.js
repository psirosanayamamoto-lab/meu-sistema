/* Relatórios e evoluções — área sigilosa */
'use strict';
(function () {
  const { esc, icon } = App;

  const TEMPLATES = {
    evolucao: 'Demanda trazida na sessão:\n\n\nIntervenções / técnicas utilizadas:\n\n\nObservações clínicas:\n\n\nEncaminhamentos / plano para próxima sessão:\n',
    anamnese: 'Identificação e motivo da busca:\n\n\nHistória da queixa:\n\n\nHistórico de desenvolvimento:\n\n\nHistórico familiar e social:\n\n\nSaúde, sono, alimentação e medicações:\n\n\nExpectativas em relação ao processo:\n',
    avaliacao: 'Demanda e objetivo da avaliação:\n\n\nInstrumentos e procedimentos utilizados:\n\n\nResultados e análise:\n\n\nConclusão e indicações:\n',
    relatorio: '1. Identificação\nAutor(a): \nInteressado(a): \nAssunto / finalidade: \n\n2. Descrição da demanda\n\n\n3. Procedimento\n\n\n4. Análise\n\n\n5. Conclusão\n',
    laudo: '1. Identificação\nAutor(a): \nInteressado(a): \nAssunto / finalidade: \n\n2. Descrição da demanda\n\n\n3. Procedimento\n\n\n4. Análise\n\n\n5. Conclusão\n\n\n6. Referências\n',
    parecer: '1. Identificação\nParecerista: \nAssunto: \n\n2. Exposição de motivos\n\n\n3. Análise\n\n\n4. Conclusão\n',
    declaracao: 'Declaro, para os devidos fins, que ______________________ comparece a atendimento psicológico nesta clínica, às ____-feiras, no horário das ____ às ____, desde ____/____/______.\n',
    devolutiva: 'Pontos apresentados ao paciente / responsáveis:\n\n\nReações e percepções:\n\n\nOrientações realizadas:\n',
    registro: '',
  };

  App.reportList = (list, showPatient = true) => (list.length ? `<div class="list">${list.map((r) => `
    <div class="list-item" data-rep="${r.id}">
      <div class="avatar sm" style="--c:${esc(r.author_color || 'var(--gold)')}">${esc(App.initials(r.author_name))}</div>
      <div class="grow"><div class="t">${esc(r.title)} ${r.private ? `<span title="Privado" style="color:var(--gold)">${icon('lock', 'sm')}</span>` : ''}</div>
        <div class="s">${esc(App.DICT.reportType[r.type] || r.type)}${showPatient ? ` · <b>${esc(r.patient_name)}</b>` : ''} · ${esc(r.author_name || '')}</div></div>
      <div class="faint hide-sm" style="font-size:12.5px;text-align:right">${App.fmtDate(r.session_date || r.created_at)}</div>
      ${icon('chevR', 'sm')}
    </div>`).join('')}</div>` : App.empty('file', 'Nenhum relatório ou evolução registrado.'));
  App.bindReportList = (root) => root.addEventListener('click', (e) => { const r = e.target.closest('[data-rep]'); if (r) App.go(`#/relatorios/${r.dataset.rep}`); });

  App.route('relatorios', {
    allowed: () => App.can('relatorios'),
    async render(el, id) {
      if (id) return renderDoc(el, Number(id));
      let type = '';
      el.innerHTML = `
        <div class="page-head"><div><h1>Relatórios e evoluções</h1><div class="sub">Registros clínicos sigilosos — criptografados e auditados.</div></div>
          <div class="actions">${App.can('relatorios', 'edit') ? `<button class="btn primary" id="rp-new">${icon('plus')} Novo registro</button>` : ''}</div></div>
        <div class="sensitive-banner">${icon('shield')}<span>O conteúdo destes documentos é armazenado com criptografia AES-256. Cada abertura fica registrada com data, hora e usuário.</span></div>
        <div class="toolbar">
          <div class="input-icon">${icon('search')}<input class="input" id="rp-q" placeholder="Filtrar por paciente ou título…"></div>
          <select class="select" id="rp-type" style="width:auto">${App.options(App.DICT.reportType, '', 'Todos os tipos')}</select>
        </div>
        <div class="card" id="rp-list"></div>`;
      const nb = App.$('#rp-new'); if (nb) nb.onclick = () => App.openReportEditor();
      let all = [];
      const draw = () => {
        const q = App.$('#rp-q').value.toLowerCase();
        App.$('#rp-list').innerHTML = App.reportList(all.filter((r) => !q || `${r.patient_name} ${r.title}`.toLowerCase().includes(q)));
      };
      const load = async () => { all = await App.get(`/reports${type ? `?type=${type}` : ''}`); draw(); };
      App.$('#rp-q').oninput = App.debounce(draw, 150);
      App.$('#rp-type').onchange = (e) => { type = e.target.value; load(); };
      App.bindReportList(App.$('#rp-list'));
      await load();
    },
  });

  async function renderDoc(el, id) {
    const r = await App.get(`/reports/${id}`);
    const s = App.state.settings;
    const canEdit = App.can('relatorios', 'edit') && (App.isAdmin() || r.author_id === App.state.user.id);
    const docLogo = App.brand('document');
    el.innerHTML = `
      <a class="crumb" href="#/relatorios">${icon('chevL', 'sm')} Relatórios</a>
      <div class="page-head"><div><h1 style="font-size:30px">${esc(r.title)}</h1><div class="sub">${esc(App.DICT.reportType[r.type] || r.type)} · ${esc(r.patient_name)}</div></div>
        <div class="actions">
          <button class="btn" id="rd-print">${icon('print')} Imprimir / PDF</button>
          ${canEdit ? `<button class="btn primary" id="rd-edit">${icon('edit')} Editar</button>` : ''}
        </div></div>
      <article class="report-doc">
        <div class="rd-head">
          ${docLogo ? `<img class="wide" src="${esc(docLogo)}" alt="">` : `<img src="img/logo.svg" alt=""><div><div class="serif" style="font-size:22px;font-weight:600">${esc(s.clinic_name)}</div><div class="faint brand-caps" style="color:var(--gold)">${esc(s.tagline)}</div></div>`}
          <div style="margin-left:auto;text-align:right;font-size:12px" class="faint">${[s.phone, s.email, s.address].filter(Boolean).map(esc).join('<br>')}</div>
        </div>
        <h2>${esc(App.DICT.reportType[r.type] || '')}</h2>
        <div class="rd-meta"><span><b>Paciente:</b> ${esc(r.patient_name)}</span>${r.session_date ? `<span><b>Data:</b> ${App.fmtDate(r.session_date)}</span>` : ''}
          <span><b>Profissional:</b> ${esc(r.author_name || '—')}${r.author_register ? ` — ${esc(r.author_register)}` : ''}</span>
          ${r.private ? `<span class="no-print" style="color:var(--gold)">${icon('lock', 'sm')} Privado</span>` : ''}</div>
        <div class="rd-content">${esc(r.content)}</div>
        ${['relatorio', 'laudo', 'parecer', 'declaracao', 'avaliacao'].includes(r.type) ? `<div class="rd-sign"><hr>${esc(r.author_name || '')}<br>${esc(r.author_title || 'Psicóloga')}${r.author_register ? ` · ${esc(r.author_register)}` : ''}</div>` : ''}
        <div class="faint no-print" style="margin-top:36px;font-size:12px;border-top:1px solid var(--border);padding-top:12px">Criado em ${App.fmtDateTime(r.created_at)}${r.updated_at !== r.created_at ? ` · atualizado em ${App.fmtDateTime(r.updated_at)}` : ''}</div>
      </article>`;
    App.$('#rd-print').onclick = () => window.print();
    const eb = App.$('#rd-edit'); if (eb) eb.onclick = () => App.openReportEditor(r, () => App.dispatch());
  }

  App.openReportEditor = async (r, onSaved) => {
    r = r || {};
    const editing = !!r.id;
    if (!App.can('pacientes') && !editing && !r.patient_id) return App.toast('Para criar relatórios, é necessário acesso ao cadastro de pacientes.', 'err');
    const pOpts = App.can('pacientes') ? await App.patientOptions(r.patient_id) : null;
    const body = `<form id="rp-form" class="grid-3">
      ${pOpts ? App.selectField('Paciente *', 'patient_id', pOpts, { cls: 'span-2', attrs: `required ${editing ? 'disabled' : ''}` }) : `<input type="hidden" name="patient_id" value="${esc(r.patient_id)}">`}
      ${App.selectField('Tipo de documento', 'type', App.options(App.DICT.reportType, r.type || 'evolucao'))}
      ${App.field('Título *', 'title', r.title, { cls: 'span-2', attrs: 'required', ph: 'Ex.: Sessão 12 — elaboração do luto' })}
      ${App.field('Data da sessão / documento', 'session_date', r.session_date || App.isoDate(new Date()), { type: 'date' })}
      <div class="field span-3"><label style="display:flex;justify-content:space-between;align-items:center">Conteúdo
        <button type="button" class="btn sm ghost" id="rp-tpl">${icon('layers', 'sm')} Inserir modelo</button></label>
        <textarea class="textarea editor" name="content" placeholder="Escreva aqui o registro…">${esc(r.content ?? TEMPLATES[r.type || 'evolucao'])}</textarea></div>
      <label class="check span-3" style="padding:12px 14px;border-radius:12px;border:1px solid color-mix(in srgb,var(--gold) 40%,var(--border))">
        <input type="checkbox" name="private" ${r.private ? 'checked' : ''}> ${icon('lock', 'sm')} <span><b>Privado</b> — somente eu e a administração poderemos ver este registro (indicado para relatos pessoais e anotações de processo).</span></label>
    </form>`;
    App.modal({
      title: editing ? 'Editar registro' : 'Novo registro clínico', icon: 'file', size: 'xwide', body,
      foot: `${editing ? `<button class="btn danger left" id="rp-del">${icon('trash')} Excluir</button>` : `<span class="left faint" style="font-size:12.5px;display:flex;gap:6px;align-items:center">${icon('lock', 'sm')} Salvo com criptografia</span>`}
        <button class="btn" data-close>Cancelar</button><button class="btn primary" id="rp-save">${icon('check')} Salvar</button>`,
      onMount(m, close) {
        const f = m.querySelector('#rp-form');
        const ta = f.querySelector('textarea');
        const typeSel = f.querySelector('[name=type]');
        let pristine = !editing;
        ta.addEventListener('input', () => { pristine = false; });
        typeSel.onchange = () => { if (pristine || !ta.value.trim()) { ta.value = TEMPLATES[typeSel.value] || ''; pristine = true; } };
        m.querySelector('#rp-tpl').onclick = () => { ta.value = `${ta.value}${ta.value ? '\n\n' : ''}${TEMPLATES[typeSel.value] || ''}`; ta.focus(); };
        m.querySelector('#rp-save').onclick = async () => {
          if (!f.reportValidity()) return;
          const d = App.formData(f);
          try {
            const res = await App.busy(m.querySelector('#rp-save'), () => (editing ? App.put(`/reports/${r.id}`, d) : App.post('/reports', d)));
            close(); App.toast('Registro salvo com segurança.');
            if (onSaved) onSaved(); else App.go(`#/relatorios/${editing ? r.id : res.id}`);
          } catch (ex) { App.handle(ex); }
        };
        const del = m.querySelector('#rp-del');
        if (del) del.onclick = async () => {
          if (!await App.confirm('Excluir registro', 'Este documento será excluído permanentemente. Lembre-se da obrigação de guarda documental (mínimo de 5 anos).', { okText: 'Excluir', danger: true })) return;
          try { await App.del(`/reports/${r.id}`); close(); App.toast('Registro excluído.'); App.go('#/relatorios'); } catch (ex) { App.handle(ex); }
        };
      },
    });
  };
})();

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
      <div class="grow"><div class="t">${esc(r.title)} ${r.private ? `<span title="Privado" style="color:var(--gold)">${icon('lock', 'sm')}</span>` : ''}${r.audio_count ? ` <span title="Com gravação de áudio" style="color:var(--accent)">${icon('mic', 'sm')}</span>` : ''}</div>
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

  const SIGNED = ['relatorio', 'laudo', 'parecer', 'declaracao', 'avaliacao', 'devolutiva', 'evolucao', 'anamnese'];
  App.reportModel = (r, sig) => ({
    title: App.DICT.reportType[r.type] || 'Documento',
    subtitle: r.title,
    blocks: [
      { t: 'kv', rows: [['Paciente', r.patient_name], ['Data', r.session_date ? App.fmtDate(r.session_date) : App.fmtDate(r.created_at)],
        ['Profissional', `${r.author_name || '—'}${r.author_register ? ` — ${r.author_register}` : ''}`]] },
      { t: 'p', text: r.content },
      ...(r.audios && r.audios.length ? [{ t: 'note', text: `Gravação em áudio da sessão arquivada no prontuário (${r.audios.map((a) => App.fmtDur(a.duration_sec)).join(' + ')}), com consentimento do(a) paciente.` }] : []),
    ],
    sign: SIGNED.includes(r.type) ? { name: r.author_name || '', title: App.Doc.profTitle(r.author_title), register: r.author_register, image: sig || null,
      place: ['relatorio', 'laudo', 'parecer', 'declaracao', 'avaliacao'].includes(r.type) ? `${App.Doc.city() ? `${App.Doc.city()}, ` : ''}${App.Doc.longDate(r.session_date || r.created_at)}.` : '' } : null,
    footer: 'Documento sigiloso do prontuário psicológico. Uso restrito à finalidade a que se destina (Resoluções CFP nº 01/2009 e nº 06/2019).',
    filename: `${App.DICT.reportType[r.type] || 'Documento'} - ${r.patient_name} - ${String(r.session_date || r.created_at).slice(0, 10)}`,
  });

  async function renderDoc(el, id) {
    const [r, audios] = await Promise.all([App.get(`/reports/${id}`), App.get(`/reports/${id}/audios`)]);
    r.audios = audios;
    const mine = r.author_id === App.state.user.id;
    const sig = mine ? await App.Doc.mySignature() : null;
    const canEdit = App.can('relatorios', 'edit') && (App.isAdmin() || mine);
    el.innerHTML = `
      <a class="crumb" href="#/relatorios">${icon('chevL', 'sm')} Relatórios</a>
      <div class="page-head"><div><h1 style="font-size:30px">${esc(r.title)}</h1><div class="sub">${esc(App.DICT.reportType[r.type] || r.type)} · <a href="#/pacientes/${r.patient_id}">${esc(r.patient_name)}</a>
          ${r.private ? ` · <span style="color:var(--gold)">${icon('lock', 'sm')} Privado</span>` : ''}</div></div>
        <div class="actions">
          ${canEdit ? `<button class="btn primary" id="rd-edit">${icon('edit')} Editar</button>` : ''}
        </div></div>
      <div id="rd-bar">${App.Doc.exportBar(`<button class="btn ghost" id="rd-compiled">${icon('book')} Relatório do paciente</button>`)}</div>
      ${App.Doc.render(App.reportModel(r, sig))}
      <div class="card card-pad no-print rd-audios">
        <div class="rd-audios-h"><h3>${icon('mic')} Gravações da sessão</h3>
          ${canEdit ? `<button class="btn sm" id="rd-rec">${icon('mic', 'sm')} Gravar áudio</button>` : ''}</div>
        ${audios.length ? App.audioListHTML(audios, canEdit) : '<p class="faint" style="margin:0;font-size:13px">Nenhuma gravação anexada a este registro.</p>'}
        ${mine && !sig && r.type !== 'registro' ? `<div class="info-banner" style="margin:14px 0 0">${icon('pen', 'sm')}<span>Cadastre sua assinatura para que ela apareça automaticamente nos documentos. <button class="btn sm ghost" id="rd-sig">Cadastrar assinatura</button></span></div>` : ''}
        <div class="faint" style="margin-top:14px;font-size:12px">Criado em ${App.fmtDateTime(r.created_at)}${r.updated_at !== r.created_at ? ` · atualizado em ${App.fmtDateTime(r.updated_at)}` : ''}</div>
      </div>`;
    App.Doc.bindExport(App.$('#rd-bar'), () => App.reportModel(r, sig));
    App.$('#rd-compiled').onclick = () => App.openPatientReportPicker({ id: r.patient_id });
    const eb = App.$('#rd-edit'); if (eb) eb.onclick = () => App.openReportEditor(r, () => App.dispatch());
    const rb = App.$('#rd-rec'); if (rb) rb.onclick = () => App.openRecorderFor(r, () => App.dispatch());
    const sb = App.$('#rd-sig'); if (sb) sb.onclick = () => App.Doc.openSignatureSetup(() => App.dispatch());
    App.bindAudioList(el.querySelector('.rd-audios'), () => App.dispatch());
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
      <div class="span-3" id="rp-rec"></div>
      <div class="field span-3"><label class="rp-ctl">Conteúdo
        <span class="rp-tools"><span class="ia-tools" id="rp-ia"></span><button type="button" class="btn sm ghost" id="rp-tpl">${icon('layers', 'sm')} Inserir modelo</button></span></label>
        <div class="ia-hint faint" id="rp-ia-hint" hidden>${icon('sparkle', 'sm')} Escreva ou dite livremente — tópicos soltos, fora de ordem — e clique em <b>Organizar com IA</b> para montar a evolução no modelo padrão.</div>
        <textarea class="textarea editor" name="content" placeholder="Escreva aqui o registro…">${esc(r.content ?? TEMPLATES[r.type || 'evolucao'])}</textarea></div>
      ${editing && r.audios && r.audios.length ? `<div class="span-3 rp-saved"><div class="faint" style="font-size:12.5px;margin-bottom:6px">${icon('mic', 'sm')} Gravações já salvas neste registro</div>${App.audioListHTML(r.audios, true)}</div>` : ''}
      <label class="check span-3" style="padding:12px 14px;border-radius:12px;border:1px solid color-mix(in srgb,var(--gold) 40%,var(--border))">
        <input type="checkbox" name="private" ${r.private ? 'checked' : ''}> ${icon('lock', 'sm')} <span><b>Privado</b> — somente eu e a administração poderemos ver este registro (indicado para relatos pessoais e anotações de processo).</span></label>
    </form>`;
    let ctl = null; let iaStop = null;
    App.modal({
      title: editing ? 'Editar registro' : 'Novo registro clínico', icon: 'file', size: 'xwide', body,
      foot: `${editing ? `<button class="btn danger left" id="rp-del">${icon('trash')} Excluir</button>` : `<span class="left faint" style="font-size:12.5px;display:flex;gap:6px;align-items:center">${icon('lock', 'sm')} Salvo com criptografia</span>`}
        <button class="btn" data-close>Cancelar</button><button class="btn primary" id="rp-save">${icon('check')} Salvar</button>`,
      beforeClose: async () => !(ctl && (ctl.busy() || ctl.pending().length)) || App.confirm('Gravação não salva', 'Há uma gravação de áudio que ainda não foi salva. Deseja sair e descartá-la?', { okText: 'Sair sem salvar', danger: true }),
      onClose: () => { if (ctl) ctl.destroy(); if (iaStop) iaStop(); },
      onMount(m, close) {
        const f = m.querySelector('#rp-form');
        const ta = f.querySelector('textarea');
        const typeSel = f.querySelector('[name=type]');
        let pristine = !editing;
        ta.addEventListener('input', () => { pristine = false; });
        // gravação de áudio: disponível em todos os tipos, aberta por padrão nas evoluções
        const recHost = m.querySelector('#rp-rec');
        const insertAtCursor = (txt) => {
          const a = ta.selectionStart ?? ta.value.length; const before = ta.value.slice(0, a);
          const pre = before && !before.endsWith('\n') ? '\n' : '';
          ta.setRangeText(pre + txt, a, ta.selectionEnd ?? a, 'end'); ta.focus(); pristine = false;
        };
        const mountRec = () => { if (!ctl) ctl = App.SessionRecorder(recHost, { onMark: insertAtCursor }); };
        const showRecToggle = () => {
          if (ctl) return;
          if (typeSel.value === 'evolucao') { mountRec(); return; }
          recHost.innerHTML = `<button type="button" class="btn sm ghost">${icon('mic', 'sm')} Gravar áudio da sessão</button>`;
          recHost.firstElementChild.onclick = mountRec;
        };
        showRecToggle();
        let iaCtl = null;
        const patSel = f.querySelector('[name=patient_id]');
        App.mountIATools(m.querySelector('#rp-ia'), { ta, getType: () => typeSel.value, getPatient: () => patSel && patSel.value, onChange: () => { pristine = false; } })
          .then((c) => { iaCtl = c; const h = m.querySelector('#rp-ia-hint'); if (h && App.state.ia && App.state.ia.enabled) h.hidden = typeSel.value !== 'evolucao'; });
        iaStop = () => iaCtl && iaCtl.stop && iaCtl.stop();
        typeSel.onchange = () => {
          if (pristine || !ta.value.trim()) { ta.value = TEMPLATES[typeSel.value] || ''; pristine = true; }
          showRecToggle(); if (iaCtl) iaCtl.refresh();
          const h = m.querySelector('#rp-ia-hint'); if (h && App.state.ia && App.state.ia.enabled) h.hidden = typeSel.value !== 'evolucao';
        };
        m.querySelector('#rp-tpl').onclick = () => { ta.value = `${ta.value}${ta.value ? '\n\n' : ''}${TEMPLATES[typeSel.value] || ''}`; ta.focus(); };
        const saved = m.querySelector('.rp-saved'); if (saved) App.bindAudioList(saved, (aid) => { const it = saved.querySelector(`[data-audio="${aid}"]`); if (it) it.remove(); r.audios = r.audios.filter((a) => a.id !== aid); });
        let createdId = editing ? r.id : null;
        const saveBtn = m.querySelector('#rp-save');
        saveBtn.onclick = async () => {
          if (!f.reportValidity()) return;
          if (ctl && ctl.busy()) await ctl.stop();
          const d = App.formData(f);
          const label = saveBtn.innerHTML;
          saveBtn.disabled = true; saveBtn.innerHTML = '<span class="spinner"></span> Salvando…';
          try {
            if (createdId) await App.put(`/reports/${createdId}`, d);
            else createdId = (await App.post('/reports', d)).id;
            if (ctl && ctl.pending().length) {
              await ctl.saveTo(createdId, (fr, left) => { saveBtn.innerHTML = `<span class="spinner"></span> Enviando áudio${left > 1 ? ` (${left})` : ''} ${Math.round(fr * 100)}%`; });
            }
            close(); App.toast('Registro salvo com segurança.');
            if (onSaved) onSaved(); else App.go(`#/relatorios/${createdId}`);
          } catch (ex) {
            App.handle(ex);
            if (createdId && !editing) App.toast('O texto foi salvo; tente salvar novamente para enviar a gravação.', 'err');
          } finally { saveBtn.disabled = false; saveBtn.innerHTML = label; }
        };
        const del = m.querySelector('#rp-del');
        if (del) del.onclick = async () => {
          if (!await App.confirm('Excluir registro', 'Este documento e suas gravações serão excluídos permanentemente. Lembre-se da obrigação de guarda documental (mínimo de 5 anos).', { okText: 'Excluir', danger: true })) return;
          try { await App.del(`/reports/${r.id}`); close(); App.toast('Registro excluído.'); App.go('#/relatorios'); } catch (ex) { App.handle(ex); }
        };
      },
    });
  };
})();

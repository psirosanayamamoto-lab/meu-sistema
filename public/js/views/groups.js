/* Clientes › Grupos (terapêuticos, empresas, famílias, oficinas) */
'use strict';
(function () {
  const { esc, icon } = App;

  App.route('grupos', {
    allowed: () => App.can('pacientes'),
    async render(el) {
      const canEdit = App.can('pacientes', 'edit');
      el.innerHTML = `${App.pageHead('Grupos', 'Grupos terapêuticos, programas para empresas, famílias e oficinas.',
        canEdit ? `<button class="btn primary" id="gr-new">${icon('plus')} Novo grupo</button>` : '', '<a href="#/pacientes">Clientes</a>')}
        <div class="grid cols-3" id="gr-list"></div>`;
      const load = async () => {
        const list = await App.get('/groups');
        App.$('#gr-list').innerHTML = list.length ? list.map((g) => `
          <div class="card group-card ${g.active ? '' : 'off'}" data-g="${g.id}">
            <div class="gc-top"><span class="badge plain" style="--c:var(--gold)">${esc(App.DICT.groupKind[g.kind] || g.kind)}</span>${g.active ? '' : '<span class="badge plain">Encerrado</span>'}</div>
            <h3>${esc(g.name)}</h3>
            ${g.description ? `<p class="muted">${esc(g.description)}</p>` : ''}
            <div class="gc-meta">
              ${g.schedule ? `<span>${icon('clock', 'sm')} ${esc(g.schedule)}</span>` : ''}
              ${g.professional_name ? `<span><i class="dot" style="background:${esc(g.professional_color || 'var(--accent)')}"></i>${esc(g.professional_name)}</span>` : ''}
              <span>${icon('calendar', 'sm')} ${g.next_session ? `Próximo: ${App.relDay(g.next_session)}` : 'Sem encontro agendado'}</span>
            </div>
            <div class="gc-members">${g.members.slice(0, 7).map((m) => `<span class="avatar sm" title="${esc(m.social_name || m.name)}" style="--c:${App.PALETTE[m.id % App.PALETTE.length]}">${esc(App.initials(m.social_name || m.name))}</span>`).join('')}
              ${g.members.length > 7 ? `<span class="faint">+${g.members.length - 7}</span>` : ''}<span class="faint" style="margin-left:auto">${g.member_count} participante(s)</span></div>
          </div>`).join('') : `<div class="card card-pad" style="grid-column:1/-1">${App.empty('users', 'Nenhum grupo cadastrado ainda.')}</div>`;
        App.$('#gr-list').onclick = (e) => { const c = e.target.closest('[data-g]'); if (c) openGroup(list.find((x) => x.id === Number(c.dataset.g)), load); };
      };
      const nb = App.$('#gr-new'); if (nb) nb.onclick = () => openGroup(null, load);
      await load();
    },
  });

  async function openGroup(g, onSaved) {
    g = g || { kind: 'terapeutico', active: 1, members: [] };
    const canEdit = App.can('pacientes', 'edit');
    const patients = await App.get('/patients');
    const sel = new Set(g.members.map((m) => m.id));
    const seesAll = App.isAdmin() || App.state.user.permissions.scope === 'all';
    const body = `<form id="gr-form" class="grid-2">
      ${App.field('Nome do grupo *', 'name', g.name, { cls: 'span-2', attrs: 'required' })}
      ${App.selectField('Tipo', 'kind', App.options(App.DICT.groupKind, g.kind))}
      ${App.field('Dia e horário', 'schedule', g.schedule, { ph: 'Ex.: Quintas, 19h' })}
      ${seesAll ? App.selectField('Profissional responsável', 'professional_id', App.profOptions(g.professional_id || App.state.user.id)) : ''}
      <label class="check ${seesAll ? '' : 'span-2'}" style="align-self:end"><input type="checkbox" name="active" ${g.active ? 'checked' : ''}> Grupo ativo</label>
      ${App.areaField('Descrição / objetivo', 'description', g.description, { cls: 'span-2', rows: 2 })}
      <div class="field span-2"><label>Participantes <span class="faint" id="gr-count">(${sel.size})</span></label>
        <div class="input-icon">${icon('search')}<input class="input" id="gr-q" placeholder="Filtrar pacientes…"></div>
        <div class="pick-list" id="gr-pick">${patients.map((p) => `<label class="pick" data-n="${esc((p.social_name || p.name).toLowerCase())}"><input type="checkbox" value="${p.id}" ${sel.has(p.id) ? 'checked' : ''}><span>${esc(p.social_name || p.name)}</span>${App.badge(App.DICT.patientStatus, p.status)}</label>`).join('')}</div></div>
    </form>`;
    App.modal({
      title: g.id ? 'Editar grupo' : 'Novo grupo', icon: 'users', size: 'wide', body,
      foot: `${g.id && canEdit ? `<button class="btn danger left" id="gr-del">${icon('trash')} Excluir</button>` : ''}${g.id ? `<a class="btn" href="#/agenda" id="gr-ag">${icon('calendar')} Agendar encontro</a>` : ''}
        <button class="btn" data-close>Cancelar</button>${canEdit ? `<button class="btn primary" id="gr-save">${icon('check')} Salvar</button>` : ''}`,
      onMount(m, close) {
        const f = m.querySelector('#gr-form');
        m.querySelector('#gr-q').oninput = (e) => { const q = e.target.value.toLowerCase(); m.querySelectorAll('.pick').forEach((x) => { x.hidden = !x.dataset.n.includes(q); }); };
        m.querySelector('#gr-pick').onchange = () => { m.querySelector('#gr-count').textContent = `(${m.querySelectorAll('#gr-pick input:checked').length})`; };
        const ag = m.querySelector('#gr-ag');
        if (ag) ag.onclick = (e) => { e.preventDefault(); close(); App.openAppointment({ group_id: g.id, title: g.name, type: 'grupo', professional_id: g.professional_id }, onSaved); };
        const sv = m.querySelector('#gr-save');
        if (sv) sv.onclick = async () => {
          if (!f.reportValidity()) return;
          const d = App.formData(f); delete d.undefined;
          d.member_ids = [...m.querySelectorAll('#gr-pick input:checked')].map((x) => Number(x.value));
          try { await App.busy(sv, () => (g.id ? App.put(`/groups/${g.id}`, d) : App.post('/groups', d))); App.invalidateLookups(); close(); App.toast('Grupo salvo.'); onSaved(); } catch (ex) { App.handle(ex); }
        };
        const del = m.querySelector('#gr-del');
        if (del) del.onclick = async () => {
          if (!await App.confirm('Excluir grupo', 'O grupo será removido (os cadastros dos participantes são mantidos).', { okText: 'Excluir', danger: true })) return;
          try { await App.del(`/groups/${g.id}`); App.invalidateLookups(); close(); App.toast('Grupo excluído.'); onSaved(); } catch (ex) { App.handle(ex); }
        };
      },
    });
  }
})();

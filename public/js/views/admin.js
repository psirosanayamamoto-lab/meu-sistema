/* Administração: equipe e permissões, auditoria, identidade visual */
'use strict';
(function () {
  const { esc, icon } = App;
  const LEVEL_LABEL = { none: 'Bloqueado', view: 'Visualizar', edit: 'Editar' };
  const COLORS = ['#5e7152', '#a28f6f', '#4f9a7f', '#4b9fe0', '#c98a6b', '#8b6fb3', '#d07a8f', '#6f7f8f'];

  async function meta() { if (!App.state.meta) App.state.meta = await App.get('/meta'); return App.state.meta; }

  App.permSummary = (perms) => {
    const m = App.state.meta;
    const list = m ? m.permissions : Object.keys(perms).filter((k) => k !== 'scope').map((k) => ({ key: k, label: k }));
    return list.map((p) => `<span class="${perms[p.key] || 'none'}" title="${esc(LEVEL_LABEL[perms[p.key] || 'none'])}">${perms[p.key] === 'none' || !perms[p.key] ? '✕' : perms[p.key] === 'edit' ? '✎' : '◉'} ${esc(p.label)}</span>`).join('')
      + `<span>${perms.scope === 'all' ? 'Todos os pacientes' : 'Só pacientes vinculados'}</span>`;
  };

  /* ---------- Equipe ---------- */
  App.route('equipe', {
    allowed: App.isAdmin,
    async render(el) {
      await meta();
      const users = await App.get('/users');
      el.innerHTML = `
        <div class="page-head"><div><h1>Equipe e acessos</h1><div class="sub">Cada pessoa tem login e senha próprios. Você decide exatamente quais funções e campos cada uma pode ver ou editar.</div></div>
          <div class="actions"><button class="btn primary" id="us-new">${icon('plus')} Liberar novo acesso</button></div></div>
        <div class="grid cols-3">${users.map((u) => `
          <div class="card user-card" data-id="${u.id}" style="${u.active ? '' : 'opacity:.55'}">
            <div class="top"><div class="avatar" style="--c:${esc(u.color)}">${esc(App.initials(u.name))}</div>
              <div style="min-width:0;flex:1"><b>${esc(u.name)}</b><span>${esc(u.title || (u.role === 'admin' ? 'Administração' : 'Colaborador(a)'))}${u.register_number ? ` · ${esc(u.register_number)}` : ''}</span></div>
              ${u.role === 'admin' ? '<span class="badge" style="--c:var(--gold)">Admin</span>' : u.active ? '<span class="badge" style="--c:var(--teal)">Ativo</span>' : '<span class="badge" style="--c:var(--text-3)">Desativado</span>'}</div>
            <div class="faint" style="font-size:12.5px">${esc(u.email)} · ${u.last_login ? `último acesso ${App.fmtDateTime(u.last_login)}` : 'nunca acessou'}</div>
            ${u.role === 'admin' ? '<div class="perm-dots"><span class="edit">Acesso total a todas as funções</span></div>' : `<div class="perm-dots">${App.permSummary(u.permissions)}</div>`}
          </div>`).join('')}</div>`;
      App.$('#us-new').onclick = () => App.openUserForm(null, App.dispatch);
      el.querySelector('.grid').onclick = (e) => { const c = e.target.closest('.user-card'); if (c) App.openUserForm(users.find((u) => u.id === Number(c.dataset.id)), App.dispatch); };
    },
  });

  const genPassword = () => {
    const a = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ'; const n = '23456789';
    const r = (s) => s[crypto.getRandomValues(new Uint32Array(1))[0] % s.length];
    return [...Array(7)].map(() => r(a)).join('') + r(n) + r(n) + r('!@#$%');
  };

  App.openUserForm = async (u, onSaved) => {
    const m0 = await meta();
    u = u || { role: 'colaborador', color: COLORS[1 + Math.floor(Math.random() * (COLORS.length - 1))], permissions: { ...m0.presets.secretaria.permissions } };
    const editing = !!u.id;
    const self = editing && u.id === App.state.user.id;
    let perms = { ...u.permissions };
    const groups = [...new Set(m0.permissions.map((p) => p.group))];

    const body = `<form id="us-form" class="grid-2">
      <div class="form-section">Dados do usuário</div>
      ${App.field('Nome completo *', 'name', u.name, { attrs: 'required' })}
      ${App.field('E-mail de acesso *', 'email', u.email, { type: 'email', attrs: 'required autocomplete="off"' })}
      ${App.field('Função / cargo', 'title', u.title, { ph: 'Ex.: Psicóloga parceira, Secretária' })}
      ${App.field('Registro profissional', 'register_number', u.register_number, { ph: 'Ex.: CRP 06/123456' })}
      ${App.field('CPF (para recibos)', 'cpf', u.cpf, { ph: '000.000.000-00' })}
      ${App.field('Repasse ao profissional (%)', 'split_percent', u.split_percent || '', { type: 'number', attrs: 'min="0" max="100" step="0.5"', hint: 'Percentual dos recebimentos destinado a este(a) profissional.' })}
      ${!editing ? `<div class="field span-2"><label>Senha inicial *</label><div style="display:flex;gap:8px">
        <input class="input" name="password" value="${genPassword()}" required minlength="8" autocomplete="off" style="font-family:monospace">
        <button type="button" class="btn" id="us-gen" title="Gerar outra">${icon('sparkle')}</button></div>
        <span class="hint">Envie esta senha à pessoa por um canal seguro. No primeiro acesso, o sistema pedirá que ela crie uma senha pessoal.</span></div>` : ''}
      <div class="field"><label>Cor na agenda</label><div style="display:flex;gap:8px;flex-wrap:wrap" id="us-colors">${COLORS.map((c) => `<button type="button" data-c="${c}" style="width:28px;height:28px;border-radius:9px;border:2px solid ${c === u.color ? 'var(--text)' : 'transparent'};background:${c};cursor:pointer"></button>`).join('')}</div><input type="hidden" name="color" value="${esc(u.color)}"></div>
      <div class="field"><label>Tipo de acesso</label><select class="select" name="role" ${self ? 'disabled' : ''}>
        <option value="colaborador" ${u.role !== 'admin' ? 'selected' : ''}>Colaborador(a) / parceiro(a) — acesso controlado</option>
        <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Administração — acesso total</option></select></div>
      ${editing && !self ? `<label class="check span-2"><input type="checkbox" name="active" ${u.active ? 'checked' : ''}> Acesso ativo (desmarque para bloquear o login imediatamente)</label>` : ''}
    </form>
    <div id="perm-area"></div>`;

    const drawPerms = (role) => {
      const area = App.$('#perm-area');
      if (role === 'admin') { area.innerHTML = `<div class="sensitive-banner">${icon('shield')}<span>Administradores têm acesso total, inclusive a relatórios sigilosos, auditoria e gestão de acessos.</span></div>`; return; }
      area.innerHTML = `
        <div class="form-section" style="margin-top:6px">Permissões de acesso</div>
        <div style="margin:10px 0 4px" class="label">Aplicar modelo pronto</div>
        <div class="chip-row" id="presets">${Object.entries(m0.presets).map(([k, p]) => `<button type="button" class="chip" data-p="${k}">${esc(p.label)}</button>`).join('')}</div>
        <div class="perm-group">Abrangência</div>
        <div class="seg" id="scope" style="display:grid;grid-template-columns:1fr 1fr">${m0.scopes.map((s) => `<button type="button" data-v="${s.value}" class="${perms.scope === s.value ? 'on' : ''}">${esc(s.label)}</button>`).join('')}</div>
        ${groups.map((g) => `<div class="perm-group">${g === 'Sigiloso' ? icon('lock', 'sm') : ''} ${esc(g)}</div>
          ${m0.permissions.filter((p) => p.group === g).map((p) => `
            <div class="perm-row ${p.sensitive ? 'sensitive' : ''}">
              <div class="info"><b>${p.sensitive ? icon('lock', 'sm') : ''}${esc(p.label)}</b><span>${esc(p.desc)}</span></div>
              <div class="seg perm-seg" data-k="${p.key}">${p.levels.map((l) => `<button type="button" data-v="${l}" class="${(perms[p.key] || 'none') === l ? 'on' : ''}">${LEVEL_LABEL[l]}</button>`).join('')}</div>
            </div>`).join('')}`).join('')}`;
      area.onclick = (e) => {
        const pr = e.target.closest('[data-p]');
        if (pr) { perms = { ...m0.presets[pr.dataset.p].permissions }; drawPerms('colaborador'); App.toast(`Modelo "${m0.presets[pr.dataset.p].label}" aplicado. Ajuste o que precisar.`); return; }
        const b = e.target.closest('.seg button'); if (!b) return;
        const seg = b.parentElement;
        if (seg.id === 'scope') perms.scope = b.dataset.v;
        else {
          perms[seg.dataset.k] = b.dataset.v;
          if (seg.dataset.k.startsWith('pacientes.') && b.dataset.v !== 'none' && (perms.pacientes || 'none') === 'none') { perms.pacientes = 'view'; drawPerms('colaborador'); App.toast('O cadastro de pacientes foi liberado para visualização, pois é necessário para acessar esses campos.'); return; }
        }
        seg.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x === b));
      };
    };

    App.modal({
      title: editing ? `Acesso de ${u.name.split(' ')[0]}` : 'Liberar novo acesso', icon: 'shield', size: 'wide', body,
      foot: `${editing ? `<div class="left" style="display:flex;gap:8px"><button class="btn" id="us-pw">${icon('key')} Redefinir senha</button>${!self ? `<button class="btn" id="us-kick" title="Desconecta todos os dispositivos">${icon('logout')} Encerrar sessões</button>` : ''}</div>` : ''}
        <button class="btn" data-close>Cancelar</button><button class="btn primary" id="us-save">${icon('check')} ${editing ? 'Salvar alterações' : 'Criar acesso'}</button>`,
      onMount(m, close) {
        const f = m.querySelector('#us-form');
        drawPerms(u.role);
        f.querySelector('[name=role]').onchange = (e) => drawPerms(e.target.value);
        m.querySelector('#us-colors').onclick = (e) => {
          const b = e.target.closest('[data-c]'); if (!b) return;
          f.querySelector('[name=color]').value = b.dataset.c;
          m.querySelectorAll('#us-colors button').forEach((x) => { x.style.borderColor = x === b ? 'var(--text)' : 'transparent'; });
        };
        const gen = m.querySelector('#us-gen'); if (gen) gen.onclick = () => { f.querySelector('[name=password]').value = genPassword(); };
        m.querySelector('#us-save').onclick = async () => {
          if (!f.reportValidity()) return;
          const d = App.formData(f);
          if (self) d.role = 'admin';
          d.permissions = perms;
          try {
            await App.busy(m.querySelector('#us-save'), () => (editing ? App.put(`/users/${u.id}`, d) : App.post('/users', d)));
            close(); await App.refreshProfessionals();
            if (!editing) {
              App.modal({ title: 'Acesso criado', icon: 'check', body: `<p style="margin:0">Envie estes dados a <b>${esc(d.name)}</b> por um canal seguro:</p>
                <div class="card card-pad" style="font-family:monospace;font-size:14px;background:var(--surface-2)">Endereço: ${esc(location.origin)}<br>E-mail: ${esc(d.email)}<br>Senha inicial: ${esc(d.password)}</div>
                <p class="faint" style="margin:0;font-size:12.5px">Por segurança, esta senha não será exibida novamente. No primeiro acesso, será solicitada a troca.</p>`, foot: '<button class="btn primary" data-close>Entendi</button>' });
            } else App.toast('Acesso atualizado.');
            onSaved && onSaved();
          } catch (ex) { App.handle(ex); }
        };
        const pw = m.querySelector('#us-pw');
        if (pw) pw.onclick = async () => {
          const np = genPassword();
          if (!await App.confirm('Redefinir senha', `A nova senha temporária será: ${np}  — anote antes de confirmar. A pessoa será desconectada e deverá criar uma nova senha no próximo acesso.`, { okText: 'Redefinir' })) return;
          try { await App.post(`/users/${u.id}/password`, { password: np }); App.toast('Senha redefinida. Envie a senha temporária com segurança.'); } catch (ex) { App.handle(ex); }
        };
        const kick = m.querySelector('#us-kick');
        if (kick) kick.onclick = async () => { try { await App.del(`/users/${u.id}/sessions`); App.toast('Sessões encerradas em todos os dispositivos.'); } catch (ex) { App.handle(ex); } };
      },
    });
  };

  /* ---------- Auditoria ---------- */
  const ACTIONS = {
    login: 'Entrou no sistema', login_falhou: 'Tentativa de login sem sucesso', senha_alterada: 'Alterou a própria senha', senha_redefinida: 'Redefiniu senha de usuário',
    usuario_criado: 'Criou acesso', permissoes_alteradas: 'Alterou acesso/permissões', sessoes_encerradas: 'Encerrou sessões de usuário',
    paciente_criado: 'Cadastrou paciente', paciente_alterado: 'Alterou cadastro de paciente', paciente_excluido: 'Excluiu paciente', ficha_clinica_visualizada: 'Abriu ficha com dados clínicos',
    agendamento_criado: 'Criou agendamento', agendamento_alterado: 'Alterou agendamento', agendamento_excluido: 'Excluiu agendamento',
    backup_exportado: 'Baixou cópia de segurança', exportacao_completa: 'Exportou todos os dados', restauracao_agendada: 'Agendou restauração de cópia', restauracao_cancelada: 'Cancelou restauração', backup_configurado: 'Alterou cópias automáticas', backup_automatico_manual: 'Fez cópia automática',
    anamnese_visualizada: 'Abriu anamnese sigilosa', anamnese_criada: 'Iniciou anamnese', anamnese_concluida: 'Concluiu anamnese', anamnese_reaberta: 'Reabriu anamnese', anamnese_excluida: 'Excluiu anamnese',
    audio_gravado: 'Gravou áudio de sessão', audio_ouvido: 'Ouviu gravação de sessão', audio_baixado: 'Baixou gravação de sessão', audio_excluido: 'Excluiu gravação de sessão',
    relatorio_compilado_gerado: 'Gerou relatório compilado do paciente', ia_relatorio_gerado: 'Gerou rascunho de relatório com IA', ia_evolucao_organizada: 'Organizou evolução com IA', documento_emitido: 'Emitiu documento', documento_alterado: 'Alterou documento', documento_excluido: 'Excluiu documento', documento_visualizado: 'Abriu documento emitido', modelo_pdf_enviado: 'Adicionou modelo em PDF', modelo_pdf_removido: 'Removeu modelo em PDF', documento_pdf_enviado: 'Enviou documento para assinatura', documento_pdf_aberto: 'Abriu documento assinado', documento_pdf_anexado: 'Anexou documento assinado', documento_pdf_devolvido: 'Paciente devolveu documento pelo link', documento_pdf_concluido: 'Concluiu registro de documento assinado', documento_pdf_cancelado: 'Cancelou envio para assinatura', documento_pdf_reabrir: 'Reabriu link de assinatura', documento_pdf_excluido: 'Excluiu documento assinado',
    ia_ativada: 'Ativou o assistente de IA', ia_desativada: 'Desativou o assistente de IA', ia_chave_alterada: 'Alterou a chave da IA', assinatura_cadastrada: 'Cadastrou assinatura', assinatura_removida: 'Removeu assinatura',
    relatorio_visualizado: 'Abriu relatório sigiloso', relatorio_criado: 'Criou relatório', relatorio_alterado: 'Editou relatório', relatorio_excluido: 'Excluiu relatório',
    lancamento_criado: 'Criou lançamento', lancamento_alterado: 'Alterou lançamento', lancamento_excluido: 'Excluiu lançamento',
    configuracoes_alteradas: 'Alterou configurações', logotipo_cadastrado: 'Cadastrou logotipo', logotipo_removido: 'Removeu logotipo',
  };
  const SENSITIVE = ['documento_pdf_aberto', 'documento_pdf_excluido', 'documento_excluido', 'ia_relatorio_gerado', 'ia_evolucao_organizada', 'audio_ouvido', 'audio_baixado', 'audio_excluido', 'relatorio_compilado_gerado', 'exportacao_completa', 'restauracao_agendada', 'backup_exportado', 'anamnese_visualizada', 'anamnese_excluida', 'relatorio_visualizado', 'ficha_clinica_visualizada', 'login_falhou', 'relatorio_excluido', 'paciente_excluido'];

  App.route('auditoria', {
    allowed: App.isAdmin,
    async render(el) {
      let sensitive = false; let user = '';
      el.innerHTML = `
        <div class="page-head"><div><h1>Auditoria</h1><div class="sub">Registro de quem acessou o quê e quando — essencial para o sigilo profissional e a LGPD.</div></div></div>
        <div class="toolbar">
          <select class="select" id="au-user" style="width:auto">${App.profOptions('', 'Todos os usuários')}</select>
          <div class="seg" id="au-f"><button class="on" data-s="">Todos os eventos</button><button data-s="1">${icon('lock', 'sm')} Acessos sigilosos</button></div>
        </div>
        <div class="card table-wrap" id="au-list"></div>`;
      const load = async () => {
        const q = new URLSearchParams(); if (sensitive) q.set('sensitive', '1'); if (user) q.set('user_id', user);
        const rows = await App.get(`/audit?${q}`);
        App.$('#au-list').innerHTML = rows.length ? `<table class="table"><thead><tr><th>Data e hora</th><th>Usuário</th><th>Ação</th><th class="hide-sm">Detalhe</th><th class="hide-sm">IP</th></tr></thead><tbody>
          ${rows.map((r) => `<tr><td style="white-space:nowrap">${App.fmtDateTime(r.created_at)}</td><td>${esc(r.user_name || '—')}</td>
            <td>${SENSITIVE.includes(r.action) ? `<span style="color:var(--gold)">${icon('lock', 'sm')}</span> ` : ''}${esc(ACTIONS[r.action] || r.action)}${r.entity_id ? ` <span class="faint">#${r.entity_id}</span>` : ''}</td>
            <td class="hide-sm faint" style="max-width:280px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(r.action === 'permissoes_alteradas' ? '' : r.detail || '')}</td><td class="hide-sm faint">${esc(r.ip || '')}</td></tr>`).join('')}</tbody></table>`
          : App.empty('activity', 'Nenhum evento registrado.');
      };
      App.$('#au-user').onchange = (e) => { user = e.target.value; load(); };
      App.$('#au-f').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; sensitive = !!b.dataset.s; App.$$('#au-f button').forEach((x) => x.classList.toggle('on', x === b)); load(); };
      await load();
    },
  });

  /* ---------- Identidade visual e ajustes ---------- */
  const readFile = (file) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file); });

  /* ---------- Assistente de IA (Claude) ---------- */
  async function drawIA(box) {
    let c;
    try { c = await App.get('/ia/config'); } catch (ex) { box.innerHTML = App.empty('alert', ex.message); return; }
    const keyTxt = c.has_key ? `Chave cadastrada (${esc(c.key_hint)})` : c.env_key ? 'Usando a chave definida no servidor (ANTHROPIC_API_KEY)' : 'Nenhuma chave cadastrada';
    box.innerHTML = `
      <h3 style="margin:0 0 6px;display:flex;gap:10px;align-items:center">${icon('sparkle')} Inteligência artificial nos registros clínicos</h3>
      <p class="muted" style="margin:0 0 14px">Com o assistente ativado, a IA <b>Claude</b> (Anthropic) organiza as anotações soltas ou o ditado de cada sessão no modelo padrão de evolução e redige o relatório psicológico analisando tudo o que já está registrado no prontuário. O texto gerado é sempre um <b>rascunho</b>: nada é salvo ou emitido sem a sua revisão.</p>
      <div class="ia-note">${icon('lock', 'sm')} <div><b>Sigilo e LGPD.</b> Ao usar o assistente, o conteúdo clínico necessário é enviado de forma criptografada à API da Anthropic para processamento. Antes do envio o sistema retira nome, CPF, e-mails e telefones do(a) paciente. Pelos termos comerciais da Anthropic, os dados enviados pela API não são usados para treinar modelos. Recomenda-se informar no contrato terapêutico/termo de consentimento que ferramentas de apoio à escrita podem ser utilizadas, sob responsabilidade técnica da psicóloga (Código de Ética, art. 1º e 9º).</div></div>
      <div class="grid cols-2" style="gap:18px;margin-top:16px">
        <div style="display:grid;gap:12px;align-content:start">
          <label class="check"><input type="checkbox" id="ia-on" ${c.enabled ? 'checked' : ''}> <span><b>Ativar o assistente de IA</b> para as profissionais com acesso aos relatórios</span></label>
          <label class="check"><input type="checkbox" id="ia-dit" ${c.ditado ? 'checked' : ''}> <span>Permitir o <b>ditado</b> (a fala vira texto no editor de registros, pelo reconhecimento de voz do navegador)</span></label>
          <p class="faint" style="font-size:12px;margin:-4px 0 0 28px">O ditado usa o reconhecimento de voz do próprio navegador (no Chrome, processado pelos servidores do Google). Use para ditar as suas anotações após a sessão; evite transcrever a fala do(a) paciente sem consentimento expresso.</p>
          <div class="faint" style="font-size:12px">Modelo utilizado: ${esc(c.model)}</div>
        </div>
        <div style="display:grid;gap:10px;align-content:start">
          <div class="field"><label>Chave da API da Anthropic <span class="faint" style="font-weight:400">— ${keyTxt}</span></label>
            <input class="input" type="password" id="ia-key" autocomplete="off" placeholder="${c.has_key ? 'Digite uma nova chave para substituir' : 'sk-ant-…'}"></div>
          <p class="faint" style="font-size:12px;margin:0">Crie a chave em console.anthropic.com › API Keys. Ela fica guardada criptografada e nunca é exibida de novo.</p>
          <div style="display:flex;gap:8px;flex-wrap:wrap">
            <button class="btn primary sm" id="ia-save">${icon('check', 'sm')} Salvar</button>
            <button class="btn sm" id="ia-test" ${c.has_key || c.env_key ? '' : 'disabled'}>${icon('activity', 'sm')} Testar conexão</button>
            ${c.has_key ? `<button class="btn sm ghost danger" id="ia-rm">${icon('trash', 'sm')} Remover chave</button>` : ''}
          </div>
        </div>
      </div>`;
    const save = async (body, btn, msg) => {
      try { await App.busy(btn, () => App.put('/ia/config', body)); App.state.ia = null; App.toast(msg); drawIA(box); } catch (ex) { App.handle(ex); }
    };
    App.$('#ia-save').onclick = (e) => {
      const key = App.$('#ia-key').value.trim();
      save({ ...(key ? { api_key: key } : {}), enabled: App.$('#ia-on').checked, ditado: App.$('#ia-dit').checked }, e.currentTarget, 'Configuração da IA salva.');
    };
    App.$('#ia-test').onclick = async (e) => {
      try { await App.busy(e.currentTarget, () => App.post('/ia/testar', {})); App.toast('Conexão com a IA funcionando.'); } catch (ex) { App.handle(ex); }
    };
    const rm = App.$('#ia-rm');
    if (rm) rm.onclick = async (e) => {
      if (!await App.confirm('Remover chave', 'O assistente de IA deixará de funcionar até que uma nova chave seja cadastrada.', { okText: 'Remover', danger: true })) return;
      save({ remove_key: true, enabled: false }, e.currentTarget, 'Chave removida.');
    };
  }

  App.route('configuracoes', {
    allowed: App.isAdmin,
    async render(el) {
      const [s, slots] = await Promise.all([App.get('/settings'), App.get('/brand-slots')]);
      const DARK = ['simbolo', 'vertical', 'horizontal', 'selo'];
      el.innerHTML = `
        <div class="page-head"><div><h1>Identidade e ajustes</h1><div class="sub">Sua marca, logotipos e dados da clínica.</div></div></div>
        <div class="card" style="margin-bottom:20px">
          <div class="card-head"><h3>${icon('sparkle')} Kit de logotipos</h3><span class="faint" style="font-size:12.5px">PNG, SVG, JPG ou WEBP · até 3 MB</span></div>
          <div class="card-body">
            <p class="muted" style="margin:0 0 16px">Cadastre cada versão da sua marca uma única vez. O sistema escolhe automaticamente a versão mais adequada para cada lugar — capa de login, menu, ícone do navegador e papel timbrado dos relatórios. Se alguma versão faltar, ele usa a mais próxima disponível.</p>
            <div class="brand-kit">${slots.map((b) => `
              <div class="kit-slot ${s.brand[b.key] ? 'filled' : ''}" data-slot="${b.key}">
                <div class="pv ${DARK.includes(b.key) ? 'dark' : ''}">${s.brand[b.key] ? `<img src="${esc(s.brand[b.key])}" alt="">` : `<div class="none">${icon('upload', 'lg')}<span>Clique para enviar</span></div>`}</div>
                <div class="meta"><b>${esc(b.label)}</b><span>${esc(b.desc)}</span></div>
                <div class="acts"><button class="btn sm" data-up>${icon('upload', 'sm')} ${s.brand[b.key] ? 'Trocar' : 'Enviar'}</button>
                  ${s.brand[b.key] ? `<button class="btn sm ghost danger" data-rm>${icon('trash', 'sm')}</button>` : ''}</div>
              </div>`).join('')}</div>
            <input type="file" id="kit-file" accept="image/png,image/jpeg,image/svg+xml,image/webp" hidden>
          </div>
        </div>
        <form class="grid cols-2" id="cfg-form">
          <div class="card card-pad" style="display:grid;gap:14px;align-content:start">
            <h3 style="margin:0;display:flex;gap:10px;align-items:center">${icon('home')} Marca e capa</h3>
            ${App.field('Nome exibido', 'clinic_name', s.clinic_name)}
            ${App.field('Linha de apoio', 'tagline', s.tagline)}
            ${App.areaField('Frase da capa (tela de login)', 'cover_quote', s.cover_quote, { rows: 2 })}
            <div class="field"><label>Cor principal</label><div style="display:flex;gap:10px;align-items:center">
              <input type="color" name="accent" value="${esc(s.accent)}" style="width:52px;height:40px;border:0;background:none;cursor:pointer">
              <span class="faint" style="font-size:12.5px">Botões, destaques e seleção. Padrão: verde oliva da sua identidade (#5e7152).</span></div></div>
          </div>
          <div class="card card-pad" style="display:grid;gap:14px;align-content:start">
            <h3 style="margin:0;display:flex;gap:10px;align-items:center">${icon('file')} Dados para documentos</h3>
            <p class="faint" style="margin:0;font-size:12.5px">Aparecem no papel timbrado dos relatórios (cabeçalho e rodapé de cada página).</p>
            ${App.field('Título do papel timbrado', 'doc_header', s.doc_header, { ph: `${s.clinic_name || 'Seu nome'} – Psicologia Clínica` })}
            ${App.field('Primeira linha do rodapé', 'doc_footer', s.doc_footer, { ph: `Psicóloga Clínica ${s.clinic_name || ''}`.trim() })}
            ${App.field('Cidade (para a data dos documentos)', 'city', s.city, { ph: 'Ex.: São Paulo' })}
            ${App.field('Telefone', 'phone', s.phone)}
            ${App.field('E-mail', 'email', s.email, { type: 'email' })}
            ${App.field('Endereço', 'address', s.address)}
            ${App.field('CNPJ / CPF', 'document', s.document)}
            <div><button class="btn primary" type="submit">${icon('check')} Salvar ajustes</button></div>
          </div>
        </form>
        <div class="card card-pad ia-cfg" id="ia-cfg" style="margin-top:20px"><span class="spinner" style="display:inline-block;color:var(--accent)"></span></div>`;

      let target = null;
      const fileIn = App.$('#kit-file');
      el.querySelector('.brand-kit').onclick = async (e) => {
        const slot = e.target.closest('.kit-slot'); if (!slot) return;
        if (e.target.closest('[data-rm]')) {
          if (!await App.confirm('Remover logotipo', 'Deseja remover esta versão do logotipo?', { okText: 'Remover', danger: true })) return;
          try { App.state.settings.brand = await App.put(`/brand/${slot.dataset.slot}`, { image: null }); App.toast('Logotipo removido.'); App.renderShell(); App.dispatch(); } catch (ex) { App.handle(ex); }
          return;
        }
        target = slot.dataset.slot; fileIn.value = ''; fileIn.click();
      };
      fileIn.onchange = async () => {
        const file = fileIn.files[0]; if (!file || !target) return;
        if (file.size > 3 * 1024 * 1024) return App.toast('Imagem muito grande (máx. 3 MB).', 'err');
        try {
          App.state.settings.brand = await App.put(`/brand/${target}`, { image: await readFile(file) });
          App.toast('Logotipo cadastrado.'); App.updateFavicon(); App.renderShell(); App.dispatch();
        } catch (ex) { App.handle(ex); }
      };
      drawIA(App.$('#ia-cfg'));
      const f = App.$('#cfg-form');
      f.onsubmit = async (e) => {
        e.preventDefault();
        try {
          const saved = await App.busy(f.querySelector('[type=submit]'), () => App.put('/settings', App.formData(f)));
          App.state.settings = saved; App.applyAccent(saved.accent); App.toast('Ajustes salvos.');
          App.renderShell(); App.dispatch();
        } catch (ex) { App.handle(ex); }
      };
    },
  });
})();

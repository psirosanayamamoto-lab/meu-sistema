/* Marketing: serviços, página pública e agendamento online */
'use strict';
(function () {
  const { esc, icon, money } = App;
  const publicUrl = () => `${location.origin}/agendar`;
  const WD = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
  const MOD = { ambos: 'Presencial e online', presencial: 'Presencial', online: 'Online' };

  /* ---------- Meus serviços ---------- */
  App.route('servicos', {
    allowed: () => App.can('marketing'),
    async render(el) {
      const canEdit = App.can('marketing', 'edit');
      el.innerHTML = `${App.pageHead('Meus serviços', 'O que você oferece — usado na agenda e na página de agendamento online.', canEdit ? `<button class="btn primary" id="sv-new">${icon('plus')} Novo serviço</button>` : '', 'Marketing')}
        <div class="grid cols-3" id="sv-list"></div>`;
      const load = async () => {
        const list = await App.get('/services');
        App.$('#sv-list').innerHTML = list.length ? list.map((s) => `<div class="card svc-card ${s.active ? '' : 'off'}" data-s="${s.id}">
          <div class="gc-top">${s.online && s.active ? `<span class="badge" style="--c:var(--teal)">Na página pública</span>` : '<span class="badge plain">Uso interno</span>'}${s.active ? '' : '<span class="badge plain">Inativo</span>'}</div>
          <h3>${esc(s.name)}</h3>${s.description ? `<p class="muted">${esc(s.description)}</p>` : ''}
          <div class="gc-meta"><span>${icon('clock', 'sm')} ${s.duration_min} min</span><span>${icon('video', 'sm')} ${esc(MOD[s.modality] || '')}</span></div>
          <div class="svc-price">${s.price_cents ? money(s.price_cents) : '<span class="faint">Sob consulta</span>'}</div></div>`).join('')
          : `<div class="card card-pad" style="grid-column:1/-1">${App.empty('sparkle', 'Cadastre seus serviços: psicoterapia, avaliação, orientação de carreira, consultoria…')}</div>`;
        App.$('#sv-list').onclick = (e) => { const c = e.target.closest('[data-s]'); if (c && canEdit) openService(list.find((x) => x.id === Number(c.dataset.s)), load); };
      };
      const nb = App.$('#sv-new'); if (nb) nb.onclick = () => openService(null, load);
      await load();
    },
  });
  function openService(s, onSaved) {
    s = s || { duration_min: 50, modality: 'ambos', online: 1, active: 1 };
    App.modal({
      title: s.id ? 'Editar serviço' : 'Novo serviço', icon: 'sparkle',
      body: `<form id="sv-form" class="grid-2">
        ${App.field('Nome do serviço *', 'name', s.name, { cls: 'span-2', attrs: 'required', ph: 'Ex.: Psicoterapia individual' })}
        ${App.areaField('Descrição', 'description', s.description, { cls: 'span-2', rows: 3, ph: 'Aparece na página pública.' })}
        ${App.field('Duração (min)', 'duration_min', s.duration_min, { type: 'number', attrs: 'min="10" max="480" step="5"' })}
        ${App.field('Valor (R$)', 'price', s.price_cents ? (s.price_cents / 100).toFixed(2) : '', { type: 'number', attrs: 'step="0.01" min="0"', ph: 'Vazio = sob consulta' })}
        ${App.selectField('Modalidade', 'modality', App.options(MOD, s.modality))}
        ${App.field('Ordem de exibição', 'sort', s.sort || 0, { type: 'number' })}
        <label class="check span-2"><input type="checkbox" name="online" ${s.online ? 'checked' : ''}> Disponível para agendamento online</label>
        <label class="check span-2"><input type="checkbox" name="active" ${s.active ? 'checked' : ''}> Serviço ativo</label>
      </form>`,
      foot: `${s.id ? `<button class="btn danger left" id="sv-del">${icon('trash')} Excluir</button>` : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="sv-save">${icon('check')} Salvar</button>`,
      onMount(m, close) {
        const f = m.querySelector('#sv-form');
        m.querySelector('#sv-save').onclick = async (e) => {
          if (!f.reportValidity()) return;
          try { await App.busy(e.currentTarget, () => (s.id ? App.put(`/services/${s.id}`, App.formData(f)) : App.post('/services', App.formData(f)))); App.invalidateLookups(); close(); App.toast('Serviço salvo.'); onSaved(); } catch (ex) { App.handle(ex); }
        };
        const del = m.querySelector('#sv-del');
        if (del) del.onclick = async () => {
          if (!await App.confirm('Excluir serviço', 'Prefira desmarcar "Serviço ativo" se ele já foi usado em agendamentos.', { okText: 'Excluir', danger: true })) return;
          try { await App.del(`/services/${s.id}`); App.invalidateLookups(); close(); onSaved(); } catch (ex) { App.handle(ex); }
        };
      },
    });
  }

  const linkCard = (enabled) => `<div class="card link-card"><div class="lc-ico">${icon('sparkle')}</div>
    <div class="grow"><b>Seu link público</b><div class="lc-url"><code id="pub-url">${esc(publicUrl())}</code></div>
    <small class="faint">${enabled ? 'Compartilhe no Instagram, WhatsApp, Google Meu Negócio e no seu site.' : 'O agendamento online está desativado: a página mostra apenas suas informações de contato.'}</small></div>
    <div class="lc-acts"><button class="btn" id="pub-copy">${icon('layers')} Copiar</button><a class="btn primary" href="/agendar" target="_blank" rel="noopener">${icon('arrowR')} Abrir</a></div></div>`;
  const bindLink = () => {
    App.$('#pub-copy').onclick = async () => { try { await navigator.clipboard.writeText(publicUrl()); App.toast('Link copiado.'); } catch { App.toast('Copie o link manualmente.', 'err'); } };
  };

  /* ---------- Página pública ---------- */
  App.route('pagina-publica', {
    allowed: () => App.can('marketing'),
    async render(el) {
      const bs = await App.get('/booking-settings');
      const canEdit = App.can('marketing', 'edit');
      el.innerHTML = `${App.pageHead('Página pública', 'Sua apresentação para quem chega pelo link — com a sua identidade visual.', '', 'Marketing')}
        ${linkCard(bs.enabled)}
        <div class="grid cols-main" style="margin-top:20px">
          <div class="card card-pad"><form id="pp-form" class="grid-2">
            ${App.areaField('Apresentação (sobre você e a clínica)', 'about', bs.about, { cls: 'span-2', rows: 8, ph: 'Ex.: Sou psicóloga clínica, com abordagem em TCC, atendo adolescentes e adultos… Conte sua formação, abordagem e como funciona o primeiro contato.' })}
            ${App.areaField('Texto de boas-vindas do agendamento', 'intro', bs.intro, { cls: 'span-2', rows: 3 })}
            <p class="span-2 faint" style="margin:0;font-size:12.5px">Nome, slogan, telefone, e-mail e logotipo vêm de <a href="#/configuracoes">Identidade visual</a>. Os serviços exibidos vêm de <a href="#/servicos">Meus serviços</a>.</p>
            ${canEdit ? `<div class="span-2" style="display:flex;justify-content:flex-end"><button class="btn primary" type="button" id="pp-save">${icon('check')} Salvar</button></div>` : ''}
          </form></div>
          <div class="card card-pad pp-tips"><h3 class="serif" style="margin-top:0;font-size:24px">Dicas para uma boa página</h3>
            <ul><li>Escreva em primeira pessoa, de forma acolhedora.</li><li>Informe público atendido, abordagem e modalidades.</li><li>Evite promessas de resultado e depoimentos de pacientes (Código de Ética, art. 20).</li><li>Mantenha seu número de registro CRP visível nos documentos.</li></ul></div>
        </div>`;
      bindLink();
      const sv = App.$('#pp-save');
      if (sv) sv.onclick = async () => { try { await App.busy(sv, () => App.put('/booking-settings', App.formData(App.$('#pp-form')))); App.toast('Página atualizada.'); } catch (ex) { App.handle(ex); } };
    },
  });

  /* ---------- Agendamento online ---------- */
  App.route('agendamento-online', {
    allowed: () => App.can('marketing'),
    async render(el) {
      const bs = await App.get('/booking-settings');
      const canEdit = App.can('marketing', 'edit');
      const hours = bs.hours || {};
      const dayRow = (d) => { const r = hours[d] || []; return `<div class="hr-row" data-d="${d}"><label class="check"><input type="checkbox" class="hr-on" ${r.length ? 'checked' : ''}> ${WD[d]}</label>
        <div class="hr-ranges">${[0, 1].map((i) => `<span class="hr-r"><input class="input" type="time" step="900" value="${r[i] ? r[i][0] : ''}"><span class="faint">às</span><input class="input" type="time" step="900" value="${r[i] ? r[i][1] : ''}"></span>`).join('')}</div></div>`; };
      el.innerHTML = `${App.pageHead('Agendamento online', 'Defina quando as pessoas podem solicitar horários pela sua página.', '', 'Marketing')}
        ${linkCard(bs.enabled)}
        <form id="ao-form" class="grid cols-main" style="margin-top:20px" ${canEdit ? '' : 'inert'}>
          <div class="card"><div class="card-head"><h3>${icon('clock')} Horários disponíveis</h3><small class="faint">Até dois períodos por dia</small></div>
            <div class="card-body hr-grid">${[1, 2, 3, 4, 5, 6, 0].map(dayRow).join('')}</div></div>
          <div class="card card-pad grid" style="align-content:start;gap:14px">
            <label class="switch-row"><input type="checkbox" name="enabled" ${bs.enabled ? 'checked' : ''}><span><b>Receber solicitações online</b><small class="faint">Os pedidos chegam em Agenda › Solicitações para você aprovar.</small></span></label>
            ${App.selectField('Intervalo entre horários', 'step', [30, 45, 50, 60, 90].map((v) => `<option value="${v}" ${v === bs.step ? 'selected' : ''}>A cada ${v} min</option>`).join(''))}
            ${App.field('Antecedência mínima (horas)', 'notice_hours', bs.notice_hours, { type: 'number', attrs: 'min="0" max="240"' })}
            ${App.field('Exibir horários para os próximos (dias)', 'days_ahead', bs.days_ahead, { type: 'number', attrs: 'min="1" max="120"' })}
            ${App.selectField('Agenda considerada', 'professional_id', App.profOptions(bs.professional_id))}
            <div class="info-banner" style="margin:0">${icon('shield')}<span>A página nunca mostra nomes ou detalhes da sua agenda — apenas horários livres. Nada é confirmado sem a sua aprovação.</span></div>
            ${canEdit ? `<button class="btn primary" type="button" id="ao-save">${icon('check')} Salvar configurações</button>` : ''}
          </div>
        </form>`;
      bindLink();
      const sv = App.$('#ao-save');
      if (sv) sv.onclick = async () => {
        const f = App.$('#ao-form'); const d = App.formData(f);
        d.hours = {};
        App.$$('.hr-row', f).forEach((row) => {
          if (!row.querySelector('.hr-on').checked) { d.hours[row.dataset.d] = []; return; }
          d.hours[row.dataset.d] = App.$$('.hr-r', row).map((r) => [...r.querySelectorAll('input')].map((i) => i.value)).filter(([a, b]) => a && b && a < b);
        });
        try { await App.busy(sv, () => App.put('/booking-settings', d)); App.toast('Agendamento online atualizado.'); App.dispatch(); } catch (ex) { App.handle(ex); }
      };
    },
  });
})();

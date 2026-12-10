/* Minha clínica: aparência e fontes, salas, exportar e importar registros */
'use strict';
(function () {
  const { esc, icon, money } = App;

  /* ---------- Aparência e fontes ---------- */
  App.route('aparencia', {
    async render(el) {
      Object.keys(App.FONT_THEMES).forEach(App.loadFont);
      const clinicDefault = App.state.settings.font_theme || 'editorial';
      const mine = localStorage.getItem('font_theme');
      const cur = App.currentFont();
      const size = localStorage.getItem('text_size') || 'normal';
      const theme = document.documentElement.dataset.theme;
      el.innerHTML = `${App.pageHead('Aparência e fontes', 'Escolha a tipografia e o conforto visual. Clique em um estilo para experimentar na hora.', '', 'Minha clínica')}
        <div class="font-grid" id="fn-grid">${Object.entries(App.FONT_THEMES).map(([k, t]) => `
          <button type="button" class="font-card ${k === cur ? 'on' : ''}" data-k="${k}">
            <div class="fc-sample" style="font-family:'${t.display}',serif;font-weight:${t.w}">Acolher, compreender e transformar</div>
            <div class="fc-text" style="font-family:'${t.ui}',sans-serif">Agenda de hoje · 6 sessões · R$ 1.320,00<br><span>Evolução registrada às 14h30 — paciente em acompanhamento semanal.</span></div>
            <div class="fc-foot"><b>${esc(t.name)}</b>${k === clinicDefault ? '<span class="badge plain" style="--c:var(--gold)">Padrão da clínica</span>' : ''}${k === cur ? `<span class="fc-check">${icon('check', 'sm')}</span>` : ''}</div>
            <small>${esc(t.desc)}<br><span class="faint">${esc(t.display)}${t.display !== t.ui ? ` + ${esc(t.ui)}` : ''}</span></small>
          </button>`).join('')}</div>
        <div class="grid cols-2" style="margin-top:20px">
          <div class="card card-pad grid" style="gap:16px;align-content:start">
            <h3 style="margin:0">${icon('eye')} Conforto de leitura</h3>
            <div><div class="label">Tamanho do texto</div><div class="seg" id="ap-size">${[['compacto', 'Compacto'], ['normal', 'Padrão'], ['grande', 'Grande']].map(([v, l]) => `<button data-v="${v}" class="${size === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
            <div><div class="label">Tema</div><div class="seg" id="ap-theme"><button data-v="light" class="${theme === 'light' ? 'on' : ''}">${icon('sun', 'sm')} Claro</button><button data-v="dark" class="${theme === 'dark' ? 'on' : ''}">${icon('moon', 'sm')} Escuro</button></div></div>
          </div>
          <div class="card card-pad grid" style="gap:12px;align-content:start">
            <h3 style="margin:0">${icon('settings')} Onde a escolha vale</h3>
            <p class="muted" style="margin:0">Sua escolha fica salva <b>neste dispositivo</b>. ${mine ? 'Você está usando uma fonte pessoal.' : 'Você está usando o padrão da clínica.'}</p>
            <div style="display:flex;gap:8px;flex-wrap:wrap">
              ${mine ? `<button class="btn" id="ap-reset">Voltar ao padrão da clínica</button>` : ''}
              ${App.isAdmin() ? `<button class="btn primary" id="ap-default">${icon('check')} Definir “${esc(App.FONT_THEMES[cur].name)}” como padrão da clínica</button>` : ''}
            </div>
            ${App.isAdmin() ? '<small class="faint">O padrão da clínica vale para toda a equipe e para a página pública de agendamento.</small>' : ''}
          </div>
        </div>`;
      App.$('#fn-grid').onclick = (e) => {
        const c = e.target.closest('[data-k]'); if (!c) return;
        localStorage.setItem('font_theme', c.dataset.k); App.applyFont(c.dataset.k); App.dispatch();
      };
      App.$('#ap-size').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; localStorage.setItem('text_size', b.dataset.v); App.applyTextSize(b.dataset.v); App.$$('#ap-size button').forEach((x) => x.classList.toggle('on', x === b)); };
      App.$('#ap-theme').onclick = (e) => { const b = e.target.closest('button'); if (!b) return; App.setTheme(b.dataset.v); App.renderShell(); App.dispatch(); };
      const rs = App.$('#ap-reset'); if (rs) rs.onclick = () => { localStorage.removeItem('font_theme'); App.applyFont(); App.dispatch(); };
      const df = App.$('#ap-default');
      if (df) df.onclick = async () => {
        try { App.state.settings = await App.busy(df, () => App.put('/settings', { font_theme: cur })); localStorage.removeItem('font_theme'); App.applyFont(); App.toast('Fonte padrão da clínica atualizada.'); App.dispatch(); } catch (ex) { App.handle(ex); }
      };
    },
  });

  /* ---------- Salas ---------- */
  App.route('salas', {
    allowed: () => App.isAdmin(),
    async render(el) {
      el.innerHTML = `${App.pageHead('Salas', 'Consultórios disponíveis para agendamento e o valor/hora para alocação.', `<button class="btn primary" id="rm-new">${icon('plus')} Nova sala</button>`, 'Minha clínica')}
        <div class="card table-wrap" id="rm-list"></div>`;
      const load = async () => {
        const list = await App.get('/rooms');
        App.$('#rm-list').innerHTML = list.length ? `<table class="table"><thead><tr><th>Sala</th><th class="num">Valor por hora</th><th>Situação</th></tr></thead><tbody>
          ${list.map((r) => `<tr class="clickable" data-r="${r.id}"><td><b style="font-weight:600">${esc(r.name)}</b></td><td class="num">${r.hourly_rate_cents ? money(r.hourly_rate_cents) : '<span class="faint">—</span>'}</td>
            <td>${r.active ? '<span class="badge" style="--c:var(--teal)">Ativa</span>' : '<span class="badge">Inativa</span>'}</td></tr>`).join('')}</tbody></table>` : App.empty('home', 'Nenhuma sala cadastrada.');
        App.$('#rm-list').onclick = (e) => { const tr = e.target.closest('[data-r]'); if (tr) open(list.find((x) => x.id === Number(tr.dataset.r))); };
      };
      const open = (r) => {
        r = r || { active: 1 };
        App.modal({
          title: r.id ? 'Editar sala' : 'Nova sala', icon: 'home',
          body: `<form id="rm-form" class="grid-2">${App.field('Nome *', 'name', r.name, { attrs: 'required', ph: 'Ex.: Sala Oliva' })}
            ${App.field('Valor por hora (R$)', 'hourly_rate', r.hourly_rate_cents ? (r.hourly_rate_cents / 100).toFixed(2) : '', { type: 'number', attrs: 'step="0.01" min="0"' })}
            <label class="check span-2"><input type="checkbox" name="active" ${r.active ? 'checked' : ''}> Sala ativa</label></form>`,
          foot: `${r.id ? `<button class="btn danger left" id="rm-del">${icon('trash')} Excluir</button>` : ''}<button class="btn" data-close>Cancelar</button><button class="btn primary" id="rm-save">${icon('check')} Salvar</button>`,
          onMount(m, close) {
            const f = m.querySelector('#rm-form');
            m.querySelector('#rm-save').onclick = async (e) => {
              if (!f.reportValidity()) return;
              try { await App.busy(e.currentTarget, () => (r.id ? App.put(`/rooms/${r.id}`, App.formData(f)) : App.post('/rooms', App.formData(f)))); App.invalidateLookups(); close(); load(); } catch (ex) { App.handle(ex); }
            };
            const del = m.querySelector('#rm-del');
            if (del) del.onclick = async () => { if (!await App.confirm('Excluir sala', `Excluir ${r.name}?`, { okText: 'Excluir', danger: true })) return; try { await App.del(`/rooms/${r.id}`); App.invalidateLookups(); close(); load(); } catch (ex) { App.handle(ex); } };
          },
        });
      };
      App.$('#rm-new').onclick = () => open(null);
      await load();
    },
  });

  /* ---------- Exportar registros ---------- */
  App.route('exportar', {
    allowed: () => App.isAdmin(),
    async render(el) {
      const items = [
        ['pacientes', 'users', 'Clientes', 'Cadastro completo (sem dados clínicos), em planilha CSV.'],
        ['sessoes', 'calendar', 'Sessões e agenda', 'Todos os atendimentos com situação e pagamento.'],
        ['financeiro', 'wallet', 'Financeiro', 'Receitas, despesas e documentos fiscais.'],
        ['backup', 'shield', 'Cópia de segurança completa', 'Arquivo JSON com todo o sistema. Relatórios e anamneses seguem criptografados.'],
      ];
      el.innerHTML = `${App.pageHead('Exportar registros', 'Baixe seus dados em planilha (abre no Excel e Google Planilhas) ou uma cópia de segurança.', '', 'Minha clínica')}
        <div class="grid cols-2" id="xp-list">${items.map(([k, ic, t, d]) => `<div class="card xp-card"><div class="k-ico">${icon(ic)}</div><div class="grow"><b>${t}</b><small class="muted">${d}</small></div>
          <button class="btn ${k === 'backup' ? 'primary' : ''}" data-k="${k}">${icon('upload')} Baixar</button></div>`).join('')}</div>
        <div class="info-banner" style="margin-top:20px">${icon('lock')}<span>Toda exportação fica registrada nos Logs do sistema. Guarde os arquivos em local seguro — eles contêm dados pessoais protegidos pela LGPD. Para restaurar a cópia de segurança, também é necessário o arquivo <code>data/.secret.key</code>.</span></div>`;
      App.$('#xp-list').onclick = async (e) => {
        const b = e.target.closest('[data-k]'); if (!b) return;
        const k = b.dataset.k; const d = App.isoDate(new Date());
        try { await App.busy(b, () => App.download(`/export/${k}`, `${k}-${d}.${k === 'backup' ? 'json' : 'csv'}`)); App.toast('Arquivo gerado.'); } catch (ex) { App.handle(ex); }
      };
    },
  });

  /* ---------- Importar registros ---------- */
  const COLS = { name: ['nome', 'name', 'nome completo', 'paciente', 'cliente'], social_name: ['nome social'], birth_date: ['nascimento', 'data de nascimento', 'data nascimento'], cpf: ['cpf'],
    phone: ['telefone', 'celular', 'whatsapp', 'fone'], email: ['e-mail', 'email'], address: ['endereço', 'endereco'], status: ['situação', 'situacao', 'status'], modality: ['modalidade'], session_fee: ['valor', 'valor sessão', 'valor da sessão', 'valor sessao'] };
  const parseCsv = (text) => {
    const sep = (text.split('\n')[0].match(/;/g) || []).length >= (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
    const rows = []; let row = []; let cell = ''; let q = false;
    for (let i = 0; i < text.length; i++) {
      const ch = text[i];
      if (q) { if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; } else if (ch === '"') q = false; else cell += ch; continue; }
      if (ch === '"') q = true; else if (ch === sep) { row.push(cell); cell = ''; } else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; } else if (ch !== '\r') cell += ch;
    }
    if (cell || row.length) { row.push(cell); rows.push(row); }
    return rows.filter((r) => r.some((c) => c.trim()));
  };
  App.route('importar', {
    allowed: () => App.isAdmin(),
    async render(el) {
      el.innerHTML = `${App.pageHead('Importar registros', 'Traga seus clientes de outro sistema (ex.: exportação do PsicoManager) ou de uma planilha.', '', 'Minha clínica')}
        <div class="card card-pad">
          <ol class="steps"><li>No sistema anterior, exporte a lista de clientes em <b>CSV</b> (ou salve sua planilha como CSV).</li>
            <li>Confira se há uma coluna <b>Nome</b>. Também reconhecemos: Nascimento, CPF, Telefone, E-mail, Endereço, Situação, Modalidade e Valor.</li>
            <li>Selecione o arquivo, confira a prévia e confirme. Cadastros repetidos (mesmo CPF ou nome + nascimento) são ignorados.</li></ol>
          <label class="drop" id="im-drop">${icon('upload', 'lg')}<span><b>Escolher arquivo CSV</b><small class="faint">ou arraste aqui</small></span><input type="file" accept=".csv,text/csv" id="im-file" hidden></label>
          <div id="im-prev"></div>
        </div>`;
      let mapped = [];
      const handle = async (file) => {
        const text = (await file.text()).replace(/^﻿/, '');
        const rows = parseCsv(text); if (rows.length < 2) return App.toast('Arquivo vazio ou sem cabeçalho.', 'err');
        const head = rows[0].map((h) => h.trim().toLowerCase());
        const idx = Object.fromEntries(Object.entries(COLS).map(([k, names]) => [k, head.findIndex((h) => names.includes(h))]));
        if (idx.name < 0) return App.toast('Não encontrei a coluna "Nome" no arquivo.', 'err');
        mapped = rows.slice(1).map((r) => Object.fromEntries(Object.entries(idx).filter(([, i]) => i >= 0).map(([k, i]) => [k, (r[i] || '').trim()]))).filter((r) => r.name);
        const keys = Object.keys(idx).filter((k) => idx[k] >= 0);
        const lab = { name: 'Nome', social_name: 'Nome social', birth_date: 'Nascimento', cpf: 'CPF', phone: 'Telefone', email: 'E-mail', address: 'Endereço', status: 'Situação', modality: 'Modalidade', session_fee: 'Valor' };
        App.$('#im-prev').innerHTML = `<div class="info-banner" style="margin:18px 0 12px">${icon('check')}<span><b>${mapped.length}</b> cliente(s) encontrados. Colunas reconhecidas: ${keys.map((k) => lab[k]).join(', ')}.</span></div>
          <div class="table-wrap"><table class="table"><thead><tr>${keys.map((k) => `<th>${lab[k]}</th>`).join('')}</tr></thead><tbody>${mapped.slice(0, 8).map((r) => `<tr>${keys.map((k) => `<td>${esc(r[k] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
          ${mapped.length > 8 ? `<p class="faint">… e mais ${mapped.length - 8}.</p>` : ''}
          <div style="display:flex;justify-content:flex-end;margin-top:14px"><button class="btn primary" id="im-go">${icon('check')} Importar ${mapped.length} cliente(s)</button></div>`;
        App.$('#im-go').onclick = async (e) => {
          try {
            const r = await App.busy(e.currentTarget, () => App.post('/import/pacientes', { rows: mapped.map((x) => ({ ...x, session_fee: x.session_fee ? x.session_fee.replace(/[^\d,.-]/g, '').replace(/\.(?=\d{3})/g, '').replace(',', '.') : '' })) }));
            App.invalidatePatients();
            App.$('#im-prev').innerHTML = `<div class="info-banner" style="margin-top:18px">${icon('check')}<span><b>${r.created}</b> cliente(s) importado(s)${r.skipped ? ` · ${r.skipped} ignorado(s) por já existirem ou sem nome` : ''}. <a href="#/pacientes">Ver clientes</a></span></div>`;
          } catch (ex) { App.handle(ex); }
        };
      };
      const fi = App.$('#im-file'); const drop = App.$('#im-drop');
      fi.onchange = () => fi.files[0] && handle(fi.files[0]);
      drop.ondragover = (e) => { e.preventDefault(); drop.classList.add('over'); };
      drop.ondragleave = () => drop.classList.remove('over');
      drop.ondrop = (e) => { e.preventDefault(); drop.classList.remove('over'); if (e.dataTransfer.files[0]) handle(e.dataTransfer.files[0]); };
    },
  });
})();

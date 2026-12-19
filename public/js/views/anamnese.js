/* Anamnese estruturada — preenchimento rápido durante o atendimento (área sigilosa) */
'use strict';
(function () {
  const { esc, icon } = App;
  const M = () => App.ANAMNESE;
  const OTHER = 'Outro';

  /* ---------- utilidades de modelo ---------- */
  const answerable = (f) => f.t !== 'info' && f.t !== 'sub';
  const fieldsOf = (model) => model.sections.flatMap((s) => s.fields.filter(answerable));
  const filled = (v) => {
    if (v === undefined || v === null || v === '') return false;
    if (Array.isArray(v)) return v.some((x) => (x && typeof x === 'object' ? Object.values(x).some(filled) : filled(x)));
    if (typeof v === 'object') return Object.values(v).some(filled);
    return true;
  };
  const sectionCount = (sec, data) => { const fs = sec.fields.filter(answerable); return [fs.filter((f) => filled(data[f.k])).length, fs.length]; };
  const progressOf = (model, data) => { const fs = fieldsOf(model); return fs.length ? Math.round(fs.filter((f) => filled(data[f.k])).length / fs.length * 100) : 0; };
  App.anamneseModelFor = (age) => (age === null || age === undefined || age === '' ? 'adulto' : age < 12 ? 'infantil' : age >= 60 ? 'idosa' : 'adulto');

  /* Valores que vêm do cadastro do paciente */
  const GENDER_MAP = { feminino: 'Feminino', masculino: 'Masculino', nao_binario: 'Não binário', nao_informado: 'Prefere não informar' };
  const GENDER_MAP_INF = { feminino: 'Menina', masculino: 'Menino', nao_informado: 'Prefere não informar' };
  const MODALITY_MAP = { presencial: 'Presencial', online: 'Online', hibrido: 'Presencial', domiciliar: 'Domiciliar' };
  function prefill(model, p) {
    const src = {
      id: p.id ? String(p.id) : '', name: p.name, social_name: p.social_name, birth_date: p.birth_date,
      age: p.birth_date ? App.age(p.birth_date) : '', phone: p.phone, email: p.email, address: p.address,
      emergency_contact: p.emergency_contact, guardian_name: p.guardian_name, guardian_phone: p.guardian_phone,
      gender: (model.key === 'infantil' ? GENDER_MAP_INF : GENDER_MAP)[p.gender] || '', modality: MODALITY_MAP[p.modality] || '',
      chief_complaint: p.chief_complaint,
    };
    const today = App.isoDate(new Date());
    const out = {};
    for (const f of fieldsOf(model)) {
      if (f.pre && src[f.pre] !== undefined && src[f.pre] !== null && src[f.pre] !== '') out[f.k] = f.t === 'num' ? Number(src[f.pre]) : String(src[f.pre]);
      if (f.today) out[f.k] = today;
    }
    return out;
  }

  /* ---------- criar ---------- */
  App.openNewAnamnese = async (patient) => {
    if (!App.can('pacientes.clinico', 'edit')) return App.toast('Seu perfil não tem permissão para preencher anamneses.', 'err');
    const pOpts = patient ? null : await App.patientOptions(null);
    const age = patient && patient.birth_date ? App.age(patient.birth_date) : null;
    let model = App.anamneseModelFor(age);
    const card = (k) => {
      const m = M()[k];
      return `<button type="button" class="an-model ${k === model ? 'on' : ''}" data-m="${k}">
        <span class="an-model-ic">${icon(m.icon)}</span><b>${esc(m.label)}</b>
        <small>${k === 'infantil' ? 'Entrevista com responsáveis' : k === 'idosa' ? 'Abordagem multidimensional' : 'Entrevista inicial'}</small>
        <span class="an-model-n">${M()[k].sections.length} seções</span></button>`;
    };
    App.modal({
      title: 'Nova anamnese', icon: 'clipboard', size: 'wide',
      body: `<form id="an-new" class="grid-2">
        ${pOpts ? App.selectField('Paciente *', 'patient_id', pOpts, { cls: 'span-2', attrs: 'required' }) : `<input type="hidden" name="patient_id" value="${patient.id}">
          <div class="span-2 an-who">${icon('user')} <b>${esc(patient.social_name || patient.name)}</b>${age !== null ? `<span class="faint"> · ${age} anos</span>` : ''}</div>`}
        <div class="field span-2"><label>Modelo</label><div class="an-models">${App.ANAMNESE_ORDER.map(card).join('')}</div>
          <div class="hint" id="an-sug">${age !== null ? `Sugerido pela idade (${age} anos).` : 'Escolha o roteiro mais adequado.'} Os dados do cadastro já entram preenchidos.</div></div>
        ${App.field('Data da entrevista', 'interview_date', App.isoDate(new Date()), { type: 'date' })}
      </form>`,
      foot: `<span class="left faint" style="font-size:12.5px;display:flex;gap:6px;align-items:center">${icon('lock', 'sm')} Salvo com criptografia</span>
        <button class="btn" data-close>Cancelar</button><button class="btn primary" id="an-start">${icon('arrowR')} Começar</button>`,
      onMount(m, close) {
        const f = m.querySelector('#an-new');
        const sel = f.querySelector('[name=patient_id]');
        const pick = (k) => { model = k; m.querySelectorAll('.an-model').forEach((b) => b.classList.toggle('on', b.dataset.m === k)); };
        m.querySelector('.an-models').onclick = (e) => { const b = e.target.closest('[data-m]'); if (b) pick(b.dataset.m); };
        if (sel && sel.tagName === 'SELECT') sel.onchange = async () => {
          if (!sel.value) return;
          try {
            const p = await App.get(`/patients/${sel.value}`);
            const a = p.birth_date ? App.age(p.birth_date) : null;
            pick(App.anamneseModelFor(a));
            m.querySelector('#an-sug').textContent = a !== null ? `Sugerido pela idade (${a} anos). Os dados do cadastro já entram preenchidos.` : 'Data de nascimento não informada — escolha o roteiro.';
          } catch { /* sem acesso ao cadastro completo */ }
        };
        m.querySelector('#an-start').onclick = async (e) => {
          if (!f.reportValidity()) return;
          const d = App.formData(f);
          try {
            const p = patient && patient.name ? patient : await App.get(`/patients/${d.patient_id}`);
            const data = prefill(M()[model], p);
            if (d.interview_date) data.ent_data = d.interview_date;
            const res = await App.busy(e.currentTarget, () => App.post('/anamneses', { patient_id: d.patient_id, model, interview_date: d.interview_date, data, progress: progressOf(M()[model], data) }));
            close();
            App.go(`#/anamnese/${res.id}`);
          } catch (ex) { App.handle(ex); }
        };
      },
    });
  };

  /* ---------- lista ---------- */
  const statusBadge = (a) => (a.status === 'concluida'
    ? `<span class="badge" style="--c:var(--teal)">Concluída</span>`
    : `<span class="badge" style="--c:var(--amber)">Em andamento · ${a.progress || 0}%</span>`);
  App.anamneseList = (list, showPatient = true) => (list.length ? `<div class="list">${list.map((a) => `
    <div class="list-item" data-an="${a.id}">
      <div class="an-li-ic">${icon((M()[a.model] || {}).icon || 'clipboard')}</div>
      <div class="grow"><div class="t">Anamnese — ${esc((M()[a.model] || {}).label || a.model)}${showPatient ? ` · <b>${esc(a.patient_social_name || a.patient_name)}</b>` : ''}</div>
        <div class="s">${esc(a.author_name || '')} · ${App.fmtDate(a.interview_date || a.created_at)}${a.updated_at !== a.created_at ? ` · editada ${App.fmtDateTime(a.updated_at)}` : ''}</div>
        <div class="an-bar"><i style="width:${a.progress || 0}%"></i></div></div>
      ${statusBadge(a)} ${icon('chevR', 'sm')}
    </div>`).join('')}</div>` : App.empty('clipboard', 'Nenhuma anamnese registrada.'));
  App.bindAnamneseList = (root) => root.addEventListener('click', (e) => { const r = e.target.closest('[data-an]'); if (r) App.go(`#/anamnese/${r.dataset.an}`); });

  App.route('anamneses', {
    allowed: () => App.can('pacientes.clinico'),
    async render(el) {
      el.innerHTML = `${App.pageHead('Anamneses', 'Modelos Adulto, Infantil e Pessoa idosa, preenchidos durante o atendimento.',
        App.can('pacientes.clinico', 'edit') ? `<button class="btn primary" id="an-new-btn">${icon('plus')} Nova anamnese</button>` : '', 'Prontuário')}
        <div class="sensitive-banner">${icon('shield')}<span>Conteúdo sigiloso, armazenado com criptografia. Cada abertura fica registrada na auditoria.</span></div>
        <div class="toolbar">
          <div class="input-icon">${icon('search')}<input class="input" id="an-q" placeholder="Filtrar por paciente…"></div>
          <select class="select" id="an-m" style="width:auto"><option value="">Todos os modelos</option>${App.ANAMNESE_ORDER.map((k) => `<option value="${k}">${esc(M()[k].label)}</option>`).join('')}</select>
          <select class="select" id="an-s" style="width:auto"><option value="">Todas as situações</option><option value="rascunho">Em andamento</option><option value="concluida">Concluídas</option></select>
        </div>
        <div class="card" id="an-list"></div>`;
      const nb = App.$('#an-new-btn'); if (nb) nb.onclick = () => App.openNewAnamnese();
      await App.flushAnamnese();
      const list = await App.get('/anamneses');
      const draw = () => {
        const q = App.$('#an-q').value.toLowerCase(); const mo = App.$('#an-m').value; const st = App.$('#an-s').value;
        App.$('#an-list').innerHTML = App.anamneseList(list.filter((a) => (!q || `${a.patient_name} ${a.patient_social_name || ''}`.toLowerCase().includes(q))
          && (!mo || a.model === mo) && (!st || a.status === st)));
      };
      App.$('#an-q').oninput = App.debounce(draw, 150); App.$('#an-m').onchange = draw; App.$('#an-s').onchange = draw;
      App.bindAnamneseList(App.$('#an-list'));
      draw();
    },
  });

  /* ---------- campos ---------- */
  const chip = (v, on, extra = '') => `<button type="button" class="chip an-chip ${on ? 'on' : ''}" data-v="${esc(v)}" ${extra}>${esc(v)}</button>`;
  const detShown = (f, v) => {
    if (!f.det) return false;
    const vals = Array.isArray(v) ? v : v ? [v] : [];
    if (!vals.length) return false;
    if (f.detOn === '*') return true;
    if (f.detOn) return vals.some((x) => f.detOn.includes(x));
    return vals.some((x) => !/^(não|nenhum|nenhuma)/i.test(x));
  };
  const isAlert = (f, v) => !!f.alert && (Array.isArray(v) ? v : [v]).some((x) => f.alert.includes(x));

  function renderField(f, data, ro) {
    if (f.t === 'sub') return `<h4 class="an-sub">${esc(f.text)}</h4>`;
    if (f.t === 'info') return `<div class="an-info ${f.tone === 'alert' ? 'alert' : ''}">${icon(f.tone === 'alert' ? 'alert' : 'file', 'sm')}<span>${esc(f.text)}</span></div>`;
    const v = data[f.k];
    const dis = ro ? 'disabled' : '';
    const cls = `an-f ${f.full ? 'full' : ''} ${isAlert(f, v) ? 'is-alert' : ''} ${filled(v) ? 'is-filled' : ''}`;
    const lab = f.t === 'grid' ? '' : `<label class="an-l">${esc(f.l)}</label>`;
    const other = (f.other) ? `<input class="input an-other" data-k="${f.k}_outro" value="${esc(data[`${f.k}_outro`] || '')}" placeholder="Especifique…" ${dis}
      ${(Array.isArray(v) ? v.includes(OTHER) : v === OTHER) ? '' : 'hidden'}>` : '';
    const det = f.det ? `<input class="input an-det" data-k="${f.k}_det" value="${esc(data[`${f.k}_det`] || '')}" placeholder="${esc(f.det)}…" ${dis} ${detShown(f, v) ? '' : 'hidden'}>` : '';
    let inner = '';
    switch (f.t) {
      case 'text': inner = `<input class="input" data-k="${f.k}" value="${esc(v ?? '')}" placeholder="${esc(f.ph || '')}" ${dis}>`; break;
      case 'num': inner = `<input class="input" type="number" inputmode="numeric" min="0" data-k="${f.k}" value="${esc(v ?? '')}" ${dis}>`; break;
      case 'date': inner = `<input class="input" type="date" data-k="${f.k}" value="${esc(v ?? '')}" ${dis}>`; break;
      case 'area': inner = `<textarea class="textarea an-area" data-k="${f.k}" rows="${f.rows || 3}" ${dis}>${esc(v ?? '')}</textarea>`; break;
      case 'radio': inner = `<div class="chip-row an-chips" data-k="${f.k}" data-t="radio">${[...f.opts, ...(f.other ? [OTHER] : [])].map((o) => chip(o, v === o, dis)).join('')}</div>`; break;
      case 'checks': inner = `<div class="chip-row an-chips" data-k="${f.k}" data-t="checks">${[...f.opts, ...(f.other ? [OTHER] : [])].map((o) => chip(o, Array.isArray(v) && v.includes(o), dis)).join('')}</div>`; break;
      case 'select': inner = `<select class="select" data-k="${f.k}" ${dis}><option value="">—</option>${[...f.opts, ...(f.other ? [OTHER] : [])].map((o) => `<option ${v === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}
        ${v && !f.opts.includes(v) && v !== OTHER ? `<option selected>${esc(v)}</option>` : ''}</select>`; break;
      case 'scale': inner = `<div class="an-scale" data-k="${f.k}">${Array.from({ length: 11 }, (_, i) => `<button type="button" data-v="${i}" class="${v === i ? 'on' : ''}" ${dis}>${i}</button>`).join('')}</div>`; break;
      case 'grid': inner = renderGrid(f, v || {}, dis); break;
      case 'list': inner = renderList(f, Array.isArray(v) && v.length ? v : [{}], dis); break;
      default: inner = '';
    }
    return `<div class="${cls}" data-f="${f.k}">${lab}${inner}${other}${det}</div>`;
  }
  function renderGrid(f, v, dis) {
    const cell = (r, c) => {
      const val = (v[r.k] || {})[c.k];
      if (c.t === 'yn') return `<div class="an-yn" data-c="${c.k}">${['Sim', 'Não'].map((o) => `<button type="button" data-v="${o}" class="${val === o ? 'on' : ''}" ${dis}>${o}</button>`).join('')}</div>`;
      if (c.t === 'choice') return `<div class="an-yn wide" data-c="${c.k}">${c.opts.map((o) => `<button type="button" data-v="${esc(o)}" class="${val === o ? 'on' : ''}" ${dis}>${esc(o)}</button>`).join('')}</div>`;
      if (c.t === 'tags') return `<div class="an-yn tags" data-c="${c.k}" data-multi>${c.opts.map((o) => `<button type="button" data-v="${esc(o)}" class="${Array.isArray(val) && val.includes(o) ? 'on' : ''}" ${dis}>${esc(o)}</button>`).join('')}</div>`;
      return `<input class="input sm" data-c="${c.k}" value="${esc(val || '')}" placeholder="${esc(c.l)}" ${dis}>`;
    };
    return `<div class="an-grid-wrap"><table class="an-grid" data-k="${f.k}"><thead><tr><th>${esc(f.l)}</th>${f.cols.map((c) => `<th>${esc(c.l)}</th>`).join('')}</tr></thead>
      <tbody>${f.rows.map((r) => `<tr data-r="${r.k}" class="${filled(v[r.k]) ? 'is-filled' : ''} ${(v[r.k] || {}).on === 'Sim' ? 'is-yes' : ''}"><td class="an-rl">${esc(r.l)}</td>${f.cols.map((c) => `<td data-l="${esc(c.l)}">${cell(r, c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
  }
  function renderList(f, rows, dis) {
    return `<div class="an-grid-wrap"><table class="an-grid an-list" data-k="${f.k}"><thead><tr>${f.cols.map((c) => `<th>${esc(c.l)}</th>`).join('')}<th></th></tr></thead>
      <tbody>${rows.map((r, i) => `<tr data-i="${i}">${f.cols.map((c) => `<td data-l="${esc(c.l)}"><input class="input sm" data-c="${c.k}" value="${esc(r[c.k] || '')}" placeholder="${esc(c.l)}" ${dis}></td>`).join('')}
        <td class="an-rm">${dis ? '' : `<button type="button" class="btn icon-only sm ghost" data-rm title="Remover linha">${icon('x', 'sm')}</button>`}</td></tr>`).join('')}</tbody></table>
      ${dis ? '' : `<button type="button" class="btn sm ghost an-add">${icon('plus', 'sm')} Adicionar linha</button>`}</div>`;
  }

  /* ---------- editor ---------- */
  let flushPending = null; let savingPromise = null;
  // garante que a última alteração foi gravada antes de abrir outra tela de anamnese
  App.flushAnamnese = async () => { if (flushPending) flushPending(); if (savingPromise) await savingPromise.catch(() => {}); };
  window.addEventListener('hashchange', () => { if (flushPending) flushPending(); });
  window.addEventListener('beforeunload', (e) => { if (flushPending && flushPending.dirty()) { flushPending(); e.preventDefault(); e.returnValue = ''; } });

  App.route('anamnese', {
    allowed: () => App.can('pacientes.clinico'),
    async render(el, id, mode) {
      await App.flushAnamnese();
      const a = await App.get(`/anamneses/${Number(id)}`);
      const model = M()[a.model];
      if (!model) { el.innerHTML = App.empty('alert', 'Modelo de anamnese desconhecido.'); return; }
      if (mode === 'ver' || !a.can_edit || (a.status === 'concluida' && mode !== 'editar')) return renderDoc(el, a, model);
      return renderEditor(el, a, model);
    },
  });

  function renderEditor(el, a, model) {
    const data = a.data || {};
    let status = a.status;
    const pname = data.nome_social || data.nome || a.patient_social_name || a.patient_name;
    el.innerHTML = `
      <a class="crumb" href="#/pacientes/${a.patient_id}">${icon('chevL', 'sm')} ${esc(a.patient_social_name || a.patient_name)}</a>
      <div class="an-top">
        <div class="an-title"><div class="an-title-ic">${icon(model.icon)}</div><div>
          <h1>${esc(model.title)}</h1><div class="sub">${esc(pname)} · ${esc(model.subtitle)}</div></div></div>
        <div class="an-actions">
          <span class="an-save" id="an-save">${icon('check', 'sm')} Salvo</span>
          <a class="btn" href="#/anamnese/${a.id}/ver">${icon('eye')} Visualizar / imprimir</a>
          <button class="btn ${status === 'concluida' ? '' : 'primary'}" id="an-done">${status === 'concluida' ? `${icon('edit')} Reabrir` : `${icon('check')} Concluir`}</button>
        </div>
      </div>
      <div class="an-progress"><div class="an-bar lg"><i id="an-pbar"></i></div><span id="an-ptxt"></span></div>
      <div class="an-layout">
        <aside class="an-nav" id="an-nav">
          <select class="select an-nav-mobile" id="an-jump">${model.sections.map((s) => `<option value="${s.id}">${esc(s.title)}</option>`).join('')}</select>
          ${model.sections.map((s) => `<a href="javascript:void 0" data-go="${s.id}"><span class="an-dot"></span><span class="t">${esc(s.title)}</span><small data-cnt="${s.id}"></small></a>`).join('')}
        </aside>
        <div class="an-form" id="an-form">
          <details class="an-intro" id="an-intro"><summary>${icon('file', 'sm')} Orientações do roteiro</summary><p>${esc(model.intro)}</p></details>
          ${model.sections.map((s) => `<section class="card an-sec" id="sec-${s.id}" data-s="${s.id}">
            <h3>${esc(s.title)}<small data-cnt2="${s.id}"></small></h3>
            <div class="an-fields">${s.fields.map((f) => renderField(f, data, false)).join('')}</div>
          </section>`).join('')}
          <div class="an-end">
            <a class="btn" href="#/anamnese/${a.id}/ver">${icon('eye')} Visualizar / imprimir</a>
            <button class="btn primary" id="an-done2">${icon('check')} Concluir anamnese</button>
            <button class="btn danger ghost" id="an-del">${icon('trash')} Excluir</button>
          </div>
        </div>
      </div>`;

    const form = App.$('#an-form');
    const saveEl = App.$('#an-save');
    let dirty = false; let saving = false; let timer = null; let again = false;

    const counts = () => {
      for (const s of model.sections) {
        const [n, t] = sectionCount(s, data);
        const txt = `${n}/${t}`;
        const a1 = App.$(`[data-cnt="${s.id}"]`); if (a1) { a1.textContent = txt; a1.parentElement.classList.toggle('done', n === t); a1.parentElement.classList.toggle('some', n > 0 && n < t); }
        const a2 = App.$(`[data-cnt2="${s.id}"]`); if (a2) a2.textContent = n ? `${n} de ${t} respondidos` : '';
      }
      const p = progressOf(model, data);
      App.$('#an-pbar').style.width = `${p}%`;
      App.$('#an-ptxt').textContent = `${p}% preenchido`;
      return p;
    };
    const setSave = (state) => {
      saveEl.className = `an-save ${state}`;
      saveEl.innerHTML = state === 'saving' ? '<span class="spinner"></span> Salvando…' : state === 'dirty' ? `${icon('edit', 'sm')} Alterações não salvas`
        : state === 'err' ? `${icon('alert', 'sm')} Erro ao salvar — tentando de novo` : `${icon('check', 'sm')} Salvo ${new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`;
    };
    async function save(extra = {}) {
      clearTimeout(timer); timer = null;
      if (saving) { again = true; return; }
      saving = true; dirty = false; setSave('saving');
      try {
        savingPromise = App.put(`/anamneses/${a.id}`, { data, progress: progressOf(model, data), interview_date: data.ent_data || a.interview_date, ...extra });
        await savingPromise;
        setSave(dirty ? 'dirty' : 'ok');
      } catch (ex) {
        dirty = true; setSave('err');
        if (ex.status === 403 || ex.status === 404) { App.handle(ex); saving = false; return; }
        timer = setTimeout(() => save(), 5000);
      }
      saving = false;
      if (again) { again = false; save(); }
    }
    const touch = () => { dirty = true; setSave('dirty'); counts(); clearTimeout(timer); timer = setTimeout(() => save(), 1200); };
    flushPending = Object.assign(() => { if (dirty) { save(); } flushPending = null; }, { dirty: () => dirty });

    const fieldDef = (k) => fieldsOf(model).find((f) => f.k === k);
    const refreshField = (fEl, f) => {
      const v = data[f.k];
      fEl.classList.toggle('is-filled', filled(v));
      fEl.classList.toggle('is-alert', isAlert(f, v));
      const o = fEl.querySelector('.an-other'); if (o) o.hidden = !(Array.isArray(v) ? v.includes(OTHER) : v === OTHER);
      const d = fEl.querySelector('.an-det'); if (d) d.hidden = !detShown(f, v);
    };

    form.addEventListener('input', (e) => {
      const t = e.target;
      const fEl = t.closest('[data-f]'); if (!fEl) return;
      const f = fieldDef(fEl.dataset.f);
      if (t.dataset.k) {
        const k = t.dataset.k;
        data[k] = t.type === 'number' ? (t.value === '' ? '' : Number(t.value)) : t.value;
      } else if (t.dataset.c) {
        const tbl = t.closest('table');
        if (tbl.classList.contains('an-list')) data[f.k] = readList(tbl);
        else { const r = t.closest('tr').dataset.r; data[f.k] = data[f.k] || {}; data[f.k][r] = { ...(data[f.k][r] || {}), [t.dataset.c]: t.value }; t.closest('tr').classList.toggle('is-filled', filled(data[f.k][r])); }
      }
      if (f) refreshField(fEl, f);
      touch();
    });
    form.addEventListener('change', (e) => { if (e.target.tagName === 'SELECT') { e.target.dispatchEvent(new Event('input', { bubbles: true })); } });
    form.addEventListener('click', (e) => {
      const fEl = e.target.closest('[data-f]'); if (!fEl) return;
      const f = fieldDef(fEl.dataset.f);
      const b = e.target.closest('button');
      if (!b || !f) return;
      // botões de escolha
      const chips = b.closest('.an-chips');
      if (chips) {
        const v = b.dataset.v;
        if (chips.dataset.t === 'radio') {
          data[f.k] = data[f.k] === v ? '' : v;
          chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c.dataset.v === data[f.k]));
        } else {
          // "Nenhum", "Não" e "Não se aplica" excluem as demais opções
          const excl = (x) => /^(nenhum|nenhuma|não|não se aplica)$/i.test(x);
          const cur = Array.isArray(data[f.k]) ? data[f.k] : [];
          data[f.k] = cur.includes(v) ? cur.filter((x) => x !== v) : excl(v) ? [v] : [...cur.filter((x) => !excl(x)), v];
          chips.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', data[f.k].includes(c.dataset.v)));
        }
        refreshField(fEl, f); touch();
        const o = fEl.querySelector('.an-other'); if (o && !o.hidden && b.dataset.v === OTHER) o.focus();
        const d = fEl.querySelector('.an-det'); if (d && !d.hidden && !d.value && chips.dataset.t === 'radio') d.focus();
        return;
      }
      const sc = b.closest('.an-scale');
      if (sc) {
        const n = Number(b.dataset.v); data[f.k] = data[f.k] === n ? '' : n;
        sc.querySelectorAll('button').forEach((x) => x.classList.toggle('on', Number(x.dataset.v) === data[f.k]));
        refreshField(fEl, f); touch(); return;
      }
      const yn = b.closest('.an-yn');
      if (yn) {
        const tr = b.closest('tr'); const r = tr.dataset.r; const c = yn.dataset.c; const v = b.dataset.v;
        data[f.k] = data[f.k] || {}; const row = { ...(data[f.k][r] || {}) };
        if (yn.hasAttribute('data-multi')) {
          const arr = Array.isArray(row[c]) ? [...row[c]] : []; const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); row[c] = arr;
          yn.querySelectorAll('button').forEach((x) => x.classList.toggle('on', arr.includes(x.dataset.v)));
        } else {
          row[c] = row[c] === v ? '' : v;
          yn.querySelectorAll('button').forEach((x) => x.classList.toggle('on', x.dataset.v === row[c]));
        }
        data[f.k][r] = row;
        tr.classList.toggle('is-filled', filled(row)); tr.classList.toggle('is-yes', row.on === 'Sim');
        if (c === 'on' && row.on === 'Sim') { const inp = tr.querySelector('input'); if (inp) inp.focus(); }
        refreshField(fEl, f); touch(); return;
      }
      if (b.classList.contains('an-add')) {
        const tbl = fEl.querySelector('table'); data[f.k] = [...readList(tbl), {}];
        fEl.querySelector('.an-grid-wrap').outerHTML = renderList(f, data[f.k], '');
        const rows = fEl.querySelectorAll('tbody tr'); const inp = rows[rows.length - 1].querySelector('input'); if (inp) inp.focus();
        return;
      }
      if (b.hasAttribute('data-rm')) {
        const tbl = fEl.querySelector('table'); const i = Number(b.closest('tr').dataset.i);
        const list = readList(tbl, true); list.splice(i, 1); data[f.k] = list.filter((x) => filled(x));
        fEl.querySelector('.an-grid-wrap').outerHTML = renderList(f, list.length ? list : [{}], '');
        refreshField(fEl, f); touch();
      }
    });
    function readList(tbl, keepEmpty) {
      const out = [...tbl.querySelectorAll('tbody tr')].map((tr) => Object.fromEntries([...tr.querySelectorAll('[data-c]')].map((i) => [i.dataset.c, i.value])));
      return keepEmpty ? out : out.filter((x) => filled(x));
    }

    // navegação entre seções
    const go = (sid) => { const s = App.$(`#sec-${sid}`); if (s) window.scrollTo({ top: s.getBoundingClientRect().top + window.scrollY - 86, behavior: 'smooth' }); };
    App.$('#an-nav').onclick = (e) => { const l = e.target.closest('[data-go]'); if (l) { e.preventDefault(); go(l.dataset.go); } };
    App.$('#an-jump').onchange = (e) => go(e.target.value);
    const secs = [...form.querySelectorAll('.an-sec')];
    const spy = () => {
      if (!document.body.contains(form)) { window.removeEventListener('scroll', spy); return; }
      let cur = secs[0];
      for (const s of secs) if (s.getBoundingClientRect().top < 140) cur = s;
      App.$$('#an-nav [data-go]').forEach((l) => l.classList.toggle('on', l.dataset.go === cur.dataset.s));
      const j = App.$('#an-jump'); if (j && j.value !== cur.dataset.s) j.value = cur.dataset.s;
    };
    window.addEventListener('scroll', spy, { passive: true });
    setTimeout(spy, 50);

    const toggleDone = async () => {
      const next = status === 'concluida' ? 'rascunho' : 'concluida';
      if (next === 'concluida') {
        const p = progressOf(model, data);
        if (p < 100 && !await App.confirm('Concluir anamnese', `A anamnese está ${p}% preenchida. Ela não precisa estar completa — o roteiro pode ser aplicado em partes. Deseja marcar como concluída? Você poderá reabri-la depois.`, { okText: 'Concluir' })) return;
      }
      await save({ status: next });
      status = next; App.toast(next === 'concluida' ? 'Anamnese concluída.' : 'Anamnese reaberta para edição.');
      if (next === 'concluida') App.go(`#/anamnese/${a.id}/ver`); else App.dispatch();
    };
    App.$('#an-done').onclick = toggleDone;
    App.$('#an-done2').onclick = toggleDone;
    App.$('#an-del').onclick = async () => {
      if (!await App.confirm('Excluir anamnese', 'Esta anamnese será excluída permanentemente. Lembre-se da obrigação de guarda do prontuário (mínimo de 5 anos).', { okText: 'Excluir', danger: true })) return;
      try { flushPending = null; clearTimeout(timer); await App.del(`/anamneses/${a.id}`); App.toast('Anamnese excluída.'); App.go(`#/pacientes/${a.patient_id}`); } catch (ex) { App.handle(ex); }
    };
    counts();
    setSave('ok'); saveEl.innerHTML = `${icon('check', 'sm')} Salvo`;
  }

  /* ---------- visualização / impressão ---------- */
  const show = (v) => (Array.isArray(v) ? v.join(', ') : v === undefined || v === null ? '' : String(v));
  function answerText(f, data) {
    let v = data[f.k];
    if (Array.isArray(v) && f.other && v.includes(OTHER) && data[`${f.k}_outro`]) v = v.map((x) => (x === OTHER ? data[`${f.k}_outro`] : x));
    else if (v === OTHER && data[`${f.k}_outro`]) v = data[`${f.k}_outro`];
    let s = f.t === 'scale' && v !== '' && v !== undefined ? `${v} / 10` : f.t === 'date' && v ? App.fmtDate(v) : show(v);
    if (f.det && data[`${f.k}_det`] && detShown(f, data[f.k])) s += `${s ? ' — ' : ''}${f.det}: ${data[`${f.k}_det`]}`;
    return s;
  }
  function docField(f, data, blanks) {
    if (f.t === 'sub') return `<h4 class="an-d-sub">${esc(f.text)}</h4>`;
    if (f.t === 'info') return f.tone === 'alert' ? '' : `<p class="an-d-info">${esc(f.text)}</p>`;
    if (f.t === 'grid') {
      const v = data[f.k] || {};
      const rs = f.rows.filter((r) => blanks || filled(v[r.k]));
      if (!rs.length) return '';
      return `<div class="an-d-full"><table class="an-d-table"><thead><tr><th>${esc(f.l)}</th>${f.cols.map((c) => `<th>${esc(c.l)}</th>`).join('')}</tr></thead>
        <tbody>${rs.map((r) => `<tr class="${(v[r.k] || {}).on === 'Sim' ? 'yes' : ''}"><td>${esc(r.l)}</td>${f.cols.map((c) => `<td>${esc(show((v[r.k] || {})[c.k]))}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    if (f.t === 'list') {
      const rs = (Array.isArray(data[f.k]) ? data[f.k] : []).filter(filled);
      if (!rs.length && !blanks) return '';
      const body = rs.length ? rs : [{}, {}, {}];
      return `<div class="an-d-full"><div class="an-d-l">${esc(f.l)}</div><table class="an-d-table"><thead><tr>${f.cols.map((c) => `<th>${esc(c.l)}</th>`).join('')}</tr></thead>
        <tbody>${body.map((r) => `<tr>${f.cols.map((c) => `<td>${esc(r[c.k] || '')}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
    }
    const txt = answerText(f, data);
    if (!txt && !blanks) return '';
    const long = f.t === 'area' || f.t === 'checks' || f.full;
    return `<div class="an-d-item ${long ? 'full' : ''} ${isAlert(f, data[f.k]) ? 'alert' : ''}"><span>${esc(f.l)}</span><b>${txt ? esc(txt) : '<i class="an-blank"></i>'}</b></div>`;
  }

  function renderDoc(el, a, model) {
    const data = a.data || {};
    const s = App.state.settings || {};
    const docLogo = App.brand ? App.brand('document') : null;
    let blanks = false;
    const canEdit = a.can_edit;
    el.innerHTML = `
      <a class="crumb" href="#/pacientes/${a.patient_id}">${icon('chevL', 'sm')} ${esc(a.patient_social_name || a.patient_name)}</a>
      <div class="page-head"><div><h1 style="font-size:30px">${esc(model.title)}</h1><div class="sub">${esc(a.patient_social_name || a.patient_name)} · ${statusBadge(a)}</div></div>
        <div class="actions">
          <label class="check no-print" style="margin-right:6px"><input type="checkbox" id="an-blanks"> Incluir campos em branco</label>
          <button class="btn" id="an-print">${icon('print')} Imprimir / PDF</button>
          ${canEdit ? `<a class="btn primary" href="#/anamnese/${a.id}/editar">${icon('edit')} ${a.status === 'concluida' ? 'Editar' : 'Continuar preenchendo'}</a>` : ''}
        </div></div>
      <article class="report-doc an-doc" id="an-doc"></article>`;
    const draw = () => {
      App.$('#an-doc').innerHTML = `
        <div class="rd-head">
          ${docLogo ? `<img class="wide" src="${esc(docLogo)}" alt="">` : `<img src="img/logo.svg" alt=""><div><div class="serif" style="font-size:22px;font-weight:600">${esc(s.clinic_name || '')}</div><div class="faint brand-caps" style="color:var(--gold)">${esc(s.tagline || '')}</div></div>`}
          <div style="margin-left:auto;text-align:right;font-size:12px" class="faint">${[s.phone, s.email, s.address].filter(Boolean).map(esc).join('<br>')}</div>
        </div>
        <h2>${esc(model.title)}</h2>
        <div class="an-d-subtitle">${esc(model.subtitle)}</div>
        <div class="rd-meta"><span><b>Paciente:</b> ${esc(a.patient_social_name || a.patient_name)}</span>${data.ent_data ? `<span><b>Entrevista:</b> ${App.fmtDate(data.ent_data)}</span>` : ''}
          <span><b>Profissional:</b> ${esc(a.author_name || '—')}${a.author_register ? ` — ${esc(a.author_register)}` : ''}</span>
          <span class="no-print" style="color:var(--gold)">${icon('lock', 'sm')} Sigiloso</span></div>
        ${model.sections.map((sec) => {
          const fields = sec.id === 'declaracao' ? sec.fields.filter((f) => f.t === 'info') : sec.fields;
          // subtítulo só aparece se algo abaixo dele foi respondido
          const inner = fields.map((f, i) => {
            if (f.t === 'sub' && !blanks) {
              const until = fields.slice(i + 1); const j = until.findIndex((x) => x.t === 'sub');
              if (!(j < 0 ? until : until.slice(0, j)).some((x) => answerable(x) && filled(data[x.k]))) return '';
            }
            return docField(f, data, blanks);
          }).join('');
          const hasAnswer = sec.fields.some((f) => answerable(f) && filled(data[f.k]));
          if (!blanks && !hasAnswer && sec.id !== 'declaracao') return '';
          return `<section class="an-d-sec"><h3>${esc(sec.title)}</h3><div class="an-d-grid">${inner}</div></section>`;
        }).join('')}
        <div class="an-d-place">${esc(data.decl_local || '')}${data.decl_local ? ', ' : 'Local e data: ____________________, '}${data.decl_data ? App.fmtDate(data.decl_data) : '____/____/________'}</div>
        <div class="an-d-signs">
          <div><hr>${esc(model.signer)}</div>
          <div><hr>${esc(a.author_name || '')}<br>${esc(a.author_title || 'Psicóloga')}${a.author_register ? ` · ${esc(a.author_register)}` : ''}</div>
        </div>
        <div class="faint no-print" style="margin-top:36px;font-size:12px;border-top:1px solid var(--border);padding-top:12px">Iniciada em ${App.fmtDateTime(a.created_at)} · atualizada em ${App.fmtDateTime(a.updated_at)} · ${a.progress || 0}% preenchida</div>`;
    };
    draw();
    App.$('#an-blanks').onchange = (e) => { blanks = e.target.checked; draw(); };
    App.$('#an-print').onclick = () => window.print();
  }
})();

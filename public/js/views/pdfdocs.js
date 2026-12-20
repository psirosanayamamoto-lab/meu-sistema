/* Documentos em PDF para o paciente preencher e assinar: modelos, envio por link, devolução e registro */
'use strict';
(function () {
  const { esc, icon } = App;
  const d10 = (v) => String(v || '').slice(0, 10);
  const canPdf = () => App.can('pacientes');

  /* Campos conhecidos do contrato de psicoterapia (e de modelos parecidos).
     grupo p = dados do paciente (preenchidos pelo cadastro, o paciente pode corrigir)
     grupo c = combinado (você define; bloqueado para o paciente) */
  const KNOWN = {
    nome_do_paciente_capa: ['Nome (capa)', 'p', 'nome'],
    nome_completo: ['Nome completo', 'p', 'nome'],
    '000_000_000_00': ['CPF', 'p', 'cpf'],
    cpf: ['CPF', 'p', 'cpf'],
    dd_mm_aaaa: ['Data de nascimento', 'p', 'nasc'],
    endereco_completo_cidade: ['Endereço', 'p', 'endereco'],
    telefone: ['Telefone', 'p', 'tel'],
    e_mail: ['E-mail', 'p', 'email'],
    nome_parentesco_e_telefon: ['Contato de emergência', 'p', 'emerg'],
    nome_do_paciente: ['Nome sob a assinatura', 'p', 'nome'],
    nome_do_paciente_2: ['Nome sob a assinatura do anexo', 'p', 'nome'],
    nome_parentesco_telefone: ['Anexo · contato de emergência 1', 'p', 'emerg'],
    abordagem_teorica: ['Abordagem teórica', 'c'],
    semanal: ['Frequência das sessões', 'c'],
    nome_da_plataforma: ['Plataforma do atendimento online', 'c'],
    valor: ['Valor por sessão (R$)', 'c', 'valor'],
    valor_por_extenso: ['Valor por extenso', 'c', 'extenso'],
    chave: ['Chave PIX', 'c'],
    '2_duas': ['Sessões em aberto para suspender agendamentos', 'c'],
  };
  const SKIP = /^(rubrica_|assinatura_)|^(dia|mes|ano)(_\d+)?$|aceite/i;
  const pretty = (n) => n.replace(/_/g, ' ').replace(/\s+\d+$/, '').replace(/^./, (c) => c.toUpperCase());
  const labelOf = (n) => (KNOWN[n] ? KNOWN[n][0] : pretty(n));
  const groupOf = (n) => (KNOWN[n] ? KNOWN[n][1] : 'o');

  function autoValue(src, p) {
    if (!p) return '';
    const fee = p.session_fee_cents;
    switch (src) {
      case 'nome': return p.name || '';
      case 'cpf': return p.cpf || '';
      case 'nasc': return p.birth_date ? App.fmtDate(p.birth_date) : '';
      case 'endereco': return p.address || '';
      case 'tel': return p.phone || '';
      case 'email': return p.email || '';
      case 'emerg': return p.emergency_contact || '';
      case 'valor': return fee ? (fee / 100).toFixed(2).replace('.', ',') : '';
      case 'extenso': return fee ? App.extenso(fee) : '';
      default: return '';
    }
  }

  const STATUS = {
    enviado: ['Enviado', 'var(--sky)', 'send'],
    aberto: ['Aberto pelo paciente', 'var(--gold)', 'file'],
    devolvido: ['Devolvido — conferir', 'var(--amber, #c9852b)', 'upload'],
    concluido: ['Assinado e guardado', 'var(--teal)', 'check'],
    cancelado: ['Cancelado', 'var(--text-3)', 'alert'],
  };
  App.PDF_STATUS = STATUS;
  const badge = (r) => {
    const s = r.expired ? ['Link expirado', 'var(--rose)', 'clock'] : STATUS[r.status] || [r.status, 'var(--text-3)', 'file'];
    return `<span class="pdf-st" style="--c:${s[1]}">${icon(s[2], 'sm')} ${esc(s[0])}</span>`;
  };
  App.pdfBadge = badge;

  const linkOf = (token) => `${location.origin}/d/${token}`;
  const waText = (r, token, p) => `Olá, ${((p && (p.social_name || p.name)) || r.patient_social_name || r.patient_name || '').split(' ')[0]}! Segue o ${r.title} para você ler, preencher e assinar:\n${linkOf(token)}\n\nNo link há o passo a passo, e é por ele mesmo que você devolve o documento assinado. Qualquer dúvida, estou à disposição.`;

  async function uploadPdf(url, file, extra = {}) {
    if (file.size > 25 * 1048576) throw new Error('O arquivo passa de 25 MB.');
    const r = await fetch(`/api${url}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/pdf', 'X-Pdf-Upload': '1', 'X-File-Name': encodeURIComponent(file.name), ...extra }, body: file });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error || 'Não foi possível enviar o arquivo.');
    return j;
  }

  /* ---------- modelos (administração) ---------- */
  App.openPdfTemplateUpload = (onDone) => {
    App.modal({
      title: 'Adicionar modelo em PDF', icon: 'upload',
      body: `<p class="faint" style="margin:0 0 14px;line-height:1.6">Envie o PDF <b>preenchível</b> (com campos de formulário), como o seu contrato de psicoterapia. O arquivo fica guardado com criptografia; a cada envio o sistema preenche os dados do paciente e gera um link pessoal.</p>
        ${App.field('Nome do documento', 'name', '', { ph: 'Ex.: Contrato de psicoterapia' })}
        <label class="as-drop" style="margin-top:6px"><input type="file" accept="application/pdf,.pdf" name="file" hidden>${icon('upload')}<span data-fn>Escolher o arquivo PDF</span></label>`,
      foot: `<button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok disabled>${icon('check')} Adicionar modelo</button>`,
      onMount(m, close) {
        const inp = m.querySelector('[name=file]'); const ok = m.querySelector('[data-ok]'); const nm = m.querySelector('[name=name]');
        inp.onchange = () => { const f = inp.files[0]; m.querySelector('[data-fn]').textContent = f ? f.name : 'Escolher o arquivo PDF'; ok.disabled = !f; if (f && !nm.value) nm.value = f.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim(); };
        ok.onclick = async () => {
          try {
            const t = await App.busy(ok, () => uploadPdf('/pdf-templates', inp.files[0], { 'X-Doc-Name': encodeURIComponent(nm.value.trim()) }));
            close(); App.toast(`Modelo adicionado — ${t.fields.length} campos encontrados.`);
            App.openPdfTemplateConfig(t, onDone);
          } catch (e) { App.handle(e); }
        };
      },
    });
  };

  App.openPdfTemplateConfig = (t, onDone) => {
    const text = t.fields.filter((f) => f.type === 'text' && !SKIP.test(f.name));
    const comb = text.filter((f) => groupOf(f.name) === 'c');
    const others = text.filter((f) => groupOf(f.name) === 'o');
    App.modal({
      title: `Configurar: ${t.name}`, icon: 'settings', size: 'wide',
      body: `${App.field('Nome do documento', 'tname', t.name)}
        <h4 class="pdf-h">Valores do combinado <span class="faint">— já vêm preenchidos em todo envio e ficam bloqueados para o paciente</span></h4>
        ${comb.length ? `<div class="grid-2">${comb.map((f) => App.field(labelOf(f.name), `d:${f.name}`, t.defaults[f.name] || '', { ph: KNOWN[f.name] && KNOWN[f.name][2] ? 'Automático pelo cadastro do paciente' : '' })).join('')}</div>` : '<p class="faint">Nenhum campo do combinado reconhecido neste PDF.</p>'}
        ${others.length ? `<details class="pdf-more"><summary>Outros campos do PDF (${others.length}) — opcional</summary><div class="grid-2" style="margin-top:12px">${others.map((f) => App.field(labelOf(f.name), `d:${f.name}`, t.defaults[f.name] || '')).join('')}</div></details>` : ''}
        <p class="faint" style="font-size:12.5px;margin:14px 0 0">Rubricas, assinaturas, a data e a Ficha de Segurança ficam para o paciente preencher. Campos: ${t.fields.length} · páginas: ${t.pages || '—'}.</p>`,
      foot: `<button class="btn ghost danger" data-del>${icon('trash')} Remover modelo</button><span style="flex:1"></span><button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>${icon('check')} Salvar</button>`,
      onMount(m, close) {
        m.querySelector('[data-ok]').onclick = async (e) => {
          const defaults = {}; m.querySelectorAll('[name^="d:"]').forEach((i) => { defaults[i.name.slice(2)] = i.value; });
          try { await App.busy(e.currentTarget, () => App.put(`/pdf-templates/${t.id}`, { name: m.querySelector('[name=tname]').value, defaults })); close(); App.toast('Modelo salvo.'); onDone && onDone(); } catch (ex) { App.handle(ex); }
        };
        m.querySelector('[data-del]').onclick = async () => {
          if (!await App.confirm('Remover modelo', 'O modelo deixa de aparecer para novos envios. Os documentos já enviados e assinados continuam guardados.', { okText: 'Remover', danger: true })) return;
          try { await App.del(`/pdf-templates/${t.id}`); close(); App.toast('Modelo removido.'); onDone && onDone(); } catch (ex) { App.handle(ex); }
        };
      },
    });
  };

  /* ---------- enviar ao paciente ---------- */
  App.openPdfSend = async ({ template, patientId } = {}, onDone) => {
    const templates = template ? [template] : await App.get('/pdf-templates');
    if (!templates.length) return App.toast(App.isAdmin() ? 'Adicione primeiro um modelo em PDF (Documentos › Modelos em PDF).' : 'Nenhum modelo em PDF cadastrado. Peça à administração.', 'err');
    const opts = await App.patientOptions(patientId);
    let t = templates[0]; let p = null;
    const m0 = App.modal({
      title: 'Enviar para o paciente preencher e assinar', icon: 'send', size: 'wide',
      body: `<div class="grid-2">
          <div class="field"><label>Documento</label><select class="select" name="tpl">${templates.map((x) => `<option value="${x.id}">${esc(x.name)}</option>`).join('')}</select></div>
          <div class="field"><label>Paciente</label><select class="select" name="pid">${opts || '<option value="">—</option>'}</select></div></div>
        <div id="ps-fields"></div>`,
      foot: `<div class="field" style="margin:0;display:flex;gap:8px;align-items:center"><label style="margin:0;white-space:nowrap">Link válido por</label><select class="select" name="days" style="width:auto">${[7, 15, 30, 60, 90].map((n) => `<option value="${n}" ${n === 30 ? 'selected' : ''}>${n} dias</option>`).join('')}</select></div>
        <span style="flex:1"></span><button class="btn" data-close>Cancelar</button><button class="btn primary" data-ok>${icon('send')} Gerar link</button>`,
      async onMount(m, close) {
        const box = m.querySelector('#ps-fields');
        const draw = async () => {
          t = templates.find((x) => String(x.id) === m.querySelector('[name=tpl]').value) || t;
          const pid = Number(m.querySelector('[name=pid]').value) || null;
          p = pid ? await App.get(`/patients/${pid}`).catch(() => null) : null;
          const text = t.fields.filter((f) => f.type === 'text' && !SKIP.test(f.name));
          const val = (f) => { const k = KNOWN[f.name]; const auto = k && k[2] ? autoValue(k[2], p) : ''; return t.defaults[f.name] || auto; };
          const row = (f, lockedDefault) => `<div class="field ${/endereco|extenso|emerg|contato/i.test(f.name) ? 'span-2' : ''}"><label>${esc(labelOf(f.name))}${lockedDefault ? ` <span class="pdf-lock" title="Bloqueado para o paciente">${icon('lock', 'sm')}</span>` : ''}</label><input class="input" data-pf="${esc(f.name)}" data-lock="${lockedDefault ? 1 : 0}" value="${esc(val(f))}"></div>`;
          const P_ = text.filter((f) => groupOf(f.name) === 'p'); const C_ = text.filter((f) => groupOf(f.name) === 'c'); const O_ = text.filter((f) => groupOf(f.name) === 'o');
          box.innerHTML = `${P_.length ? `<h4 class="pdf-h">Dados do paciente <span class="faint">— vêm do cadastro; o paciente confere e completa</span></h4><div class="grid-2 pdf-grid">${P_.map((f) => row(f, false)).join('')}</div>` : ''}
            ${C_.length ? `<h4 class="pdf-h">Combinado <span class="faint">— bloqueado para o paciente</span></h4><div class="grid-2 pdf-grid">${C_.map((f) => row(f, true)).join('')}</div>` : ''}
            ${O_.length ? `<details class="pdf-more"><summary>Outros campos (${O_.length}) — em branco o paciente preenche</summary><div class="grid-2 pdf-grid" style="margin-top:10px">${O_.map((f) => row(f, false)).join('')}</div></details>` : ''}
            <p class="faint" style="font-size:12.5px;margin:12px 0 0">${icon('lock', 'sm')} Rubricas, assinaturas, data, o aceite e a Ficha de Segurança ficam em branco para o paciente.</p>`;
        };
        m.querySelector('[name=tpl]').onchange = draw; m.querySelector('[name=pid]').onchange = draw;
        await draw();
        m.querySelector('[data-ok]').onclick = async (e) => {
          const pid = Number(m.querySelector('[name=pid]').value);
          if (!pid) return App.toast('Escolha o paciente.', 'err');
          const values = {}; const locked = [];
          m.querySelectorAll('[data-pf]').forEach((i) => { if (i.value.trim()) { values[i.dataset.pf] = i.value.trim(); if (i.dataset.lock === '1') locked.push(i.dataset.pf); } });
          try {
            const r = await App.busy(e.currentTarget, () => App.post('/pdf-requests', { patient_id: pid, template_id: t.id, values, locked, days: Number(m.querySelector('[name=days]').value) }));
            close(); onDone && onDone(r);
            App.openPdfShare(r, r.token, p);
          } catch (ex) { App.handle(ex); }
        };
      },
    });
    return m0;
  };

  /* ---------- link pronto para enviar ---------- */
  App.openPdfShare = (r, token, p) => {
    const link = linkOf(token);
    const phone = String((p && (p.phone || p.guardian_phone)) || '').replace(/\D/g, '');
    const msg = waText(r, token, p);
    App.modal({
      title: 'Link pronto', icon: 'check',
      body: `<p style="margin:0 0 12px;line-height:1.6">Envie o link para <b>${esc(r.patient_social_name || r.patient_name)}</b>. Pela página, o paciente baixa o PDF, preenche, assina (gov.br ou à mão) e devolve o arquivo — que volta direto para cá.</p>
        <div class="pdf-link"><input class="input" readonly value="${esc(link)}"><button class="btn" data-copy>${icon('copy', 'sm')} Copiar</button></div>
        <div class="pdf-share">
          <a class="btn" target="_blank" rel="noopener" href="https://wa.me/${phone ? `55${phone.replace(/^55/, '')}` : ''}?text=${encodeURIComponent(msg)}">${icon('whatsapp')} WhatsApp</a>
          <a class="btn" href="mailto:${esc((p && p.email) || '')}?subject=${encodeURIComponent(r.title)}&body=${encodeURIComponent(msg)}">${icon('send')} E-mail</a>
          <button class="btn ghost" data-msg>${icon('copy', 'sm')} Copiar mensagem</button></div>
        <p class="faint" style="font-size:12.5px;margin:12px 0 0">${icon('clock', 'sm')} Válido até ${App.fmtDate(d10(r.expires_at))}. Você acompanha a situação em Documentos › Documentos emitidos e na ficha do paciente.</p>`,
      foot: `<a class="btn" href="#/documento-pdf/${r.id}" data-close>Acompanhar este envio</a><button class="btn primary" data-close>Pronto</button>`,
      onMount(m) {
        const copy = async (t, ok) => { try { await navigator.clipboard.writeText(t); App.toast(ok); } catch { App.toast('Não foi possível copiar automaticamente — selecione e copie.', 'err'); } };
        m.querySelector('[data-copy]').onclick = () => copy(link, 'Link copiado.');
        m.querySelector('[data-msg]').onclick = () => copy(msg, 'Mensagem copiada.');
      },
    });
  };

  /* ---------- seção na tela de Documentos e na ficha do paciente ---------- */
  App.pdfSectionHTML = () => (canPdf() ? `<div class="card pdf-sec" id="pdf-sec"><div class="card-head"><h3>${icon('pen')} Para o paciente preencher e assinar <span class="faint" style="font-weight:500;font-size:13px">· PDF por link</span></h3>
      ${App.isAdmin() ? `<button class="btn sm" data-addtpl>${icon('upload', 'sm')} Adicionar modelo em PDF</button>` : ''}</div><div class="card-body" data-tpls><span class="spinner" style="display:inline-block;color:var(--accent)"></span></div></div>` : '');

  App.bindPdfSection = async (root, pid, refresh) => {
    const sec = root.querySelector('#pdf-sec'); if (!sec) return;
    const load = async () => {
      const tpls = await App.get('/pdf-templates').catch(() => []);
      const box = sec.querySelector('[data-tpls]');
      box.innerHTML = tpls.length ? `<div class="pdf-tpls">${tpls.map((t) => `<div class="pdf-tpl"><div class="pdf-tpl-ic">${icon('pdf')}</div><div><b>${esc(t.name)}</b><span class="faint">${t.pages || '?'} páginas · ${t.fields.length} campos</span></div>
          <div class="pdf-tpl-act">${App.isAdmin() ? `<button class="btn sm ghost icon-only" data-cfg="${t.id}" title="Configurar">${icon('settings', 'sm')}</button>` : ''}<a class="btn sm ghost icon-only" href="/api/pdf-templates/${t.id}/file" target="_blank" rel="noopener" title="Ver o modelo">${icon('file', 'sm')}</a>
          ${App.can('pacientes', 'edit') ? `<button class="btn sm primary" data-send="${t.id}">${icon('send', 'sm')} Enviar</button>` : ''}</div></div>`).join('')}</div>`
        : `<div class="pdf-empty">${icon('pdf')}<div><b>Nenhum modelo em PDF ainda.</b><br><span class="faint">${App.isAdmin() ? 'Adicione o seu contrato em PDF preenchível: o sistema preenche os dados do paciente, gera o link para ele assinar e guarda a via assinada.' : 'A administração ainda não cadastrou modelos.'}</span></div></div>`;
      box.querySelectorAll('[data-send]').forEach((b) => { b.onclick = () => App.openPdfSend({ template: tpls.find((t) => String(t.id) === b.dataset.send), patientId: pid }, () => refresh && refresh()); });
      box.querySelectorAll('[data-cfg]').forEach((b) => { b.onclick = () => App.openPdfTemplateConfig(tpls.find((t) => String(t.id) === b.dataset.cfg), load); });
    };
    const add = sec.querySelector('[data-addtpl]'); if (add) add.onclick = () => App.openPdfTemplateUpload(load);
    await load();
  };

  /* linhas para a lista de documentos emitidos */
  App.pdfIssuedRows = async (pid) => {
    if (!canPdf()) return [];
    const list = await App.get(`/pdf-requests${pid ? `?patient_id=${pid}` : ''}`).catch(() => []);
    return list.map((r) => ({ date: d10(r.completed_at || r.returned_at || r.created_at), kind: r.title, icon: 'pen', title: '', status: badge(r), patient: r.patient_social_name || r.patient_name, author: r.author_name, href: `#/documento-pdf/${r.id}` }));
  };

  /* ---------- acompanhamento de um envio ---------- */
  App.route('documento-pdf', {
    allowed: canPdf,
    async render(el, id) {
      const r = await App.get(`/pdf-requests/${id}`);
      const p = await App.get(`/patients/${r.patient_id}`).catch(() => null);
      const steps = [
        ['send', 'Enviado', r.created_at],
        ['file', 'Aberto pelo paciente', r.opened_at],
        ['upload', 'Devolvido', r.returned_at],
        ['check', 'Assinado e guardado', r.completed_at],
      ];
      const fileRow = (f) => {
        const c = f.check || {};
        const chips = [
          c.signed_digital ? `<span class="pdf-chip ok">${icon('check', 'sm')} Assinatura digital${c.signatures > 1 ? ` (${c.signatures})` : ''}</span>` : `<span class="pdf-chip">${icon('pen', 'sm')} Sem assinatura digital</span>`,
          c.accepted === true ? `<span class="pdf-chip ok">${icon('check', 'sm')} Aceite marcado</span>` : c.accepted === false ? `<span class="pdf-chip warn">${icon('alert', 'sm')} Aceite não marcado</span>` : '',
          c.total ? `<span class="pdf-chip ${c.filled >= c.total ? 'ok' : ''}">${c.filled}/${c.total} campos preenchidos</span>` : c.unreadable ? `<span class="pdf-chip">Campos não legíveis (PDF digitalizado ou assinado)</span>` : '',
        ].join('');
        return `<div class="pdf-file"><div class="pdf-tpl-ic">${icon('pdf')}</div><div class="pdf-file-main"><b>${esc(f.kind === 'final' ? 'Via final assinada' : f.uploaded_by ? 'Anexado pela profissional' : 'Devolvido pelo paciente (pelo link)')}</b>
          <span class="faint">${App.fmtDate(d10(f.created_at))} ${App.fmtTime(String(f.created_at).replace(' ', 'T'))} · ${(f.size / 1048576).toFixed(2).replace('.', ',')} MB${f.uploader ? ` · ${esc(f.uploader)}` : ''}</span>
          <div class="pdf-chips">${chips}</div>
          ${c.empty && c.empty.length && c.filled < c.total ? `<details class="pdf-more"><summary>Campos em branco (${c.empty.length})</summary><p class="faint" style="font-size:12.5px">${c.empty.map((n) => esc(labelOf(n))).join(' · ')}</p></details>` : ''}
          <span class="faint" style="font-size:11px;font-family:ui-monospace,monospace">SHA-256 ${esc(String(f.sha256).slice(0, 16))}…</span></div>
          <div class="pdf-tpl-act">${r.can_open ? `<a class="btn sm" href="/api/pdf-requests/${r.id}/files/${f.id}" target="_blank" rel="noopener">${icon('file', 'sm')} Abrir</a><a class="btn sm ghost icon-only" href="/api/pdf-requests/${r.id}/files/${f.id}?download=1" title="Baixar">${icon('download', 'sm')}</a>` : `<span class="faint" style="font-size:12px">${icon('lock', 'sm')} Acesso restrito ao prontuário</span>`}</div></div>`;
      };
      const active = !['concluido', 'cancelado'].includes(r.status);
      el.innerHTML = `<a class="crumb" href="#/documentos-emitidos">${icon('chevL', 'sm')} Documentos emitidos</a>
        <div class="page-head"><div><h1>${icon('pen')} ${esc(r.title)}</h1><div class="sub"><a href="#/pacientes/${r.patient_id}">${esc(r.patient_social_name || r.patient_name)}</a> · enviado por ${esc(r.author_name || '—')} em ${App.fmtDate(d10(r.created_at))}</div></div><div>${badge(r)}</div></div>
        <div class="pdf-steps">${steps.map(([ic, l, at], i) => `<div class="pdf-step ${at ? 'on' : ''}${i === 3 && r.status === 'cancelado' ? ' off' : ''}">${icon(ic, 'sm')}<b>${l}</b><span>${at ? `${App.fmtDate(d10(at))} ${App.fmtTime(String(at).replace(' ', 'T'))}` : '—'}</span></div>`).join('')}</div>
        <div class="grid-2 pdf-cols">
          <div class="card card-pad"><h3 class="pdf-h3">${icon('file')} Arquivos</h3>
            <div class="pdf-file"><div class="pdf-tpl-ic">${icon('pdf')}</div><div class="pdf-file-main"><b>Documento enviado</b><span class="faint">Com os dados preenchidos · SHA-256 ${esc(String(r.sent_sha256 || '').slice(0, 16))}…</span></div>
              <div class="pdf-tpl-act"><a class="btn sm ghost" href="/api/pdf-requests/${r.id}/sent" target="_blank" rel="noopener">${icon('file', 'sm')} Ver</a></div></div>
            ${r.files.length ? r.files.slice().reverse().map(fileRow).join('') : '<p class="faint" style="margin:14px 0 0">O paciente ainda não devolveu o documento.</p>'}
            ${r.can_edit ? `<label class="as-drop" style="margin-top:16px"><input type="file" accept="application/pdf,.pdf" id="pdf-up" hidden>${icon('upload')}<span>Anexar PDF assinado (recebido por WhatsApp, e-mail ou digitalizado)</span></label>
              <label class="check" style="margin-top:8px"><input type="checkbox" id="pdf-final"> <span>É a via final, assinada pelas duas partes — concluir o registro</span></label>` : ''}
          </div>
          <div class="card card-pad"><h3 class="pdf-h3">${icon('send')} Link do paciente</h3>
            ${active && r.token ? `<div class="pdf-link"><input class="input" readonly value="${esc(linkOf(r.token))}"><button class="btn" data-share>${icon('share', 'sm')} Enviar</button></div>
              <p class="faint" style="font-size:12.5px;margin:8px 0 0">${r.expired ? `${icon('alert', 'sm')} Expirou em ${App.fmtDate(d10(r.expires_at))}.` : `Válido até ${App.fmtDate(d10(r.expires_at))}.`}</p>`
              : `<p class="faint">${r.status === 'concluido' ? 'Documento concluído — o link foi desativado.' : 'Envio cancelado — o link foi desativado.'}</p>`}
            ${r.can_edit ? `<div class="pdf-actions">
              ${r.files.length && r.status !== 'concluido' && r.status !== 'cancelado' ? `<button class="btn primary" data-st="concluido">${icon('check')} Conferi — concluir registro</button>` : ''}
              ${!active || r.expired ? `<button class="btn" data-st="reabrir">${icon('clock')} Reabrir o link por 15 dias</button>` : ''}
              ${active ? `<button class="btn ghost" data-st="cancelado">${icon('alert', 'sm')} Cancelar envio</button>` : ''}
              <button class="btn ghost danger" data-del>${icon('trash', 'sm')} Excluir</button></div>` : ''}
            <div class="ia-note" style="margin-top:16px">${icon('lock', 'sm')}<div>O PDF devolvido pode conter informações de saúde (Ficha de Segurança). Fica guardado com criptografia, e cada abertura é registrada na auditoria.</div></div>
          </div></div>`;

      const sh = el.querySelector('[data-share]'); if (sh) sh.onclick = () => App.openPdfShare(r, r.token, p);
      const up = el.querySelector('#pdf-up');
      if (up) up.onchange = async () => {
        const f = up.files[0]; if (!f) return;
        const final = el.querySelector('#pdf-final').checked;
        try { App.toast('Enviando…'); await uploadPdf(`/pdf-requests/${r.id}/files`, f, final ? { 'X-Complete': '1' } : {}); App.toast(final ? 'Via final guardada — registro concluído.' : 'Arquivo anexado.'); App.dispatch(); } catch (e) { App.handle(e); up.value = ''; }
      };
      el.querySelectorAll('[data-st]').forEach((b) => {
        b.onclick = async () => {
          const st = b.dataset.st;
          if (st === 'cancelado' && !await App.confirm('Cancelar envio', 'O link deixa de funcionar para o paciente. Os arquivos já recebidos continuam guardados.', { okText: 'Cancelar envio', danger: true })) return;
          try { await App.busy(b, () => App.post(`/pdf-requests/${r.id}/status`, { status: st, days: 15 })); App.toast(st === 'concluido' ? 'Registro concluído. O documento fica guardado na ficha do paciente.' : st === 'reabrir' ? 'Link reaberto por 15 dias.' : 'Envio cancelado.'); App.dispatch(); } catch (e) { App.handle(e); }
        };
      });
      const del = el.querySelector('[data-del]');
      if (del) del.onclick = async () => {
        if (!await App.confirm('Excluir envio', 'O envio e todos os arquivos recebidos (inclusive o assinado) serão apagados definitivamente.', { okText: 'Excluir', danger: true })) return;
        try { await App.del(`/pdf-requests/${r.id}`); App.toast('Envio excluído.'); App.go('#/documentos-emitidos'); } catch (e) { App.handle(e); }
      };
    },
  });
})();

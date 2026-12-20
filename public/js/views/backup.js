/* Backup e migração — cópia protegida, exportação para outro sistema, cópias automáticas e restauração */
'use strict';
(function () {
  const { esc, icon } = App;
  const size = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  const when = (iso) => (iso ? new Date(iso).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'nunca');
  const daysSince = (iso) => (iso ? Math.floor((Date.now() - new Date(iso).getTime()) / 86400000) : null);

  async function postDownload(path, body, fallbackName) {
    const res = await fetch('/api' + path, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Não foi possível gerar o arquivo.'); }
    const name = (/filename="([^"]+)"/.exec(res.headers.get('Content-Disposition') || '') || [])[1] || fallbackName;
    const blob = await res.blob(); const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return { name, size: blob.size };
  }
  const b64 = (s) => btoa(unescape(encodeURIComponent(s)));

  /* senha do administrador (+ senha da cópia, quando for o caso) */
  function askPasswords({ title, icon: ic, text, withBackupPw, extra = '', okText, danger }) {
    return new Promise((resolve) => {
      let done = false;
      App.modal({
        title, icon: ic, size: 'wide',
        body: `<form id="bk-pw" class="grid-2">
          <p class="muted span-2" style="margin:0">${text}</p>
          ${extra}
          ${withBackupPw ? `${App.field('Senha da cópia *', 'backup_password', '', { type: 'password', attrs: 'required minlength="8" autocomplete="new-password"' })}
            ${App.field('Repita a senha da cópia *', 'backup_password2', '', { type: 'password', attrs: 'required minlength="8" autocomplete="new-password"' })}` : ''}
          ${App.field('Sua senha de administrador *', 'admin_password', '', { type: 'password', cls: 'span-2', attrs: 'required autocomplete="current-password"', hint: 'Confirmação de segurança. A ação fica registrada nos logs.' })}
        </form>`,
        foot: `<button class="btn" data-close>Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" id="bk-ok">${icon('check')} ${esc(okText)}</button>`,
        onMount(m, close) {
          const f = m.querySelector('#bk-pw');
          const ok = async () => {
            if (!f.reportValidity()) return;
            const d = App.formData(f);
            if (withBackupPw && d.backup_password !== d.backup_password2) return App.toast('As senhas da cópia não conferem.', 'err');
            const fileInput = f.querySelector('input[type=file]');
            done = true; close(); resolve({ ...d, file: fileInput ? fileInput.files[0] : null, include_clinical: f.querySelector('[name=include_clinical]') ? f.querySelector('[name=include_clinical]').checked : undefined });
          };
          m.querySelector('#bk-ok').onclick = ok;
          f.onsubmit = (e) => { e.preventDefault(); ok(); };
          const obs = new MutationObserver(() => { if (!document.body.contains(m)) { obs.disconnect(); if (!done) resolve(null); } });
          obs.observe(document.body, { childList: true, subtree: true });
        },
      });
    });
  }

  App.route('backup', {
    allowed: () => App.isAdmin(),
    async render(el) {
      const st = await App.get('/backup/status');
      const lastSafe = [st.manual_last, st.export_last].filter(Boolean).sort().pop();
      const age = daysSince(lastSafe);
      const c = st.counts || {};
      el.innerHTML = `${App.pageHead('Backup e migração', 'Guarde uma cópia de todos os dados e leve-os para outro computador ou outro sistema quando precisar.', '', 'Minha clínica')}
        ${st.pending_restore ? `<div class="bk-alert warn">${icon('alert')}<div><b>Restauração agendada.</b> A cópia de ${esc(when(st.pending_restore.backup_created_at))} (${st.pending_restore.counts ? `${st.pending_restore.counts.patients} pacientes, ${st.pending_restore.counts.appointments} atendimentos` : ''}) será aplicada quando o sistema for <b>reiniciado</b>. Os dados atuais ficarão guardados em <code>backups/</code>.
          <div style="margin-top:8px"><button class="btn sm" id="bk-cancel">${icon('x', 'sm')} Cancelar restauração</button></div></div></div>` : ''}
        ${st.last_restore ? `<div class="bk-alert ok">${icon('check')}<div>Última restauração aplicada em ${esc(when(st.last_restore.at))}. Os dados anteriores foram guardados em <code>${esc(st.last_restore.previous)}</code>.</div></div>` : ''}
        <div class="bk-alert ${age === null || age > 30 ? 'warn' : 'ok'}">${icon(age === null || age > 30 ? 'alert' : 'shield')}<div>${age === null ? '<b>Nenhuma cópia foi baixada ainda.</b> Recomendamos baixar uma cópia protegida agora e guardá-la fora deste computador (pen drive, HD externo ou nuvem).'
          : age > 30 ? `<b>A última cópia baixada foi há ${age} dias.</b> Recomendamos baixar uma cópia ao menos uma vez por mês.` : `Última cópia baixada em ${esc(when(lastSafe))}.`}</div></div>

        <div class="grid cols-4 bk-kpis">${App.kpis([
          { i: 'users', c: 'var(--accent)', v: c.patients || 0, l: 'Pacientes' },
          { i: 'calendar', c: 'var(--teal)', v: c.appointments || 0, l: 'Atendimentos' },
          { i: 'clipboard', c: 'var(--gold)', v: (c.anamneses || 0) + (c.reports || 0), l: 'Anamneses e relatórios' },
          { i: 'layers', c: 'var(--sky)', v: size(st.db_size), l: 'Tamanho do banco' },
        ])}</div>

        <div class="grid cols-2 bk-cards">
          <div class="card bk-card">
            <div class="bk-ic">${icon('shield')}</div>
            <h3>Cópia de segurança completa</h3>
            <p class="muted">Um arquivo <b>.rybackup</b> com <b>todo</b> o sistema: cadastros, agenda, prontuários, financeiro, salas, mensagens, configurações, logotipos e a chave de criptografia. Fica <b>protegido pela senha</b> que você escolher e serve para restaurar o sistema neste ou em outro servidor.</p>
            <ul class="bk-list"><li>${icon('check', 'sm')} Restaura tudo exatamente como está hoje</li><li>${icon('check', 'sm')} Criptografado (AES-256) — seguro para guardar na nuvem</li><li>${icon('check', 'sm')} Última: ${esc(when(st.manual_last))}</li></ul>
            <button class="btn primary" id="bk-full">${icon('download')} Baixar cópia protegida</button>
          </div>
          <div class="card bk-card">
            <div class="bk-ic gold">${icon('share')}</div>
            <h3>Exportar para outro sistema</h3>
            <p class="muted">Um arquivo <b>.zip</b> com tudo em formatos abertos: <b>planilhas</b> (Excel/Google Planilhas), <b>JSON completo</b> para importação e o <b>prontuário de cada paciente</b> em texto — anamneses, relatórios e evoluções já legíveis.</p>
            <ul class="bk-list"><li>${icon('check', 'sm')} Clientes, atendimentos, financeiro, equipe, salas…</li><li>${icon('check', 'sm')} Uma pasta por paciente com o prontuário</li><li>${icon('check', 'sm')} Última: ${esc(when(st.export_last))}</li></ul>
            <button class="btn" id="bk-export">${icon('download')} Baixar exportação completa</button>
          </div>
        </div>

        <div class="card" style="margin-top:20px">
          <div class="card-head"><h3>${icon('clock')} Cópias automáticas diárias</h3>
            <label class="switch-row"><input type="checkbox" id="bk-auto" ${st.auto_enabled ? 'checked' : ''}> Ativadas</label></div>
          <div class="card-pad">
            <p class="muted" style="margin-top:0">Todos os dias o sistema guarda sozinho uma cópia do banco de dados no servidor (<code>${esc(st.data_dir)}/backups</code>). Elas protegem contra erros e exclusões acidentais; para se proteger de perda do computador/servidor, baixe também a cópia protegida e guarde em outro lugar.</p>
            <div class="bk-row">
              <label class="field" style="max-width:240px"><span class="label">Guardar por</span>
                <select class="select" id="bk-ret">${[7, 15, 30, 60, 90, 180, 365].map((d) => `<option value="${d}" ${d === st.retention_days ? 'selected' : ''}>${d} dias</option>`).join('')}</select></label>
              <button class="btn" id="bk-now">${icon('plus')} Fazer cópia agora</button>
              <span class="faint" style="font-size:12.5px">Última automática: ${esc(when(st.auto_last))}</span>
            </div>
            <div class="table-wrap" style="margin-top:14px">${st.auto_files.length ? `<table class="table"><thead><tr><th>Cópia</th><th>Data</th><th>Tamanho</th><th></th></tr></thead><tbody>
              ${st.auto_files.slice(0, 40).map((f) => `<tr><td><code>${esc(f.name)}</code></td><td>${esc(when(f.created_at))}</td><td>${size(f.size)}</td>
                <td class="num"><button class="btn sm ghost" data-src="${esc(f.name)}">${icon('download', 'sm')} Baixar protegida</button></td></tr>`).join('')}</tbody></table>` : App.empty('clock', 'A primeira cópia automática será feita em instantes.')}</div>
          </div>
        </div>

        <div class="card" style="margin-top:20px">
          <div class="card-head"><h3>${icon('upload')} Restaurar uma cópia</h3></div>
          <div class="card-pad">
            <p class="muted" style="margin-top:0">Use para levar o sistema a outro computador ou voltar a uma data anterior. Escolha o arquivo <b>.rybackup</b> e informe a senha dele. O sistema confere a cópia e a aplica na próxima vez que for <b>reiniciado</b>; os dados atuais são guardados antes da troca.</p>
            <button class="btn" id="bk-restore">${icon('upload')} Restaurar cópia de segurança</button>
          </div>
        </div>

        <div class="card card-pad" style="margin-top:20px">
          <h3 style="margin:0 0 10px;display:flex;gap:10px;align-items:center">${icon('file')} Como levar para outro sistema</h3>
          <ol class="steps">
            <li>Baixe a <b>exportação completa</b> (.zip) e descompacte no computador.</li>
            <li>No novo sistema, importe <b>planilhas/clientes.csv</b> (cadastro), <b>atendimentos.csv</b> e <b>financeiro.csv</b>. Se o novo sistema aceitar JSON, use <b>dados-completos.json</b>, que traz tudo.</li>
            <li>Os prontuários ficam em <b>prontuarios/</b>, um arquivo de texto por anamnese e por relatório — podem ser anexados à ficha de cada paciente no novo sistema.</li>
            <li>Guarde também a <b>cópia protegida</b>: ela permite voltar a usar este sistema com tudo exatamente como estava.</li>
          </ol>
          ${st.key_from_env ? `<div class="bk-alert warn" style="margin:12px 0 0">${icon('alert')}<div>A chave de criptografia está definida pela variável <code>CLINIC_KEY</code> no servidor. Ao restaurar uma cópia de outro servidor, atualize essa variável com a chave da cópia (ou remova-a para usar o arquivo restaurado).</div></div>` : ''}
        </div>`;

      const reload = () => App.dispatch();
      App.$('#bk-full').onclick = async (e) => {
        const btn = e.currentTarget;
        const r = await askPasswords({ title: 'Cópia de segurança completa', icon: 'shield', withBackupPw: true, okText: 'Gerar e baixar',
          text: 'Escolha uma senha (mínimo de 8 caracteres) para proteger o arquivo. Ela será pedida para restaurar a cópia — <b>anote em local seguro: não há como recuperá-la</b> se for esquecida.' });
        if (!r) return;
        try { const out = await App.busy(btn, () => postDownload('/backup/full', r, 'copia-seguranca.rybackup')); App.toast(`Cópia baixada (${size(out.size)}). Guarde-a em local seguro.`); reload(); } catch (ex) { App.handle(ex); }
      };
      App.$('#bk-export').onclick = async (e) => {
        const btn = e.currentTarget;
        const r = await askPasswords({ title: 'Exportar todos os dados', icon: 'share', okText: 'Gerar e baixar',
          text: 'O arquivo terá os dados em formatos abertos, <b>sem criptografia</b>, para que outro sistema consiga ler.',
          extra: `<label class="check span-2 bk-opt"><input type="checkbox" name="include_clinical" checked> <span><b>Incluir dados clínicos sigilosos</b> — anamneses, relatórios, evoluções e resumo clínico. Desmarque se for enviar o arquivo a quem não deve ver o prontuário (ex.: contabilidade).</span></label>` });
        if (!r) return;
        try { const out = await App.busy(btn, () => postDownload('/backup/export', { admin_password: r.admin_password, include_clinical: r.include_clinical }, 'exportacao-completa.zip')); App.toast(`Exportação baixada (${size(out.size)}).`); reload(); } catch (ex) { App.handle(ex); }
      };
      el.querySelectorAll('[data-src]').forEach((b) => { b.onclick = async () => {
        const r = await askPasswords({ title: 'Baixar cópia automática', icon: 'shield', withBackupPw: true, okText: 'Gerar e baixar',
          text: `A cópia <code>${esc(b.dataset.src)}</code> será entregue como arquivo protegido por senha.` });
        if (!r) return;
        try { await App.busy(b, () => postDownload('/backup/full', { ...r, source: b.dataset.src }, 'copia-seguranca.rybackup')); App.toast('Cópia baixada.'); reload(); } catch (ex) { App.handle(ex); }
      }; });
      App.$('#bk-auto').onchange = async (e) => { try { await App.put('/backup/settings', { auto_enabled: e.target.checked }); App.toast(e.target.checked ? 'Cópias automáticas ativadas.' : 'Cópias automáticas desativadas.'); } catch (ex) { App.handle(ex); } };
      App.$('#bk-ret').onchange = async (e) => { try { await App.put('/backup/settings', { retention_days: Number(e.target.value) }); App.toast('Prazo de guarda atualizado.'); } catch (ex) { App.handle(ex); } };
      App.$('#bk-now').onclick = async (e) => { try { await App.busy(e.currentTarget, () => App.post('/backup/auto-now', {})); App.toast('Cópia feita.'); reload(); } catch (ex) { App.handle(ex); } };
      const cancel = App.$('#bk-cancel');
      if (cancel) cancel.onclick = async () => { try { await App.post('/backup/restore/cancel', {}); App.toast('Restauração cancelada.'); reload(); } catch (ex) { App.handle(ex); } };
      App.$('#bk-restore').onclick = async (e) => {
        const btn = e.currentTarget;
        const r = await askPasswords({ title: 'Restaurar cópia de segurança', icon: 'upload', okText: 'Conferir e agendar', danger: true,
          text: 'Os dados atuais serão <b>substituídos</b> pelos da cópia quando o sistema for reiniciado. Antes da troca, uma cópia do estado atual é guardada no servidor.',
          extra: `<label class="field span-2"><span class="label">Arquivo da cópia (.rybackup) *</span><input class="input" type="file" name="file" accept=".rybackup" required></label>
            ${App.field('Senha da cópia *', 'backup_password', '', { type: 'password', cls: 'span-2', attrs: 'required autocomplete="off"' })}` });
        if (!r || !r.file) return;
        try {
          const out = await App.busy(btn, async () => {
            const res = await fetch('/api/backup/restore', { method: 'POST', credentials: 'same-origin', body: r.file,
              headers: { 'Content-Type': 'application/octet-stream', 'X-Restore-Request': '1', 'X-Admin-Password': b64(r.admin_password), 'X-Backup-Password': b64(r.backup_password) } });
            const d = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(d.error || 'Não foi possível restaurar.');
            return d;
          });
          const cc = out.pending.counts || {};
          await App.confirm('Cópia conferida', `A cópia está íntegra: ${cc.patients || 0} pacientes, ${cc.appointments || 0} atendimentos, ${(cc.anamneses || 0) + (cc.reports || 0)} anamneses e relatórios. Ela será aplicada quando o sistema for reiniciado.${out.key_from_env ? ' Atenção: atualize a variável CLINIC_KEY do servidor.' : ''}`, { okText: 'Entendi' });
          reload();
        } catch (ex) { App.handle(ex); }
      };
    },
  });
})();

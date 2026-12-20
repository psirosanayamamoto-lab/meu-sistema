/* Gravação de áudio da sessão (evolução) — o áudio é enviado ao servidor e guardado com criptografia */
'use strict';
(function () {
  const { esc, icon } = App;
  const fmtDur = (s) => { s = Math.max(0, Math.round(s)); const h = Math.floor(s / 3600); const m = Math.floor((s % 3600) / 60); const x = s % 60; return `${h ? `${h}:` : ''}${String(m).padStart(h ? 2 : 1, '0')}:${String(x).padStart(2, '0')}`; };
  const fmtSize = (b) => (b > 1048576 ? `${(b / 1048576).toFixed(1).replace('.', ',')} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
  App.fmtDur = fmtDur;
  App.recordingSupported = () => !!(window.MediaRecorder && navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  const pickMime = () => ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported && MediaRecorder.isTypeSupported(t)) || '';

  // aviso ao sair da página com gravação não salva
  let guards = 0;
  const unloadGuard = (e) => { e.preventDefault(); e.returnValue = ''; };
  const guard = (on) => { guards += on ? 1 : -1; if (guards === 1 && on) addEventListener('beforeunload', unloadGuard); if (guards <= 0) { guards = 0; removeEventListener('beforeunload', unloadGuard); } };

  // gravações do navegador (webm) não trazem a duração: força o cálculo para a barra do player funcionar
  document.addEventListener('loadedmetadata', (e) => {
    const a = e.target;
    if (a.tagName !== 'AUDIO' || a.duration !== Infinity || a.dataset.fixdur) return;
    a.dataset.fixdur = '1';
    const back = () => { a.removeEventListener('durationchange', back); a.currentTime = 0; };
    a.addEventListener('durationchange', back);
    a.currentTime = 1e7;
  }, true);

  /** Envia uma gravação para a evolução, com progresso. */
  App.uploadAudio = (reportId, take, onProgress) => new Promise((resolve, reject) => {
    const x = new XMLHttpRequest();
    x.open('POST', `/api/reports/${reportId}/audios`);
    x.setRequestHeader('Content-Type', 'application/octet-stream');
    x.setRequestHeader('X-Audio-Upload', '1');
    x.setRequestHeader('X-Audio-Mime', encodeURIComponent(take.mime || 'audio/webm'));
    x.setRequestHeader('X-Audio-Duration', String(Math.round(take.duration)));
    x.setRequestHeader('X-Audio-Consent', take.consent ? '1' : '0');
    if (take.label) x.setRequestHeader('X-Audio-Label', encodeURIComponent(take.label));
    x.upload.onprogress = (e) => { if (e.lengthComputable && onProgress) onProgress(e.loaded / e.total); };
    x.onload = () => {
      let j = {}; try { j = JSON.parse(x.responseText); } catch { /* ignora */ }
      if (x.status >= 200 && x.status < 300) resolve(j); else reject(new Error(j.error || `Falha ao enviar a gravação (${x.status}).`));
    };
    x.onerror = () => reject(new Error('Sem conexão com o servidor. A gravação continua nesta tela — tente salvar novamente.'));
    x.send(take.blob);
  });

  /**
   * Gravador da sessão. Retorna um controle com:
   *  pending() — gravações ainda não enviadas; busy() — gravando agora; saveTo(reportId, onProgress); destroy().
   */
  App.SessionRecorder = (host, { onMark } = {}) => {
    if (!App.recordingSupported()) {
      host.innerHTML = `<div class="rec rec-off">${icon('mic')}<span>Este navegador não permite gravar áudio. Use Chrome, Edge, Firefox ou Safari atualizados (a página precisa estar em HTTPS).</span></div>`;
      return { pending: () => [], busy: () => false, saveTo: async () => {}, destroy() {} };
    }
    const takes = [];
    let rec = null; let stream = null; let chunks = []; let t0 = 0; let acc = 0; let tick = null; let raf = null; let actx = null; let wake = null;
    host.innerHTML = `<div class="rec">
      <div class="rec-head">${icon('mic')}<b>Gravação da sessão</b><span class="faint">opcional · guardada com criptografia, só a equipe autorizada ouve</span></div>
      <label class="check rec-consent"><input type="checkbox" data-r="consent"> <span>O(a) paciente (ou responsável) foi informado(a) e <b>autorizou a gravação</b> desta sessão.</span></label>
      <div class="rec-bar">
        <button type="button" class="btn rec-go" data-r="start" disabled>${icon('mic', 'sm')} Gravar</button>
        <button type="button" class="btn icon-only" data-r="pause" hidden title="Pausar">${icon('pause', 'sm')}</button>
        <button type="button" class="btn" data-r="stop" hidden>${icon('stop', 'sm')} Finalizar</button>
        <span class="rec-time" data-r="time">0:00</span>
        <canvas class="rec-meter" data-r="meter" width="160" height="28" aria-hidden="true"></canvas>
        ${onMark ? `<button type="button" class="btn sm ghost rec-mark" data-r="mark" hidden title="Insere no texto o minuto atual da gravação">${icon('clock', 'sm')} Marcar momento</button>` : ''}
      </div>
      <div class="rec-takes" data-r="takes"></div>
    </div>`;
    const $ = (k) => host.querySelector(`[data-r="${k}"]`);
    const consent = $('consent');
    consent.onchange = () => { $('start').disabled = !consent.checked && !rec; };
    const elapsed = () => acc + (rec && rec.state === 'recording' ? (performance.now() - t0) / 1000 : 0);
    const setUI = () => {
      const on = !!rec; const paused = on && rec.state === 'paused';
      $('start').hidden = on; $('pause').hidden = !on; $('stop').hidden = !on; if ($('mark')) $('mark').hidden = !on;
      $('pause').innerHTML = icon(paused ? 'play' : 'pause', 'sm'); $('pause').title = paused ? 'Continuar' : 'Pausar';
      host.querySelector('.rec').classList.toggle('live', on && !paused);
      host.querySelector('.rec').classList.toggle('paused', paused);
      consent.disabled = on;
    };
    const drawTakes = () => {
      $('takes').innerHTML = takes.map((t, i) => `<div class="rec-take">
        <span class="rec-n">${i + 1}</span><audio controls preload="metadata" src="${t.url}"></audio>
        <span class="faint">${fmtDur(t.duration)} · ${fmtSize(t.blob.size)}</span>
        <span class="badge" style="--c:var(--amber)">não salva</span>
        <button type="button" class="btn sm ghost icon-only" data-del="${i}" title="Descartar gravação">${icon('trash', 'sm')}</button></div>`).join('');
    };
    $('takes').onclick = async (e) => {
      const b = e.target.closest('[data-del]'); if (!b) return;
      if (!await App.confirm('Descartar gravação', 'Esta gravação ainda não foi salva e será descartada.', { okText: 'Descartar', danger: true })) return;
      const [t] = takes.splice(Number(b.dataset.del), 1); URL.revokeObjectURL(t.url); guard(false); drawTakes();
    };
    const meter = () => {
      const cv = $('meter'); const g = cv.getContext('2d'); const an = actx.createAnalyser(); an.fftSize = 256;
      actx.createMediaStreamSource(stream).connect(an);
      const data = new Uint8Array(an.frequencyBinCount); const bars = 24;
      const color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim() || '#5d7052';
      const loop = () => {
        an.getByteTimeDomainData(data);
        let peak = 0; for (const v of data) peak = Math.max(peak, Math.abs(v - 128) / 128);
        g.clearRect(0, 0, cv.width, cv.height);
        const live = rec && rec.state === 'recording';
        for (let i = 0; i < bars; i++) {
          const h = Math.max(3, (live ? peak : 0.02) * cv.height * (0.45 + 0.55 * Math.abs(Math.sin(i * 1.7 + performance.now() / 260))));
          g.fillStyle = color; g.globalAlpha = live ? 0.85 : 0.3;
          g.fillRect(i * (cv.width / bars) + 1, (cv.height - h) / 2, cv.width / bars - 3, h);
        }
        raf = requestAnimationFrame(loop);
      };
      loop();
    };
    const release = () => {
      clearInterval(tick); cancelAnimationFrame(raf);
      if (stream) stream.getTracks().forEach((t) => t.stop());
      if (actx) actx.close().catch(() => {});
      if (wake) wake.release().catch(() => {});
      stream = null; actx = null; wake = null;
    };
    $('start').onclick = async () => {
      if (!consent.checked) return App.toast('Confirme o consentimento do(a) paciente antes de gravar.', 'err');
      try {
        stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      } catch (ex) {
        return App.toast(ex && ex.name === 'NotAllowedError' ? 'O acesso ao microfone foi negado. Libere o microfone para este site nas configurações do navegador.' : 'Não foi possível acessar o microfone.', 'err');
      }
      const mime = pickMime();
      try { rec = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32000 }); } catch { rec = new MediaRecorder(stream); }
      chunks = []; acc = 0; t0 = performance.now();
      rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        const type = (rec.mimeType || mime || 'audio/webm').split(';')[0];
        const blob = new Blob(chunks, { type });
        if (blob.size > 200) { takes.push({ blob, url: URL.createObjectURL(blob), mime: type, duration: acc, consent: true }); guard(true); }
        rec = null; release(); setUI(); drawTakes(); $('time').textContent = '0:00';
        $('start').disabled = !consent.checked;
      };
      rec.start(1000);
      actx = new (window.AudioContext || window.webkitAudioContext)(); meter();
      tick = setInterval(() => { $('time').textContent = fmtDur(elapsed()); }, 250);
      try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch { /* opcional */ }
      setUI();
    };
    $('pause').onclick = () => {
      if (!rec) return;
      if (rec.state === 'recording') { acc += (performance.now() - t0) / 1000; rec.pause(); } else { t0 = performance.now(); rec.resume(); }
      setUI();
    };
    $('stop').onclick = () => { if (!rec) return; if (rec.state === 'recording') acc += (performance.now() - t0) / 1000; rec.stop(); };
    if ($('mark')) $('mark').onclick = () => onMark(`[${fmtDur(elapsed())}] `);
    setUI();

    return {
      pending: () => takes,
      busy: () => !!rec,
      stop: () => new Promise((res) => { if (!rec) return res(); const r = rec; const prev = r.onstop; r.onstop = (e) => { prev(e); res(); }; $('stop').click(); }),
      async saveTo(reportId, onProgress) {
        while (takes.length) {
          const t = takes[0];
          await App.uploadAudio(reportId, t, (f) => onProgress && onProgress(f, takes.length));
          takes.shift(); URL.revokeObjectURL(t.url); guard(false); drawTakes();
        }
      },
      destroy() {
        if (rec) { rec.onstop = null; try { rec.stop(); } catch { /* ignora */ } rec = null; }
        release();
        takes.forEach((t) => { URL.revokeObjectURL(t.url); guard(false); });
        takes.length = 0;
      },
    };
  };

  /** Lista de gravações já salvas de uma evolução. */
  App.audioListHTML = (audios, canDelete) => (audios.length ? `<div class="rec-saved">${audios.map((a, i) => `<div class="rec-take" data-audio="${a.id}">
      <span class="rec-n">${i + 1}</span>
      <audio controls preload="none" src="/api/audios/${a.id}"></audio>
      <span class="faint">${fmtDur(a.duration_sec)} · ${fmtSize(a.size)} · ${App.fmtDateTime(a.created_at)}</span>
      <a class="btn sm ghost icon-only" href="/api/audios/${a.id}?download=1" title="Baixar áudio">${icon('download', 'sm')}</a>
      ${canDelete ? `<button type="button" class="btn sm ghost icon-only" data-adel="${a.id}" title="Excluir gravação">${icon('trash', 'sm')}</button>` : ''}
    </div>`).join('')}</div>` : '');
  App.bindAudioList = (root, onChange) => root.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-adel]'); if (!b) return;
    if (!await App.confirm('Excluir gravação', 'A gravação será excluída permanentemente. O texto da evolução não é alterado.', { okText: 'Excluir', danger: true })) return;
    try { await App.del(`/audios/${b.dataset.adel}`); App.toast('Gravação excluída.'); if (onChange) onChange(Number(b.dataset.adel)); } catch (ex) { App.handle(ex); }
  });

  /** Janela para gravar e anexar áudio a uma evolução já salva. */
  App.openRecorderFor = (report, onSaved) => {
    let ctl;
    const m = App.modal({
      title: 'Gravar áudio da sessão', icon: 'mic', size: 'wide',
      body: `<div class="faint" style="margin-bottom:14px;font-size:13px">${esc(report.title)} · ${esc(report.patient_name || '')}</div><div id="rec-host"></div>`,
      foot: `<span class="left faint" style="font-size:12.5px;display:flex;gap:6px;align-items:center">${icon('lock', 'sm')} Salvo com criptografia</span>
        <button class="btn" data-close>Cancelar</button><button class="btn primary" id="rec-save">${icon('check')} Salvar gravação</button>`,
      beforeClose: async () => !(ctl.busy() || ctl.pending().length) || App.confirm('Descartar gravação?', 'Há uma gravação que ainda não foi salva. Deseja sair mesmo assim?', { okText: 'Sair sem salvar', danger: true }),
      onClose: () => ctl && ctl.destroy(),
      onMount(mm, close) {
        ctl = App.SessionRecorder(mm.querySelector('#rec-host'));
        const btn = mm.querySelector('#rec-save');
        btn.onclick = async () => {
          if (ctl.busy()) await ctl.stop();
          if (!ctl.pending().length) return App.toast('Nenhuma gravação para salvar.', 'err');
          const label = btn.innerHTML; btn.disabled = true;
          try {
            await ctl.saveTo(report.id, (f) => { btn.innerHTML = `<span class="spinner"></span> Enviando ${Math.round(f * 100)}%`; });
            close(); App.toast('Gravação salva na evolução.'); if (onSaved) onSaved();
          } catch (ex) { App.handle(ex); } finally { btn.disabled = false; btn.innerHTML = label; }
        };
      },
    });
    return m;
  };
})();

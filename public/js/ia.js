/* Assistente de IA na escrita clínica: status, ditado (fala → texto) e "Organizar com IA" nas evoluções */
'use strict';
(function () {
  const { icon } = App;

  /** Situação do assistente (ativado pela administradora). Fica em cache até mudar a configuração. */
  App.iaStatus = async () => {
    if (!App.state.ia) {
      try { App.state.ia = await App.get('/ia/status'); } catch { App.state.ia = { enabled: false, ditado: false }; }
    }
    return App.state.ia;
  };

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  App.dictationSupported = () => !!SR;

  /**
   * Ditado contínuo em português. onText(texto) recebe cada frase finalizada.
   * Reinicia sozinho quando o navegador encerra o reconhecimento por silêncio.
   */
  App.Dictation = ({ onText, onInterim, onState }) => {
    let rec = null; let want = false;
    const start = () => {
      if (!SR || want) return;
      want = true;
      rec = new SR();
      rec.lang = 'pt-BR'; rec.continuous = true; rec.interimResults = true;
      rec.onresult = (e) => {
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i += 1) {
          const r = e.results[i];
          if (r.isFinal) { const t = r[0].transcript.trim(); if (t) onText(t); } else interim += r[0].transcript;
        }
        if (onInterim) onInterim(interim.trim());
      };
      rec.onerror = (e) => {
        if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { want = false; App.toast('O navegador não liberou o microfone para o ditado.', 'err'); }
        else if (e.error === 'network') { want = false; App.toast('O ditado precisa de internet para funcionar.', 'err'); }
      };
      rec.onend = () => { if (want) { try { rec.start(); return; } catch { /* encerra */ } } want = false; if (onInterim) onInterim(''); if (onState) onState(false); };
      try { rec.start(); if (onState) onState(true); } catch { want = false; }
    };
    const stop = () => { want = false; if (rec) try { rec.stop(); } catch { /* já parado */ } };
    return { start, stop, active: () => want };
  };

  /**
   * Ferramentas de IA do editor de registros: botão de ditado e "Organizar com IA".
   * host: elemento onde os botões entram; ta: textarea do conteúdo; getType()/getPatient(): tipo e paciente atuais.
   */
  App.mountIATools = async (host, { ta, getType, getPatient, onChange }) => {
    const st = await App.iaStatus();
    const canDictate = st.ditado && App.dictationSupported();
    if (!st.enabled && !canDictate) return { refresh() {} };
    host.innerHTML = `
      ${canDictate ? `<button type="button" class="btn sm ghost ia-dict" title="Fale e o texto é escrito no registro">${icon('mic', 'sm')} <span>Ditar</span></button>` : ''}
      ${st.enabled ? `<button type="button" class="btn sm ia-org" title="Transforma anotações soltas ou o ditado no modelo padrão de evolução">${icon('sparkle', 'sm')} Organizar com IA</button>
      <button type="button" class="btn sm ghost ia-undo" hidden>${icon('chevL', 'sm')} Desfazer</button>` : ''}
      <span class="ia-interim faint" hidden></span>`;
    const q = (s) => host.querySelector(s);
    const org = q('.ia-org'); const undo = q('.ia-undo'); const dict = q('.ia-dict'); const interim = q('.ia-interim');
    let before = null;

    if (dict) {
      const d = App.Dictation({
        onText: (t) => {
          const a = ta.selectionStart ?? ta.value.length; const prev = ta.value.slice(0, a);
          const sep = !prev || /[\s\n]$/.test(prev) ? '' : ' ';
          const txt = sep + t.charAt(0).toUpperCase() + t.slice(1) + (/[.!?]$/.test(t) ? ' ' : '. ');
          ta.setRangeText(txt, a, ta.selectionEnd ?? a, 'end');
          if (onChange) onChange();
        },
        onInterim: (t) => { interim.hidden = !t; interim.textContent = t; },
        onState: (on) => { dict.classList.toggle('on', on); dict.querySelector('span').textContent = on ? 'Parar ditado' : 'Ditar'; },
      });
      dict.onclick = () => { if (d.active()) d.stop(); else { ta.focus(); d.start(); } };
      host._stopDictation = d.stop;
    }

    if (org) {
      org.onclick = async () => {
        const texto = ta.value.trim();
        const rest = texto.replace(/^(Demanda trazida na sessão|Intervenções \/ técnicas utilizadas|Observações clínicas|Encaminhamentos \/ plano para próxima sessão):/gim, '').replace(/\s/g, '');
        if (rest.length < 15) return App.toast('Escreva ou dite as anotações da sessão do jeito que vierem; depois clique em Organizar com IA.', 'err');
        const pid = getPatient();
        if (!pid) return App.toast('Escolha o paciente antes de organizar o registro.', 'err');
        if (dict && host._stopDictation) host._stopDictation();
        try {
          const r = await App.busy(org, () => App.post('/ia/evolucao', { texto, patient_id: Number(pid) }));
          before = ta.value; ta.value = r.texto; undo.hidden = false;
          ta.classList.add('ia-filled'); setTimeout(() => ta.classList.remove('ia-filled'), 1600);
          if (onChange) onChange();
          App.toast('Evolução organizada no modelo padrão. Revise o texto antes de salvar.');
        } catch (ex) { App.handle(ex); }
      };
      undo.onclick = () => { if (before === null) return; ta.value = before; before = null; undo.hidden = true; if (onChange) onChange(); };
    }
    const refresh = () => { if (org) org.hidden = getType() !== 'evolucao'; if (undo && org && org.hidden) undo.hidden = true; };
    refresh();
    return { refresh, stop: () => host._stopDictation && host._stopDictation() };
  };
})();

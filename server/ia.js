'use strict';
/**
 * Assistente de IA (Claude, da Anthropic) para a escrita clínica:
 *  - organiza anotações soltas / transcrição de uma sessão no modelo padrão de evolução;
 *  - redige o relatório psicológico a partir de tudo o que está registrado no prontuário.
 *
 * Sigilo: só funciona depois que a administradora ativa e cadastra a chave da API (guardada criptografada).
 * Antes do envio, nome, CPF, e-mails e telefones do(a) paciente são retirados do texto; o texto gerado
 * é sempre um rascunho para revisão da psicóloga e nada é salvo sem que ela confirme.
 */
const Anthropic = require('@anthropic-ai/sdk');
const { jsonSchemaOutputFormat } = require('@anthropic-ai/sdk/helpers/json-schema');

const MODEL = 'claude-opus-5-5';
const FALLBACK_BETA = 'server-side-fallback-2026-07-01';

module.exports = function ia(app, { get, run, S, audit, fail, str, auth, need, adminOnly, loadPatient, compileData }) {
  const setting = (k) => (get('SELECT value FROM settings WHERE key = ?', k) || {}).value || '';
  const setSetting = (k, v) => (v === null ? run('DELETE FROM settings WHERE key = ?', k) : run('INSERT OR REPLACE INTO settings (key, value) VALUES (?,?)', k, String(v)));
  const storedKey = () => { const e = setting('ia_key_enc'); if (!e) return ''; try { return S.decrypt(e); } catch { return ''; } };
  const apiKey = () => storedKey() || process.env.ANTHROPIC_API_KEY || '';
  const enabled = () => setting('ia_enabled') === '1' && !!apiKey();

  function client() {
    if (!enabled()) fail(400, 'O assistente de IA não está ativado. A administradora pode ativá-lo em Configurações › Inteligência artificial.');
    return new Anthropic({ apiKey: apiKey(), maxRetries: 2, timeout: 5 * 60 * 1000 });
  }

  /** Uma chamada com resposta em JSON validado pelo esquema. */
  async function ask({ system, user, schema, effort, maxTokens = 16000 }) {
    const c = client();
    let msg;
    try {
      msg = await c.beta.messages.parse({
        model: MODEL,
        max_tokens: maxTokens,
        betas: [FALLBACK_BETA],
        fallbacks: 'default', // se o modelo principal recusar, outro modelo continua a mesma solicitação
        output_config: { effort, format: jsonSchemaOutputFormat(schema) },
        system,
        messages: [{ role: 'user', content: user }],
      });
    } catch (ex) {
      if (ex instanceof Anthropic.AuthenticationError || ex instanceof Anthropic.PermissionDeniedError) fail(400, 'A chave da API da Anthropic foi recusada. Confira a chave em Configurações › Inteligência artificial.');
      if (ex instanceof Anthropic.RateLimitError) fail(429, 'O serviço de IA está com muitas solicitações agora. Tente de novo em instantes.');
      if (ex instanceof Anthropic.BadRequestError) fail(400, `O serviço de IA não aceitou o pedido: ${ex.message}`);
      if (ex instanceof Anthropic.APIConnectionError) fail(502, 'Não foi possível conectar ao serviço de IA (verifique a internet do servidor).');
      if (ex instanceof Anthropic.APIError) fail(502, `O serviço de IA respondeu com erro (${ex.status || '—'}). Tente novamente.`);
      throw ex;
    }
    if (msg.stop_reason === 'refusal') fail(422, 'O serviço de IA não pôde redigir este texto. Escreva-o manualmente ou reformule as anotações.');
    if (msg.stop_reason === 'max_tokens') fail(422, 'O texto ficou longo demais para ser gerado de uma vez. Reduza o período do relatório.');
    if (!msg.parsed_output) fail(502, 'A resposta da IA veio em formato inesperado. Tente novamente.');
    return msg.parsed_output;
  }

  /* ---------- retirada de dados identificadores ---------- */
  const reEsc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  function masker(p) {
    const names = new Set();
    for (const full of [p.name, p.social_name, p.guardian_name]) {
      const t = String(full || '').trim(); if (!t) continue;
      names.add(t);
      for (const w of t.split(/\s+/)) if (w.length >= 3 && !/^(da|de|do|das|dos|e)$/i.test(w)) names.add(w);
    }
    const list = [...names].sort((a, b) => b.length - a.length).map(reEsc);
    const reName = list.length ? new RegExp(`(?<![\\p{L}])(${list.join('|')})(?![\\p{L}])`, 'giu') : null;
    return (text) => {
      let t = String(text || '');
      if (reName) t = t.replace(reName, '[paciente]');
      return t
        .replace(/\b\d{3}\.?\d{3}\.?\d{3}-?\d{2}\b/g, '[CPF]')
        .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '[e-mail]')
        .replace(/(\+?55\s?)?\(?\d{2}\)?\s?9?\d{4}-?\d{4}\b/g, '[telefone]')
        .replace(/^\s*\[\d+:\d{2}(:\d{2})?\]\s*/gm, ''); // marcadores de tempo da gravação
    };
  }
  // campos de identificação da anamnese que nunca saem do sistema
  const IDENT = /nome|nascimento|telefone|_tel$|^tel|e?mail|endereco|cidade|cep|cpf|^rg$|emergencia|prontuario|ent_data|whats|insta/i;
  const gender = (g) => (/fem|mulher|menina/i.test(g || '') ? 'feminino' : /masc|homem|menino/i.test(g || '') ? 'masculino' : 'não informado');
  const age = (b) => { if (!b) return null; const d = new Date(`${b}T12:00:00`); const n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a -= 1; return a; };
  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const longDate = (iso) => { const [y, m, d] = String(iso).slice(0, 10).split('-'); return `${d} de ${MONTHS[Number(m) - 1]} de ${y}`; };

  /* ---------- status e configuração ---------- */
  app.get('/api/ia/status', auth, (req, res) => {
    res.json({ enabled: enabled(), ditado: setting('ia_ditado') === '1' });
  });

  app.get('/api/ia/config', auth, adminOnly, (req, res) => {
    const k = storedKey();
    res.json({
      enabled: setting('ia_enabled') === '1', ditado: setting('ia_ditado') === '1', model: MODEL,
      has_key: !!k, key_hint: k ? `…${k.slice(-4)}` : '', env_key: !k && !!process.env.ANTHROPIC_API_KEY,
    });
  });

  app.put('/api/ia/config', auth, adminOnly, (req, res) => {
    const b = req.body || {};
    if (typeof b.api_key === 'string' && b.api_key.trim()) {
      const k = b.api_key.trim();
      if (!/^sk-ant-[\w-]{20,}$/.test(k)) fail(400, 'A chave não parece uma chave da API da Anthropic (começa com sk-ant-).');
      setSetting('ia_key_enc', S.encrypt(k));
      audit(req, 'ia_chave_alterada', 'settings', null, 'chave da API cadastrada');
    }
    if (b.remove_key) { setSetting('ia_key_enc', null); audit(req, 'ia_chave_alterada', 'settings', null, 'chave da API removida'); }
    if (typeof b.enabled === 'boolean') {
      if (b.enabled && !apiKey()) fail(400, 'Cadastre a chave da API antes de ativar o assistente.');
      setSetting('ia_enabled', b.enabled ? '1' : '0');
      audit(req, b.enabled ? 'ia_ativada' : 'ia_desativada', 'settings', null, '');
    }
    if (typeof b.ditado === 'boolean') setSetting('ia_ditado', b.ditado ? '1' : '0');
    res.json({ ok: true, enabled: enabled() });
  });

  app.post('/api/ia/testar', auth, adminOnly, async (req, res) => {
    const out = await ask({
      system: 'Responda apenas no formato pedido.',
      user: 'Teste de conexão do sistema da clínica. Responda com ok = true.',
      schema: { type: 'object', properties: { ok: { type: 'boolean' } }, required: ['ok'], additionalProperties: false },
      effort: 'low', maxTokens: 2000,
    });
    res.json({ ok: !!out.ok, model: MODEL });
  });

  /* ---------- evolução: anotações soltas → modelo padrão ---------- */
  const EVO_SCHEMA = {
    type: 'object',
    properties: {
      demanda: { type: 'string', description: 'Demanda trazida na sessão' },
      intervencoes: { type: 'string', description: 'Intervenções / técnicas utilizadas' },
      observacoes: { type: 'string', description: 'Observações clínicas' },
      plano: { type: 'string', description: 'Encaminhamentos / plano para próxima sessão' },
    },
    required: ['demanda', 'intervencoes', 'observacoes', 'plano'],
    additionalProperties: false,
  };
  const EVO_SYSTEM = `Você auxilia uma psicóloga clínica brasileira a registrar a evolução de cada sessão no prontuário psicológico (Resoluções CFP nº 01/2009 e nº 06/2019).
Você recebe anotações feitas às pressas durante ou depois da sessão — frases soltas, tópicos fora de ordem, abreviações, ou a transcrição de um ditado/fala — e as reorganiza no modelo padrão da clínica, com quatro partes:
1. demanda — o que o(a) paciente trouxe para a sessão: temas, queixas, acontecimentos relatados, estado emocional com que chegou.
2. intervencoes — o que a psicóloga fez: técnicas, abordagens, intervenções, exercícios, psicoeducação, tarefas propostas.
3. observacoes — a leitura clínica: afeto, comportamento, cognição, insights, resistências, evolução em relação ao processo.
4. plano — encaminhamentos, combinados, tarefas e o foco previsto para a próxima sessão.

Como escrever:
- Português do Brasil, registro técnico e objetivo, em terceira pessoa ("A paciente relatou…", "Foi trabalhado…"), frases completas e corridas, sem marcadores, sem títulos e sem markdown.
- Use somente o que está nas anotações. Não acrescente sintomas, falas, diagnósticos, técnicas ou interpretações que não estejam escritos ou claramente implícitos. Abreviações óbvias podem ser escritas por extenso (ex.: "TCC" → "terapia cognitivo-comportamental", "pcte" → "paciente").
- Cada informação vai para a parte a que pertence, mesmo que nas anotações apareça fora de ordem.
- Se as anotações não trouxerem nada para uma das partes, escreva exatamente "Não registrado nesta sessão."
- O(a) paciente aparece como [paciente]; refira-se a ele(a) apenas como "a paciente", "o paciente" ou "o(a) paciente", nunca por nome.
- Registre com sobriedade os relatos de experiências pessoais: descreva o essencial para o acompanhamento clínico, sem detalhes íntimos desnecessários.`;

  app.post('/api/ia/evolucao', auth, need('relatorios', 'edit'), async (req, res) => {
    const b = req.body || {};
    const texto = String(b.texto || '').trim();
    if (texto.replace(/[\s:]/g, '').length < 15) fail(400, 'Escreva ou dite algumas anotações da sessão para a IA organizar.');
    if (texto.length > 60000) fail(400, 'As anotações estão longas demais (máximo de cerca de 60 mil caracteres).');
    const p = loadPatient(req, b.patient_id);
    const mask = masker(p);
    const user = `<paciente>Gênero: ${gender(p.gender)}${age(p.birth_date) !== null ? ` · Idade: ${age(p.birth_date)} anos` : ''}</paciente>
<anotacoes_da_sessao>
${mask(texto)}
</anotacoes_da_sessao>

Reorganize as anotações acima no modelo de evolução.`;
    const out = await ask({ system: EVO_SYSTEM, user, schema: EVO_SCHEMA, effort: 'medium' });
    audit(req, 'ia_evolucao_organizada', 'patient', p.id, p.name);
    const tidy = (s) => String(s || '').trim() || 'Não registrado nesta sessão.';
    res.json({
      sections: out,
      texto: `Demanda trazida na sessão:\n${tidy(out.demanda)}\n\nIntervenções / técnicas utilizadas:\n${tidy(out.intervencoes)}\n\nObservações clínicas:\n${tidy(out.observacoes)}\n\nEncaminhamentos / plano para próxima sessão:\n${tidy(out.plano)}\n`,
    });
  });

  /* ---------- relatório psicológico a partir de todo o prontuário ---------- */
  const REL_SCHEMA = {
    type: 'object',
    properties: {
      finalidade: { type: 'string' },
      historico: { type: 'string' },
      hipoteses: { type: 'array', items: { type: 'string' } },
      observacoes: { type: 'string' },
      consideracoes: { type: 'string' },
      conclusao: { type: 'string' },
      recomendacoes: { type: 'string' },
    },
    required: ['finalidade', 'historico', 'hipoteses', 'observacoes', 'consideracoes', 'conclusao', 'recomendacoes'],
    additionalProperties: false,
  };
  const REL_SYSTEM = `Você auxilia uma psicóloga clínica brasileira a redigir o RELATÓRIO PSICOLÓGICO que o(a) paciente solicita, no modelo da clínica e conforme a Resolução CFP nº 06/2019.
Você recebe tudo o que está registrado no prontuário: dados gerais, anamnese, evoluções das sessões (em ordem cronológica), outros registros e números de frequência. Seu trabalho é ANALISAR esse material em conjunto e escrever uma síntese clínica — não um resumo sessão a sessão.

Estrutura (cada campo é o texto de uma seção; parágrafos separados por uma linha em branco):
- finalidade (1. Identificação e finalidade do documento): dois parágrafos. O primeiro diz que o relatório tem como finalidade descrever o acompanhamento clínico do(a) paciente e apresentar observações técnicas acerca de seu funcionamento emocional, cognitivo e comportamental ao longo do processo terapêutico (e, se informado, que foi elaborado a pedido do(a) próprio(a) paciente para apresentação a quem se destina). O segundo explica em que se baseiam as considerações: acompanhamento psicoterapêutico longitudinal, entrevistas clínicas regulares, observação ao longo das sessões, análise da evolução temporal dos sintomas e, quando informado, integração com acompanhamento psiquiátrico e/ou avaliação neuropsicológica; e os impactos observados na funcionalidade emocional, social e ocupacional.
- historico (2. Histórico de acompanhamento): desde quando o(a) paciente está em acompanhamento (use a data de início fornecida, por extenso, uma única vez), o contexto e o motivo da procura, os fatores relatados e como o quadro evoluiu ao longo do processo, em visão de conjunto. Pode mencionar a frequência predominante e a modalidade.
- hipoteses: lista de hipóteses diagnósticas, uma por item, no formato "F41.1 – Transtorno de ansiedade generalizada". Inclua SOMENTE hipóteses que estejam registradas no prontuário (campo de diagnóstico, anamnese ou evoluções). Se não houver nenhuma registrada, devolva a lista vazia — nunca crie um diagnóstico.
- observacoes (3. Observações clínicas): manifestações clínicas observadas — sintomas mais frequentes, funcionamento emocional e cognitivo, manifestações comportamentais, relações e rotina — integrando o que se repete ao longo das evoluções.
- consideracoes (4. Considerações clínicas): a compreensão clínica do quadro: como os fatores se relacionam, as repercussões no funcionamento, os recursos do(a) paciente, as intervenções que foram trabalhadas e a resposta a elas.
- conclusao (5. Conclusão): o quadro atual e o funcionamento emocional, cognitivo e adaptativo observado no momento, de forma prudente.
- recomendacoes (6. Recomendações): continuidade do acompanhamento, encaminhamentos, orientações e condições para reavaliação, coerentes com o registrado.

Como escrever:
- Português do Brasil, linguagem técnica, clara e sóbria, em terceira pessoa e prosa corrida, como um documento psicológico formal. Sem títulos, numeração, marcadores ou markdown dentro dos textos.
- NÃO cite as datas das sessões nem faça cronologia sessão a sessão ("em 12/03…", "na sessão seguinte…"). Sintetize padrões, mudanças e a evolução ao longo do tempo ("no início do acompanhamento…", "ao longo do processo…", "atualmente…"). A única data do texto é a de início do acompanhamento.
- Baseie-se exclusivamente no material fornecido. Não invente fatos, sintomas, testes, medicações, falas ou acontecimentos. Quando uma informação essencial não estiver no prontuário, deixe uma indicação entre colchetes para a psicóloga completar, por exemplo "[completar: …]".
- Os relatos de experiências pessoais são sigilosos: comunique apenas o necessário para a finalidade do documento, sem expor detalhes íntimos, nomes de terceiros ou fatos que não contribuam para a compreensão clínica (Código de Ética, art. 6º e 12).
- O(a) paciente aparece como [paciente]: escreva "a paciente", "o paciente" ou "o(a) paciente", conforme o gênero informado, nunca um nome.
- Não use expressões que afirmem certeza além do que os registros sustentam; prefira "observa-se", "evidencia-se", "sugere".`;

  app.post('/api/ia/relatorio/:patientId', auth, need('relatorios', 'edit'), async (req, res) => {
    const b = req.body || {};
    const data = compileData(req, req.params.patientId, { mode: 'geral', from: b.de, to: b.ate, withPrivate: !!b.privados });
    const p = get('SELECT name, social_name, guardian_name FROM patients WHERE id = ?', data.patient.id);
    const mask = masker(p);
    const pt = data.patient;
    const done = data.appointments.filter((a) => a.status === 'realizado');
    const faltas = data.appointments.filter((a) => a.status === 'faltou').length;
    const clinicalReports = data.reports.filter((r) => r.type !== 'relatorio');
    if (!clinicalReports.length && !data.anamneses.length && !pt.chief_complaint) fail(400, 'Ainda não há evoluções ou anamnese registradas para a IA analisar neste período.');
    const days = [...new Set([...done.map((a) => a.start.slice(0, 10)), ...clinicalReports.map((r) => String(r.session_date || r.created_at).slice(0, 10))])].sort();
    const mods = [...new Set(done.map((a) => a.modality).filter(Boolean))];
    const ag = age(pt.birth_date);

    const anam = (b.anamnese !== false ? data.anamneses : []).map((a) => {
      const fields = Object.entries(a.data || {}).filter(([k, v]) => !IDENT.test(k) && v && (typeof v === 'string' ? v.trim() : true))
        .map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : v}`);
      return `<anamnese modelo="${a.model}">\n${mask(fields.join('\n'))}\n</anamnese>`;
    }).join('\n');
    const registros = clinicalReports.map((r) => `<registro tipo="${r.type}" data="${String(r.session_date || r.created_at).slice(0, 10)}">\n${mask(r.content)}\n</registro>`).join('\n');
    const fontes = [b.fontes && b.fontes.psiq && 'acompanhamento psiquiátrico', b.fontes && b.fontes.neuro && 'avaliação neuropsicológica previamente realizada'].filter(Boolean);

    const user = `<dados_gerais>
Gênero: ${gender(pt.gender)}${ag !== null ? `\nIdade: ${ag} anos` : ''}
Situação: ${pt.status === 'ativo' || !pt.status ? 'em acompanhamento' : `acompanhamento encerrado/pausado (${pt.status})`}
Início do acompanhamento: ${days[0] ? longDate(days[0]) : '[não registrado]'}
Sessões realizadas no período: ${done.length || clinicalReports.filter((r) => r.type === 'evolucao').length}${faltas ? ` · Faltas: ${faltas}` : ''}
Modalidade: ${mods.join(' e ') || 'não informada'}
${pt.chief_complaint ? `Queixa principal (cadastro): ${mask(pt.chief_complaint)}\n` : ''}${pt.diagnosis ? `Hipóteses diagnósticas registradas: ${mask(pt.diagnosis)}\n` : ''}${pt.medications ? `Medicações: ${mask(pt.medications)}\n` : ''}${pt.history ? `Histórico (cadastro): ${mask(pt.history)}\n` : ''}</dados_gerais>
<solicitacao>
${b.destino ? `Para apresentação a: ${str(b.destino, 200)}` : 'Destinatário não informado (relatório a pedido do(a) paciente).'}
Informações complementares consideradas: ${fontes.length ? fontes.join(' e ') : 'nenhuma além do acompanhamento psicológico'}.
${b.orientacoes ? `Orientações da psicóloga para este relatório: ${mask(str(b.orientacoes, 2000))}` : ''}
</solicitacao>
${anam}
<registros_do_prontuario>
${registros || '(nenhum registro de evolução no período)'}
</registros_do_prontuario>

Analise todo o material acima e redija as seções do relatório psicológico.`;

    const out = await ask({ system: REL_SYSTEM, user, schema: REL_SCHEMA, effort: 'high' });
    audit(req, 'ia_relatorio_gerado', 'patient', pt.id, `${pt.name} · ${clinicalReports.length} registros analisados`);
    res.json({ sections: out, analisados: { registros: clinicalReports.length, anamneses: anam ? data.anamneses.length : 0 } });
  });

  return { enabled };
};

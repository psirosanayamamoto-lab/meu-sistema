/* Modelos de documentos da clínica.
 * Cada texto aceita marcadores entre chaves — {paciente}, {cpf}, {data}… — preenchidos com os dados do cadastro,
 * da agenda e do financeiro. A profissional pode editar o texto e salvá-lo como o seu modelo.
 */
'use strict';
(function () {
  const Doc = () => App.Doc;
  const d10 = (v) => String(v || '').slice(0, 10);
  const hm = (v) => String(v || '').slice(11, 16);
  const longD = (iso) => (iso ? Doc().longDate(d10(iso)) : '____ de __________ de ______');
  const br = (iso) => (iso ? App.fmtDate(iso) : '__/__/____');
  const money = (c) => App.money(c);
  App.parseMoney = (v) => { const s = String(v || '').replace(/[^\d,.-]/g, ''); if (!s) return 0; const n = s.includes(',') ? Number(s.replace(/\./g, '').replace(',', '.')) : Number(s); return Math.round((Number.isFinite(n) ? n : 0) * 100); };
  const centsToInput = (c) => (c ? (c / 100).toFixed(2).replace('.', ',') : '');
  const G = (p) => (/fem|mulher|menina/i.test(p.gender || '') ? 'a' : /masc|homem|menino/i.test(p.gender || '') ? 'o' : 'o(a)');
  const minor = (p) => p.birth_date && App.age(p.birth_date) < 18;

  /** Marcadores comuns a todos os modelos */
  App.docVars = (ctx) => {
    const p = ctx.p || {}; const me = ctx.me || {}; const s = ctx.s || {};
    const g = G(p);
    const done = (ctx.appts || []).filter((a) => a.status === 'realizado').map((a) => d10(a.start)).sort();
    const crp = Doc().crp(me.register_number);
    return {
      paciente: p.name || '', nome_social: p.social_name || '', cpf: p.cpf || '', rg: p.rg || '', nascimento: p.birth_date ? br(p.birth_date) : '',
      idade: p.birth_date ? `${App.age(p.birth_date)} anos` : '', responsavel: p.guardian_name || '', endereco: p.address || '',
      o_a: g, do_a: g === 'o(a)' ? 'do(a)' : `d${g}`, ao_a: g === 'o(a)' ? 'ao(à)' : g === 'a' ? 'à' : 'ao', inscrito: g === 'a' ? 'inscrita' : g === 'o' ? 'inscrito' : 'inscrito(a)',
      psicologa: me.name || '', crp, cpf_psicologa: me.cpf || '', titulo: Doc().profTitle(me.title),
      clinica: s.clinic_name || '', endereco_clinica: s.address || '', telefone_clinica: s.phone || '', email_clinica: s.email || '',
      cidade: ctx.place || s.city || '', data: longD(ctx.date), hoje: longD(App.isoDate(new Date())),
      inicio_acompanhamento: done[0] ? longD(done[0]) : (p.created_at ? longD(p.created_at) : ''),
    };
  };
  App.fillTpl = (text, vars) => String(text || '').replace(/\{([a-z_]+)\}/g, (m, k) => (vars[k] !== undefined && vars[k] !== null ? String(vars[k]) : m));
  // trechos opcionais: "{cpf_trecho}" vira ", inscrita no CPF nº …" só quando há CPF
  const opt = (val, fmt) => (val ? fmt(val) : '');

  const ESPEC = ['Psiquiatria', 'Neurologia', 'Avaliação neuropsicológica', 'Clínica médica', 'Pediatria', 'Geriatria', 'Endocrinologia', 'Ginecologia', 'Fonoaudiologia', 'Psicopedagogia', 'Terapia ocupacional', 'Nutrição', 'Fisioterapia', 'Serviço social', 'Outra'];

  App.DOC_MODELS = [
    /* ------------------------------------------------------------------ */
    {
      key: 'declaracao', label: 'Declaração de comparecimento', icon: 'check', perm: ['pacientes', 'edit'],
      desc: 'Comprova a presença do(a) paciente — ou do acompanhante — no atendimento, com data e horário.',
      note: 'Pela Resolução CFP nº 06/2019, a declaração informa apenas o comparecimento, a data e o horário — sem sintomas, diagnóstico ou conteúdo das sessões.',
      fields: [
        { k: 'appt', l: 'Atendimento da agenda', t: 'appt', hint: 'Preenche data e horário automaticamente.' },
        { k: 'data', l: 'Data do atendimento', t: 'date', def: (c) => App.isoDate(new Date()) },
        { k: 'inicio', l: 'Das', t: 'time', half: true }, { k: 'fim', l: 'Às', t: 'time', half: true },
        { k: 'para', l: 'Declarar a presença de', t: 'select', opts: [['paciente', 'O(a) paciente'], ['acompanhante', 'Acompanhante / responsável']], def: () => 'paciente' },
        { k: 'acompanhante', l: 'Nome do acompanhante', t: 'text', show: (v) => v.para === 'acompanhante', def: (c) => c.p.guardian_name || '' },
        { k: 'finalidade', l: 'Finalidade (opcional)', t: 'text', ph: 'Ex.: apresentação ao empregador' },
      ],
      texts: [
        { k: 'corpo', l: 'Texto da declaração', rows: 6, show: (v) => v.para !== 'acompanhante',
          def: 'Declaro, para os devidos fins, que {paciente}{cpf_trecho} compareceu a atendimento psicológico neste consultório no dia {data_atendimento}, no período das {inicio} às {fim}{finalidade_trecho}.' },
        { k: 'corpo_acomp', l: 'Texto da declaração (acompanhante)', rows: 6, show: (v) => v.para === 'acompanhante',
          def: 'Declaro, para os devidos fins, que {acompanhante} esteve presente neste consultório no dia {data_atendimento}, no período das {inicio} às {fim}, acompanhando {paciente} em atendimento psicológico{finalidade_trecho}.' },
      ],
      vars: (v, c) => ({
        data_atendimento: longD(v.data), inicio: v.inicio || '__:__', fim: v.fim || '__:__', acompanhante: v.acompanhante || '____________________',
        cpf_trecho: opt(c.p.cpf, (x) => `, inscrit${G(c.p) === 'o(a)' ? 'o(a)' : G(c.p)} no CPF sob o nº ${x},`),
        finalidade_trecho: opt(v.finalidade, (x) => `, para fins de ${x.replace(/^para (fins de )?/i, '')}`),
      }),
      title: () => 'Declaração',
      build: (v, T) => ({ blocks: [{ t: 'p', text: v.para === 'acompanhante' ? T.corpo_acomp : T.corpo }], sign: {} }),
      docTitle: (v, c) => `Declaração de comparecimento — ${br(v.data)}`,
      docDate: (v) => v.data,
    },
    /* ------------------------------------------------------------------ */
    {
      key: 'recibo', label: 'Recibo', icon: 'wallet', perm: ['financeiro', 'edit'],
      desc: 'Recibo simples de pagamento, com valor por extenso, CPF e CRP — serve para o reembolso do plano e o Imposto de Renda.',
      fields: [
        { k: 'tx', l: 'Pagamento lançado no financeiro', t: 'tx', hint: 'Preenche valor, data e forma de pagamento.' },
        { k: 'valor', l: 'Valor (R$)', t: 'money', half: true }, { k: 'data', l: 'Data do pagamento', t: 'date', half: true, def: () => App.isoDate(new Date()) },
        { k: 'forma', l: 'Forma de pagamento', t: 'select', opts: [['', '—'], ...Object.entries(App.DICT.method)] },
        { k: 'referente', l: 'Referente a', t: 'text', def: () => 'sessões de psicoterapia individual' },
        { k: 'pagador', l: 'Pagador', t: 'text', def: (c) => (minor(c.p) && c.p.guardian_name) || c.p.name || '' },
        { k: 'cpf_pagador', l: 'CPF do pagador', t: 'text', def: (c) => (minor(c.p) && c.p.guardian_name ? '' : c.p.cpf || ''), ph: '000.000.000-00' },
      ],
      texts: [
        { k: 'corpo', l: 'Texto do recibo', rows: 7,
          def: 'Recebi de {pagador}{cpf_pagador_trecho} a importância de {valor} ({valor_extenso}), referente a {referente}{beneficiario_trecho}{forma_trecho}.\n\nPara clareza e por ser verdade, firmo o presente recibo, dando plena quitação do valor recebido.' },
      ],
      vars: (v, c) => {
        const cents = App.parseMoney(v.valor);
        return {
          valor: cents ? money(cents) : 'R$ ____', valor_extenso: cents ? App.extenso(cents) : '__________', referente: v.referente || '',
          pagador: v.pagador || '____________________', cpf_pagador_trecho: opt(v.cpf_pagador, (x) => `, CPF nº ${x},`),
          beneficiario_trecho: v.pagador && c.p.name && v.pagador.trim() !== c.p.name.trim() ? `, prestadas a ${c.p.name}` : '',
          forma_trecho: opt(App.DICT.method[v.forma], (x) => `, pago via ${x.toLowerCase()}`),
        };
      },
      title: () => 'Recibo',
      subtitle: (v) => (App.parseMoney(v.valor) ? `Valor: ${money(App.parseMoney(v.valor))}` : ''),
      build: (v, T, c) => ({ blocks: [{ t: 'p', text: T.corpo }], sign: { extra: c.me.cpf ? [`CPF: ${c.me.cpf}`] : [] } }),
      docTitle: (v) => `Recibo ${App.parseMoney(v.valor) ? money(App.parseMoney(v.valor)) : ''} — ${br(v.data)}`,
      docDate: (v) => v.data,
    },
    /* ------------------------------------------------------------------ */
    {
      key: 'nota_fiscal', label: 'Nota fiscal (NFS-e)', icon: 'clipboard', perm: ['financeiro', 'edit'],
      desc: 'Reúne os dados do tomador e a descrição do serviço prontos para copiar no emissor da NFS-e, e registra o número da nota no financeiro.',
      note: 'A nota fiscal com validade legal é emitida no Emissor Nacional da NFS-e (gov.br/nfse) ou no portal da sua prefeitura. Aqui você prepara os dados, copia e, depois de emitir, registra o número da nota.',
      fields: [
        { k: 'tx', l: 'Pagamento lançado no financeiro', t: 'tx', hint: 'Preenche valor e competência; ao registrar o número, a receita fica marcada como "nota emitida".' },
        { k: 'tomador', l: 'Tomador do serviço (quem paga)', t: 'text', def: (c) => (minor(c.p) && c.p.guardian_name) || c.p.name || '' },
        { k: 'cpf_tomador', l: 'CPF do tomador', t: 'text', half: true, def: (c) => (minor(c.p) && c.p.guardian_name ? '' : c.p.cpf || '') },
        { k: 'valor', l: 'Valor do serviço (R$)', t: 'money', half: true },
        { k: 'endereco_tomador', l: 'Endereço do tomador', t: 'text', def: (c) => c.p.address || '' },
        { k: 'competencia', l: 'Competência (mês)', t: 'month', half: true, def: () => App.isoDate(new Date()).slice(0, 7) },
        { k: 'codigo', l: 'Código do serviço', t: 'text', half: true, def: () => '04.16 – Psicologia e psicanálise' },
        { k: 'sessoes', l: 'Serviço prestado', t: 'text', def: () => 'sessões de psicoterapia individual' },
        { k: 'numero', l: 'Nº da nota emitida', t: 'text', half: true, ph: 'Após emitir' }, { k: 'data', l: 'Data de emissão', t: 'date', half: true, def: () => App.isoDate(new Date()) },
      ],
      texts: [
        { k: 'descricao', l: 'Descrição do serviço (discriminação)', rows: 5,
          def: 'Prestação de serviços de psicologia: {sessoes}, realizadas em {competencia_extenso}, em favor de {paciente}{cpf_paciente_trecho}. Profissional responsável: {psicologa} – CRP {crp}.' },
      ],
      vars: (v, c) => {
        const [y, m] = String(v.competencia || '').split('-');
        const MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
        return { sessoes: v.sessoes || '', competencia_extenso: y ? `${MES[Number(m) - 1]} de ${y}` : '', cpf_paciente_trecho: opt(c.p.cpf, (x) => ` (CPF ${x})`) };
      },
      title: () => 'Dados para emissão da NFS-e',
      build: (v, T, c) => ({
        blocks: [
          { t: 'h', text: 'Prestador' }, { t: 'kv', rows: [['Nome', c.me.name], ['CPF', c.me.cpf || ''], ['Registro', c.me.register_number || ''], ['Endereço', c.s.address || '']] },
          { t: 'h', text: 'Tomador' }, { t: 'kv', rows: [['Nome', v.tomador], ['CPF', v.cpf_tomador], ['Endereço', v.endereco_tomador]] },
          { t: 'h', text: 'Serviço' }, { t: 'kv', rows: [['Código', v.codigo], ['Competência', App.fillTpl('{competencia_extenso}', App.DOC_BY.nota_fiscal.vars(v, c))], ['Valor', App.parseMoney(v.valor) ? money(App.parseMoney(v.valor)) : ''], ['Nota emitida', v.numero ? `nº ${v.numero} em ${br(v.data)}` : '']] },
          { t: 'h', text: 'Discriminação do serviço' }, { t: 'p', text: T.descricao },
          { t: 'note', text: 'Documento de apoio para a emissão da nota fiscal eletrônica. A NFS-e é emitida no Emissor Nacional (gov.br/nfse) ou no portal da prefeitura.' },
        ],
        sign: null,
      }),
      docTitle: (v) => `NFS-e ${v.numero ? `nº ${v.numero}` : '(dados para emissão)'} — ${App.parseMoney(v.valor) ? money(App.parseMoney(v.valor)) : ''}`,
      docDate: (v) => v.data,
    },
    /* ------------------------------------------------------------------ */
    {
      key: 'encaminhamento', label: 'Encaminhamento', icon: 'send', perm: ['relatorios', 'edit'],
      desc: 'Encaminha o(a) paciente a outro profissional ou especialidade (psiquiatria, neurologia, avaliação neuropsicológica…).',
      note: 'Compartilhe somente as informações necessárias ao cuidado, com a autorização do(a) paciente (Código de Ética, art. 6º).',
      fields: [
        { k: 'especialidade', l: 'Especialidade', t: 'select', opts: ESPEC.map((e) => [e, e]), def: () => 'Psiquiatria' },
        { k: 'especialidade_outra', l: 'Qual especialidade', t: 'text', show: (v) => v.especialidade === 'Outra' },
        { k: 'profissional', l: 'Profissional de destino (opcional)', t: 'text', ph: 'Ex.: Dr. Fulano de Tal' },
        { k: 'motivo', l: 'Motivo do encaminhamento', t: 'area', rows: 3, ph: 'Ex.: avaliação e acompanhamento de sintomas ansiosos persistentes e alterações do sono' },
        { k: 'data', l: 'Data', t: 'date', def: () => App.isoDate(new Date()) },
      ],
      texts: [
        { k: 'corpo', l: 'Texto do encaminhamento', rows: 9,
          def: 'Encaminho {paciente}{idade_trecho}, em acompanhamento psicológico comigo desde {inicio_acompanhamento}, para avaliação e acompanhamento em {especialidade}{motivo_trecho}.\n\nColoco-me à disposição para a troca de informações que se fizerem necessárias ao cuidado {do_a} paciente, mediante sua autorização.' },
      ],
      vars: (v, c) => ({
        especialidade: (v.especialidade === 'Outra' ? v.especialidade_outra : v.especialidade || '').toLowerCase(),
        idade_trecho: c.p.birth_date ? `, ${App.age(c.p.birth_date)} anos` : '',
        motivo_trecho: opt(String(v.motivo || '').trim().replace(/\.$/, ''), (x) => `, para ${x.replace(/^(para|em razão de)\s+/i, '')}`),
      }),
      title: () => 'Encaminhamento',
      build: (v, T) => ({
        blocks: [{ t: 'idlines', rows: [[{ text: 'Ao(À): ' }, { text: v.profissional || 'Profissional responsável', b: true }], [{ text: 'Especialidade: ' }, { text: v.especialidade === 'Outra' ? v.especialidade_outra || '' : v.especialidade || '' }]] }, { t: 'p', text: T.corpo }],
        sign: { closing: 'Atenciosamente.' },
      }),
      docTitle: (v) => `Encaminhamento — ${v.especialidade === 'Outra' ? v.especialidade_outra || '' : v.especialidade || ''}`,
      docDate: (v) => v.data,
    },
    /* ------------------------------------------------------------------ */
    {
      key: 'laudo', label: 'Laudo psicológico', icon: 'brain', perm: ['relatorios', 'edit'],
      desc: 'Resultado de avaliação psicológica, na estrutura da Resolução CFP nº 06/2019: identificação, demanda, procedimento, análise, conclusão e referências.',
      note: 'O laudo decorre de um processo de avaliação psicológica e deve citar os instrumentos utilizados (com parecer favorável no SATEPSI, quando forem testes) e as referências.',
      fields: [
        { k: 'solicitante', l: 'Solicitante', t: 'text', ph: 'Ex.: o(a) próprio(a) paciente; Dr(a). …; escola …' },
        { k: 'finalidade', l: 'Finalidade', t: 'text', ph: 'Ex.: avaliação de funções cognitivas para planejamento terapêutico' },
        { k: 'data', l: 'Data', t: 'date', def: () => App.isoDate(new Date()) },
      ],
      texts: [
        { k: 'demanda', l: '2. Descrição da demanda', rows: 6, def: 'O presente laudo atende à solicitação de {solicitante}, com a finalidade de {finalidade}. [Descreva o motivo do pedido, as queixas apresentadas e o contexto em que surgiram.]' },
        { k: 'procedimento', l: '3. Procedimento', rows: 6, def: 'A avaliação psicológica foi realizada em [nº] sessões, entre [data] e [data], por meio de entrevistas clínicas com {o_a} paciente[ e familiares], observação comportamental e aplicação dos seguintes instrumentos:\n[Liste os instrumentos e testes utilizados.]' },
        { k: 'analise', l: '4. Análise', rows: 8, def: '[Apresente, de forma integrada e fundamentada, os resultados obtidos em cada área avaliada — cognição, afetividade, comportamento, relações — articulando-os com a demanda.]' },
        { k: 'conclusao', l: '5. Conclusão', rows: 5, def: 'Com base no processo de avaliação realizado, conclui-se que [síntese dos resultados e hipótese diagnóstica, se houver]. Recomenda-se [encaminhamentos e orientações].\n\nEste laudo tem validade restrita à finalidade para a qual foi elaborado e reflete as condições {do_a} paciente no momento da avaliação.' },
        { k: 'referencias', l: '6. Referências', rows: 4, def: '[Liste os manuais dos testes e as referências bibliográficas utilizadas.]' },
      ],
      vars: (v) => ({ solicitante: v.solicitante || '[solicitante]', finalidade: (v.finalidade || '[finalidade]').replace(/\.$/, '') }),
      title: () => 'Laudo Psicológico',
      build: (v, T, c) => ({
        blocks: [
          { t: 'h', text: '1. Identificação' },
          { t: 'kv', rows: [['Autora', `${c.me.name}${Doc().crp(c.me.register_number) ? ` – CRP ${Doc().crp(c.me.register_number)}` : ''}`], ['Interessado(a)', `${c.p.name}${c.p.birth_date ? ` · ${App.age(c.p.birth_date)} anos` : ''}`], ['Solicitante', v.solicitante], ['Finalidade', v.finalidade]] },
          { t: 'h', text: '2. Descrição da demanda' }, { t: 'p', text: T.demanda },
          { t: 'h', text: '3. Procedimento' }, { t: 'p', text: T.procedimento },
          { t: 'h', text: '4. Análise' }, { t: 'p', text: T.analise },
          { t: 'h', text: '5. Conclusão' }, { t: 'p', text: T.conclusao },
          { t: 'h', text: '6. Referências' }, { t: 'p', text: T.referencias },
        ],
        sign: {},
      }),
      docTitle: (v) => `Laudo psicológico${v.finalidade ? ` — ${v.finalidade}` : ''}`,
      docDate: (v) => v.data,
    },
    /* ------------------------------------------------------------------ */
    {
      key: 'contrato', label: 'Contrato de prestação de serviços', icon: 'pen', perm: ['pacientes', 'edit'],
      desc: 'Contrato terapêutico com honorários, faltas e cancelamentos, sigilo, atendimento on-line, LGPD e rescisão — com assinatura das duas partes.',
      fields: [
        { k: 'contratante', l: 'Contratante', t: 'text', def: (c) => (minor(c.p) && c.p.guardian_name) || c.p.name || '', hint: 'Para menores de idade, o(a) responsável legal.' },
        { k: 'cpf_contratante', l: 'CPF do contratante', t: 'text', half: true, def: (c) => (minor(c.p) && c.p.guardian_name ? '' : c.p.cpf || '') },
        { k: 'inicio', l: 'Início', t: 'date', half: true, def: () => App.isoDate(new Date()) },
        { k: 'endereco_contratante', l: 'Endereço do contratante', t: 'text', def: (c) => c.p.address || '' },
        { k: 'modalidade', l: 'Modalidade', t: 'select', half: true, opts: [['presencial', 'Presencial'], ['on-line', 'On-line'], ['presencial e on-line', 'Presencial e on-line']], def: (c) => (c.p.modality === 'online' ? 'on-line' : 'presencial') },
        { k: 'frequencia', l: 'Frequência', t: 'select', half: true, opts: [['semanal', 'Semanal'], ['quinzenal', 'Quinzenal'], ['duas vezes por semana', '2x por semana'], ['mensal', 'Mensal']], def: () => 'semanal' },
        { k: 'duracao', l: 'Duração da sessão', t: 'text', half: true, def: () => '50 minutos' },
        { k: 'valor', l: 'Valor por sessão (R$)', t: 'money', half: true, def: (c) => centsToInput(c.p.session_fee_cents) },
        { k: 'pagamento', l: 'Pagamento', t: 'text', def: () => 'mensalmente, até o dia 10 de cada mês, por Pix ou transferência' },
        { k: 'horas', l: 'Aviso para desmarcar sem custo (horas)', t: 'number', half: true, def: () => '24' },
        { k: 'reajuste', l: 'Reajuste', t: 'text', half: true, def: () => 'anualmente, com aviso prévio de 30 dias' },
      ],
      texts: [
        { k: 'clausulas', l: 'Cláusulas do contrato', rows: 18,
          def: 'CONTRATANTE: {contratante}{cpf_contratante_trecho}{endereco_contratante_trecho}{paciente_trecho}.\nCONTRATADA: {psicologa}, psicóloga inscrita no CRP sob o nº {crp}{cpf_psicologa_trecho}{endereco_clinica_trecho}.\n\nAs partes acima identificadas têm entre si justo e acordado o presente contrato de prestação de serviços psicológicos, que se regerá pelas cláusulas seguintes.\n\nCLÁUSULA 1ª – DO OBJETO. O presente contrato tem por objeto a prestação de serviços de psicoterapia, na modalidade {modalidade}, com frequência {frequencia} e sessões de {duracao}, em dia e horário combinados entre as partes.\n\nCLÁUSULA 2ª – DOS HONORÁRIOS. Pelos serviços prestados, o(a) CONTRATANTE pagará o valor de {valor} ({valor_extenso}) por sessão, {pagamento}. A cada pagamento será emitido o respectivo recibo.\n\nCLÁUSULA 3ª – DAS FALTAS E CANCELAMENTOS. As sessões desmarcadas com antecedência mínima de {horas} horas não serão cobradas. Faltas e cancelamentos fora desse prazo serão cobrados integralmente, salvo situações de força maior. Atrasos do(a) paciente não prorrogam o horário da sessão.\n\nCLÁUSULA 4ª – DO SIGILO. A CONTRATADA compromete-se a manter sigilo sobre todas as informações obtidas no atendimento, nos termos do Código de Ética Profissional do Psicólogo (Resolução CFP nº 010/2005), ressalvadas as hipóteses previstas em lei e no próprio Código. Os registros do atendimento são mantidos em prontuário psicológico sigiloso pelo prazo mínimo de 5 (cinco) anos (Resolução CFP nº 001/2009).\n\nCLÁUSULA 5ª – DO ATENDIMENTO ON-LINE. Quando realizado on-line, o atendimento seguirá a Resolução CFP nº 11/2018, cabendo ao(à) CONTRATANTE providenciar ambiente reservado e conexão adequada. Sessões não serão gravadas sem o consentimento expresso de ambas as partes.\n\nCLÁUSULA 6ª – DO REAJUSTE. O valor da sessão poderá ser reajustado {reajuste}.\n\nCLÁUSULA 7ª – DA PROTEÇÃO DE DADOS. Os dados pessoais e as informações de saúde do(a) paciente serão tratados exclusivamente para a prestação dos serviços psicológicos, com medidas de segurança e confidencialidade, conforme a Lei nº 13.709/2018 (LGPD).\n\nCLÁUSULA 8ª – DA VIGÊNCIA E RESCISÃO. Este contrato vigora por prazo indeterminado a partir de {inicio_extenso} e pode ser rescindido por qualquer das partes, a qualquer tempo, mediante comunicação prévia, recomendando-se uma sessão de encerramento do processo terapêutico.\n\nCLÁUSULA 9ª – DO FORO. Fica eleito o foro da comarca de {cidade} para dirimir eventuais questões oriundas deste contrato.\n\nE, por estarem de acordo, as partes assinam o presente instrumento em duas vias de igual teor.' },
      ],
      vars: (v, c) => {
        const cents = App.parseMoney(v.valor);
        const paciente = v.contratante && c.p.name && v.contratante.trim() !== c.p.name.trim();
        return {
          contratante: v.contratante || '____________________', cpf_contratante_trecho: opt(v.cpf_contratante, (x) => `, CPF nº ${x}`),
          endereco_contratante_trecho: opt(v.endereco_contratante, (x) => `, residente em ${x}`),
          paciente_trecho: paciente ? `, responsável por ${c.p.name}${c.p.birth_date ? `, nascido(a) em ${br(c.p.birth_date)}` : ''}, doravante denominado(a) paciente` : '',
          cpf_psicologa_trecho: opt(c.me.cpf, (x) => `, CPF nº ${x}`), endereco_clinica_trecho: opt(c.s.address, (x) => `, com consultório em ${x}`),
          modalidade: v.modalidade || '', frequencia: v.frequencia || '', duracao: v.duracao || '', pagamento: v.pagamento || '', horas: v.horas || '24', reajuste: v.reajuste || '',
          valor: cents ? money(cents) : 'R$ ____', valor_extenso: cents ? App.extenso(cents) : '__________', inicio_extenso: longD(v.inicio),
        };
      },
      title: () => 'Contrato de prestação de serviços psicológicos',
      build: (v, T, c) => ({
        blocks: [{ t: 'p', text: T.clausulas }],
        sign: { others: [{ name: v.contratante || '', lines: ['Contratante', ...(v.cpf_contratante ? [`CPF: ${v.cpf_contratante}`] : [])] }], extra: ['Contratada'] },
      }),
      docTitle: (v) => `Contrato de prestação de serviços — ${v.contratante || ''}`,
      docDate: (v) => v.inicio,
    },
  ];
  App.DOC_BY = Object.fromEntries(App.DOC_MODELS.map((m) => [m.key, m]));
})();

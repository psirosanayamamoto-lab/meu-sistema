/* Modelos de anamnese integrativa — Adulto, Infantil e Pessoa Idosa.
 * Transcrição dos roteiros da clínica para campos de preenchimento rápido.
 *
 * Tipos de campo:
 *   text, num, date, area       — texto curto, número, data, texto longo
 *   radio  (opts)               — uma resposta, em botões
 *   checks (opts)               — várias respostas, em botões
 *   select (opts)               — lista suspensa (para listas longas, como escolaridade)
 *   scale                       — 0 a 10
 *   grid   (rows, cols)         — tabela com linhas fixas (sintomas, histórico familiar…)
 *   list   (cols)               — tabela com linhas que se adicionam (medicamentos, profissionais)
 *   info / sub                  — orientação ou subtítulo (não são respondidos)
 * Opções:
 *   det: 'Quais' → abre um campo de detalhe quando a resposta não é "Não" (ou quando está em detOn)
 *   other: true  → acrescenta "Outro" com campo para especificar
 *   pre: 'campo' → vem preenchido do cadastro do paciente
 *   full: true   → ocupa a linha inteira
 */
'use strict';
(function () {
  /* ---------- construtores ---------- */
  const T = (k, l, o = {}) => ({ k, l, t: 'text', ...o });
  const N = (k, l, o = {}) => ({ k, l, t: 'num', ...o });
  const D = (k, l, o = {}) => ({ k, l, t: 'date', ...o });
  const A = (k, l, o = {}) => ({ k, l, t: 'area', full: true, ...o });
  const R = (k, l, opts, o = {}) => ({ k, l, t: 'radio', opts, full: true, ...o });
  const C = (k, l, opts, o = {}) => ({ k, l, t: 'checks', opts, full: true, ...o });
  const S = (k, l, opts, o = {}) => ({ k, l, t: 'select', opts, ...o });
  const SC = (k, l, o = {}) => ({ k, l, t: 'scale', full: true, ...o });
  const G = (k, l, rows, cols, o = {}) => ({ k, l, t: 'grid', rows, cols, full: true, ...o });
  const L = (k, l, cols, o = {}) => ({ k, l, t: 'list', cols, full: true, ...o });
  const I = (text, tone) => ({ t: 'info', text, tone, full: true });
  const H = (text) => ({ t: 'sub', text, full: true });
  const sec = (id, title, fields, o = {}) => ({ id, title, fields, ...o });
  const rows = (...labels) => labels.map((l, i) => ({ k: `r${i + 1}`, l }));

  /* ---------- listas de respostas ---------- */
  const SIM_NAO = ['Sim', 'Não'];
  const NAO_SIM = ['Não', 'Sim'];
  const GENERO = ['Feminino', 'Masculino', 'Mulher trans', 'Homem trans', 'Não binário', 'Prefere não informar'];
  const GENERO_INF = ['Menina', 'Menino', 'Outro / em definição', 'Prefere não informar'];
  const PRONOMES = ['Ela / dela', 'Ele / dele', 'Elu / delu', 'Ela e ele'];
  const EST_CIVIL = ['Solteiro(a)', 'Namorando', 'Casado(a)', 'União estável', 'Separado(a) / divorciado(a)', 'Viúvo(a)'];
  const ESCOLARIDADE = ['Sem escolaridade', 'Fundamental incompleto', 'Fundamental completo', 'Médio incompleto', 'Médio completo', 'Técnico',
    'Superior incompleto', 'Superior completo', 'Pós-graduação / especialização', 'Mestrado', 'Doutorado'];
  const RELIGIAO = ['Católica', 'Evangélica', 'Espírita', 'Umbanda / Candomblé', 'Budista', 'Judaica', 'Islâmica', 'Espiritualizado(a), sem religião', 'Sem religião', 'Ateu / agnóstico'];
  const RESIDE = ['Sozinho(a)', 'Cônjuge / companheiro(a)', 'Filhos', 'Pais', 'Irmãos', 'Outros familiares', 'Amigos / república'];
  const RESIDE_INF = ['Mãe', 'Pai', 'Madrasta', 'Padrasto', 'Irmãos', 'Avós', 'Outros familiares'];
  const IDIOMA = ['Português', 'Espanhol', 'Inglês', 'Libras'];
  const MODALIDADE = ['Presencial', 'Online', 'Domiciliar'];
  const ENCAMINHADO = ['Procura espontânea', 'Médico(a)', 'Psiquiatra', 'Outro(a) psicólogo(a)', 'Escola', 'Empresa / RH', 'Rede socioassistencial / justiça'];
  const CONHECEU = ['Indicação de paciente', 'Indicação de profissional', 'Instagram / redes sociais', 'Google / site', 'Convênio', 'Amigos / família'];
  const PARENTESCO = ['Mãe', 'Pai', 'Avó', 'Avô', 'Tia / tio', 'Madrasta', 'Padrasto', 'Responsável legal'];
  const FREQ = ['Semanal', 'Duas vezes por semana', 'Quinzenal', 'Mensal'];
  const ADESAO = ['Regular', 'Esquece às vezes', 'Interrompeu por conta própria'];
  const REDE = ['Ampla', 'Restrita', 'Ausente'];
  const AUTORIZA = ['Sim', 'Não', 'Apenas com'];
  const EEM_OPTS = ['Sem alteração', 'Alterado'];

  /* ---------- colunas reaproveitadas ---------- */
  const COL_PRESENTE = (desc = 'Descrição / desde quando') => [{ k: 'on', l: 'Presente?', t: 'yn' }, { k: 'txt', l: desc, t: 'text' }];
  const COL_FAMILIA = [{ k: 'on', l: 'Sim/Não', t: 'yn' }, { k: 'lado', l: 'Parentesco', t: 'tags', opts: ['Materno', 'Paterno', 'Irmãos', 'Pais'] }, { k: 'txt', l: 'Observações', t: 'text' }];
  const COL_SUBST = [{ k: 'on', l: 'Uso?', t: 'yn' }, { k: 'freq', l: 'Frequência e quantidade', t: 'text' }, { k: 'txt', l: 'Observações', t: 'text' }];
  const COL_EEM = (l = 'Observação') => [{ k: 'av', l: 'Avaliação', t: 'choice', opts: EEM_OPTS }, { k: 'txt', l, t: 'text' }];
  const COL_MED = [{ k: 'nome', l: 'Medicamento / substância' }, { k: 'dose', l: 'Dose e horário' }, { k: 'por', l: 'Prescrito por' }, { k: 'desde', l: 'Desde quando' }, { k: 'para', l: 'Para quê' }];
  const COL_PROF = [{ k: 'esp', l: 'Profissional / especialidade' }, { k: 'nome', l: 'Nome' }, { k: 'contato', l: 'Contato' }, { k: 'motivo', l: 'Motivo do acompanhamento' }, { k: 'desde', l: 'Desde' }];

  const FAMILIA_ROWS = ['Depressão', 'Transtorno bipolar', 'Transtornos de ansiedade / pânico', 'Esquizofrenia / psicoses', 'TDAH', 'TEA (autismo)',
    'Deficiência intelectual / dificuldades de aprendizagem', 'Dependência de álcool ou outras drogas', 'Suicídio ou tentativa', 'Demências (Alzheimer e outras)',
    'Epilepsia / doenças neurológicas', 'Hipertensão / doenças cardiovasculares / AVC', 'Diabetes', 'Doenças da tireoide', 'Doenças autoimunes', 'Câncer',
    'Obesidade / transtornos alimentares'];
  const EEM_ROWS = ['Aparência e cuidados pessoais', 'Atitude frente à entrevista', 'Consciência e orientação (tempo/espaço/pessoa)', 'Atenção e concentração',
    'Memória (recente/remota)', 'Pensamento (curso, forma, conteúdo)', 'Sensopercepção', 'Linguagem e discurso', 'Humor e afeto', 'Psicomotricidade',
    'Juízo crítico e insight', 'Vínculo / contratransferência'];

  /* ---------- blocos comuns ---------- */
  const OCORR_SONO = ['Insônia inicial', 'Despertar precoce', 'Pesadelos', 'Ronco', 'Pausas respiratórias', 'Bruxismo', 'Sonolência diurna', 'Pernas inquietas'];
  const sonoBase = () => [
    T('sono_deita', 'Horário em que deita', { ph: '23h' }), T('sono_acorda', 'Horário em que acorda', { ph: '7h' }),
    T('sono_latencia', 'Tempo para adormecer', { ph: '30 min' }), N('sono_horas', 'Horas de sono por noite'),
    N('sono_despertares', 'Despertares noturnos (nº)'), T('sono_cochilos', 'Cochilos diurnos'),
    SC('sono_qualidade', 'Qualidade do sono (0 = péssima, 10 = excelente)'),
    R('sono_descansado', 'Acorda descansado(a)', ['Sim', 'Às vezes', 'Não']),
    C('sono_ocorr', 'Ocorrências', OCORR_SONO),
    R('sono_telas', 'Uso de telas antes de dormir', ['Não', 'Até 30 min antes', 'Até a hora de dormir']),
  ];
  const sonoFim = () => [
    R('sono_usa', 'Usa algo para dormir (medicação, chá, melatonina, outro)', NAO_SIM, { det: 'O quê' }),
    A('sono_rotina', 'Rotina e ambiente de sono (luz, ruído, com quem dorme, turnos de trabalho)', { rows: 2 }),
  ];
  const medicamentos = () => [
    L('meds', 'Medicamentos em uso', COL_MED),
    R('meds_suplementos', 'Suplementos, vitaminas, fitoterápicos, homeopatia, florais', NAO_SIM, { det: 'Quais' }),
    R('meds_automed', 'Automedicação', NAO_SIM, { det: 'Quais' }),
    R('meds_adesao', 'Adesão ao tratamento', ADESAO),
    A('meds_efeitos', 'Efeitos colaterais percebidos / mudanças recentes de medicação', { rows: 2 }),
  ];
  const profissionais = (opts) => [
    C('prof_quais', 'Profissionais que acompanham atualmente', opts, { other: true }),
    L('prof', 'Detalhes do acompanhamento', COL_PROF),
    R('prof_autoriza', 'Autoriza contato da psicóloga com esses profissionais para articulação do cuidado', AUTORIZA, { det: 'Com quem', detOn: ['Apenas com'] }),
  ];
  const familiar = (extra = []) => [G('familia', 'Condições na família', rows(...FAMILIA_ROWS, ...extra), COL_FAMILIA), T('familia_outras', 'Outras condições', { full: true })];
  const eem = () => [I('Preenchimento pela psicóloga a partir da observação clínica.'), G('eem', 'Funções', rows(...EEM_ROWS), COL_EEM())];
  const riscoSuicidio = () => [
    R('risco_morte', 'Pensamentos de morte ou de não querer viver', ['Não', 'Passados', 'Atuais'], { alert: ['Atuais'] }),
    R('risco_ideacao', 'Ideação suicida', ['Não', 'Passiva', 'Ativa', 'Com plano'], { alert: ['Ativa', 'Com plano'] }),
    R('risco_tentativas', 'Tentativas anteriores', NAO_SIM, { det: 'Quando / como' }),
    R('risco_autolesao', 'Autolesão', ['Não', 'Passada', 'Atual'], { alert: ['Atual'] }),
    R('risco_meios', 'Acesso a meios', ['Não', 'Sim', 'Não avaliado'], { alert: ['Sim'] }),
    A('risco_protecao', 'Fatores de proteção (vínculos, crenças, projetos, cuidado com outros, tratamento em curso)', { rows: 2 }),
    A('risco_conduta', 'Classificação e conduta adotada', { rows: 2 }),
  ];
  const RISCO_NOTA = 'Rastreamento obrigatório na entrevista inicial. Havendo indicadores, aprofundar a avaliação de risco, registrar a conduta e acionar a rede de cuidado (psiquiatria, família/rede de apoio, CAPS, SAMU 192 em situação de emergência). CVV: 188.';
  const sintese = (escalas, extra = []) => [
    A('sint_impressao', 'Impressão clínica geral / compreensão do caso'),
    A('sint_hipoteses', 'Hipóteses diagnósticas ou de funcionamento (quando pertinente)', { rows: 2 }),
    C('sint_escalas', 'Instrumentos e escalas a considerar', escalas, { other: true }),
    A('sint_encaminhamentos', 'Encaminhamentos e articulação com a rede (médico, psiquiatra, nutricionista, educador físico, outros)', { rows: 2 }),
    A('sint_objetivos', 'Objetivos terapêuticos iniciais (acordados com o(a) paciente)'),
    H('Plano terapêutico'),
    T('plano_abordagem', 'Abordagem / recursos'), S('plano_freq', 'Frequência das sessões', FREQ, { other: true }),
    S('plano_modalidade', 'Modalidade', MODALIDADE), T('plano_duracao', 'Duração prevista', { ph: 'Ex.: 6 meses, reavaliar' }),
    T('plano_honorarios', 'Honorários'), D('plano_inicio', 'Data de início'),
    ...extra,
  ];
  const declaracao = () => [
    I('Declaro que as informações prestadas são verdadeiras e autorizo seu registro em prontuário psicológico, de caráter sigiloso, mantido conforme a Resolução CFP nº 001/2009, o Código de Ética Profissional do Psicólogo e a Lei Geral de Proteção de Dados (Lei nº 13.709/2018), para fins exclusivos de assistência psicológica.'),
    T('decl_local', 'Local', { ph: 'Cidade' }), D('decl_data', 'Data', { today: true }),
    R('decl_assinada', 'Declaração assinada', ['Sim, no papel', 'Sim, digitalmente', 'Pendente']),
  ];
  const cabecalho = (extra) => sec('entrevista', 'Dados da entrevista', [
    D('ent_data', 'Data da entrevista', { today: true }), T('ent_prontuario', 'Prontuário nº', { pre: 'id' }),
    ...extra,
  ]);

  /* ===================================================================== */
  const adulto = {
    key: 'adulto', label: 'Adulto', short: 'Adulto', icon: 'user', ages: [18, 59], signer: 'Paciente',
    title: 'Anamnese psicológica — Adulto', subtitle: 'Entrevista inicial em psicoterapia · Abordagem integrativa',
    intro: 'Roteiro semiestruturado de entrevista inicial em perspectiva integrativa (biopsicossocial e espiritual). Não precisa ser aplicado na íntegra nem em uma única sessão: em geral se distribui entre 1 e 3 encontros, priorizando o vínculo e a demanda trazida. Para adolescentes, combinar com o modelo infantil (dados de desenvolvimento) e ouvir também os responsáveis. O prontuário deve ser guardado por no mínimo 5 anos (Res. CFP nº 001/2009).',
    sections: [
      cabecalho([S('ent_modalidade', 'Modalidade', MODALIDADE, { pre: 'modality' }), T('ent_sessoes', 'Sessão(ões)', { ph: 'Ex.: 1ª e 2ª' })]),
      sec('identificacao', '1. Identificação', [
        T('nome', 'Nome civil', { pre: 'name' }), T('nome_social', 'Nome social', { pre: 'social_name' }),
        D('nascimento', 'Data de nascimento', { pre: 'birth_date' }), N('idade', 'Idade', { pre: 'age' }),
        S('genero', 'Gênero', GENERO, { other: true, pre: 'gender' }), S('pronomes', 'Pronomes', PRONOMES, { other: true }),
        S('estado_civil', 'Estado civil', EST_CIVIL, { other: true }), T('naturalidade', 'Naturalidade / nacionalidade'),
        S('idioma', 'Idioma de preferência', IDIOMA, { other: true }), S('escolaridade', 'Escolaridade', ESCOLARIDADE),
        T('profissao', 'Profissão / ocupação'), S('religiao', 'Religião / espiritualidade', RELIGIAO, { other: true }),
        C('reside', 'Com quem reside', RESIDE, { other: true }),
        T('endereco', 'Endereço', { pre: 'address' }), T('cidade', 'Cidade / UF'),
        T('telefone', 'Telefone', { pre: 'phone' }), T('email', 'E-mail', { pre: 'email' }),
        T('emergencia', 'Contato de emergência', { pre: 'emergency_contact' }), T('emergencia_tel', 'Telefone do contato'),
        S('encaminhado', 'Encaminhado(a) por', ENCAMINHADO, { other: true, det: 'Nome / serviço', detOn: '*' }), S('conheceu', 'Como conheceu o serviço', CONHECEU, { other: true }),
      ]),
      sec('demanda', '2. Demanda e queixa principal', [
        A('motivo', 'Motivo da procura (registrar nas palavras do(a) paciente)', { pre: 'chief_complaint' }),
        A('inicio', 'Início, frequência e intensidade; o que agrava e o que alivia', { rows: 2 }),
        C('areas', 'Áreas afetadas', ['Trabalho / estudos', 'Relacionamentos', 'Família', 'Autocuidado', 'Sono', 'Alimentação', 'Lazer', 'Saúde física']),
        A('expectativas', 'O que espera da psicoterapia? Como saberia que melhorou?', { rows: 2 }),
      ]),
      sec('sintomas', '3. Sintomas e queixas atuais', [
        G('sintomas', 'Áreas', rows('Humor deprimido, tristeza, desânimo', 'Ansiedade, preocupação excessiva', 'Crises de pânico', 'Irritabilidade, explosões de raiva',
          'Oscilações de humor / euforia', 'Medos e evitações (fobias)', 'Pensamentos intrusivos / rituais', 'Lembranças traumáticas, hipervigilância',
          'Dificuldades de atenção, memória ou organização', 'Sintomas físicos sem causa definida (dor, tensão, gastrointestinais)',
          'Sensação de irrealidade / despersonalização', 'Esgotamento, exaustão relacionada ao trabalho'), COL_PRESENTE()),
        T('sintomas_outros', 'Outros', { full: true }),
      ]),
      sec('saude', '4. Saúde física', [
        A('saude_doencas', 'Doenças atuais ou crônicas, cirurgias e internações', { rows: 2 }),
        C('saude_investigar', 'Condições a investigar', ['Tireoide', 'Hipertensão', 'Diabetes', 'Dor crônica', 'Enxaqueca', 'Gastrointestinais', 'Autoimunes', 'Hormonais']),
        C('saude_ciclo', 'Ciclo menstrual / gestação / climatério (se aplicável)', ['Regular', 'Irregular', 'TPM intensa', 'Gestante', 'Pós-parto', 'Perimenopausa', 'Menopausa', 'Não se aplica']),
        R('saude_alergias', 'Alergias', NAO_SIM, { det: 'Quais' }),
        A('saude_exames', 'Exames recentes relevantes (hemograma, tireoide, vitaminas D/B12, ferro, hormônios) e data', { rows: 2 }),
      ]),
      sec('medicamentos', '5. Medicamentos e suplementos em uso', medicamentos(), { pre: 'medications' }),
      sec('profissionais', '6. Acompanhamento com outros profissionais de saúde', profissionais(['Clínico geral', 'Psiquiatra', 'Neurologista', 'Endocrinologista', 'Ginecologista',
        'Cardiologista', 'Nutricionista', 'Educador físico', 'Fisioterapeuta', 'Fonoaudiólogo', 'Acupunturista', 'Terapeuta integrativo'])),
      sec('historico', '7. Histórico psicológico e psiquiátrico pessoal', [
        R('psicoterapia_anterior', 'Psicoterapia anterior', NAO_SIM),
        A('psicoterapia_detalhes', 'Abordagem, duração, motivo de início e de término; o que ajudou e o que não ajudou', { rows: 2 }),
        A('diagnosticos_previos', 'Diagnósticos prévios, internações psiquiátricas, uso anterior de psicofármacos', { rows: 2 }),
      ]),
      sec('familiar', '8. Histórico familiar e hereditário', familiar()),
      sec('sono', '9. Sono', [...sonoBase(), R('sono_turnos', 'Trabalho em turnos / noturno', NAO_SIM), ...sonoFim()]),
      sec('alimentacao', '10. Alimentação e hidratação', [
        N('alim_refeicoes', 'Nº de refeições por dia'), T('alim_horarios', 'Horários'),
        T('alim_prepara', 'Quem prepara'), R('alim_acompanhado', 'Come acompanhado(a)?', ['Sim', 'Às vezes', 'Não'], { full: false }),
        N('alim_agua', 'Água (copos por dia)'), N('alim_cafe', 'Café / cafeína (xícaras por dia)'),
        R('alim_padrao', 'Padrão alimentar', ['Regular', 'Irregular', 'Pula refeições', 'Belisca ao longo do dia']),
        R('alim_apetite', 'Apetite recente', ['Sem alteração', 'Aumentado', 'Diminuído']),
        R('alim_peso', 'Variação de peso nos últimos 6 meses', ['Não', 'Ganho', 'Perda'], { det: 'Quanto' }),
        C('alim_emocional', 'Relação emocional com a comida', ['Tranquila', 'Come por ansiedade / emoções', 'Episódios de descontrole', 'Restrição / culpa ao comer']),
        C('alim_consumo', 'Consumo frequente de', ['Ultraprocessados', 'Açúcar / doces', 'Refrigerantes', 'Fast-food', 'Energéticos']),
        C('alim_dieta', 'Dieta ou restrição específica', ['Não', 'Vegetariana / vegana', 'Sem glúten / lactose', 'Low carb', 'Jejum intermitente'], { other: true }),
        C('alim_intestino', 'Funcionamento intestinal', ['Regular', 'Constipação', 'Diarreia', 'Alternado', 'Distensão / desconforto']),
      ]),
      sec('atividade', '11. Atividade física e corpo', [
        C('ativ_praticas', 'Práticas corporais', ['Caminhada', 'Musculação', 'Corrida', 'Yoga', 'Pilates', 'Dança', 'Artes marciais', 'Nenhuma'], { other: true }),
        T('ativ_modalidade', 'Modalidade(s)'), S('ativ_freq', 'Frequência semanal', ['1 vez', '2 vezes', '3 vezes', '4 vezes', '5 vezes ou mais']),
        T('ativ_duracao', 'Duração', { ph: 'Ex.: 50 min' }), S('ativ_intensidade', 'Intensidade', ['Leve', 'Moderada', 'Intensa']),
        N('ativ_sentado', 'Horas sentado(a) por dia'), T('ativ_desde', 'Há quanto tempo pratica'),
        A('ativ_corpo', 'Relação com o próprio corpo e motivação para se movimentar', { rows: 2 }),
      ]),
      sec('habitos', '12. Hábitos e uso de substâncias', [
        G('substancias', 'Substância / hábito', rows('Álcool', 'Tabaco / cigarro eletrônico', 'Cannabis', 'Outras drogas', 'Medicamentos sem prescrição (ansiolíticos, estimulantes)',
          'Telas / redes sociais (horas/dia)', 'Jogos / apostas'), COL_SUBST),
      ]),
      sec('autocuidado', '13. Autocuidado, regulação emocional e práticas integrativas', [
        A('auto_estresse', 'Como costuma lidar com estresse, frustração e emoções difíceis?', { rows: 2 }),
        C('auto_praticas', 'Práticas', ['Meditação / mindfulness', 'Respiração', 'Oração', 'Contato com a natureza', 'Arte / música', 'Escrita', 'Terapias integrativas'], { other: true }),
        A('auto_lazer', 'Lazer, hobbies e momentos de prazer', { rows: 2 }),
      ]),
      sec('vida', '14. História de vida', [
        A('vida_infancia', 'Infância: ambiente familiar, relação com cuidadores, eventos marcantes'),
        A('vida_adolescencia', 'Adolescência e juventude: escola, amizades, primeiras relações, conflitos'),
        A('vida_perdas', 'Perdas, lutos, traumas ou mudanças significativas ao longo da vida'),
      ]),
      sec('relacoes', '15. Família, relações e rede de apoio', [
        A('rel_familia', 'Composição familiar atual e qualidade dos vínculos (genograma)'),
        A('rel_afetivo', 'Relacionamento afetivo / conjugal e filhos', { rows: 2 }),
        R('rel_rede', 'Rede de apoio', REDE),
        A('rel_social', 'Vida social e amizades', { rows: 2 }),
      ]),
      sec('trabalho', '16. Trabalho, estudos e situação de vida', [
        T('trab_cargo', 'Cargo / função'), T('trab_jornada', 'Jornada semanal', { ph: 'Ex.: 44h' }),
        T('trab_tempo', 'Tempo na função'), S('trab_regime', 'Regime', ['Presencial', 'Remoto', 'Híbrido', 'Autônomo(a)', 'Não trabalha']),
        R('trab_satisfacao', 'Satisfação com o trabalho', ['Alta', 'Média', 'Baixa']),
        C('trab_estresse', 'Fatores de estresse', ['Sobrecarga', 'Conflitos', 'Assédio', 'Insegurança no emprego', 'Desemprego', 'Preocupação financeira']),
        A('trab_obs', 'Observações', { rows: 2 }),
      ]),
      sec('sexualidade', '17. Sexualidade (quando pertinente à demanda)', [
        A('sexualidade', 'Aspectos da vida afetivo-sexual relevantes para o processo, conforme abertura do(a) paciente'),
      ]),
      sec('espiritualidade', '18. Espiritualidade, valores e sentido', [A('espiritualidade', 'Crenças, práticas espirituais e o que dá sentido e propósito à vida')]),
      sec('recursos', '19. Recursos e potencialidades', [A('recursos', 'Forças pessoais, conquistas e estratégias que já funcionaram')]),
      sec('eem', '20. Exame do estado mental', eem()),
      sec('risco', '21. Rastreamento de risco', [I(RISCO_NOTA, 'alert'), ...riscoSuicidio()]),
      sec('sintese', '22. Síntese clínica e plano terapêutico', sintese(['PHQ-9', 'GAD-7', 'Índice de Qualidade do Sono de Pittsburgh', 'DASS-21', 'IECP'])),
      sec('declaracao', '23. Declaração e assinaturas', declaracao()),
    ],
  };

  /* ===================================================================== */
  const responsavel = (n, pre = {}) => [
    H(`Responsável ${n}`),
    T(`resp${n}_nome`, 'Nome', pre.nome ? { pre: pre.nome } : {}), S(`resp${n}_parentesco`, 'Parentesco', PARENTESCO, { other: true }),
    N(`resp${n}_idade`, 'Idade'), S(`resp${n}_escolaridade`, 'Escolaridade', ESCOLARIDADE),
    T(`resp${n}_profissao`, 'Profissão / jornada'), T(`resp${n}_telefone`, 'Telefone', pre.tel ? { pre: pre.tel } : {}),
    T(`resp${n}_email`, 'E-mail'),
  ];
  const infantil = {
    key: 'infantil', label: 'Infantil', short: 'Infantil', icon: 'smile', ages: [0, 11], signer: 'Responsável legal',
    title: 'Anamnese psicológica — Infantil', subtitle: 'Entrevista inicial com responsáveis · Abordagem integrativa',
    intro: 'Roteiro semiestruturado de entrevista inicial em perspectiva integrativa (biopsicossocial e espiritual). Não precisa ser aplicado na íntegra nem em uma única sessão: em geral se distribui entre 1 e 3 encontros, priorizando o vínculo e a demanda trazida. Realizar preferencialmente com os responsáveis sem a criança presente, seguida de sessão(ões) lúdica(s) com a criança. O atendimento de criança requer autorização de ao menos um dos responsáveis legais (art. 8º do Código de Ética Profissional do Psicólogo); em caso de pais separados, registrar a situação de guarda. O prontuário deve ser guardado por no mínimo 5 anos (Res. CFP nº 001/2009).',
    sections: [
      cabecalho([C('ent_informantes', 'Informante(s)', ['Mãe', 'Pai', 'Avó / avô', 'Outro responsável', 'Escola'], { full: false, other: true }), S('ent_modalidade', 'Modalidade', MODALIDADE, { pre: 'modality' })]),
      sec('identificacao', '1. Identificação da criança', [
        T('nome', 'Nome', { pre: 'name' }), T('nome_social', 'Nome social / apelido', { pre: 'social_name' }),
        D('nascimento', 'Data de nascimento', { pre: 'birth_date' }), N('idade', 'Idade', { pre: 'age' }),
        S('genero', 'Sexo / gênero', GENERO_INF, { pre: 'gender' }), T('naturalidade', 'Naturalidade'),
        T('escola', 'Escola'), T('escola_ano', 'Ano / série e período', { ph: 'Ex.: 2º ano, manhã' }),
        S('escola_tipo', 'Tipo de escola', ['Pública', 'Particular', 'Não frequenta']),
        C('reside', 'Com quem reside', RESIDE_INF, { other: true }),
        T('irmaos', 'Irmãos (nomes e idades)', { full: true }),
        S('encaminhado', 'Encaminhado(a) por', ['Procura espontânea', 'Escola', 'Pediatra', 'Neuropediatra', 'Psiquiatra infantil', 'Fonoaudiólogo(a)', 'Conselho Tutelar / rede'], { other: true, det: 'Nome / serviço', detOn: '*' }),
        T('emergencia', 'Contato de emergência', { pre: 'emergency_contact' }),
      ]),
      sec('responsaveis', '2. Responsáveis', [
        ...responsavel(1, { nome: 'guardian_name', tel: 'guardian_phone' }), ...responsavel(2),
        H('Situação familiar'),
        R('pais_situacao', 'Situação conjugal dos pais', ['Casados / união estável', 'Separados', 'Outra'], { det: 'Qual', detOn: ['Outra'] }),
        R('guarda', 'Guarda', ['Compartilhada', 'Unilateral', 'Outra', 'Não se aplica']),
        T('guarda_obs', 'Observações sobre a guarda', { full: true }),
      ]),
      sec('demanda', '3. Demanda e queixa principal', [
        A('motivo', 'Motivo da procura (nas palavras dos responsáveis)', { pre: 'chief_complaint' }),
        A('inicio', 'Desde quando? Em que situações aparece? O que piora e o que melhora?', { rows: 2 }),
        A('escola_relato', 'O que a escola relata? Há relatórios ou encaminhamento por escrito?', { rows: 2 }),
        A('crianca_sabe', 'A criança sabe por que vem à psicóloga? Como foi explicado a ela?', { rows: 2 }),
        A('expectativas', 'Expectativas dos responsáveis em relação ao atendimento', { rows: 2 }),
      ]),
      sec('gestacao', '4. Gestação', [
        R('gest_planejada', 'Gravidez', ['Planejada', 'Não planejada'], { full: false }),
        R('gest_desejada', 'Desejada', ['Sim', 'Ambivalente', 'Não'], { full: false }),
        N('gest_idade_mae', 'Idade da mãe na gestação'), N('gest_idade_pai', 'Idade do pai'),
        T('gest_anteriores', 'Gestações anteriores / abortos'), R('gest_tratamento', 'Tratamento para engravidar', NAO_SIM, { full: false, det: 'Qual' }),
        R('gest_prenatal', 'Pré-natal', ['Completo', 'Incompleto', 'Não realizado']),
        C('gest_intercorrencias', 'Intercorrências', ['Nenhuma', 'Sangramentos', 'Infecções', 'Hipertensão / pré-eclâmpsia', 'Diabetes gestacional', 'Ameaça de aborto', 'Quedas / traumas']),
        C('gest_uso', 'Uso na gestação', ['Nenhum', 'Medicamentos', 'Álcool', 'Tabaco', 'Outras substâncias'], { det: 'Quais', detOn: ['Medicamentos', 'Álcool', 'Tabaco', 'Outras substâncias'] }),
        A('gest_emocional', 'Estado emocional da mãe na gestação e acontecimentos importantes no período', { rows: 2 }),
      ]),
      sec('parto', '5. Parto e período neonatal', [
        S('parto_tipo', 'Tipo de parto', ['Normal', 'Cesárea', 'Fórceps', 'Normal com intercorrências']), N('parto_semanas', 'Idade gestacional (semanas)'),
        T('parto_peso', 'Peso ao nascer', { ph: 'Ex.: 3,2 kg' }), T('parto_comprimento', 'Comprimento', { ph: 'Ex.: 49 cm' }),
        T('parto_apgar', 'Apgar (se souber)'), R('parto_chorou', 'Chorou logo ao nascer?', ['Sim', 'Não', 'Não sabe'], { full: false }),
        C('parto_intercorrencias', 'Intercorrências', ['Nenhuma', 'Prematuridade', 'Sofrimento fetal', 'Uso de fórceps', 'Icterícia', 'UTI neonatal', 'Convulsões']),
        T('parto_internacao', 'Tempo de internação'),
        R('parto_puerperio', 'Puerpério da mãe', ['Tranquilo', 'Tristeza / baby blues', 'Depressão pós-parto', 'Outro'], { det: 'Qual', detOn: ['Outro'] }),
      ]),
      sec('primeira_infancia', '6. Primeira infância', [
        T('pi_aleitamento', 'Aleitamento materno até', { ph: 'Ex.: 8 meses' }), T('pi_introducao', 'Introdução alimentar', { ph: 'Ex.: 6 meses, boa aceitação' }),
        T('pi_chupeta', 'Uso de chupeta / mamadeira até'), T('pi_cuidador', 'Quem cuidava nos primeiros anos'),
        T('pi_creche', 'Entrada em creche / escola (idade)'), S('pi_adaptacao', 'Adaptação escolar', ['Tranquila', 'Com alguma dificuldade', 'Difícil']),
        C('pi_temperamento', 'Temperamento como bebê', ['Calmo', 'Agitado', 'Chorava muito', 'Difícil de consolar']),
      ]),
      sec('marcos', '7. Marcos do desenvolvimento', [
        G('marcos', 'Marco', rows('Sustentou a cabeça', 'Sorriso social', 'Sentou sem apoio', 'Engatinhou', 'Andou sozinho(a)', 'Apontou para mostrar interesse',
          'Primeiras palavras', 'Frases de 2–3 palavras', 'Controle esfincteriano diurno', 'Controle esfincteriano noturno', 'Brincadeira de faz de conta',
          'Vestir-se / alimentar-se sozinho(a)'), [{ k: 'idade', l: 'Idade aproximada', t: 'text' }, { k: 'av', l: 'Avaliação', t: 'choice', opts: ['No tempo esperado', 'Atraso', 'Não sabe'] }, { k: 'txt', l: 'Observações', t: 'text' }]),
        R('regressao', 'Houve perda de habilidades já adquiridas (regressão)', NAO_SIM, { det: 'Quais / quando', alert: ['Sim'] }),
      ]),
      sec('comportamento', '8. Desenvolvimento e comportamento atuais', [
        G('comportamento', 'Área', rows('Linguagem (compreensão, fala, trocas de sons)', 'Coordenação motora grossa / fina', 'Contato visual e interação social',
          'Interesses restritos / comportamentos repetitivos', 'Sensibilidade sensorial (sons, texturas, luz, cheiros)', 'Atenção e concentração',
          'Agitação / impulsividade', 'Birras, agressividade, opositividade', 'Medos, ansiedade de separação', 'Tristeza, isolamento, choro frequente',
          'Enurese / encoprese', 'Tiques, roer unhas, outros hábitos'), COL_PRESENTE('Descrição')),
        T('comportamento_outros', 'Outros', { full: true }),
      ]),
      sec('saude', '9. Saúde física', [
        A('saude_doencas', 'Doenças, internações, cirurgias, quedas ou traumatismos', { rows: 2 }),
        C('saude_investigar', 'Investigar', ['Convulsões', 'Otites de repetição', 'Asma / alergias respiratórias', 'Refluxo', 'Problemas de visão', 'Problemas de audição', 'Respiração bucal']),
        R('saude_vacinas', 'Vacinação em dia', ['Sim', 'Não', 'Não sabe']),
        R('saude_alergias', 'Alergias', NAO_SIM, { det: 'Quais' }),
        A('saude_exames', 'Exames realizados (audiometria, avaliação oftalmológica, EEG, exames laboratoriais, genéticos)', { rows: 2 }),
      ]),
      sec('medicamentos', '10. Medicamentos e suplementos em uso', medicamentos(), { pre: 'medications' }),
      sec('profissionais', '11. Acompanhamento com outros profissionais e escola', [
        ...profissionais(['Pediatra', 'Neuropediatra', 'Psiquiatra infantil', 'Fonoaudiólogo', 'Terapeuta ocupacional', 'Psicopedagogo', 'Fisioterapeuta',
          'Nutricionista', 'Odontopediatra', 'Otorrino', 'Oftalmologista']),
        R('escola_autoriza', 'Autoriza contato com a escola (coordenação / professora)', SIM_NAO, { det: 'Nome e contato', detOn: ['Sim'] }),
      ]),
      sec('familiar', '12. Histórico familiar e hereditário', familiar(['Atraso de fala / gagueira'])),
      sec('sono', '13. Sono', [
        ...sonoBase(),
        R('sono_onde', 'Onde dorme', ['Quarto próprio', 'Quarto compartilhado com irmão(s)', 'Quarto dos pais', 'Cama dos pais']),
        R('sono_ritual', 'Ritual para dormir', NAO_SIM, { det: 'Qual' }),
        C('sono_outras', 'Outras ocorrências', ['Terror noturno', 'Sonambulismo', 'Fala dormindo', 'Medo do escuro', 'Enurese noturna']),
        ...sonoFim(),
      ]),
      sec('alimentacao', '14. Alimentação', [
        N('alim_refeicoes', 'Nº de refeições por dia'), R('alim_familia', 'Come com a família?', ['Sim', 'Às vezes', 'Não'], { full: false }),
        T('alim_agua', 'Água / líquidos (por dia)'), T('alim_lanche', 'Lanche escolar'),
        C('alim_comportamento', 'Comportamento alimentar', ['Come bem e variado', 'Seletividade', 'Recusa alimentar', 'Come em excesso', 'Come muito devagar', 'Come muito rápido']),
        R('alim_telas', 'Come em frente a telas', ['Nunca', 'Às vezes', 'Sempre']),
        C('alim_consumo', 'Consumo frequente de', ['Ultraprocessados', 'Doces / açúcar', 'Refrigerantes / sucos industrializados', 'Fast-food']),
        C('alim_intestino', 'Funcionamento intestinal', ['Regular', 'Constipação', 'Diarreia', 'Dor abdominal frequente']),
        A('alim_restricoes', 'Restrições, intolerâncias e preferências / aversões (texturas, cores, cheiros)', { rows: 2 }),
      ]),
      sec('brincar', '15. Brincar, atividade física e telas', [
        T('brin_atividades', 'Atividades físicas / esportes'), S('brin_freq', 'Frequência semanal', ['Nenhuma', '1 vez', '2 vezes', '3 vezes', '4 vezes ou mais']),
        T('brin_ar_livre', 'Brincadeiras ao ar livre (horas por semana)'), T('brin_preferidas', 'Brincadeiras preferidas'),
        C('brin_com', 'Brinca', ['Sozinho(a)', 'Com outras crianças', 'Com adultos', 'Prefere crianças mais novas', 'Prefere crianças mais velhas']),
        S('tela_uteis', 'Tempo de tela em dias úteis', ['Até 1h', '1 a 2h', '2 a 4h', 'Mais de 4h']), S('tela_fds', 'Tempo de tela no fim de semana', ['Até 1h', '1 a 2h', '2 a 4h', 'Mais de 4h']),
        C('tela_dispositivos', 'Dispositivos', ['TV', 'Tablet', 'Celular', 'Videogame', 'Computador']), T('tela_conteudos', 'Conteúdos / jogos'),
        R('tela_supervisao', 'Supervisão do uso de telas', ['Sempre', 'Às vezes', 'Raramente']),
      ]),
      sec('escola', '16. Vida escolar', [
        R('esc_desempenho', 'Desempenho', ['Bom', 'Regular', 'Com dificuldades']),
        R('esc_repetencia', 'Repetência', NAO_SIM, { det: 'Ano' }),
        C('esc_dificuldades', 'Dificuldades em', ['Leitura', 'Escrita', 'Matemática', 'Atenção em sala', 'Comportamento', 'Relação com colegas']),
        R('esc_bullying', 'Bullying (sofre ou pratica)', ['Não', 'Sim', 'Suspeita'], { alert: ['Sim', 'Suspeita'] }),
        A('esc_relacoes', 'Relação com professores e colegas; mudanças de escola; apoio escolar (reforço, mediação, PEI)', { rows: 2 }),
      ]),
      sec('emocional', '17. Socialização e vida emocional', [
        A('emo_amizades', 'Amizades, como se relaciona com outras crianças e adultos', { rows: 2 }),
        A('emo_emocoes', 'Como expressa e lida com emoções (frustração, raiva, tristeza, medo)?', { rows: 2 }),
        A('emo_autoestima', 'Autoestima e como a criança se vê', { rows: 2 }),
      ]),
      sec('dinamica', '18. Dinâmica familiar e rotina', [
        A('din_rotina', 'Rotina de um dia típico (manhã, escola, tarde, noite)'),
        A('din_regras', 'Regras, limites e formas de disciplina utilizadas; concordância entre os cuidadores', { rows: 2 }),
        A('din_relacoes', 'Relação com cada responsável, irmãos, avós e outros cuidadores', { rows: 2 }),
        A('din_tempo', 'Tempo de qualidade em família e atividades que fazem juntos', { rows: 2 }),
      ]),
      sec('eventos', '19. Eventos significativos', [
        C('eventos', 'Ocorrências', ['Separação dos pais', 'Nascimento de irmão', 'Mudança de casa / cidade / escola', 'Luto', 'Doença na família', 'Desemprego',
          'Conflitos familiares intensos', 'Hospitalização']),
        A('eventos_reacao', 'Como a criança reagiu e foi acolhida nessas situações', { rows: 2 }),
      ]),
      sec('puberdade', '20. Desenvolvimento corporal e puberdade (quando aplicável)', [
        A('puberdade', 'Mudanças corporais, curiosidades próprias da idade e como a família conversa sobre o tema', { rows: 2 }),
      ]),
      sec('recursos', '21. Recursos e potencialidades', [A('recursos', 'Interesses, talentos e qualidades da criança; o que os responsáveis mais admiram nela')]),
      sec('ludica', '22. Observação da criança (sessão lúdica)', [
        G('ludica', 'Aspecto', rows('Aparência e cuidados', 'Separação dos responsáveis', 'Contato e vínculo com a psicóloga', 'Linguagem e comunicação',
          'Brincar (simbólico, organização, temas)', 'Atenção e nível de atividade', 'Motricidade (grossa e fina)', 'Afeto e humor',
          'Tolerância à frustração e a regras', 'Desenho / produção gráfica'), [{ k: 'txt', l: 'Observação', t: 'text' }]),
      ]),
      sec('risco', '23. Indicadores de risco e proteção', [
        I('Investigar sinais de sofrimento intenso, autolesão, ideação de morte (crianças também podem apresentá-los) e indicadores de violência ou negligência. Diante de suspeita ou confirmação de violência contra criança, é obrigatória a comunicação ao Conselho Tutelar (art. 13 do ECA), com registro da conduta em prontuário.', 'alert'),
        R('risco_indicadores', 'Indicadores identificados', NAO_SIM, { det: 'Quais', alert: ['Sim'] }),
        A('risco_conduta', 'Fatores de proteção e conduta adotada', { rows: 2 }),
      ]),
      sec('sintese', '24. Síntese clínica e plano terapêutico', sintese(['SDQ', 'CBCL', 'SNAP-IV', 'M-CHAT-R (até 30 meses)', 'Hora do Jogo Diagnóstica'],
        [R('plano_devolutivas', 'Devolutivas e orientação aos responsáveis', ['Mensal', 'Bimestral', 'Conforme necessidade'])])),
      sec('declaracao', '25. Declaração e assinaturas', declaracao()),
    ],
  };

  /* ===================================================================== */
  const AVD_COL = [{ k: 'av', l: 'Nível', t: 'choice', opts: ['Independente', 'Ajuda parcial', 'Dependente'] }];
  const idosa = {
    key: 'idosa', label: 'Pessoa idosa', short: 'Pessoa idosa', icon: 'heart', ages: [60, 130], signer: 'Paciente / responsável legal',
    title: 'Anamnese psicológica — Pessoa idosa', subtitle: 'Entrevista inicial em psicoterapia · Abordagem integrativa e multidimensional',
    intro: 'Roteiro semiestruturado de entrevista inicial em perspectiva integrativa (biopsicossocial e espiritual). Não precisa ser aplicado na íntegra nem em uma única sessão: em geral se distribui entre 1 e 3 encontros, priorizando o vínculo e a demanda trazida. Dirigir-se sempre à pessoa idosa, respeitando seu ritmo, audição e visão; ouvir familiar ou cuidador como informante complementar, com o consentimento dela, registrando a confiabilidade das informações. O prontuário deve ser guardado por no mínimo 5 anos (Res. CFP nº 001/2009).',
    sections: [
      cabecalho([S('ent_modalidade', 'Modalidade', MODALIDADE, { pre: 'modality' }), T('ent_sessoes', 'Sessão(ões)', { ph: 'Ex.: 1ª e 2ª' })]),
      sec('identificacao', '1. Identificação', [
        T('nome', 'Nome civil', { pre: 'name' }), T('nome_social', 'Nome social', { pre: 'social_name' }),
        D('nascimento', 'Data de nascimento', { pre: 'birth_date' }), N('idade', 'Idade', { pre: 'age' }),
        S('genero', 'Gênero', GENERO, { other: true, pre: 'gender' }), S('pronomes', 'Pronomes', PRONOMES, { other: true }),
        S('estado_civil', 'Estado civil', EST_CIVIL, { other: true }), T('naturalidade', 'Naturalidade'),
        S('escolaridade', 'Escolaridade', ESCOLARIDADE), N('escolaridade_anos', 'Anos de estudo'),
        T('profissao', 'Profissão exercida'), T('aposentado', 'Aposentado(a) desde', { ph: 'Ano ou "não aposentado(a)"' }),
        S('religiao', 'Religião / espiritualidade', RELIGIAO, { other: true }), C('reside', 'Com quem reside', RESIDE, { other: true }),
        T('endereco', 'Endereço', { pre: 'address' }), T('telefone', 'Telefone', { pre: 'phone' }),
        T('cuidador', 'Responsável / cuidador principal', { pre: 'guardian_name' }), T('cuidador_tel', 'Telefone do responsável', { pre: 'guardian_phone' }),
        S('encaminhado', 'Encaminhado(a) por', ['Procura espontânea', 'Família', 'Geriatra', 'Médico(a)', 'Psiquiatra', 'Neurologista', 'Rede socioassistencial'], { other: true, det: 'Nome / serviço', detOn: '*' }),
        S('curatela', 'Curatela / procuração', ['Não', 'Curatela', 'Procuração', 'Em andamento'], { det: 'Quem', detOn: ['Curatela', 'Procuração', 'Em andamento'] }),
      ]),
      sec('informantes', '2. Informante(s)', [
        T('inf_nome', 'Nome do acompanhante'), S('inf_vinculo', 'Vínculo', ['Cônjuge', 'Filho(a)', 'Neto(a)', 'Irmão(ã)', 'Cuidador(a) profissional', 'Amigo(a)'], { other: true }),
        T('inf_convivencia', 'Tempo de convivência'), S('inf_confiabilidade', 'Confiabilidade das informações', ['Boa', 'Regular', 'Baixa']),
      ]),
      sec('demanda', '3. Demanda e queixa principal', [
        A('motivo', 'Motivo da procura (nas palavras da pessoa idosa)', { pre: 'chief_complaint' }),
        A('visao_familiar', 'Visão do familiar / cuidador sobre a demanda', { rows: 2 }),
        R('evolucao_tipo', 'Início e evolução', ['Súbita', 'Gradual'], { full: false }),
        A('inicio', 'Início, evolução e impacto na rotina', { rows: 2 }),
        A('expectativas', 'O que espera da psicoterapia?', { rows: 2 }),
      ]),
      sec('sintomas', '4. Sintomas e queixas atuais', [
        G('sintomas', 'Áreas', rows('Tristeza, desânimo, perda de interesse', 'Ansiedade, preocupação excessiva', 'Irritabilidade / mudanças de comportamento',
          'Apatia, retraimento', 'Solidão, isolamento social', 'Luto não elaborado', 'Medo de cair / de sair de casa', 'Desconfiança, ideias de prejuízo',
          'Alucinações / confusão mental (súbita?)', 'Queixas de memória e esquecimentos', 'Dor crônica e sofrimento associado'), COL_PRESENTE()),
        T('sintomas_outros', 'Outros', { full: true }),
      ]),
      sec('saude', '5. Saúde física', [
        C('saude_condicoes', 'Condições de saúde', ['Hipertensão', 'Diabetes', 'Cardiopatia', 'AVC', 'Parkinson', 'Demência diagnosticada', 'Osteoporose', 'Artrose', 'DPOC',
          'Câncer', 'Tireoide', 'Incontinência']),
        A('saude_doencas', 'Outras doenças, cirurgias e internações (últimos 12 meses)', { rows: 2 }),
        R('saude_quedas', 'Quedas nos últimos 12 meses', NAO_SIM, { det: 'Quantas / consequências', alert: ['Sim'] }),
        R('saude_visao', 'Visão', ['Boa', 'Usa óculos', 'Dificuldade importante']),
        R('saude_audicao', 'Audição', ['Boa', 'Usa aparelho auditivo', 'Dificuldade importante']),
        C('saude_bucal', 'Saúde bucal', ['Dentes próprios', 'Prótese', 'Dificuldade de mastigação']),
        R('saude_dor', 'Dor crônica', NAO_SIM, { det: 'Local e intensidade (0–10)' }),
      ]),
      sec('medicamentos', '6. Medicamentos e suplementos em uso', [
        ...medicamentos(),
        R('meds_poli', 'Polifarmácia (5 ou mais medicamentos)', NAO_SIM, { full: false }),
        R('meds_quem', 'Quem administra os medicamentos', ['A própria pessoa', 'Familiar', 'Cuidador']),
        R('meds_benzo', 'Uso de ansiolíticos / benzodiazepínicos ou indutores do sono', NAO_SIM, { det: 'Há quanto tempo' }),
      ], { pre: 'medications' }),
      sec('profissionais', '7. Acompanhamento com outros profissionais de saúde', profissionais(['Geriatra', 'Clínico geral', 'Cardiologista', 'Neurologista', 'Psiquiatra',
        'Fisioterapeuta', 'Terapeuta ocupacional', 'Fonoaudiólogo', 'Nutricionista', 'Educador físico', 'Enfermagem / cuidador'])),
      sec('funcional', '8. Capacidade funcional', [
        H('Atividades básicas de vida diária (AVD)'),
        G('avd', 'Atividade', rows('Tomar banho', 'Vestir-se', 'Higiene pessoal / uso do banheiro', 'Transferência (cama/cadeira)', 'Continência urinária e fecal', 'Alimentar-se'), AVD_COL),
        H('Atividades instrumentais de vida diária (AIVD)'),
        G('aivd', 'Atividade', rows('Usar telefone / celular', 'Usar transporte / sair sozinho(a)', 'Fazer compras', 'Preparar refeições', 'Tarefas domésticas',
          'Controlar os próprios medicamentos', 'Administrar o próprio dinheiro'), AVD_COL),
      ]),
      sec('cognicao', '9. Cognição', [
        C('cog_queixas', 'Queixas percebidas', ['Esquece fatos recentes', 'Repete perguntas', 'Dificuldade para achar palavras', 'Desorientação no tempo',
          'Perde-se em lugares conhecidos', 'Dificuldade com dinheiro / contas']),
        A('cog_inicio', 'Quando começaram as mudanças e quem as percebeu primeiro? Evolução', { rows: 2 }),
        R('cog_avaliacao', 'Avaliação cognitiva / neuropsicológica prévia', NAO_SIM, { det: 'Quando / resultado' }),
      ]),
      sec('historico', '10. Histórico psicológico e psiquiátrico pessoal', [
        A('historico', 'Episódios anteriores de depressão, ansiedade ou outros quadros; psicoterapias e tratamentos anteriores'),
      ]),
      sec('familiar', '11. Histórico familiar e hereditário', familiar()),
      sec('sono', '12. Sono', [...sonoBase(), R('sono_nocturia', 'Acorda para urinar (noctúria)', ['Não', '1 vez', '2 ou mais vezes']), ...sonoFim()]),
      sec('alimentacao', '13. Alimentação e hidratação', [
        N('alim_refeicoes', 'Nº de refeições por dia'), T('alim_prepara', 'Quem prepara as refeições'),
        R('alim_acompanhado', 'Come sozinho(a) ou acompanhado(a)', ['Sozinho(a)', 'Acompanhado(a)', 'Varia'], { full: false }), N('alim_agua', 'Água (copos por dia)'),
        R('alim_apetite', 'Apetite', ['Preservado', 'Diminuído', 'Aumentado']),
        R('alim_perda', 'Perda de peso não intencional (6 meses)', ['Não', 'Sim', 'Não sabe'], { det: 'Quanto', detOn: ['Sim'], alert: ['Sim'] }),
        C('alim_dificuldades', 'Dificuldades', ['Mastigação', 'Engolir / engasgos', 'Sede reduzida', 'Dieta restritiva por doença']),
        C('alim_intestino', 'Funcionamento intestinal', ['Regular', 'Constipação', 'Diarreia', 'Alternado']),
      ]),
      sec('atividade', '14. Atividade física e mobilidade', [
        T('ativ_modalidade', 'Atividade(s) praticada(s)'), S('ativ_freq', 'Frequência semanal', ['Nenhuma', '1 vez', '2 vezes', '3 vezes', '4 vezes ou mais']),
        T('ativ_duracao', 'Duração'), T('ativ_onde', 'Onde / com quem'),
        R('ativ_mobilidade', 'Mobilidade', ['Anda sem auxílio', 'Bengala', 'Andador', 'Cadeira de rodas', 'Acamado(a)']),
        R('ativ_equilibrio', 'Equilíbrio / medo de cair', ['Sem queixas', 'Instabilidade', 'Medo que limita atividades']),
      ]),
      sec('habitos', '15. Hábitos e uso de substâncias', [
        G('substancias', 'Substância / hábito', rows('Álcool', 'Tabaco', 'Medicamentos sem prescrição', 'Telas / TV (horas/dia)', 'Jogos / apostas'), COL_SUBST),
      ]),
      sec('vida', '16. História de vida', [
        A('vida_infancia', 'Infância, família de origem, juventude'),
        A('vida_trabalho', 'Trajetória profissional e vivência da aposentadoria', { rows: 2 }),
        A('vida_perdas', 'Perdas e lutos (cônjuge, familiares, amigos, saúde, papéis sociais)'),
        A('vida_conquistas', 'Conquistas e acontecimentos de que se orgulha', { rows: 2 }),
      ]),
      sec('relacoes', '17. Família, moradia e rede de apoio', [
        A('rel_familia', 'Composição familiar e qualidade dos vínculos (genograma)'),
        R('rel_moradia', 'Arranjo de moradia', ['Sozinho(a)', 'Com cônjuge', 'Com filhos', 'Instituição de longa permanência'], { other: true }),
        R('rel_rede', 'Rede de apoio', REDE),
        R('rel_sobrecarga', 'Sobrecarga percebida no cuidador', ['Não', 'Sim', 'Não se aplica']),
        C('rel_participacao', 'Participação social', ['Grupos de convivência', 'Comunidade religiosa', 'Voluntariado', 'Cursos', 'Nenhuma']),
        R('rel_ambiente', 'Ambiente doméstico', ['Adequado', 'Escadas / tapetes / pouca iluminação', 'Sem adaptações necessárias']),
      ]),
      sec('autonomia', '18. Autonomia, finanças e direitos', [
        C('aut_renda', 'Fonte de renda', ['Aposentadoria', 'Pensão', 'BPC', 'Trabalho', 'Apoio familiar']),
        R('aut_financas', 'Quem administra as finanças', ['A própria pessoa', 'Familiar', 'Compartilhado']),
        A('aut_desejos', 'Desejos e preferências da pessoa sobre seus cuidados e decisões futuras', { rows: 2 }),
      ]),
      sec('autocuidado', '19. Autocuidado, lazer e práticas integrativas', [
        C('auto_praticas', 'Práticas', ['Meditação', 'Oração', 'Jardinagem', 'Música', 'Artesanato', 'Leitura', 'Contato com natureza', 'Terapias integrativas'], { other: true }),
        A('auto_lazer', 'Atividades que dão prazer hoje e que deixou de fazer', { rows: 2 }),
      ]),
      sec('espiritualidade', '20. Espiritualidade, valores e sentido', [A('espiritualidade', 'Crenças, práticas espirituais, sentido de vida, projetos e legado')]),
      sec('recursos', '21. Recursos e potencialidades', [A('recursos', 'Forças pessoais, sabedoria acumulada, vínculos e estratégias que já ajudaram')]),
      sec('eem', '22. Exame do estado mental', eem()),
      sec('risco', '23. Rastreamento de risco e vulnerabilidade', [
        I(RISCO_NOTA, 'alert'), ...riscoSuicidio(),
        I('Investigar indicadores de negligência, abandono, abuso financeiro ou outras formas de violência. Diante de suspeita ou confirmação, a comunicação às autoridades competentes é obrigatória (art. 19 do Estatuto da Pessoa Idosa — Lei nº 10.741/2003), com registro em prontuário.', 'alert'),
        R('risco_vulnerabilidade', 'Indicadores de vulnerabilidade', ['Não identificados', 'Identificados'], { det: 'Conduta', detOn: ['Identificados'], alert: ['Identificados'] }),
      ]),
      sec('sintese', '24. Síntese clínica e plano terapêutico', sintese(['GDS-15', 'MEEM', 'MoCA', 'Escala de Katz', 'Escala de Lawton', 'Inventário de Ansiedade Geriátrica'])),
      sec('declaracao', '25. Declaração e assinaturas', declaracao()),
    ],
  };

  App.ANAMNESE = { adulto, infantil, idosa };
  App.ANAMNESE_ORDER = ['adulto', 'infantil', 'idosa'];
})();

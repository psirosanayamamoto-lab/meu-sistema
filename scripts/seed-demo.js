'use strict';
/* Popula o banco com dados FICTÍCIOS para demonstração.
   Uso: npm run demo   (apenas em banco vazio; use DATA_DIR=./data-demo para separar) */
const { get, run, tx } = require('../server/db');
const S = require('../server/security');
const P = require('../server/permissions');

if (get('SELECT id FROM users LIMIT 1') && !process.argv.includes('--force')) {
  console.error('O banco já possui usuários. Use DATA_DIR=./data-demo npm run demo para um banco separado.');
  process.exit(1);
}
const z = (n) => String(n).padStart(2, '0');
const iso = (d) => `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`;
const at = (d, h, m = 0) => `${iso(d)}T${z(h)}:${z(m)}`;
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };

tx(() => {
  const admin = run(`INSERT INTO users (name,email,password_hash,role,title,register_number,color) VALUES (?,?,?,?,?,?,?)`,
    'Rosana Yamamoto', 'admin@demo.local', S.hashPassword('Demo1234'), 'admin', 'Psicóloga responsável', 'CRP 00/000000', '#5e7152').lastInsertRowid;
  const sec = run(`INSERT INTO users (name,email,password_hash,role,title,color,permissions) VALUES (?,?,?,?,?,?,?)`,
    'Camila Duarte', 'recepcao@demo.local', S.hashPassword('Demo1234'), 'colaborador', 'Secretária', '#a28f6f', JSON.stringify(P.PRESETS.secretaria.permissions)).lastInsertRowid;
  const psi = run(`INSERT INTO users (name,email,password_hash,role,title,register_number,color,permissions) VALUES (?,?,?,?,?,?,?,?)`,
    'Marina Alves', 'parceira@demo.local', S.hashPassword('Demo1234'), 'colaborador', 'Psicóloga parceira', 'CRP 00/111111', '#6d8ea0', JSON.stringify(P.PRESETS.psicologo.permissions)).lastInsertRowid;

  const names = [['Ana Beatriz Moreira', 'feminino', '1991-12-14'], ['Bruno Henrique Lima', 'masculino', '1985-03-02'], ['Carolina Souza', 'feminino', '2012-12-21'],
    ['Daniel Ferreira', 'masculino', '1978-07-30'], ['Eduarda Rocha', 'feminino', '1999-12-05'], ['Felipe Nakamura', 'masculino', '2015-05-11'],
    ['Gabriela Martins', 'feminino', '1994-09-19'], ['Helena Costa', 'feminino', '1968-01-25'], ['Igor Batista', 'masculino', '2003-11-08'], ['Júlia Prado', 'feminino', '1988-04-17']];
  const ids = names.map(([n, g, b], i) => run(`INSERT INTO patients (name,gender,birth_date,cpf,phone,email,status,modality,session_fee_cents,professional_id,chief_complaint,history,tags)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, n, g, b, `000.000.00${i}-00`, `(11) 90000-00${z(i)}`, `paciente${i}@exemplo.com`,
    i === 8 ? 'espera' : i === 9 ? 'alta' : 'ativo', i % 3 === 0 ? 'online' : 'presencial', 22000, i % 4 === 3 ? psi : admin,
    S.encrypt('Ansiedade relacionada ao trabalho, dificuldade de sono. (dado fictício)'), S.encrypt('Histórico fictício para demonstração.'),
    i === 2 || i === 5 ? 'infantil, orientação parental' : 'adulto, TCC').lastInsertRowid);

  const svc1 = run(`INSERT INTO services (name,description,duration_min,price_cents,modality,online,sort) VALUES (?,?,?,?,?,?,?)`,
    'Psicoterapia individual', 'Sessões semanais de psicoterapia para adultos e adolescentes.', 50, 22000, 'ambos', 1, 1).lastInsertRowid;
  const svc2 = run(`INSERT INTO services (name,description,duration_min,price_cents,modality,online,sort) VALUES (?,?,?,?,?,?,?)`,
    'Primeira consulta (acolhimento)', 'Conversa inicial para compreender a demanda e combinar o acompanhamento.', 50, 18000, 'ambos', 1, 0).lastInsertRowid;
  run(`INSERT INTO services (name,description,duration_min,price_cents,modality,online,sort) VALUES (?,?,?,?,?,?,?)`,
    'Orientação de carreira', 'Processo de desenvolvimento humano e orientação profissional.', 60, 25000, 'ambos', 1, 2);
  run(`INSERT INTO services (name,description,duration_min,price_cents,modality,online,sort) VALUES (?,?,?,?,?,?,?)`,
    'Consultoria para empresas', 'Programas de saúde emocional e desenvolvimento de equipes.', 90, 0, 'presencial', 0, 3);
  // salas padrão (Sala 1, Sala 2, Sala Zen) já criadas pelo banco: define valores de sublocação
  const roomId = (n) => (get('SELECT id FROM rooms WHERE name = ?', n) || { id: run('INSERT INTO rooms (name) VALUES (?)', n).lastInsertRowid }).id;
  const room1 = roomId('Sala 1'); const room2 = roomId('Sala 2'); const roomZen = roomId('Sala Zen');
  run('UPDATE rooms SET hourly_rate_cents = 4500, period_rate_cents = 15000, period_hours = 4, monthly_rate_cents = 120000 WHERE id = ?', room1);
  run('UPDATE rooms SET hourly_rate_cents = 4000, period_rate_cents = 13000, period_hours = 4, monthly_rate_cents = 100000 WHERE id = ?', room2);
  run("UPDATE rooms SET hourly_rate_cents = 5500, period_rate_cents = 18000, period_hours = 4, monthly_rate_cents = 150000, description = 'Sala ampla para grupos, mindfulness e práticas corporais' WHERE id = ?", roomZen);
  run(`UPDATE users SET split_percent = 60 WHERE id = ?`, psi);
  run(`UPDATE patients SET insurance = 'Unimed', insurance_number = '0 000 000000000000 0' WHERE id = ?`, ids[1]);
  run(`UPDATE patients SET billing_mode = 'mensal', billing_amount_cents = 80000, billing_due_day = 10 WHERE id = ?`, ids[6]);
  const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  for (let w = -3; w <= 2; w++) {
    ids.slice(0, 8).forEach((pid, i) => {
      const d = addDays(monday, w * 7 + (i % 5));
      const h = 8 + (i * 2) % 10;
      const past = d < new Date(new Date().setHours(0, 0, 0, 0));
      const status = past ? (i === 3 && w === -1 ? 'faltou' : 'realizado') : (i % 3 === 0 ? 'confirmado' : 'agendado');
      const aid = run(`INSERT INTO appointments (patient_id,professional_id,start,end,type,modality,status,created_by,room_id,service_id) VALUES (?,?,?,?,?,?,?,?,?,?)`,
        pid, i % 4 === 3 ? psi : admin, at(d, h), at(d, h, 50), i === 5 ? 'orientacao' : 'sessao', i % 3 === 0 ? 'online' : 'presencial', status, admin,
        i % 3 === 0 ? null : (i % 2 ? room1 : room2), svc1).lastInsertRowid;
      if (past && status === 'realizado' && i !== 6) {
        run(`INSERT INTO transactions (kind,description,category,amount_cents,due_date,paid_at,status,method,patient_id,created_by,appointment_id,payer,professional_id,billing_ref,fiscal_status) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
          'receita', `Sessão ${iso(d).split('-').reverse().join('/')} — ${names[i][0]}`, 'Sessões', 22000, iso(d), i % 4 ? iso(d) : null, i % 4 ? 'pago' : 'pendente', 'pix', pid, sec,
          aid, i === 1 ? 'Unimed' : 'particular', i % 4 === 3 ? psi : admin, `sessao:${aid}`, i % 4 && w < -1 ? 'emitido' : 'pendente');
      }
    });
  }
  run(`INSERT INTO appointments (professional_id,title,start,end,type,status,created_by) VALUES (?,?,?,?,?,?,?)`, admin, 'Supervisão clínica', at(addDays(monday, 4), 17), at(addDays(monday, 4), 18, 30), 'supervisao', 'confirmado', admin);
  for (let m = 0; m < 6; m++) {
    const d = new Date(); d.setMonth(d.getMonth() - m, 5);
    run(`INSERT INTO transactions (kind,description,category,amount_cents,due_date,paid_at,status,method,created_by) VALUES (?,?,?,?,?,?,?,?,?)`, 'despesa', 'Aluguel da sala', 'Aluguel', 280000, iso(d), iso(d), 'pago', 'transferencia', admin);
    if (m > 0) run(`INSERT INTO transactions (kind,description,category,amount_cents,due_date,paid_at,status,method,created_by) VALUES (?,?,?,?,?,?,?,?,?)`, 'receita', 'Sessões do mês', 'Sessões', 600000 + m * 37000, iso(d), iso(d), 'pago', 'pix', admin);
  }
  // Histórico de evoluções (fictício) de Ana Beatriz, para demonstrar o relatório compilado
  const EVOS = [
    ['Acolhimento e contrato terapêutico', 'Primeira sessão; relata ansiedade intensa ligada ao trabalho e insônia inicial há cerca de 6 meses.', 'Acolhimento, escuta qualificada, apresentação do contrato terapêutico e do sigilo.', 'Discurso organizado, afeto ansioso, boa disponibilidade para o processo.', 'Iniciar anamnese na próxima sessão; registro de horários de sono.'],
    ['Anamnese e história da queixa', 'Retoma a história da queixa: aumento de responsabilidades após promoção; cobrança interna elevada.', 'Entrevista semiestruturada (anamnese adulto); psicoeducação sobre ansiedade.', 'Identifica padrão perfeccionista desde a adolescência.', 'Concluir anamnese; observar pensamentos antes de dormir.'],
    ['Pensamentos automáticos e sono', 'Traz o registro de sono: demora cerca de 1h para adormecer; ruminação sobre tarefas do dia seguinte.', 'Identificação de pensamentos automáticos; higiene do sono; respiração diafragmática.', 'Boa adesão às tarefas; reconhece catastrofização.', 'Registro de pensamentos (situação–pensamento–emoção).'],
    ['Perfeccionismo e autocobrança', 'Relata conflito com a liderança e sensação de nunca fazer o suficiente.', 'Reestruturação cognitiva; exame de evidências; validação emocional.', 'Emoção intensa ao falar da figura paterna; associa exigência familiar à autocobrança atual.', 'Experimento comportamental: entregar uma tarefa "boa o suficiente".'],
    ['Limites no trabalho', 'Conseguiu realizar o experimento; relata alívio e menos tempo revisando tarefas.', 'Treino de assertividade; ensaio comportamental para conversa com a liderança.', 'Maior flexibilidade cognitiva; humor mais estável.', 'Praticar comunicação assertiva em uma situação da semana.'],
    ['Recaída pontual', 'Semana de prazos; voltou a dormir mal por três noites, mas usou a respiração e retomou a rotina.', 'Prevenção de recaída; reforço dos recursos já desenvolvidos; mindfulness breve.', 'Reconhece os sinais precoces de ansiedade e intervém mais cedo.', 'Manter registro de sono; diário de gratidão.'],
    ['Relações familiares', 'Traz conversa com a mãe sobre expectativas familiares; sentiu-se ouvida pela primeira vez.', 'Escuta clínica; elaboração de sentimentos ambivalentes; técnica da cadeira vazia (adaptada).', 'Emociona-se; maior compreensão da origem da autocobrança.', 'Escrever carta (não enviada) ao pai.'],
    ['Consolidação dos ganhos', 'Relata sono regular (adormece em até 20 min) e redução importante da ansiedade no trabalho.', 'Revisão do processo e dos objetivos iniciais; escala subjetiva de ansiedade (de 9 para 4).', 'Postura mais segura; planeja novos objetivos (lazer, atividade física).', 'Avaliar espaçamento das sessões para quinzenal.'],
  ];
  const ana = ids[0];
  EVOS.forEach(([title, dem, int, obs, plan], k) => {
    const d = addDays(monday, (k - EVOS.length - 3) * 7);
    const past = d < new Date();
    if (!past) return;
    run(`INSERT INTO appointments (patient_id,professional_id,start,end,type,modality,status,created_by,service_id) VALUES (?,?,?,?,?,?,?,?,?)`,
      ana, admin, at(d, 8), at(d, 8, 50), 'sessao', 'online', k === 5 ? 'remarcado' : 'realizado', admin, svc1);
    if (k === 5) return; // sessão remarcada: sem evolução
    run(`INSERT INTO reports (patient_id,author_id,type,title,content_enc,private,session_date) VALUES (?,?,?,?,?,?,?)`, ana, admin, 'evolucao', title,
      S.encrypt(`Demanda trazida na sessão:\n${dem}\n\nIntervenções / técnicas utilizadas:\n${int}\n\nObservações clínicas:\n${obs}\n\nEncaminhamentos / plano para próxima sessão:\n${plan}\n\n(Registro fictício para demonstração.)`), 0, iso(d));
  });
  ids.slice(1, 5).forEach((pid, j) => {
    const i = j + 1;
    run(`INSERT INTO reports (patient_id,author_id,type,title,content_enc,private,session_date) VALUES (?,?,?,?,?,?,?)`, pid, admin, 'evolucao', `Sessão ${8 + i} — evolução`,
      S.encrypt('Demanda trazida na sessão:\nConteúdo fictício para demonstração.\n\nIntervenções / técnicas utilizadas:\nReestruturação cognitiva.\n\nEncaminhamentos:\nManter frequência semanal.'), i === 1 ? 1 : 0, iso(addDays(new Date(), -i * 3)));
  });
  // Anamneses de exemplo (dados fictícios): uma adulta em andamento e uma infantil concluída
  const today0 = iso(new Date());
  run('INSERT INTO anamneses (patient_id,author_id,model,data_enc,status,interview_date,progress) VALUES (?,?,?,?,?,?,?)', ids[0], admin, 'adulto', S.encrypt(JSON.stringify({
    ent_data: today0, ent_prontuario: String(ids[0]), ent_modalidade: 'Online', ent_sessoes: '1ª', nome: 'Ana Beatriz Moreira', nascimento: '1991-12-14', idade: 35,
    genero: 'Feminino', pronomes: 'Ela / dela', estado_civil: 'Casado(a)', escolaridade: 'Superior completo', profissao: 'Analista (fictício)',
    reside: ['Cônjuge / companheiro(a)'], telefone: '(11) 90000-0000', email: 'paciente0@exemplo.com', encaminhado: 'Procura espontânea', conheceu: 'Instagram / redes sociais',
    motivo: 'Ansiedade relacionada ao trabalho, dificuldade de sono. (dado fictício)', areas: ['Trabalho / estudos', 'Sono'],
    sintomas: { r2: { on: 'Sim', txt: 'há 6 meses, piora à noite' }, r1: { on: 'Não' }, r3: { on: 'Não' } },
    sono_qualidade: 4, sono_descansado: 'Às vezes', sono_ocorr: ['Insônia inicial'], sono_telas: 'Até a hora de dormir',
  })), 'rascunho', today0, 14);
  run('INSERT INTO anamneses (patient_id,author_id,model,data_enc,status,interview_date,progress) VALUES (?,?,?,?,?,?,?)', ids[2], admin, 'infantil', S.encrypt(JSON.stringify({
    ent_data: iso(addDays(new Date(), -20)), ent_informantes: ['Mãe'], ent_modalidade: 'Presencial', nome: 'Carolina Souza', nascimento: '2012-12-21', genero: 'Menina',
    escola_tipo: 'Particular', escola_ano: '8º ano, manhã', reside: ['Mãe', 'Irmãos'], resp1_nome: 'Responsável fictícia', resp1_parentesco: 'Mãe', resp1_escolaridade: 'Superior completo',
    pais_situacao: 'Separados', guarda: 'Compartilhada', motivo: 'Dificuldade de concentração e ansiedade em provas. (dado fictício)',
    gest_planejada: 'Planejada', gest_prenatal: 'Completo', parto_tipo: 'Cesárea', parto_semanas: 39,
    marcos: { r5: { idade: '1 ano', av: 'No tempo esperado' }, r7: { idade: '1 ano', av: 'No tempo esperado' } },
    comportamento: { r6: { on: 'Sim', txt: 'distrai-se com facilidade' }, r9: { on: 'Sim', txt: 'antes de provas' } },
    esc_desempenho: 'Regular', esc_dificuldades: ['Atenção em sala', 'Matemática'], tela_uteis: '2 a 4h', tela_supervisao: 'Às vezes',
    sint_impressao: 'Hipótese de ansiedade de desempenho; investigar atenção. (dado fictício)', sint_escalas: ['SDQ', 'SNAP-IV'], plano_freq: 'Semanal', plano_devolutivas: 'Mensal',
  })), 'concluida', iso(addDays(new Date(), -20)), 22);
  const g = run(`INSERT INTO groups (name,kind,description,schedule,professional_id) VALUES (?,?,?,?,?)`,
    'Grupo de manejo da ansiedade', 'terapeutico', 'Grupo terapêutico com 8 encontros.', 'Quintas, 19h', admin).lastInsertRowid;
  [ids[0], ids[4], ids[6]].forEach((pid) => run('INSERT INTO group_members (group_id,patient_id) VALUES (?,?)', g, pid));
  run(`INSERT INTO groups (name,kind,description,schedule,professional_id) VALUES (?,?,?,?,?)`, 'Liderança Humanizada — Empresa X', 'empresa', 'Programa de desenvolvimento de líderes.', 'Quinzenal', admin);
  const nb = addDays(monday, 9);
  run(`INSERT INTO booking_requests (service_id,name,phone,email,modality,preferred_start,message) VALUES (?,?,?,?,?,?,?)`,
    svc2, 'Patrícia Gomes', '(11) 98888-0000', 'patricia@exemplo.com', 'online', at(nb, 10), 'Gostaria de iniciar terapia. (dado fictício)');
  run(`INSERT INTO booking_requests (service_id,name,phone,modality,preferred_start) VALUES (?,?,?,?,?)`, svc1, 'Ricardo Alves', '(11) 97777-0000', 'presencial', at(addDays(nb, 1), 15));
  // sublocação de salas (dados fictícios)
  const ten = (name, profession, color, phone, userId, rate) => run(`INSERT INTO room_tenants (name,profession,color,phone,user_id,custom_rate_cents) VALUES (?,?,?,?,?,?)`,
    name, profession, color, phone, userId, rate).lastInsertRowid;
  const tMarina = ten('Marina Alves', 'Psicóloga', '#6d8ea0', '(11) 90000-1001', psi, null);
  const tJuliana = ten('Juliana Prado', 'Fonoaudióloga', '#c07a95', '(11) 90000-1002', null, null);
  const tMarcos = ten('Marcos Vieira', 'Psicopedagogo', '#c39a4e', '(11) 90000-1003', null, 3500);
  const tPatricia = ten('Patrícia Lemos', 'Nutricionista', '#7d9a4a', '(11) 90000-1004', null, null);
  const tYoga = ten('Studio Respira', 'Yoga e meditação', '#8a6fa8', '(11) 90000-1005', null, null);
  const rate = { [room1]: 4500, [room2]: 4000, [roomZen]: 5500 };
  const book = (room, tenant, d, h1, m1, h2, m2, own) => {
    const st = at(d, h1, m1); const en = at(d, h2, m2);
    const hrs = (h2 * 60 + m2 - h1 * 60 - m1) / 60;
    const price = Math.round((own != null ? own : rate[room]) * hrs);
    const past = new Date(en) < new Date();
    run(`INSERT INTO room_bookings (room_id,tenant_id,start,end,price_cents,price_mode,payment_status,paid_at,series_id,created_by) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      room, tenant, st, en, price, 'hora', past ? 'pago' : 'pendente', past ? iso(d) : null, `demo-${room}-${tenant}-${h1}`, admin);
  };
  for (let w = -3; w <= 3; w++) {
    const day = (n) => addDays(monday, w * 7 + n);
    book(room1, tMarina, day(1), 18, 0, 21, 0);          // terça à noite
    book(room1, tMarina, day(3), 18, 0, 21, 0);          // quinta à noite
    book(room2, tJuliana, day(0), 13, 0, 17, 0);         // segunda à tarde
    book(room2, tJuliana, day(2), 13, 0, 17, 0);         // quarta à tarde
    book(room2, tMarcos, day(4), 18, 0, 20, 0, 3500);    // sexta à noite (valor combinado)
    book(roomZen, tYoga, day(1), 7, 0, 9, 0);            // terça cedo
    book(roomZen, tYoga, day(3), 7, 0, 9, 0);            // quinta cedo
    book(roomZen, tPatricia, day(5), 9, 0, 13, 0);       // sábado de manhã
    if (w % 2 === 0) book(roomZen, tMarina, day(2), 19, 0, 21, 0); // grupo quinzenal
  }
  run(`INSERT OR REPLACE INTO settings (key,value) VALUES ('phone','(11) 0000-0000'), ('email','contato@exemplo.com'), ('booking_enabled','1'), ('city','São Paulo')`);
});
console.log('Dados de demonstração criados.\n  admin@demo.local / Demo1234 (administração)\n  recepcao@demo.local / Demo1234 (secretaria)\n  parceira@demo.local / Demo1234 (psicóloga parceira)');

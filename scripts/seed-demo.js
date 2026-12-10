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
    'Marina Alves', 'parceira@demo.local', S.hashPassword('Demo1234'), 'colaborador', 'Psicóloga parceira', 'CRP 00/111111', '#4b9fe0', JSON.stringify(P.PRESETS.psicologo.permissions)).lastInsertRowid;

  const names = [['Ana Beatriz Moreira', 'feminino', '1991-12-14'], ['Bruno Henrique Lima', 'masculino', '1985-03-02'], ['Carolina Souza', 'feminino', '2012-12-21'],
    ['Daniel Ferreira', 'masculino', '1978-07-30'], ['Eduarda Rocha', 'feminino', '1999-12-05'], ['Felipe Nakamura', 'masculino', '2015-05-11'],
    ['Gabriela Martins', 'feminino', '1994-09-19'], ['Helena Costa', 'feminino', '1968-01-25'], ['Igor Batista', 'masculino', '2003-11-08'], ['Júlia Prado', 'feminino', '1988-04-17']];
  const ids = names.map(([n, g, b], i) => run(`INSERT INTO patients (name,gender,birth_date,cpf,phone,email,status,modality,session_fee_cents,professional_id,chief_complaint,history,tags)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`, n, g, b, `000.000.00${i}-00`, `(11) 90000-00${z(i)}`, `paciente${i}@exemplo.com`,
    i === 8 ? 'espera' : i === 9 ? 'alta' : 'ativo', i % 3 === 0 ? 'online' : 'presencial', 22000, i % 4 === 3 ? psi : admin,
    S.encrypt('Ansiedade relacionada ao trabalho, dificuldade de sono. (dado fictício)'), S.encrypt('Histórico fictício para demonstração.'),
    i === 2 || i === 5 ? 'infantil, orientação parental' : 'adulto, TCC').lastInsertRowid);

  const monday = new Date(); monday.setHours(0, 0, 0, 0); monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  for (let w = -3; w <= 2; w++) {
    ids.slice(0, 8).forEach((pid, i) => {
      const d = addDays(monday, w * 7 + (i % 5));
      const h = 8 + (i * 2) % 10;
      const past = d < new Date(new Date().setHours(0, 0, 0, 0));
      const status = past ? (i === 3 && w === -1 ? 'faltou' : 'realizado') : (i % 3 === 0 ? 'confirmado' : 'agendado');
      run(`INSERT INTO appointments (patient_id,professional_id,start,end,type,modality,status,created_by) VALUES (?,?,?,?,?,?,?,?)`,
        pid, i % 4 === 3 ? psi : admin, at(d, h), at(d, h, 50), i === 5 ? 'orientacao' : 'sessao', i % 3 === 0 ? 'online' : 'presencial', status, admin);
      if (past && status === 'realizado') {
        run(`INSERT INTO transactions (kind,description,category,amount_cents,due_date,paid_at,status,method,patient_id,created_by) VALUES (?,?,?,?,?,?,?,?,?,?)`,
          'receita', `Sessão — ${names[i][0]}`, 'Sessões', 22000, iso(d), i % 4 ? iso(d) : null, i % 4 ? 'pago' : 'pendente', 'pix', pid, sec);
      }
    });
  }
  run(`INSERT INTO appointments (professional_id,title,start,end,type,status,created_by) VALUES (?,?,?,?,?,?,?)`, admin, 'Supervisão clínica', at(addDays(monday, 4), 17), at(addDays(monday, 4), 18, 30), 'supervisao', 'confirmado', admin);
  for (let m = 0; m < 6; m++) {
    const d = new Date(); d.setMonth(d.getMonth() - m, 5);
    run(`INSERT INTO transactions (kind,description,category,amount_cents,due_date,paid_at,status,method,created_by) VALUES (?,?,?,?,?,?,?,?,?)`, 'despesa', 'Aluguel da sala', 'Aluguel', 280000, iso(d), iso(d), 'pago', 'transferencia', admin);
    if (m > 0) run(`INSERT INTO transactions (kind,description,category,amount_cents,due_date,paid_at,status,method,created_by) VALUES (?,?,?,?,?,?,?,?,?)`, 'receita', 'Sessões do mês', 'Sessões', 600000 + m * 37000, iso(d), iso(d), 'pago', 'pix', admin);
  }
  ids.slice(0, 5).forEach((pid, i) => {
    run(`INSERT INTO reports (patient_id,author_id,type,title,content_enc,private,session_date) VALUES (?,?,?,?,?,?,?)`, pid, admin, 'evolucao', `Sessão ${8 + i} — evolução`,
      S.encrypt('Demanda trazida na sessão:\nConteúdo fictício para demonstração.\n\nIntervenções / técnicas utilizadas:\nReestruturação cognitiva.\n\nEncaminhamentos:\nManter frequência semanal.'), i === 1 ? 1 : 0, iso(addDays(new Date(), -i * 3)));
  });
  run(`INSERT OR REPLACE INTO settings (key,value) VALUES ('phone','(11) 0000-0000'), ('email','contato@exemplo.com')`);
});
console.log('Dados de demonstração criados.\n  admin@demo.local / Demo1234 (administração)\n  recepcao@demo.local / Demo1234 (secretaria)\n  parceira@demo.local / Demo1234 (psicóloga parceira)');

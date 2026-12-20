#!/usr/bin/env node
'use strict';
/**
 * Cópia de segurança pela linha de comando (útil para agendar no servidor, ex.: cron diário para um HD externo).
 *
 *   BACKUP_PASSWORD='senha-forte' node scripts/backup.js /caminho/da/pasta
 *       → cria copia-seguranca-AAAA-MM-DD_HHMM.rybackup (banco + chave, cifrados com a senha)
 *
 *   BACKUP_PASSWORD='senha' node scripts/backup.js --restaurar arquivo.rybackup
 *       → confere a cópia e agenda a restauração para o próximo início do sistema
 */
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const pw = process.env.BACKUP_PASSWORD || '';
if (pw.length < 8) { console.error('Defina BACKUP_PASSWORD com pelo menos 8 caracteres.'); process.exit(1); }
const { db, DATA_DIR } = require('../server/db');
const S = require('../server/security');
const core = require('../server/backup-core');
const stamp = () => new Date().toISOString().slice(0, 16).replace('T', '_').replace(':', '');

if (process.argv[2] === '--restaurar') {
  const file = process.argv[3];
  if (!file || !fs.existsSync(file)) { console.error('Informe o arquivo .rybackup.'); process.exit(1); }
  const files = core.unzip(core.openBundle(fs.readFileSync(file), pw));
  const dir = path.join(DATA_DIR, 'restore');
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'clinica.db'), files['clinica.db']);
  const d = new DatabaseSync(path.join(dir, 'clinica.db'), { readOnly: true });
  const n = d.prepare('SELECT COUNT(*) AS n FROM patients').get().n; d.close();
  fs.writeFileSync(path.join(dir, 'secret.key'), files['secret.key'].toString('utf8').trim(), { mode: 0o600 });
  fs.writeFileSync(path.join(dir, 'pending.json'), JSON.stringify({ staged_at: new Date().toISOString(), by: 'linha de comando', counts: { patients: n } }));
  console.log(`✓ Cópia conferida (${n} pacientes). Reinicie o sistema para aplicar a restauração.`);
} else {
  const outDir = process.argv[2] || path.join(DATA_DIR, 'backups');
  fs.mkdirSync(outDir, { recursive: true });
  const tmp = path.join(outDir, `.tmp-${process.pid}.db`);
  core.snapshot(db, tmp);
  const zipBuf = core.zip([
    { name: 'manifest.json', data: JSON.stringify({ app: 'clinica-psi', format: 1, created_at: new Date().toISOString(), source: 'linha de comando' }) },
    { name: 'clinica.db', data: fs.readFileSync(tmp) },
    { name: 'secret.key', data: S.keyHex() },
  ]);
  fs.unlinkSync(tmp);
  const out = path.join(outDir, `copia-seguranca-${stamp()}.rybackup`);
  fs.writeFileSync(out, core.sealBundle(zipBuf, pw), { mode: 0o600 });
  console.log('✓ Cópia de segurança criada:', out);
}

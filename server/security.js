'use strict';
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { DATA_DIR } = require('./db');

/* ---------- Senhas (scrypt) ---------- */
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPassword(password, stored) {
  try {
    const [algo, saltB64, hashB64] = String(stored).split('$');
    if (algo !== 'scrypt') return false;
    const expected = Buffer.from(hashB64, 'base64');
    const actual = crypto.scryptSync(password, Buffer.from(saltB64, 'base64'), expected.length, { N: 16384, r: 8, p: 1 });
    return crypto.timingSafeEqual(expected, actual);
  } catch { return false; }
}

function validatePasswordStrength(pw) {
  if (typeof pw !== 'string' || pw.length < 8) return 'A senha deve ter pelo menos 8 caracteres.';
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return 'A senha deve conter letras e números.';
  return null;
}

/* ---------- Criptografia de dados sigilosos (AES-256-GCM) ---------- */
function loadKey() {
  if (process.env.CLINIC_KEY) {
    const k = Buffer.from(process.env.CLINIC_KEY, 'hex');
    if (k.length !== 32) throw new Error('CLINIC_KEY deve ter 64 caracteres hexadecimais (32 bytes).');
    return k;
  }
  const keyFile = path.join(DATA_DIR, '.secret.key');
  if (!fs.existsSync(keyFile)) {
    fs.writeFileSync(keyFile, crypto.randomBytes(32).toString('hex'), { mode: 0o600 });
    console.warn('\n⚠  Chave de criptografia gerada em', keyFile,
      '\n   Faça BACKUP deste arquivo: sem ele, relatórios e dados clínicos não poderão ser lidos.\n');
  }
  return Buffer.from(fs.readFileSync(keyFile, 'utf8').trim(), 'hex');
}
const KEY = loadKey();

function encrypt(text) {
  if (text === null || text === undefined || text === '') return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const ct = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()]);
  return `v1:${iv.toString('base64')}:${cipher.getAuthTag().toString('base64')}:${ct.toString('base64')}`;
}

function decrypt(payload, key = KEY) {
  if (!payload) return '';
  const [v, ivB64, tagB64, ctB64] = String(payload).split(':');
  if (v !== 'v1') return String(payload);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivB64, 'base64'));
  decipher.setAuthTag(Buffer.from(tagB64, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(ctB64, 'base64')), decipher.final()]).toString('utf8');
}

/* Arquivos binários (gravações de áudio): [1 byte versão][iv 12][tag 16][conteúdo cifrado] */
function encryptBuf(buf) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', KEY, iv);
  const ct = Buffer.concat([cipher.update(buf), cipher.final()]);
  return Buffer.concat([Buffer.from([1]), iv, cipher.getAuthTag(), ct]);
}
function decryptBuf(buf, key = KEY) {
  buf = Buffer.from(buf);
  if (buf[0] !== 1) throw new Error('Formato de arquivo cifrado desconhecido.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(1, 13));
  decipher.setAuthTag(buf.subarray(13, 29));
  return Buffer.concat([decipher.update(buf.subarray(29)), decipher.final()]);
}

/* ---------- Tokens de sessão ---------- */
const newToken = () => crypto.randomBytes(32).toString('base64url');
const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');

/* ---------- Limite de tentativas de login ---------- */
const attempts = new Map();
const WINDOW = 15 * 60 * 1000;
const MAX_ATTEMPTS = 6;
function loginBlocked(key) {
  const a = attempts.get(key);
  if (!a) return false;
  if (Date.now() - a.first > WINDOW) { attempts.delete(key); return false; }
  return a.count >= MAX_ATTEMPTS;
}
function loginFailed(key) {
  const a = attempts.get(key);
  if (!a || Date.now() - a.first > WINDOW) attempts.set(key, { count: 1, first: Date.now() });
  else a.count++;
}
const loginSucceeded = (key) => attempts.delete(key);

module.exports = {
  hashPassword, verifyPassword, validatePasswordStrength,
  encrypt, decrypt, encryptBuf, decryptBuf, newToken, sha256,
  keyHex: () => KEY.toString('hex'), keyFromEnv: () => !!process.env.CLINIC_KEY,
  loginBlocked, loginFailed, loginSucceeded,
};

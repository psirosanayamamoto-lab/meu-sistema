/* Núcleo: estado, API, utilidades, componentes de interface */
'use strict';
window.App = window.App || {};
const App = window.App;

App.state = { user: null, settings: null, meta: null, professionals: [] };

/* ---------- API ---------- */
App.api = async function api(path, opts = {}) {
  const init = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
  if (opts.body !== undefined) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
  let res;
  try { res = await fetch('/api' + path, init); }
  catch { throw new Error('Sem conexão com o servidor.'); }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && !opts.allow401 && App.state.user) { App.state.user = null; App.renderLogin(); throw new Error(data.error || 'Sessão expirada.'); }
  if (!res.ok) { const e = new Error(data.error || 'Erro inesperado.'); e.status = res.status; e.data = data; throw e; }
  return data;
};
App.get = (p) => App.api(p);
App.post = (p, body) => App.api(p, { method: 'POST', body: body || {} });
App.put = (p, body) => App.api(p, { method: 'PUT', body: body || {} });
App.del = (p, body) => App.api(p, { method: 'DELETE', body: body || {} });

/* ---------- Permissões no cliente (o servidor é quem garante) ---------- */
const RANK = { none: 0, view: 1, edit: 2 };
App.can = (key, level = 'view') => {
  const u = App.state.user; if (!u) return false;
  if (u.role === 'admin') return true;
  return (RANK[u.permissions[key]] || 0) >= RANK[level];
};
App.isAdmin = () => App.state.user && App.state.user.role === 'admin';

/* ---------- Utilidades ---------- */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
App.esc = esc;
App.$ = (sel, root = document) => root.querySelector(sel);
App.$$ = (sel, root = document) => [...root.querySelectorAll(sel)];
App.initials = (name) => String(name || '?').trim().split(/\s+/).filter((w) => w.length > 2 || w === w.toUpperCase()).slice(0, 2).map((w) => w[0]).join('').toUpperCase() || '?';
App.pad = (n) => String(n).padStart(2, '0');
App.isoDate = (d) => `${d.getFullYear()}-${App.pad(d.getMonth() + 1)}-${App.pad(d.getDate())}`;
App.isoLocal = (d) => `${App.isoDate(d)}T${App.pad(d.getHours())}:${App.pad(d.getMinutes())}`;
App.parse = (s) => { if (!s) return null; const [d, t = '00:00'] = String(s).replace(' ', 'T').split('T'); const [y, m, dd] = d.split('-').map(Number); const [hh, mm] = t.split(':').map(Number); return new Date(y, m - 1, dd, hh || 0, mm || 0); };
const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const WEEKDAYS = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
App.MONTHS = MONTHS; App.WEEKDAYS = WEEKDAYS;
App.fmtDate = (s) => { const d = App.parse(s); return d ? `${App.pad(d.getDate())}/${App.pad(d.getMonth() + 1)}/${d.getFullYear()}` : '—'; };
App.fmtTime = (s) => { const d = App.parse(s); return d ? `${App.pad(d.getHours())}:${App.pad(d.getMinutes())}` : ''; };
App.fmtDateTime = (s) => (s ? `${App.fmtDate(s)} às ${App.fmtTime(s)}` : '—');
App.fmtLong = (d) => `${WEEKDAYS[d.getDay()]}, ${d.getDate()} de ${MONTHS[d.getMonth()]}`;
App.money = (c) => (Number(c || 0) / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
App.age = (s) => { const d = App.parse(s); if (!d) return null; const n = new Date(); let a = n.getFullYear() - d.getFullYear(); if (n < new Date(n.getFullYear(), d.getMonth(), d.getDate())) a--; return a; };
App.relDay = (s) => {
  const d = App.parse(s); if (!d) return '—';
  const t = new Date(); t.setHours(0, 0, 0, 0); const x = new Date(d); x.setHours(0, 0, 0, 0);
  const diff = Math.round((x - t) / 864e5);
  if (diff === 0) return `Hoje, ${App.fmtTime(s)}`;
  if (diff === 1) return `Amanhã, ${App.fmtTime(s)}`;
  if (diff === -1) return `Ontem, ${App.fmtTime(s)}`;
  return App.fmtDateTime(s);
};
App.debounce = (fn, ms = 250) => { let t; return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); }; };

/* ---------- Dicionários ---------- */
App.DICT = {
  patientStatus: { ativo: ['Ativo', 'var(--teal)'], espera: ['Lista de espera', 'var(--amber)'], alta: ['Alta', 'var(--sky)'], inativo: ['Inativo', 'var(--text-3)'] },
  apptStatus: { agendado: ['Agendado', 'var(--accent)'], confirmado: ['Confirmado', 'var(--sky)'], realizado: ['Realizado', 'var(--teal)'], faltou: ['Faltou', 'var(--rose)'], cancelado: ['Cancelado', 'var(--text-3)'], remarcado: ['Remarcado', 'var(--amber)'] },
  apptType: { sessao: 'Sessão individual', avaliacao: 'Avaliação', triagem: 'Triagem / Acolhimento', devolutiva: 'Devolutiva', familia: 'Sessão familiar', casal: 'Sessão de casal', grupo: 'Grupo terapêutico', orientacao: 'Orientação parental', supervisao: 'Supervisão', reuniao: 'Reunião', outro: 'Outro' },
  modality: { presencial: 'Presencial', online: 'Online' },
  reportType: { evolucao: 'Evolução de sessão', anamnese: 'Anamnese', avaliacao: 'Avaliação psicológica', relatorio: 'Relatório psicológico', laudo: 'Laudo psicológico', parecer: 'Parecer', declaracao: 'Declaração', devolutiva: 'Devolutiva', registro: 'Registro pessoal / relato' },
  txStatus: { pendente: ['Pendente', 'var(--amber)'], pago: ['Pago', 'var(--teal)'], cancelado: ['Cancelado', 'var(--text-3)'] },
  method: { pix: 'Pix', cartao_credito: 'Cartão de crédito', cartao_debito: 'Cartão de débito', dinheiro: 'Dinheiro', transferencia: 'Transferência', boleto: 'Boleto', convenio: 'Convênio' },
  gender: { feminino: 'Feminino', masculino: 'Masculino', nao_binario: 'Não binário', outro: 'Outro', nao_informado: 'Prefere não informar' },
};
App.badge = (map, key) => { const v = map[key]; return v ? `<span class="badge" style="--c:${v[1]}">${esc(v[0])}</span>` : ''; };
App.options = (obj, sel, blank) => (blank !== undefined ? `<option value="">${esc(blank)}</option>` : '') +
  Object.entries(obj).map(([k, v]) => `<option value="${esc(k)}" ${String(sel ?? '') === k ? 'selected' : ''}>${esc(Array.isArray(v) ? v[0] : v)}</option>`).join('');

/* ---------- Ícones (traço fino, estilo próprio) ---------- */
const ICONS = {
  home: '<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  calendar: '<rect x="3" y="4.5" width="18" height="16.5" rx="3"/><path d="M3 9.5h18M8 2.5v4M16 2.5v4"/>',
  users: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.6-3.6 3.2-5.5 6.5-5.5s5.9 1.9 6.5 5.5"/><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.8c2 .6 3.2 2.4 3.5 5.2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21c.8-4.2 3.9-6.5 8-6.5s7.2 2.3 8 6.5"/>',
  file: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8.5 13h7M8.5 17h5"/>',
  wallet: '<path d="M3 7.5A2.5 2.5 0 0 1 5.5 5H18a1 1 0 0 1 1 1v2"/><rect x="3" y="7.5" width="18" height="13" rx="2.5"/><path d="M16 14h2"/>',
  shield: '<path d="M12 3 4.5 6v5.5c0 4.6 3.2 8.3 7.5 9.5 4.3-1.2 7.5-4.9 7.5-9.5V6z"/><path d="m9 12 2 2 4-4"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  lock: '<rect x="4.5" y="10.5" width="15" height="10.5" rx="2.5"/><path d="M8 10.5V7a4 4 0 0 1 8 0v3.5"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 6.5 8.5 6.5 8.5-6.5"/>',
  key: '<circle cx="8" cy="15" r="4.5"/><path d="m11.5 11.5 9-9M17 6l3 3M15 8l2 2"/>',
  eye: '<path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeOff: '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4M6.5 6.6C3.8 8.4 2 12 2 12s3.6 7 10 7a9.6 9.6 0 0 0 4.4-1"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M20.5 14.5A8.5 8.5 0 1 1 9.5 3.5a7 7 0 0 0 11 11z"/>',
  logout: '<path d="M15 4h3.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H15M10 16l-4-4 4-4M6 12h10"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
  x: '<path d="M18 6 6 18M6 6l12 12"/>',
  chevL: '<path d="m15 18-6-6 6-6"/>',
  chevR: '<path d="m9 18 6-6-6-6"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  alert: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5v5.5M12 16.5v.01"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  edit: '<path d="M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  trash: '<path d="M4 7h16M9.5 7V4.5h5V7M6 7l1 13h10l1-13M10 11v5M14 11v5"/>',
  print: '<path d="M7 9V3h10v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M7 14h10v7H7z"/>',
  gift: '<rect x="3.5" y="8" width="17" height="5" rx="1"/><path d="M5 13v7.5h14V13M12 8v12.5M12 8S10.5 3.5 8 3.5 5.5 6 7 7.5 12 8 12 8zM12 8s1.5-4.5 4-4.5 2.5 2.5 1 4S12 8 12 8z"/>',
  trend: '<path d="m3 17 6-6 4 4 8-8"/><path d="M15 7h6v6"/>',
  video: '<rect x="2.5" y="6" width="13" height="12" rx="2.5"/><path d="m15.5 10.5 6-3.5v10l-6-3.5"/>',
  sparkle: '<path d="M12 3c.6 4.6 2.4 6.4 7 7-4.6.6-6.4 2.4-7 7-.6-4.6-2.4-6.4-7-7 4.6-.6 6.4-2.4 7-7zM19 16c.3 1.8.9 2.4 2.5 2.7-1.6.3-2.2.9-2.5 2.6-.3-1.7-.9-2.3-2.5-2.6 1.6-.3 2.2-.9 2.5-2.7z"/>',
  brain: '<path d="M9 4.5a3 3 0 0 0-5 2.2 3.2 3.2 0 0 0-1 5.6A3.3 3.3 0 0 0 6 17.5 3 3 0 0 0 12 18V5.5a2.5 2.5 0 0 0-3-1z"/><path d="M15 4.5a3 3 0 0 1 5 2.2 3.2 3.2 0 0 1 1 5.6 3.3 3.3 0 0 1-3 5.2A3 3 0 0 1 12 18"/>',
  heart: '<path d="M12 20s-8-4.6-8-10.5A4.5 4.5 0 0 1 12 6.6a4.5 4.5 0 0 1 8 2.9C20 15.4 12 20 12 20z"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 16v3.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V16"/>',
  phone: '<path d="M5 3.5h3.5l2 5-2.5 1.5a11 11 0 0 0 6 6l1.5-2.5 5 2V19a1.5 1.5 0 0 1-1.6 1.5C10 20 4 14 3.5 5.1A1.5 1.5 0 0 1 5 3.5z"/>',
  layers: '<path d="m12 3 9 5-9 5-9-5z"/><path d="m3 13 9 5 9-5"/>',
  arrowR: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  whatsapp: '<path d="M4.5 19.5 5.6 16A8 8 0 1 1 8 18.4z"/><path d="M9.2 8.6c.2-.5.6-.6.9-.6h.4l.9 2-.6.8c.5 1 1.3 1.8 2.3 2.3l.8-.6 2 .9v.4c0 .3-.1.7-.6.9-1.5.6-4.1-.6-5.6-2.5-1.1-1.4-1.6-2.8-1.4-3.6z"/>',
  bell: '<path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2.2 2.2 0 0 0 4 0"/>',
  send: '<path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5z"/>',
  download: '<path d="M12 4v12M7 11l5 5 5-5M4 20h16"/>',
  share: '<circle cx="18" cy="5.5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="18.5" r="2.5"/><path d="m8.2 10.8 7.6-4.1M8.2 13.2l7.6 4.1"/>',
  smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5a4.5 4.5 0 0 0 7 0M9 9.5v.01M15 9.5v.01"/>',
  clipboard: '<rect x="5" y="4" width="14" height="17" rx="2"/><path d="M9 4V3h6v1M9 10h6M9 14h6M9 18h3"/>',
  door: '<path d="M5.5 21V4.8c0-.6.4-1.1 1-1.2l9-1.5c.8-.1 1.5.5 1.5 1.3V21M3 21h18M13.5 12.5v.01"/><path d="M17 5h1.5c.8 0 1.5.7 1.5 1.5V21"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2.5"/><path d="M16 8V5.5A1.5 1.5 0 0 0 14.5 4h-9A1.5 1.5 0 0 0 4 5.5v9A1.5 1.5 0 0 0 5.5 16H8"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M8.5 21h7"/>',
  play: '<path d="M7 4.5v15l12.5-7.5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  stop: '<rect x="6" y="6" width="12" height="12" rx="2"/>',
  pen: '<path d="M3 21c3-1 5.5-3 8-6l6.5-9.5a2.1 2.1 0 0 0-3-3L5 9c-3 2.5-4.5 5-5 8"/><path d="M14 21h7"/>',
  book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5M8 7.5h8M8 11h6"/>',
  word: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8 12l1.3 5 1.7-4 1.7 4 1.3-5"/>',
  pdf: '<path d="M14 3H6.5A1.5 1.5 0 0 0 5 4.5v15A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5V8z"/><path d="M14 3v5h5M8.5 17v-4.5h1.3a1.2 1.2 0 0 1 0 2.4H8.5M13 12.5V17h1a2.2 2.2 0 0 0 0-4.5z"/>',
  command: '<path d="M9 6a3 3 0 1 0-3 3h12a3 3 0 1 0-3-3v12a3 3 0 1 0 3-3H6a3 3 0 1 0 3 3z"/>',
};
App.icon = (name, cls = '') => `<svg class="icon ${cls}" viewBox="0 0 24 24" aria-hidden="true">${ICONS[name] || ''}</svg>`;

/* Escolhe a melhor versão da logo para cada contexto, com alternativas. */
App.BRAND_USE = {
  sidebar: ['simbolo', 'selo', 'simbolo_claro'],
  sidebarWide: ['horizontal'],
  favicon: ['favicon', 'simbolo', 'simbolo_claro', 'selo'],
  cover: ['vertical', 'horizontal', 'selo', 'simbolo'],
  coverMark: ['selo', 'simbolo'],
  mobile: ['simbolo_claro', 'simbolo', 'selo'],
  document: ['horizontal_claro', 'simbolo_claro', 'horizontal', 'simbolo'],
};
App.brand = (use, src) => {
  const b = (src || App.state.settings || {}).brand || {};
  for (const k of App.BRAND_USE[use] || [use]) if (b[k]) return b[k];
  return null;
};
App.logoSrc = (use = 'sidebar', src) => App.brand(use, src) || 'img/logo.svg';
App.updateFavicon = (src) => { const l = document.getElementById('favicon'); if (l) l.href = App.logoSrc('favicon', src); };

/* ---------- Tema ---------- */
App.setTheme = (t) => { document.documentElement.dataset.theme = t; localStorage.setItem('theme', t); };
App.toggleTheme = () => App.setTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark');
App.applyAccent = (c) => {
  if (!c || !/^#[0-9a-f]{6}$/i.test(c)) return;
  document.documentElement.style.setProperty('--accent', c);
  document.documentElement.style.setProperty('--accent-2', `color-mix(in srgb, ${c} 65%, #fff)`);
};

/* ---------- Toast ---------- */
App.toast = (msg, type = 'ok') => {
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `${App.icon(type === 'err' ? 'alert' : 'check')}<span>${esc(msg)}</span>`;
  App.$('#toasts').appendChild(el);
  setTimeout(() => { el.classList.add('out'); setTimeout(() => el.remove(), 300); }, type === 'err' ? 5000 : 3000);
};
App.handle = (e) => App.toast(e.message || String(e), 'err');

/* ---------- Modal ---------- */
App.modal = ({ title, body, foot = '', size = '', onMount, icon, beforeClose, onClose }) => {
  const ov = document.createElement('div');
  ov.className = 'overlay';
  ov.innerHTML = `<div class="modal ${size}" role="dialog" aria-modal="true">
    <div class="modal-head">${icon ? `<div class="k-ico" style="width:38px;height:38px;border-radius:11px;display:grid;place-items:center;background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--accent)">${App.icon(icon)}</div>` : ''}<h3>${esc(title)}</h3>
    <button class="btn ghost icon-only" data-close title="Fechar">${App.icon('x')}</button></div>
    <div class="modal-body">${body}</div>${foot ? `<div class="modal-foot">${foot}</div>` : ''}</div>`;
  const close = () => { if (!ov.isConnected) return; ov.remove(); document.removeEventListener('keydown', onKey); if (onClose) onClose(); };
  // beforeClose: permite perguntar antes de fechar (ex.: gravação ainda não salva)
  const tryClose = async () => { if (beforeClose && !(await beforeClose())) return; close(); };
  const onKey = (e) => { if (e.key === 'Escape' && App.$('#modal-root').lastElementChild === ov) tryClose(); };
  ov.addEventListener('mousedown', (e) => { if (e.target === ov) tryClose(); });
  ov.addEventListener('click', (e) => { if (e.target.closest('[data-close]')) tryClose(); });
  document.addEventListener('keydown', onKey);
  App.$('#modal-root').appendChild(ov);
  const m = ov.querySelector('.modal');
  m.close = close;
  const first = m.querySelector('input:not([type=hidden]):not([type=checkbox]), select, textarea');
  if (first) setTimeout(() => first.focus(), 60);
  if (onMount) onMount(m, close);
  return m;
};
App.confirm = (title, text, { okText = 'Confirmar', danger = false } = {}) => new Promise((resolve) => {
  let done = false;
  const m = App.modal({
    title, body: `<p class="muted" style="margin:0">${esc(text)}</p>`,
    foot: `<button class="btn" data-close>Cancelar</button><button class="btn ${danger ? 'danger' : 'primary'}" data-ok>${esc(okText)}</button>`,
  });
  m.querySelector('[data-ok]').onclick = () => { done = true; m.close(); resolve(true); };
  const obs = new MutationObserver(() => { if (!m.isConnected) { obs.disconnect(); if (!done) resolve(false); } });
  obs.observe(App.$('#modal-root'), { childList: true });
});

/* ---------- Formulários ---------- */
App.formData = (root) => {
  const o = {};
  for (const el of root.querySelectorAll('[name]')) {
    if (el.type === 'checkbox') o[el.name] = el.checked;
    else if (el.type === 'radio') { if (el.checked) o[el.name] = el.value; }
    else o[el.name] = el.value;
  }
  return o;
};
App.busy = async (btn, fn) => {
  const html = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spinner"></span>';
  try { return await fn(); } finally { btn.disabled = false; btn.innerHTML = html; }
};
App.field = (label, name, value = '', { type = 'text', ph = '', cls = '', attrs = '', hint = '' } = {}) =>
  `<div class="field ${cls}"><label>${esc(label)}</label><input class="input" type="${type}" name="${name}" value="${esc(value ?? '')}" placeholder="${esc(ph)}" ${attrs}>${hint ? `<span class="hint">${esc(hint)}</span>` : ''}</div>`;
App.selectField = (label, name, optionsHtml, { cls = '', attrs = '' } = {}) =>
  `<div class="field ${cls}"><label>${esc(label)}</label><select class="select" name="${name}" ${attrs}>${optionsHtml}</select></div>`;
App.areaField = (label, name, value = '', { cls = '', rows = 4, ph = '' } = {}) =>
  `<div class="field ${cls}"><label>${esc(label)}</label><textarea class="textarea" name="${name}" rows="${rows}" placeholder="${esc(ph)}">${esc(value ?? '')}</textarea></div>`;
App.profOptions = (sel, blank) => (blank ? `<option value="">${esc(blank)}</option>` : '') +
  App.state.professionals.map((p) => `<option value="${p.id}" ${Number(sel) === p.id ? 'selected' : ''}>${esc(p.name)}</option>`).join('');
App.restricted = (what) => `<div class="restricted">${App.icon('lock')}<span><b>${esc(what)}</b> — acesso não liberado para o seu perfil. Solicite à administração, se necessário.</span></div>`;
App.empty = (icon, text) => `<div class="empty">${App.icon(icon)}<div>${esc(text)}</div></div>`;

/* ---------- Roteador por hash ---------- */
App.routes = {};
App.route = (name, def) => { App.routes[name] = def; };
App.go = (hash) => { if (location.hash === hash) App.dispatch(); else location.hash = hash; };
App.dispatch = async () => {
  if (!App.state.user) return;
  const [name, ...params] = (location.hash.replace(/^#\/?/, '').split('?')[0] || 'painel').split('/');
  const def = App.routes[name];
  const content = App.$('#content');
  if (!content) return;
  App.highlightNav(name);
  if (!def || (def.allowed && !def.allowed())) {
    content.innerHTML = `<div class="card card-pad" style="max-width:560px;margin:60px auto;text-align:center">
      <div style="color:var(--gold)">${App.icon('lock', 'lg')}</div>
      <h2 class="serif" style="font-size:30px;margin:10px 0 6px">Área restrita</h2>
      <p class="muted">Esta função não foi liberada para o seu perfil de acesso. Caso precise, solicite à administração da clínica.</p>
      <a class="btn primary" href="#/painel">Voltar ao painel</a></div>`;
    return;
  }
  content.innerHTML = '<div class="empty"><span class="spinner" style="display:inline-block;color:var(--accent)"></span></div>';
  content.style.animation = 'none'; void content.offsetWidth; content.style.animation = '';
  try { await def.render(content, ...params); }
  catch (e) { content.innerHTML = `<div class="card card-pad">${App.icon('alert')} ${esc(e.message)}</div>`; }
  window.scrollTo({ top: 0 });
};

/* ---------- Tipografia: temas de fontes ---------- */
App.FONT_THEMES = {
  editorial: { name: 'Editorial', desc: 'Clássica e elegante nos títulos, muito legível no texto.', display: 'Playfair Display', ui: 'Source Sans 3', w: 600,
    css: 'family=Playfair+Display:ital,wght@0,500;0,600;1,500&family=Source+Sans+3:wght@400;500;600;700' },
  classica: { name: 'Clássica', desc: 'Serifa refinada e delicada, com texto moderno.', display: 'Cormorant Garamond', ui: 'Manrope', w: 600,
    css: 'family=Cormorant+Garamond:ital,wght@0,500;0,600;1,500&family=Manrope:wght@400;500;600;700' },
  contemporanea: { name: 'Contemporânea', desc: 'Serifa suave e atual, com texto geométrico e limpo.', display: 'Fraunces', ui: 'DM Sans', w: 500,
    css: 'family=Fraunces:ital,opsz,wght@0,9..144,400;0,9..144,500;0,9..144,600;1,9..144,400&family=DM+Sans:wght@400;500;600;700' },
  humanista: { name: 'Humanista', desc: 'Acolhedora: serifa de leitura com texto arredondado.', display: 'Lora', ui: 'Nunito Sans', w: 600,
    css: 'family=Lora:ital,wght@0,500;0,600;1,500&family=Nunito+Sans:wght@400;600;700' },
  marca: { name: 'Marca', desc: 'Em harmonia com a sua logo: capitulares clássicas e Montserrat.', display: 'Marcellus', ui: 'Montserrat', w: 400,
    css: 'family=Marcellus&family=Montserrat:wght@400;500;600;700' },
  moderna: { name: 'Moderna', desc: 'Toda em sem serifa, atual e tecnológica.', display: 'Plus Jakarta Sans', ui: 'Plus Jakarta Sans', w: 700,
    css: 'family=Plus+Jakarta+Sans:wght@400;500;600;700' },
  nitida: { name: 'Nítida', desc: 'Máxima nitidez em qualquer tela; ideal para uso intenso.', display: 'Inter', ui: 'Inter', w: 700,
    css: 'family=Inter:wght@400;500;600;700' },
};
App.fontLink = (key) => `https://fonts.googleapis.com/css2?${App.FONT_THEMES[key].css}&display=swap`;
App.loadFont = (key) => {
  if (!App.FONT_THEMES[key] || document.querySelector(`link[data-font="${key}"]`)) return;
  const l = document.createElement('link'); l.rel = 'stylesheet'; l.href = App.fontLink(key); l.dataset.font = key;
  document.head.appendChild(l);
};
App.currentFont = () => localStorage.getItem('font_theme') || (App.state.settings && App.state.settings.font_theme) || 'marca';
App.applyFont = (key = App.currentFont()) => {
  const t = App.FONT_THEMES[key] || App.FONT_THEMES.marca;
  App.loadFont(App.FONT_THEMES[key] ? key : 'marca');
  const r = document.documentElement.style;
  r.setProperty('--font-display', `'${t.display}', Georgia, serif`);
  r.setProperty('--font-ui', `'${t.ui}', system-ui, -apple-system, 'Segoe UI', sans-serif`);
  r.setProperty('--display-weight', t.w);
  document.documentElement.dataset.font = key;
};
App.applyTextSize = (v = localStorage.getItem('text_size') || 'normal') => { document.documentElement.dataset.size = v; };
App.applyTextSize();

/* ---------- Componentes reutilizáveis ---------- */
App.pageHead = (title, sub, actions = '', crumb = '') => `<div class="page-head"><div>${crumb ? `<div class="crumb">${crumb}</div>` : ''}<h1>${esc(title)}</h1>${sub ? `<div class="sub">${esc(sub)}</div>` : ''}</div>${actions ? `<div class="actions">${actions}</div>` : ''}</div>`;
App.kpis = (list) => list.map((k) => `<div class="card kpi" style="--c:${k.c || 'var(--accent)'}"><div class="k-ico">${App.icon(k.i || 'trend')}</div><div class="k-val">${k.v}</div><div class="k-lab">${esc(k.l)}</div></div>`).join('');
/* barras horizontais: [{label, value, color, extra}] */
App.hbars = (rows, fmt = (v) => v) => {
  const max = Math.max(1, ...rows.map((r) => r.value || 0));
  return rows.length ? `<div class="hbars">${rows.map((r) => `<div class="hb-row"><span class="hb-l" title="${esc(r.label)}">${esc(r.label)}</span>
    <span class="hb-track"><span class="hb-fill" style="width:${(r.value || 0) / max * 100}%;--c:${r.color || 'var(--accent)'}"></span></span>
    <span class="hb-v">${fmt(r.value || 0)}${r.extra ? ` <small class="faint">${esc(r.extra)}</small>` : ''}</span></div>`).join('')}</div>` : App.empty('activity', 'Sem dados no período.');
};
/* colunas empilhadas: series=[{key,label,color}], rows=[{label, ...valores}] */
App.vbars = (rows, series, fmt = (v) => v) => {
  const max = Math.max(1, ...rows.map((r) => series.reduce((s, x) => s + (r[x.key] || 0), 0)));
  return `<div class="vbars">${rows.map((r) => `<div class="vb-col" title="${esc(r.label)}: ${series.map((s) => `${s.label} ${fmt(r[s.key] || 0)}`).join(' · ')}">
    <div class="vb-stack">${series.map((s) => `<span style="height:${(r[s.key] || 0) / max * 100}%;background:${s.color}"></span>`).join('')}</div>
    <small>${esc(r.label)}</small></div>`).join('')}</div>
    <div class="legend" style="justify-content:center">${series.map((s) => `<span><i style="background:${s.color}"></i>${esc(s.label)}</span>`).join('')}</div>`;
};
App.donut = (rows, total) => {
  const sum = total || rows.reduce((s, r) => s + r.value, 0) || 1; let acc = 0;
  const stops = rows.map((r) => { const a = acc; acc += r.value / sum * 100; return `${r.color} ${a}% ${acc}%`; }).join(',');
  return `<div class="donut-wrap"><div class="donut" style="background:conic-gradient(${stops || 'var(--surface-3) 0 100%'})"><span><b>${sum}</b><small>total</small></span></div>
    <div class="donut-leg">${rows.map((r) => `<div><i style="background:${r.color}"></i><span>${esc(r.label)}</span><b>${r.value}</b><small>${Math.round(r.value / sum * 100)}%</small></div>`).join('')}</div></div>`;
};
App.PALETTE = ['#5d7052', '#bfa274', '#6d8ea0', '#b86b5e', '#8fa57f', '#a28f6f', '#c39a4e', '#7d8f9c', '#9d9b87', '#3d4a35'];
App.monthLabel = (ym) => { const [y, m] = ym.split('-'); return `${App.MONTHS[Number(m) - 1].slice(0, 3)}/${y.slice(2)}`; };
App.monthInput = (id, value) => `<input class="input" type="month" id="${id}" value="${value}" style="width:auto">`;
App.rangeInputs = (from, to) => `<div class="range"><input class="input" type="date" id="r-from" value="${from}"><span class="faint">até</span><input class="input" type="date" id="r-to" value="${to}"></div>`;
App.monthBounds = (ym) => { const [y, m] = ym.split('-').map(Number); return [`${ym}-01`, `${ym}-${App.pad(new Date(y, m, 0).getDate())}`]; };
App.download = async (path, filename) => {
  const res = await fetch('/api' + path, { credentials: 'same-origin' });
  if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || 'Falha ao exportar.'); }
  const blob = await res.blob(); const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
};
App.tableCsv = (rows, cols, filename) => {
  const cell = (v) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const csv = `﻿${cols.map((c) => c[1]).join(';')}\n${rows.map((r) => cols.map((c) => cell(c[2] ? c[2](r) : r[c[0]])).join(';')).join('\n')}`;
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = filename; a.click();
};
App.extenso = (cents) => {
  const u = ['', 'um', 'dois', 'três', 'quatro', 'cinco', 'seis', 'sete', 'oito', 'nove', 'dez', 'onze', 'doze', 'treze', 'quatorze', 'quinze', 'dezesseis', 'dezessete', 'dezoito', 'dezenove'];
  const d = ['', '', 'vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa'];
  const c = ['', 'cento', 'duzentos', 'trezentos', 'quatrocentos', 'quinhentos', 'seiscentos', 'setecentos', 'oitocentos', 'novecentos'];
  const tri = (n) => { if (n === 100) return 'cem'; const p = []; if (n >= 100) p.push(c[Math.floor(n / 100)]); n %= 100; if (n >= 20) { p.push(d[Math.floor(n / 10)] + (n % 10 ? ` e ${u[n % 10]}` : '')); } else if (n) p.push(u[n]); return p.join(' e '); };
  const num = (n) => { if (!n) return 'zero'; const m = Math.floor(n / 1e6); const k = Math.floor((n % 1e6) / 1000); const r = n % 1000; const p = [];
    if (m) p.push(m === 1 ? 'um milhão' : `${tri(m)} milhões`); if (k) p.push(k === 1 ? 'mil' : `${tri(k)} mil`); if (r) p.push(tri(r)); return p.join(p.length > 1 && r && (r < 100 || r % 100 === 0) ? ' e ' : ' '); };
  const reais = Math.floor(cents / 100); const cv = cents % 100;
  return `${reais ? `${num(reais)} ${reais === 1 ? 'real' : 'reais'}` : ''}${reais && cv ? ' e ' : ''}${cv ? `${num(cv)} centavo${cv === 1 ? '' : 's'}` : ''}` || 'zero real';
};
App.DICT.billingMode = { sessao: 'Por sessão realizada', mensal: 'Mensalidade fixa', pacote: 'Pacote mensal', isento: 'Isento / social' };
App.DICT.groupKind = { terapeutico: 'Grupo terapêutico', empresa: 'Empresa / consultoria', familia: 'Família', orientacao: 'Orientação / oficina', outro: 'Outro' };
App.DICT.bookingStatus = { pendente: ['Pendente', 'var(--amber)'], aprovada: ['Aprovada', 'var(--teal)'], recusada: ['Recusada', 'var(--text-3)'] };
App.DICT.payStatus = { pago: ['Pago', 'var(--teal)'], pendente: ['A receber', 'var(--amber)'], mensal: ['Mensalidade', 'var(--sky)'], sem_cobranca: ['Sem cobrança', 'var(--rose)'] };
App.DICT.fiscalType = { receita_saude: 'Receita Saúde', nota_fiscal: 'Nota fiscal' };

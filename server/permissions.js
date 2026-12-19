'use strict';

/**
 * Catálogo de permissões. Cada chave tem os níveis possíveis em ordem crescente.
 * O administrador (role = 'admin') tem acesso total e não depende deste catálogo.
 */
const PERMISSIONS = [
  { key: 'dashboard', group: 'Geral', label: 'Painel inicial', desc: 'Indicadores e visão geral do dia.', levels: ['none', 'view'] },
  { key: 'agenda', group: 'Geral', label: 'Agenda', desc: 'Consultar e marcar atendimentos.', levels: ['none', 'view', 'edit'] },
  { key: 'salas', group: 'Geral', label: 'Sublocação de salas', desc: 'Agenda das salas sublocadas, sublocatários e fechamento mensal. Valores aparecem para quem tem Financeiro ou edição desta área.', levels: ['none', 'view', 'edit'] },
  { key: 'pacientes', group: 'Pacientes', label: 'Cadastro de pacientes', desc: 'Nome, status, modalidade e profissional responsável.', levels: ['none', 'view', 'edit'] },
  { key: 'pacientes.contato', group: 'Pacientes', label: 'Contato e endereço', desc: 'Telefone, e-mail, endereço, responsável e contato de emergência.', levels: ['none', 'view', 'edit'] },
  { key: 'pacientes.documentos', group: 'Pacientes', label: 'Documentos pessoais', desc: 'CPF, RG e data de nascimento.', levels: ['none', 'view', 'edit'] },
  { key: 'pacientes.clinico', group: 'Sigiloso', label: 'Dados clínicos (anamnese)', desc: 'Anamneses (modelos Adulto, Infantil e Pessoa idosa), queixa principal, hipótese diagnóstica, medicações e histórico. Criptografado.', levels: ['none', 'view', 'edit'], sensitive: true },
  { key: 'relatorios', group: 'Sigiloso', label: 'Relatórios e evoluções', desc: 'Evoluções de sessão, laudos, pareceres e relatos pessoais. Criptografado e auditado.', levels: ['none', 'view', 'edit'], sensitive: true },
  { key: 'financeiro', group: 'Administrativo', label: 'Financeiro', desc: 'Receitas, despesas, cobranças, recibos, documentos fiscais e repasses.', levels: ['none', 'view', 'edit'] },
  { key: 'indicadores', group: 'Administrativo', label: 'Relatórios gerenciais', desc: 'Painéis de clientes, sessões e relacionamento.', levels: ['none', 'view'] },
  { key: 'mensagens', group: 'Administrativo', label: 'Mensagens aos pacientes', desc: 'Confirmações de consulta, aniversários e lembretes por WhatsApp e e-mail.', levels: ['none', 'view', 'edit'] },
  { key: 'marketing', group: 'Administrativo', label: 'Marketing e agendamento online', desc: 'Serviços oferecidos e página pública de agendamento.', levels: ['none', 'view', 'edit'] },
];

const SCOPES = [
  { value: 'own', label: 'Somente pacientes vinculados a ele(a)' },
  { value: 'all', label: 'Todos os pacientes da clínica' },
];

/** Modelos prontos para facilitar a liberação de acesso. */
const PRESETS = {
  secretaria: {
    label: 'Secretaria / Recepção',
    permissions: { dashboard: 'view', agenda: 'edit', pacientes: 'edit', 'pacientes.contato': 'edit', 'pacientes.documentos': 'view', 'pacientes.clinico': 'none', relatorios: 'none', financeiro: 'edit', indicadores: 'view', marketing: 'edit', salas: 'edit', mensagens: 'edit', scope: 'all' },
  },
  psicologo: {
    label: 'Psicólogo(a) parceiro(a)',
    permissions: { dashboard: 'view', agenda: 'edit', pacientes: 'edit', 'pacientes.contato': 'view', 'pacientes.documentos': 'view', 'pacientes.clinico': 'edit', relatorios: 'edit', financeiro: 'none', indicadores: 'view', marketing: 'none', salas: 'view', mensagens: 'edit', scope: 'own' },
  },
  estagiario: {
    label: 'Estagiário(a)',
    permissions: { dashboard: 'view', agenda: 'view', pacientes: 'view', 'pacientes.contato': 'none', 'pacientes.documentos': 'none', 'pacientes.clinico': 'view', relatorios: 'none', financeiro: 'none', indicadores: 'none', marketing: 'none', salas: 'none', mensagens: 'none', scope: 'own' },
  },
  financeiro: {
    label: 'Financeiro / Contábil',
    permissions: { dashboard: 'none', agenda: 'none', pacientes: 'view', 'pacientes.contato': 'none', 'pacientes.documentos': 'view', 'pacientes.clinico': 'none', relatorios: 'none', financeiro: 'edit', indicadores: 'view', marketing: 'none', salas: 'view', mensagens: 'none', scope: 'all' },
  },
};

const RANK = { none: 0, view: 1, edit: 2 };

function sanitizePermissions(input) {
  const out = {};
  for (const p of PERMISSIONS) {
    const v = input && input[p.key];
    out[p.key] = p.levels.includes(v) ? v : 'none';
  }
  out.scope = input && input.scope === 'all' ? 'all' : 'own';
  return out;
}

function parsePerms(user) {
  if (!user) return {};
  if (user._perms) return user._perms;
  let p = {};
  try { p = JSON.parse(user.permissions || '{}'); } catch { p = {}; }
  user._perms = sanitizePermissions(p);
  return user._perms;
}

/** Retorna true se o usuário possui pelo menos o nível pedido. */
function can(user, key, level = 'view') {
  if (!user) return false;
  if (user.role === 'admin') return true;
  const p = parsePerms(user);
  return (RANK[p[key]] || 0) >= RANK[level];
}

const seesAll = (user) => user.role === 'admin' || parsePerms(user).scope === 'all';

function effectivePermissions(user) {
  if (user.role === 'admin') {
    const all = {};
    for (const p of PERMISSIONS) all[p.key] = p.levels[p.levels.length - 1];
    all.scope = 'all';
    return all;
  }
  return parsePerms(user);
}

module.exports = { PERMISSIONS, SCOPES, PRESETS, can, seesAll, sanitizePermissions, effectivePermissions };

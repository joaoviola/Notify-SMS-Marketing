#!/usr/bin/env node
/**
 * Redefine a senha de uma conta no Supabase local.
 *
 *   node scripts/redefinir-senha.mjs seu@email.com NovaSenha123
 *
 * Usa a service_role key do `supabase status`, por isso só funciona com o
 * ambiente local de pé. Serve para destravar o super admin sem depender de
 * e-mail de recuperação.
 */

import { execSync } from 'node:child_process';

const [email, senha] = process.argv.slice(2);

if (!email || !senha) {
  console.error('Uso: node scripts/redefinir-senha.mjs <email> <nova-senha>');
  process.exit(1);
}

if (senha.length < 8) {
  console.error('A senha precisa ter pelo menos 8 caracteres.');
  process.exit(1);
}

let status;
try {
  status = JSON.parse(execSync('npx supabase status -o json', { encoding: 'utf8' }));
} catch {
  console.error('Não consegui falar com o Supabase local. Rode `npx supabase start` antes.');
  process.exit(1);
}

const api = status.API_URL ?? 'http://127.0.0.1:54321';
const service = status.SERVICE_ROLE_KEY;

const cabecalhos = {
  apikey: service,
  Authorization: `Bearer ${service}`,
  'Content-Type': 'application/json',
};

// Acha o id da conta pelo e-mail
const lista = await fetch(`${api}/auth/v1/admin/users?page=1&per_page=200`, {
  headers: cabecalhos,
}).then((r) => r.json());

const conta = (lista.users ?? []).find(
  (u) => u.email?.toLowerCase() === email.toLowerCase(),
);

if (!conta) {
  console.error(`Não existe conta com o e-mail ${email}.`);
  console.error('Contas encontradas:', (lista.users ?? []).map((u) => u.email).join(', '));
  process.exit(1);
}

const resposta = await fetch(`${api}/auth/v1/admin/users/${conta.id}`, {
  method: 'PUT',
  headers: cabecalhos,
  body: JSON.stringify({ password: senha }),
});

if (!resposta.ok) {
  console.error('Falhou:', await resposta.text());
  process.exit(1);
}

// Confirma que a nova senha entra de verdade
const teste = await fetch(`${api}/auth/v1/token?grant_type=password`, {
  method: 'POST',
  headers: { apikey: status.ANON_KEY, 'Content-Type': 'application/json' },
  body: JSON.stringify({ email, password: senha }),
}).then((r) => r.json());

if (teste.access_token) {
  console.log(`Senha alterada e login confirmado para ${email}.`);
} else {
  console.error('A senha foi gravada, mas o login de teste falhou:', teste);
  process.exit(1);
}

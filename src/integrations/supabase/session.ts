// Quem é o usuário da sessão, sem bater na rede a cada pergunta.
//
// `auth.getUser()` faz um GET /auth/v1/user toda vez que é chamado. Como quase
// toda função de serviço precisava do id, uma única carga de página disparava
// dezenas dessas chamadas, o GoTrue aplicava rate limit e devolvia 403 — o
// supabase-js interpretava isso como sessão inválida e derrubava o login.
//
// `getSession()` lê do armazenamento local e só vai à rede quando o token
// expirou, que é o comportamento certo aqui.

import { supabase } from "@/integrations/supabase/client";
import type { User } from "@supabase/supabase-js";

/** Usuário da sessão atual, ou null se não há sessão. */
export const getSessionUser = async (): Promise<User | null> => {
  const { data, error } = await supabase.auth.getSession();
  if (error) {
    console.error('Erro ao ler a sessão:', error);
    return null;
  }
  return data.session?.user ?? null;
};

/** Id do usuário da sessão, ou null. */
export const getSessionUserId = async (): Promise<string | null> =>
  (await getSessionUser())?.id ?? null;

/**
 * Id do usuário, exigindo sessão. Use quando a operação não faz sentido
 * sem alguém autenticado.
 */
export const requireSessionUserId = async (): Promise<string> => {
  const id = await getSessionUserId();
  if (!id) throw new Error('Sessão expirada. Entre novamente.');
  return id;
};

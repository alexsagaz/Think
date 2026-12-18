import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { cookies } from "next/headers";
import { getSupabaseEnv, SupabaseConfigError } from "./env";

/** Cliente Supabase do servidor (Server Components, Server Actions e rotas). */
export async function createClient(): Promise<SupabaseClient> {
  const env = getSupabaseEnv();
  if (!env) throw new SupabaseConfigError();
  const cookieStore = await cookies();
  return createServerClient(env.url, env.key, {
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options);
        } catch {
          // Chamado a partir de um Server Component: o proxy renova a sessão.
        }
      },
    },
  });
}

/**
 * Usuária autenticada ou `null`. Usa `getClaims()`: o token é verificado no
 * próprio servidor com a chave pública (ES256) do projeto, que fica em cache,
 * sem uma ida ao Supabase Auth a cada requisição (decisão 53).
 */
export async function getCurrentUser(client: SupabaseClient): Promise<{ id: string; email: string | null } | null> {
  const { data, error } = await client.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims?.sub) return null;
  return { id: claims.sub, email: typeof claims.email === "string" ? claims.email : null };
}

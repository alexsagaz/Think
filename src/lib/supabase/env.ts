/**
 * Configuração do Supabase lida em tempo de execução, só no servidor.
 * (Variáveis NEXT_PUBLIC_* seriam congeladas no build; o app ainda não usa
 * cliente Supabase no navegador.)
 */
export interface SupabaseEnv {
  url: string;
  key: string;
}

export function getSupabaseEnv(): SupabaseEnv | null {
  const env = process.env;
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  return { url, key };
}

export class SupabaseConfigError extends Error {
  constructor() {
    super(
      "Supabase não configurado: defina SUPABASE_URL e SUPABASE_PUBLISHABLE_KEY (ou SUPABASE_ANON_KEY) no .env.local.",
    );
    this.name = "SupabaseConfigError";
  }
}

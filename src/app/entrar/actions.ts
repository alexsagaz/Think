"use server";

import type { AuthError } from "@supabase/supabase-js";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { createClient } from "@/lib/supabase/server";

export interface AuthFormState {
  error?: string;
  info?: string;
}

const credentialsSchema = z.object({
  email: z.email("Informe um e-mail válido."),
  password: z.string().min(8, "A senha precisa ter pelo menos 8 caracteres.").max(72),
});

function authMessage(error: AuthError): string {
  if (!error.status || error.name === "AuthRetryableFetchError") {
    return "Não foi possível conectar ao Supabase. Verifique a configuração (SUPABASE_URL) e a conexão.";
  }
  switch (error.code) {
    case "invalid_credentials":
      return "E-mail ou senha incorretos.";
    case "email_not_confirmed":
      return "Confirme seu e-mail pelo link enviado antes de entrar.";
    case "user_already_exists":
      return "Já existe uma conta com este e-mail.";
    case "weak_password":
      return "Senha fraca. Use uma senha mais longa e variada.";
    case "over_email_send_rate_limit":
      return "Limite de envio de e-mails atingido. Tente novamente mais tarde.";
    case "signup_disabled":
      return "Novos cadastros estão desativados.";
    case "email_address_invalid":
      return "E-mail inválido.";
    default:
      return `Não foi possível concluir (${error.code ?? error.status ?? "erro desconhecido"}).`;
  }
}

/** Só aceita caminhos internos (evita redirecionamento para outros sites). */
function safeNext(value: FormDataEntryValue | null): string {
  const next = typeof value === "string" ? value : "";
  return next.startsWith("/") && !next.startsWith("//") ? next : "/visao-geral";
}

function parseCredentials(formData: FormData) {
  return credentialsSchema.safeParse({ email: formData.get("email"), password: formData.get("password") });
}

export async function signInAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  if (!getSupabaseEnv()) return { error: "Supabase não configurado. Veja o README." };
  const parsed = parseCredentials(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword(parsed.data);
  if (error) return { error: authMessage(error) };
  redirect(safeNext(formData.get("proximo")));
}

export async function signUpAction(_prev: AuthFormState, formData: FormData): Promise<AuthFormState> {
  if (!getSupabaseEnv()) return { error: "Supabase não configurado. Veja o README." };
  const parsed = parseCredentials(formData);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Dados inválidos." };

  const h = await headers();
  const origin = process.env.SITE_URL || h.get("origin") || "";
  const supabase = await createClient();
  const { data, error } = await supabase.auth.signUp({
    ...parsed.data,
    options: { emailRedirectTo: origin ? `${origin}/auth/confirm?next=/hoje` : undefined },
  });
  if (error) return { error: authMessage(error) };
  if (data.session) redirect("/visao-geral");
  return { info: `Conta criada. Enviamos um link de confirmação para ${parsed.data.email}.` };
}

export async function signOutAction(): Promise<void> {
  if (getSupabaseEnv()) {
    const supabase = await createClient();
    await supabase.auth.signOut();
  }
  redirect("/entrar");
}

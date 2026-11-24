"use client";

import { useActionState, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { signInAction, signUpAction, type AuthFormState } from "./actions";

export function AuthForm({ next }: { next: string }) {
  const [mode, setMode] = useState<"entrar" | "cadastrar">("entrar");
  const [signInState, signIn, signingIn] = useActionState<AuthFormState, FormData>(signInAction, {});
  const [signUpState, signUp, signingUp] = useActionState<AuthFormState, FormData>(signUpAction, {});
  const state = mode === "entrar" ? signInState : signUpState;
  const pending = signingIn || signingUp;

  return (
    <form action={mode === "entrar" ? signIn : signUp} className="grid gap-4">
      <input type="hidden" name="proximo" value={next} />
      <div className="grid gap-1.5">
        <Label htmlFor="email">E-mail</Label>
        <Input id="email" name="email" type="email" autoComplete="email" required />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="password">Senha</Label>
        <Input
          id="password"
          name="password"
          type="password"
          autoComplete={mode === "entrar" ? "current-password" : "new-password"}
          minLength={8}
          required
        />
      </div>
      {state.error && (
        <p role="alert" className="text-sm text-destructive">
          {state.error}
        </p>
      )}
      {state.info && (
        <p role="status" className="text-sm text-emerald-700">
          {state.info}
        </p>
      )}
      <Button type="submit" disabled={pending}>
        {pending ? "Aguarde…" : mode === "entrar" ? "Entrar" : "Criar conta"}
      </Button>
      <button
        type="button"
        className="text-sm text-muted-foreground underline underline-offset-4"
        onClick={() => setMode(mode === "entrar" ? "cadastrar" : "entrar")}
      >
        {mode === "entrar" ? "Ainda não tenho conta" : "Já tenho conta"}
      </button>
    </form>
  );
}

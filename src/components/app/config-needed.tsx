export function ConfigNeeded() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-center gap-3 px-4 py-10">
      <h1 className="text-xl font-semibold">Configuração pendente</h1>
      <p className="text-sm text-muted-foreground">
        O app precisa de um projeto Supabase para guardar os dados. Crie o arquivo <code>.env.local</code> a partir do{" "}
        <code>.env.example</code> com <code>SUPABASE_URL</code> e <code>SUPABASE_PUBLISHABLE_KEY</code> (ou{" "}
        <code>SUPABASE_ANON_KEY</code>), aplique as migrations e reinicie o servidor.
      </p>
      <p className="text-sm text-muted-foreground">O passo a passo está no README.</p>
    </main>
  );
}

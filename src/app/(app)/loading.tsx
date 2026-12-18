/**
 * Tela de carregamento das áreas do app (decisão 53). Com ela, o Next
 * pré-carrega o esqueleto das rotas dinâmicas e a troca de aba responde na
 * hora, em vez de esperar o servidor terminar a página nova.
 */
export default function Loading() {
  return (
    <div className="mx-auto grid max-w-3xl grid-cols-[minmax(0,1fr)] gap-4" aria-busy="true" aria-live="polite">
      <span className="sr-only">Carregando…</span>
      <div className="h-8 w-40 animate-pulse rounded-md bg-secondary" />
      <div className="h-4 w-64 animate-pulse rounded bg-secondary" />
      <div className="grid gap-3 sm:grid-cols-2">
        <div className="h-24 animate-pulse rounded-lg bg-secondary" />
        <div className="h-24 animate-pulse rounded-lg bg-secondary" />
      </div>
      <div className="h-48 animate-pulse rounded-lg bg-secondary" />
    </div>
  );
}

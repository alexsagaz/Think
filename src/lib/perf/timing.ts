/**
 * Medição simples de tempo no servidor (decisão 53). Escreve uma linha
 * `[perf] rótulo 123ms` no log da função, sem dados pessoais, para comparar o
 * antes e o depois das mudanças de performance em produção.
 */
export async function timed<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const start = performance.now();
  try {
    return await fn();
  } finally {
    console.info(`[perf] ${label} ${Math.round(performance.now() - start)}ms`);
  }
}

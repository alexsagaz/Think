/**
 * Regras puras do ditado por voz (decisão 78): como juntar o trecho falado
 * ao texto que já está no campo.
 */

/** Junta o trecho ditado ao texto atual, com espaço e maiúscula no começo de frase. */
export function appendDictation(current: string, chunk: string, max = Infinity): string {
  let piece = chunk.replace(/\s+/g, " ").trim();
  if (!piece) return current;
  const base = current.replace(/[ \t]+$/, "");
  const startsSentence = base === "" || /[.!?\n]$/.test(base);
  if (startsSentence) piece = piece.charAt(0).toLocaleUpperCase("pt-BR") + piece.slice(1);
  const sep = base === "" || base.endsWith("\n") ? "" : " ";
  return (base + sep + piece).slice(0, max);
}

/** Exportação das notas em Markdown (decisão 64). Pura: sem rede nem navegador. */

export function noteSlug(title: string): string {
  const s = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60)
    .replace(/-$/, "");
  return s || "nota";
}

/** Arquivo `.md` da nota: título, endereço (se for link) e o texto. */
export function noteToMarkdown(d: { title: string; url: string | null; body: string }): string {
  return [`# ${d.title.trim() || "Sem título"}`, d.url ? `<${d.url}>` : null, d.body.trim() || null].filter(Boolean).join("\n\n") + "\n";
}

import { describe, expect, it } from "vitest";
import { noteSlug, noteToMarkdown } from "./export";

describe("exportação .md", () => {
  it("nome do arquivo sem acento nem símbolos", () => {
    expect(noteSlug("Ideias de Reels: bordado & crochê!")).toBe("ideias-de-reels-bordado-croche");
    expect(noteSlug("???")).toBe("nota");
  });

  it("título, endereço e texto, nessa ordem", () => {
    expect(noteToMarkdown({ title: "Site", url: "https://exemplo.com", body: "Ler depois." })).toBe("# Site\n\n<https://exemplo.com>\n\nLer depois.\n");
    expect(noteToMarkdown({ title: "Só título", url: null, body: "  " })).toBe("# Só título\n");
  });
});

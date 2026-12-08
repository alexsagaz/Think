import { describe, expect, it } from "vitest";
import { orderPair, plainExcerpt } from "./notes";

describe("notas: trecho sem marcação", () => {
  it("tira títulos, listas, links, ênfase e blocos de código", () => {
    const md = "# Título\n\n- item **forte**\n- [x] feito\n\nVeja [o site](https://exemplo.com).\n\n```js\nconst a = 1;\n```\n> citação";
    expect(plainExcerpt(md)).toBe("Título item forte feito Veja o site. citação");
  });

  it("corta textos longos com reticências", () => {
    const r = plainExcerpt("palavra ".repeat(100), 30);
    expect(r.length).toBeLessThanOrEqual(30);
    expect(r.endsWith("…")).toBe(true);
  });
});

describe("ligações: par em ordem fixa", () => {
  const nota = { type: "nota" as const, id: "11111111-1111-4111-8111-111111111111" };
  const projeto = { type: "projeto" as const, id: "00000000-0000-4000-8000-000000000000" };

  it("a ordem não depende de quem pediu a ligação", () => {
    expect(orderPair(nota, projeto)).toEqual(orderPair(projeto, nota));
    expect(orderPair(nota, projeto)[0]).toEqual(nota);
  });
});

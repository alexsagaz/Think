import { describe, expect, it } from "vitest";
import { appendDictation } from "./dictation";

describe("appendDictation", () => {
  it("campo vazio: começa com maiúscula", () => {
    expect(appendDictation("", "ligar para o dentista")).toBe("Ligar para o dentista");
  });
  it("continua a frase com espaço, sem maiúscula", () => {
    expect(appendDictation("Comprar linha", "verde e rosa")).toBe("Comprar linha verde e rosa");
  });
  it("depois de ponto ou quebra de linha, nova frase", () => {
    expect(appendDictation("Feito.", "amanhã cedo")).toBe("Feito. Amanhã cedo");
    expect(appendDictation("Lista\n", "papel kraft")).toBe("Lista\nPapel kraft");
  });
  it("ignora trecho vazio e respeita o limite", () => {
    expect(appendDictation("abc", "   ")).toBe("abc");
    expect(appendDictation("", "abcdef", 3)).toBe("Abc");
  });
});

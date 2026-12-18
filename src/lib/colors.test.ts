import { describe, expect, it } from "vitest";
import { colorHex, colorLabel, isValidColor, PALETTE_NAMES } from "./colors";

describe("cores", () => {
  it("aceita nomes da paleta e #rrggbb, recusa o resto", () => {
    expect(PALETTE_NAMES.length).toBe(19);
    expect(isValidColor("lavanda")).toBe(true);
    expect(isValidColor("#a1b2c3")).toBe(true);
    expect(isValidColor("#abc")).toBe(false);
    expect(isValidColor("roxo")).toBe(false);
    expect(isValidColor("toString")).toBe(false);
  });
  it("converte para hexadecimal e nomeia", () => {
    expect(colorHex("rosa")).toBe("#FB78A5");
    expect(colorHex("#a1b2c3")).toBe("#A1B2C3");
    expect(colorHex(null)).toBe("#D6D3C4");
    expect(colorLabel("ceu")).toBe("Céu");
    expect(colorLabel("#a1b2c3")).toBe("Personalizada (#A1B2C3)");
  });
});

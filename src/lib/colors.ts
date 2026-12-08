/**
 * Cores de áreas e projetos (decisão 79): uma paleta com nome e, além dela,
 * qualquer cor personalizada no formato #rrggbb. Mesma regra do banco
 * (`public.cor_valida`).
 */

export const PALETTE = {
  terracota: { label: "Terracota", hex: "#FF7F1F" },
  salvia: { label: "Sálvia", hex: "#BAC841" },
  ocre: { label: "Ocre", hex: "#FFC21A" },
  ameixa: { label: "Ameixa", hex: "#E0245E" },
  ardosia: { label: "Ardósia", hex: "#2B3A0E" },
  petroleo: { label: "Petróleo", hex: "#7A840B" },
  rosa: { label: "Rosa antigo", hex: "#FB78A5" },
  areia: { label: "Areia", hex: "#FFC8D7" },
  musgo: { label: "Musgo", hex: "#A3AE2C" },
  lavanda: { label: "Lavanda", hex: "#B9A2F0" },
  ceu: { label: "Céu", hex: "#7CC4F0" },
  menta: { label: "Menta", hex: "#7FD8B0" },
  coral: { label: "Coral", hex: "#FF8A73" },
  vinho: { label: "Vinho", hex: "#8C1C3A" },
  grafite: { label: "Grafite", hex: "#4A4A48" },
  pessego: { label: "Pêssego", hex: "#FFB48A" },
  azul: { label: "Azul", hex: "#2F6BD6" },
  mostarda: { label: "Mostarda", hex: "#C99A00" },
  verde: { label: "Verde", hex: "#3E8E41" },
} as const;

export type PaletteName = keyof typeof PALETTE;
export const PALETTE_NAMES = Object.keys(PALETTE) as PaletteName[];

const HEX = /^#[0-9a-fA-F]{6}$/;

export const isPaletteName = (c: string): c is PaletteName => Object.hasOwn(PALETTE, c);

/** Cor aceita: nome da paleta ou #rrggbb. */
export function isValidColor(c: string): boolean {
  return isPaletteName(c) || HEX.test(c);
}

/** Valor hexadecimal para desenhar a cor (cinza neutro se algo inesperado chegar). */
export function colorHex(c: string | null | undefined): string {
  if (!c) return "#D6D3C4";
  if (isPaletteName(c)) return PALETTE[c].hex;
  return HEX.test(c) ? c.toUpperCase() : "#D6D3C4";
}

/** Nome para leitores de tela e listas. */
export function colorLabel(c: string): string {
  return isPaletteName(c) ? PALETTE[c].label : `Personalizada (${c.toUpperCase()})`;
}

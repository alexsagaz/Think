import { describe, expect, it } from "vitest";
import { applyListPatch, applyPending } from "./optimistic";

const items = [
  { id: "a", title: "Bordar", done: false },
  { id: "b", title: "Editar reel", done: false },
];

describe("applyListPatch", () => {
  it("muda só o item indicado e mantém a ordem", () => {
    const next = applyListPatch(items, { id: "b", change: { done: true } });
    expect(next).toEqual([items[0], { id: "b", title: "Editar reel", done: true }]);
  });

  it("remove o item indicado", () => {
    expect(applyListPatch(items, { id: "a", remove: true }).map((i) => i.id)).toEqual(["b"]);
  });

  it("não altera a lista original (o React precisa dela para desfazer)", () => {
    applyListPatch(items, { id: "a", change: { done: true } });
    applyListPatch(items, { id: "a", remove: true });
    expect(items[0]!.done).toBe(false);
    expect(items).toHaveLength(2);
  });

  it("ignora id inexistente", () => {
    expect(applyListPatch(items, { id: "x", change: { done: true } })).toEqual(items);
    expect(applyListPatch(items, { id: "x", remove: true })).toEqual(items);
  });
});

describe("applyPending", () => {
  it("marca e desmarca um item sem afetar os outros", () => {
    const one = applyPending(new Set(), { id: "a", on: true });
    const two = applyPending(one, { id: "b", on: true });
    expect([...two].sort()).toEqual(["a", "b"]);
    expect([...applyPending(two, { id: "a", on: false })]).toEqual(["b"]);
    expect([...one]).toEqual(["a"]);
  });
});

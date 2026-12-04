import { describe, expect, it } from "vitest";
import { HierarquiaError, validarPai } from "@/server/domain/hierarchy";

const b = "board1";
describe("hierarquia", () => {
  it("aceita vínculos válidos", () => {
    expect(() => validarPai({ tipo: "FEATURE", boardId: b }, { tipo: "EPIC", boardId: b })).not.toThrow();
    expect(() => validarPai({ tipo: "USER_STORY", boardId: b }, { tipo: "FEATURE", boardId: b })).not.toThrow();
    expect(() => validarPai({ tipo: "TASK", boardId: b }, { tipo: "USER_STORY", boardId: b })).not.toThrow();
    expect(() => validarPai({ tipo: "BUG", boardId: b }, { tipo: "USER_STORY", boardId: b })).not.toThrow();
  });
  it("aceita item sem pai (ex.: Bug solto)", () => {
    expect(() => validarPai({ tipo: "BUG", boardId: b }, null)).not.toThrow();
  });
  it("recusa pai que não é do nível imediatamente acima", () => {
    expect(() => validarPai({ tipo: "USER_STORY", boardId: b }, { tipo: "EPIC", boardId: b })).toThrow(HierarquiaError);
    expect(() => validarPai({ tipo: "TASK", boardId: b }, { tipo: "FEATURE", boardId: b })).toThrow(HierarquiaError);
    expect(() => validarPai({ tipo: "EPIC", boardId: b }, { tipo: "EPIC", boardId: b })).toThrow(HierarquiaError);
    expect(() => validarPai({ tipo: "BUG", boardId: b }, { tipo: "TASK", boardId: b })).toThrow(HierarquiaError);
  });
  it("recusa pai de outro board", () => {
    expect(() => validarPai({ tipo: "FEATURE", boardId: b }, { tipo: "EPIC", boardId: "outro" })).toThrow(HierarquiaError);
  });
});

import { describe, expect, it } from "vitest";
import { avaliarFormula, validarFormula } from "@/server/domain/formula";
import { progresso, contarFilhos } from "@/server/domain/progress";
import { normalizar, vazio } from "@/server/domain/valores";

describe("progresso", () => {
  it("calcula a partir dos filhos concluídos", () => {
    const f = [{ tipo: "USER_STORY", categoria: "CONCLUIDO" }, { tipo: "USER_STORY", categoria: "CONCLUIDO" }, { tipo: "USER_STORY", categoria: "CONCLUIDO" },
      { tipo: "USER_STORY", categoria: "PENDENTE" }, { tipo: "USER_STORY", categoria: "EM_PROGRESSO" }, { tipo: "USER_STORY", categoria: "PENDENTE" }] as const;
    expect(progresso([...f])).toBe(50);
    expect(progresso([])).toBe(0);
  });
  it("conta por tipo", () => {
    const f = [{ tipo: "TASK", categoria: "CONCLUIDO" }, { tipo: "TASK", categoria: "PENDENTE" }, { tipo: "BUG", categoria: "PENDENTE" }] as const;
    expect(contarFilhos([...f], "TASK")).toEqual({ total: 2, concluidos: 1 });
    expect(contarFilhos([...f], "BUG")).toEqual({ total: 1, concluidos: 0 });
  });
});

describe("fórmula", () => {
  const vals: Record<string, string | null> = { "Data de entrega": "2026-01-10", Status: "Em andamento" };
  const r = (c: string) => vals[c] ?? null;
  const expr = '[Data de entrega] < HOJE() E [Status] != "Concluído"';
  it("prazo estourado", () => {
    expect(avaliarFormula(expr, r, "2026-02-01")).toBe(true);
    expect(avaliarFormula(expr, r, "2026-01-01")).toBe(false);
    expect(avaliarFormula(expr, (c) => (c === "Status" ? "Concluído" : "2026-01-10"), "2026-02-01")).toBe(false);
  });
  it("aritmética e precedência", () => {
    expect(avaliarFormula("1 + 2 * 3", () => null)).toBe(7);
    expect(avaliarFormula("(1 + 2) * 3", () => null)).toBe(9);
    expect(avaliarFormula("NAO 1 > 2 OU 0 > 1", () => null)).toBe(true);
  });
  it("data vazia não estoura", () => expect(avaliarFormula(expr, (c) => (c === "Status" ? "x" : null), "2026-02-01")).toBe(false));
  it("valida sintaxe", () => {
    expect(validarFormula("1 +")).not.toBeNull();
    expect(validarFormula("[a] > 1")).toBeNull();
  });
});

describe("valores", () => {
  it("vazio", () => { expect(vazio("TEXTO_CURTO", "  ")).toBe(true); expect(vazio("CHECKBOX", false)).toBe(false); expect(vazio("MULTISSELECAO", [])).toBe(true); });
  it("normaliza", () => {
    expect(normalizar("NUMERO", {}, "3,5")).toEqual({ ok: true, valor: 3.5 });
    expect(normalizar("LISTA", { opcoes: ["Alta"] }, "Baixa").ok).toBe(false);
    expect(normalizar("URL", {}, "xx").ok).toBe(false);
    expect(normalizar("DATA", {}, "2026-12-01")).toEqual({ ok: true, valor: "2026-12-01" });
  });
});

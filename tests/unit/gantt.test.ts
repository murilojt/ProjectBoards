import { describe, expect, it } from "vitest";
import { addDias, contarAtrasos, diasDeAtraso, spanDe, progressoGantt, type NoGantt } from "@/lib/gantt";

const n = (id: string, tipo: NoGantt["tipo"], parentId: string | null, inicio: string | null, entrega: string | null, categoria = "PENDENTE"): NoGantt =>
  ({ id, codigo: id, tipo, titulo: id, parentId, resp: null, categoria, inicio, entrega });
const nos = [
  n("e", "EPIC", null, "2020-01-01", "2020-01-02"),
  n("f", "FEATURE", "e", null, null),
  n("s1", "USER_STORY", "f", "2026-12-01", "2026-12-10"),
  n("s2", "USER_STORY", "f", null, null),
  n("t1", "TASK", "s2", "2026-12-15", "2026-12-20"),
  n("t2", "TASK", "s2", "2026-12-18", "2026-12-30", "CONCLUIDO"),
  n("b", "BUG", "s1", "2030-01-01", "2030-02-01"),
];
const filhosDe = (id: string) => nos.filter((x) => x.parentId === id);
const por = (id: string) => nos.find((x) => x.id === id)!;

describe("gantt", () => {
  it("Epic e Feature são calculados pelos filhos (ignora datas próprias e bugs)", () => {
    expect(spanDe(por("f"), filhosDe)).toEqual({ ini: "2026-12-01", fim: "2026-12-30", derivado: true });
    expect(spanDe(por("e"), filhosDe)).toEqual({ ini: "2026-12-01", fim: "2026-12-30", derivado: true });
  });
  it("Story sem datas usa as tasks; com datas usa as próprias", () => {
    expect(spanDe(por("s1"), filhosDe)).toEqual({ ini: "2026-12-01", fim: "2026-12-10", derivado: false });
    expect(spanDe(por("s2"), filhosDe)).toEqual({ ini: "2026-12-15", fim: "2026-12-30", derivado: true });
  });
  it("sem nenhuma data → sem barra", () => {
    expect(spanDe(n("x", "TASK", null, null, null), () => [])).toBeNull();
  });
  it("só uma data vira marco de 1 dia", () => {
    expect(spanDe(n("x", "TASK", null, null, "2026-12-05"), () => [])).toEqual({ ini: "2026-12-05", fim: "2026-12-05", derivado: false });
  });
  it("atraso: entrega passada e não concluída", () => {
    const t = por("t1");
    expect(diasDeAtraso(t, spanDe(t, filhosDe), "2026-12-23")).toBe(3);
    expect(diasDeAtraso(t, spanDe(t, filhosDe), "2026-12-20")).toBe(0);
    const c = por("t2");
    expect(diasDeAtraso(c, spanDe(c, filhosDe), "2027-02-01")).toBe(0);
  });
  it("conta atrasos abaixo de Epic/Feature", () => {
    expect(contarAtrasos(por("e"), nos, "2026-12-25")).toBe(2); // s1 atrasada + t1 atrasada
    expect(contarAtrasos(por("e"), nos, "2026-12-05")).toBe(0);
  });
  it("progresso", () => {
    expect(progressoGantt(por("s2"), filhosDe)).toBe(50);
    expect(progressoGantt(por("t2"), filhosDe)).toBe(100);
    expect(addDias("2026-12-30", 2)).toBe("2027-01-01");
  });
});

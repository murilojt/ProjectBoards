/** Lógica pura do Gantt (datas ISO "AAAA-MM-DD"). Sem dependências de servidor. */
export type TipoGantt = "EPIC" | "FEATURE" | "USER_STORY" | "TASK" | "BUG";
export type NoGantt = {
  id: string; codigo: string; tipo: TipoGantt; titulo: string; parentId: string | null;
  resp: { nome: string; cor: string } | null; categoria: string; inicio: string | null; entrega: string | null;
};
export type Span = { ini: string; fim: string; derivado: boolean };

const DIA = 86400000;
export const paraMs = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
export const diffDias = (a: string, b: string) => Math.round((paraMs(b) - paraMs(a)) / DIA);
export const addDias = (iso: string, n: number) => new Date(paraMs(iso) + n * DIA).toISOString().slice(0, 10);
/** Data de hoje no fuso local (AAAA-MM-DD). */
export const hojeISO = () => new Date().toLocaleDateString("sv-SE");

function proprio(n: NoGantt): Span | null {
  if (!n.inicio && !n.entrega) return null;
  const ini = n.inicio ?? n.entrega!, fim = n.entrega ?? n.inicio!;
  return ini <= fim ? { ini, fim, derivado: false } : { ini: fim, fim: ini, derivado: false };
}

/**
 * Datas de um item. Epic e Feature são calculados pelos filhos (menor início, maior entrega);
 * sem filhos datados, usam as datas próprias. User Story usa as próprias e, se não tiver, as das Tasks.
 */
export function spanDe(n: NoGantt, filhosDe: (id: string) => NoGantt[]): Span | null {
  const filhos = () => filhosDe(n.id).filter((f) => f.tipo !== "BUG").map((f) => spanDe(f, filhosDe)).filter((s): s is Span => !!s);
  const juntar = (l: Span[]): Span | null => (l.length ? { ini: l.reduce((m, s) => (s.ini < m ? s.ini : m), l[0]!.ini), fim: l.reduce((m, s) => (s.fim > m ? s.fim : m), l[0]!.fim), derivado: true } : null);
  if (n.tipo === "EPIC" || n.tipo === "FEATURE") return juntar(filhos()) ?? proprio(n);
  if (n.tipo === "USER_STORY") return proprio(n) ?? juntar(filhos());
  return proprio(n);
}

/** Atrasado: tem data de entrega no passado e não está concluído (só itens-folha ou com datas próprias). */
export function diasDeAtraso(n: NoGantt, span: Span | null, hoje = hojeISO()): number {
  if (!span || n.categoria === "CONCLUIDO" || (n.tipo !== "TASK" && n.tipo !== "USER_STORY")) return 0;
  return span.fim < hoje ? diffDias(span.fim, hoje) : 0;
}

/** Quantos itens (Task/Story) em atraso existem abaixo (ou no próprio item). */
export function contarAtrasos(n: NoGantt, todos: NoGantt[], hoje = hojeISO()): number {
  const filhosDe = (id: string) => todos.filter((x) => x.parentId === id);
  const rec = (x: NoGantt): number => {
    const proprioAtraso = diasDeAtraso(x, spanDe(x, filhosDe), hoje) > 0 ? 1 : 0;
    const filhos = filhosDe(x.id).filter((f) => f.tipo !== "BUG");
    // Story atrasada com tasks atrasadas conta as tasks (mais específico)
    const dosFilhos = filhos.reduce((s, f) => s + rec(f), 0);
    return x.tipo === "USER_STORY" && dosFilhos > 0 ? dosFilhos : proprioAtraso + dosFilhos;
  };
  return rec(n);
}

/** Progresso 0–100: itens com filhos usam os filhos concluídos; folhas, concluído = 100. */
export function progressoGantt(n: NoGantt, filhosDe: (id: string) => NoGantt[]): number {
  const f = filhosDe(n.id).filter((x) => x.tipo !== "BUG" || n.tipo === "USER_STORY");
  if (!f.length) return n.categoria === "CONCLUIDO" ? 100 : 0;
  return Math.round((f.filter((x) => x.categoria === "CONCLUIDO").length / f.length) * 100);
}

import { avaliarFormula, type Valor } from "@/server/domain/formula";
import { formatarMoeda, type ConfigCampo } from "@/server/domain/valores";
import { contarFilhos, progresso } from "@/server/domain/progress";
import type { ItemResumo } from "@/server/services/workItems";
import type { SecaoDoForm, CampoDoForm } from "@/server/services/fields";
import type { TipoCard } from "@prisma/client";

export type Pessoa = { id: string; nome: string; cor: string };
export type FilhoData = { id: string; codigo: string; tipo: TipoCard; titulo: string; concluido: boolean; statusNome: string; resp: Pessoa | null };
export type Chip = { id: string; nome: string; texto: string; tom: "alta" | "media" | "baixa" | "neutro" | "alerta" };
export type CardData = {
  id: string; codigo: string; numero: number; tipo: TipoCard; titulo: string; columnId: string; categoria: string;
  parent: { id: string; codigo: string; tipo: TipoCard; titulo: string } | null;
  responsaveis: Pessoa[]; chips: Chip[]; filhos: FilhoData[]; pct: number;
  prioridade: string | null; valores: Record<string, unknown>;
};

const toneDe = (v: string): Chip["tom"] => (v === "Alta" ? "alta" : v === "Média" ? "media" : v === "Baixa" ? "baixa" : "neutro");

export function valorLegivel(campo: CampoDoForm, v: unknown, pessoas: Pessoa[]): string {
  if (v === null || v === undefined || v === "") return "";
  switch (campo.tipoDado) {
    case "MOEDA": return formatarMoeda(Number(v), campo.config);
    case "DATA": return String(v).split("-").reverse().join("/");
    case "CHECKBOX": return v ? "Sim" : "Não";
    case "MULTISSELECAO": return (v as string[]).join(", ");
    case "USUARIO": return pessoas.find((p) => p.id === v)?.nome ?? "";
    case "NUMERO": return campo.chaveSistema === "story_points" ? `${v} pts` : String(v);
    default: return String(v);
  }
}

/** Avalia um campo Fórmula para um item. */
export function calcularFormula(campo: CampoDoForm, item: { columnNome: string; valores: Record<string, unknown> }, todos: CampoDoForm[]): Valor {
  try {
    return avaliarFormula(campo.config.expressao ?? "", (nome) => {
      if (nome === "Status") return item.columnNome;
      const f = todos.find((c) => c.nome === nome);
      return f ? ((item.valores[f.id] as Valor) ?? null) : null;
    });
  } catch { return null; }
}

export function montarCard(
  codigoPrefixo: string, item: ItemResumo | (ItemResumo & { filhos?: never }), filhos: ItemResumo["filhos"],
  form: SecaoDoForm[], pessoas: Pessoa[],
): CardData {
  const valores: Record<string, unknown> = Object.fromEntries(item.values.map((v) => [v.fieldId, v.valor]));
  const campos = form.flatMap((s) => s.campos);
  const chips: Chip[] = [];
  for (const c of campos) {
    if (!c.visivelNoCard || !c.visivelNoFormulario || c.chaveSistema === "status" || c.chaveSistema === "responsavel") continue;
    if (c.tipoDado === "FORMULA") {
      const r = calcularFormula(c, { columnNome: item.column.nome, valores }, campos);
      if (r === true) chips.push({ id: c.id, nome: c.nome, texto: c.nome, tom: "alerta" });
      else if (r !== false && r !== null) chips.push({ id: c.id, nome: c.nome, texto: `${c.nome}: ${r}`, tom: "neutro" });
      continue;
    }
    const txt = valorLegivel(c, valores[c.id], pessoas);
    if (txt) chips.push({ id: c.id, nome: c.nome, texto: txt, tom: c.chaveSistema === "prioridade" ? toneDe(txt) : "neutro" });
  }
  const prio = campos.find((c) => c.chaveSistema === "prioridade");
  return {
    id: item.id, numero: item.numero, codigo: `${codigoPrefixo}-${item.numero}`, tipo: item.tipo, titulo: item.titulo,
    columnId: item.columnId, categoria: item.column.categoriaStatus,
    parent: item.parent ? { id: item.parent.id, codigo: `${codigoPrefixo}-${item.parent.numero}`, tipo: item.parent.tipo, titulo: item.parent.titulo } : null,
    responsaveis: item.assignees.map((a) => ({ id: a.user.id, nome: a.user.nome, cor: a.user.avatarCor })),
    chips, pct: progresso(filhos.map((f) => ({ tipo: f.tipo, categoria: f.column.categoriaStatus }))),
    filhos: filhos.map((f) => ({
      id: f.id, codigo: `${codigoPrefixo}-${f.numero}`, tipo: f.tipo, titulo: f.titulo, concluido: f.column.categoriaStatus === "CONCLUIDO",
      statusNome: f.column.nome,
      resp: f.assignees[0] ? { id: f.assignees[0].user.id, nome: f.assignees[0].user.nome, cor: f.assignees[0].user.avatarCor } : null,
    })),
    prioridade: prio ? ((valores[prio.id] as string) ?? null) : null,
    valores,
  };
}

export { contarFilhos };
export type { ConfigCampo };

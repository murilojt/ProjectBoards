import type { CategoriaStatus, TipoCard } from "@prisma/client";

export type FilhoResumo = { tipo: TipoCard; categoria: CategoriaStatus };

export function contarFilhos(filhos: FilhoResumo[], tipo?: TipoCard) {
  const lista = tipo ? filhos.filter((f) => f.tipo === tipo) : filhos;
  const concluidos = lista.filter((f) => f.categoria === "CONCLUIDO").length;
  return { total: lista.length, concluidos };
}

/** Progresso em % (0–100) a partir dos filhos diretos concluídos. Sem filhos = 0. */
export function progresso(filhos: FilhoResumo[]): number {
  const { total, concluidos } = contarFilhos(filhos);
  return total === 0 ? 0 : Math.round((concluidos / total) * 100);
}

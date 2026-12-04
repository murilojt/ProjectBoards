import type { TipoCard } from "@prisma/client";

/** Tipos de pai permitidos para cada tipo de card. */
export const PAIS_PERMITIDOS: Record<TipoCard, TipoCard[]> = {
  EPIC: [],
  FEATURE: ["EPIC"],
  USER_STORY: ["FEATURE"],
  TASK: ["USER_STORY"],
  BUG: ["USER_STORY"],
};

/** Bug pode existir sem pai; os demais (exceto Epic) devem ter pai? Não: o pai é sempre opcional na criação. */
export const FILHOS_PERMITIDOS: Record<TipoCard, TipoCard[]> = {
  EPIC: ["FEATURE"],
  FEATURE: ["USER_STORY"],
  USER_STORY: ["TASK", "BUG"],
  TASK: [],
  BUG: [],
};

export function podeSerPai(tipoFilho: TipoCard, tipoPai: TipoCard): boolean {
  return PAIS_PERMITIDOS[tipoFilho].includes(tipoPai);
}

export class HierarquiaError extends Error {}

/**
 * Valida o vínculo pai/filho. Regra de board isolada aqui: por ora pai e filho
 * precisam estar no mesmo board; para liberar vínculo entre boards basta remover o teste.
 */
export function validarPai(
  filho: { tipo: TipoCard; boardId: string },
  pai: { tipo: TipoCard; boardId: string } | null,
) {
  if (!pai) return;
  if (!podeSerPai(filho.tipo, pai.tipo)) {
    throw new HierarquiaError(`Um(a) ${filho.tipo} não pode ter ${pai.tipo} como pai.`);
  }
  if (filho.boardId !== pai.boardId) {
    throw new HierarquiaError("O item pai precisa estar no mesmo board.");
  }
}

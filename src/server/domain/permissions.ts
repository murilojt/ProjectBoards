import type { Papel } from "@prisma/client";

export class PermissaoError extends Error {
  status = 403;
}

export type Acao =
  | "board:criar" | "board:editar" | "board:excluir"
  | "coluna:gerenciar"
  | "card:ver" | "card:editar" | "card:comentar"
  | "campo:gerenciar" | "campo:excluir"
  | "usuario:gerenciar";

const MATRIZ: Record<Papel, Acao[]> = {
  ADMIN: [
    "board:criar", "board:editar", "board:excluir", "coluna:gerenciar",
    "card:ver", "card:editar", "card:comentar", "campo:gerenciar", "campo:excluir", "usuario:gerenciar",
  ],
  MEMBRO: ["board:criar", "board:editar", "coluna:gerenciar", "card:ver", "card:editar", "card:comentar"],
  LEITOR: ["card:ver"],
};

export function pode(papel: Papel, acao: Acao): boolean {
  return MATRIZ[papel].includes(acao);
}

export function exigir(papel: Papel, acao: Acao) {
  if (!pode(papel, acao)) throw new PermissaoError("Você não tem permissão para esta ação.");
}

/** Papel efetivo no board: o mais restritivo entre o papel global e o do board (admin global sempre vale). */
export function papelEfetivo(global: Papel, noBoard: Papel | null): Papel {
  if (global === "ADMIN") return "ADMIN";
  if (!noBoard) return global;
  const ordem: Papel[] = ["LEITOR", "MEMBRO", "ADMIN"];
  return ordem[Math.min(ordem.indexOf(global), ordem.indexOf(noBoard))];
}

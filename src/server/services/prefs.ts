import { db } from "@/server/db";
import { obterBoard } from "./boards";
import type { SessaoUsuario } from "@/server/auth/config";
import type { TipoCard } from "@prisma/client";

export async function obterPreferencia(user: SessaoUsuario, boardId: string) {
  return (await db.userBoardPreference.findUnique({ where: { userId_boardId: { userId: user.id, boardId } } }))
    ?? { userId: user.id, boardId, nivelSelecionado: "USER_STORY" as TipoCard, visao: "board", filhosExpandidos: true, filtros: {} };
}

export async function salvarPreferencia(
  user: SessaoUsuario, boardId: string,
  patch: { nivelSelecionado?: "EPIC" | "FEATURE" | "USER_STORY"; visao?: "board" | "lista" | "gantt"; filhosExpandidos?: boolean },
) {
  await obterBoard(user, boardId);
  await db.userBoardPreference.upsert({
    where: { userId_boardId: { userId: user.id, boardId } }, update: patch, create: { userId: user.id, boardId, ...patch },
  });
}

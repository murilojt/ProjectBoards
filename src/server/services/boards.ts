import { db } from "@/server/db";
import { exigir, papelEfetivo } from "@/server/domain/permissions";
import { boardSchema, boardUpdateSchema } from "@/lib/schemas";
import { COLUNAS_PADRAO } from "@/lib/tipos";
import { NaoEncontradoError, ValidacaoError } from "./errors";
import type { SessaoUsuario } from "@/server/auth/config";
import type { Papel } from "@prisma/client";

/** Boards visíveis: admin vê todos; demais veem os que criaram ou onde são membros. */
export async function listarBoards(user: SessaoUsuario) {
  return db.board.findMany({
    where: {
      archivedAt: null,
      ...(user.papel === "ADMIN" ? {} : { OR: [{ criadoPorId: user.id }, { members: { some: { userId: user.id } } }] }),
    },
    orderBy: { createdAt: "asc" },
  });
}

/** Retorna o board e o papel efetivo do usuário nele, ou lança 404 se não tiver acesso. */
export async function obterBoard(user: SessaoUsuario, boardId: string) {
  const board = await db.board.findFirst({
    where: { id: boardId, archivedAt: null },
    include: { columns: { orderBy: { ordem: "asc" } }, members: true },
  });
  if (!board) throw new NaoEncontradoError("Board não encontrado.");
  const membro = board.members.find((m) => m.userId === user.id);
  if (user.papel !== "ADMIN" && !membro && board.criadoPorId !== user.id) {
    throw new NaoEncontradoError("Board não encontrado.");
  }
  const papel: Papel = papelEfetivo(user.papel, membro?.papel ?? null);
  return { board, papel };
}

export async function criarBoard(user: SessaoUsuario, entrada: unknown) {
  exigir(user.papel, "board:criar");
  const d = boardSchema.parse(entrada);
  if (await db.board.findUnique({ where: { prefixo: d.prefixo } })) {
    throw new ValidacaoError(`O prefixo ${d.prefixo} já está em uso.`);
  }
  return db.board.create({
    data: {
      ...d,
      criadoPorId: user.id,
      members: { create: { userId: user.id, papel: "MEMBRO" } },
      columns: { create: COLUNAS_PADRAO.map((c, i) => ({ ...c, ordem: i })) },
    },
  });
}

export async function editarBoard(user: SessaoUsuario, boardId: string, entrada: unknown) {
  const { papel } = await obterBoard(user, boardId);
  exigir(papel, "board:editar");
  return db.board.update({ where: { id: boardId }, data: boardUpdateSchema.parse(entrada) });
}

/** Exclusão = arquivamento (reversível). Só administrador. */
export async function excluirBoard(user: SessaoUsuario, boardId: string) {
  const { papel } = await obterBoard(user, boardId);
  exigir(papel, "board:excluir");
  return db.board.update({ where: { id: boardId }, data: { archivedAt: new Date() } });
}

export type ConfigBoard = { mostrarPai?: boolean; mostrarProgresso?: boolean };

export function lerConfig(board: { configuracoes: unknown }): Required<ConfigBoard> {
  const c = (board.configuracoes ?? {}) as ConfigBoard;
  return { mostrarPai: c.mostrarPai ?? true, mostrarProgresso: c.mostrarProgresso ?? true };
}

export async function definirConfigBoard(user: SessaoUsuario, boardId: string, patch: ConfigBoard) {
  const { board, papel } = await obterBoard(user, boardId);
  exigir(papel, "board:editar");
  await db.board.update({ where: { id: boardId }, data: { configuracoes: { ...lerConfig(board), ...patch } } });
}

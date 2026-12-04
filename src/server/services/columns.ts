import { db } from "@/server/db";
import { exigir } from "@/server/domain/permissions";
import { colunaSchema } from "@/lib/schemas";
import { obterBoard } from "./boards";
import { NaoEncontradoError, ValidacaoError } from "./errors";
import type { SessaoUsuario } from "@/server/auth/config";

async function acesso(user: SessaoUsuario, boardId: string) {
  const { papel } = await obterBoard(user, boardId);
  exigir(papel, "coluna:gerenciar");
}

export async function criarColuna(user: SessaoUsuario, boardId: string, entrada: unknown) {
  await acesso(user, boardId);
  const d = colunaSchema.parse(entrada);
  const ultima = await db.column.aggregate({ where: { boardId }, _max: { ordem: true } });
  return db.column.create({ data: { ...d, boardId, ordem: (ultima._max.ordem ?? -1) + 1 } });
}

export async function editarColuna(user: SessaoUsuario, boardId: string, colunaId: string, entrada: unknown) {
  await acesso(user, boardId);
  const col = await db.column.findFirst({ where: { id: colunaId, boardId } });
  if (!col) throw new NaoEncontradoError("Coluna não encontrada.");
  return db.column.update({ where: { id: colunaId }, data: colunaSchema.parse(entrada) });
}

/** Reordena: recebe a lista completa de ids na nova ordem. */
export async function reordenarColunas(user: SessaoUsuario, boardId: string, ids: string[]) {
  await acesso(user, boardId);
  const atuais = await db.column.findMany({ where: { boardId }, select: { id: true } });
  if (ids.length !== atuais.length || !atuais.every((c) => ids.includes(c.id))) {
    throw new ValidacaoError("Lista de colunas inválida.");
  }
  await db.$transaction(ids.map((id, ordem) => db.column.update({ where: { id }, data: { ordem } })));
}

/** Só exclui coluna vazia e nunca a última do board. */
export async function excluirColuna(user: SessaoUsuario, boardId: string, colunaId: string) {
  await acesso(user, boardId);
  const total = await db.column.count({ where: { boardId } });
  if (total <= 1) throw new ValidacaoError("O board precisa ter ao menos uma coluna.");
  const itens = await db.workItem.count({ where: { columnId: colunaId, deletedAt: null } });
  if (itens > 0) throw new ValidacaoError("Mova os cards desta coluna antes de excluí-la.");
  await db.column.deleteMany({ where: { id: colunaId, boardId } });
}

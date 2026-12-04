import { db } from "@/server/db";
import { listarBoards } from "./boards";
import type { SessaoUsuario } from "@/server/auth/config";

/** Busca global em cards, boards e campos, restrita ao que o usuário enxerga. */
export async function buscar(user: SessaoUsuario, q: string) {
  const termo = q.trim();
  if (termo.length < 2) return { cards: [], boards: [], campos: [] };
  const boards = await listarBoards(user);
  const ids = boards.map((b) => b.id);
  const m = /^([A-Za-z]{2,6})-(\d+)$/.exec(termo);
  const [cards, campos] = await Promise.all([
    db.workItem.findMany({
      where: {
        deletedAt: null, boardId: { in: ids },
        OR: [{ titulo: { contains: termo, mode: "insensitive" } }, ...(m ? [{ numero: Number(m[2]), board: { prefixo: m[1]!.toUpperCase() } }] : [])],
      },
      include: { board: { select: { id: true, prefixo: true, nome: true } } }, take: 8, orderBy: { updatedAt: "desc" },
    }),
    db.fieldDefinition.findMany({ where: { deletedAt: null, nome: { contains: termo, mode: "insensitive" } }, take: 5, select: { id: true, nome: true } }),
  ]);
  return {
    cards: cards.map((c) => ({ id: c.id, boardId: c.boardId, codigo: `${c.board.prefixo}-${c.numero}`, titulo: c.titulo, tipo: c.tipo, board: c.board.nome })),
    boards: boards.filter((b) => b.nome.toLowerCase().includes(termo.toLowerCase())).slice(0, 5).map((b) => ({ id: b.id, nome: b.nome })),
    campos: user.papel === "ADMIN" ? campos : [],
  };
}

export async function meusCards(user: SessaoUsuario) {
  const boards = await listarBoards(user);
  return db.workItem.findMany({
    where: { deletedAt: null, boardId: { in: boards.map((b) => b.id) }, assignees: { some: { userId: user.id } } },
    include: { board: { select: { id: true, prefixo: true, nome: true } }, column: { select: { nome: true, categoriaStatus: true } } },
    orderBy: [{ boardId: "asc" }, { updatedAt: "desc" }],
  });
}

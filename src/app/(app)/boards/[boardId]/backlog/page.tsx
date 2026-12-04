import { notFound } from "next/navigation";
import { requireUser } from "@/server/auth/session";
import { obterBoard } from "@/server/services/boards";
import { NaoEncontradoError } from "@/server/services/errors";
import { todosItensDoBoard } from "@/server/services/workItems";
import { formularioDoTipo } from "@/server/services/fields";
import { listarPessoas } from "@/server/services/users";
import { pode } from "@/server/domain/permissions";
import { progresso } from "@/server/domain/progress";
import { TIPOS } from "@/lib/tipos";
import { BacklogTree, type NoBacklog } from "@/components/backlog/BacklogTree";
import type { SecaoDoForm } from "@/server/services/fields";
import type { TipoCard } from "@prisma/client";

export default async function Backlog({ params }: { params: Promise<{ boardId: string }> }) {
  const user = await requireUser();
  const { boardId } = await params;
  const { board, papel } = await obterBoard(user, boardId).catch((e) => { if (e instanceof NaoEncontradoError) notFound(); throw e; });
  const [itens, pessoasDb] = await Promise.all([todosItensDoBoard(user, boardId), listarPessoas()]);
  const pessoas = pessoasDb.map((p) => ({ id: p.id, nome: p.nome, cor: p.avatarCor }));
  const formularios = Object.fromEntries(await Promise.all(TIPOS.map(async (t) => [t, await formularioDoTipo(t, boardId)]))) as Record<TipoCard, SecaoDoForm[]>;
  const pontosId = Object.values(formularios).flat().flatMap((s) => s.campos).find((c) => c.chaveSistema === "story_points")?.id;

  const nos: NoBacklog[] = itens.map((i) => {
    const filhos = itens.filter((f) => f.parentId === i.id);
    const concluido = i.column.categoriaStatus === "CONCLUIDO";
    const pts = pontosId ? i.values.find((v) => v.fieldId === pontosId)?.valor : null;
    return {
      id: i.id, codigo: `${board.prefixo}-${i.numero}`, tipo: i.tipo, titulo: i.titulo, parentId: i.parentId,
      statusNome: i.column.nome, categoria: i.column.categoriaStatus,
      resp: i.assignees[0] ? { id: i.assignees[0].user.id, nome: i.assignees[0].user.nome, cor: i.assignees[0].user.avatarCor } : null,
      pontos: typeof pts === "number" ? pts : null,
      pct: filhos.length ? progresso(filhos.map((f) => ({ tipo: f.tipo, categoria: f.column.categoriaStatus }))) : concluido ? 100 : 0,
    };
  });

  return (
    <BacklogTree boardId={board.id} nos={nos} podeEditar={pode(papel, "card:editar")} formularios={formularios} pessoas={pessoas}
      colunas={board.columns.map((c) => ({ id: c.id, nome: c.nome, cor: c.cor }))}
      itensLeves={itens.map((i) => ({ id: i.id, codigo: `${board.prefixo}-${i.numero}`, tipo: i.tipo, titulo: i.titulo }))} />
  );
}

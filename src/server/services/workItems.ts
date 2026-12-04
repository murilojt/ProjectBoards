import { z } from "zod";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { db } from "@/server/db";
import { exigir, type Acao } from "@/server/domain/permissions";
import { validarPai } from "@/server/domain/hierarchy";
import { normalizar, vazio, type ConfigCampo } from "@/server/domain/valores";
import { TIPO_INFO } from "@/lib/tipos";
import { obterBoard } from "./boards";
import { formularioDoTipo } from "./fields";
import { NaoEncontradoError, ValidacaoError } from "./errors";
import type { SessaoUsuario } from "@/server/auth/config";
import type { Prisma, TipoCard } from "@prisma/client";

const tipoCard = z.enum(["EPIC", "FEATURE", "USER_STORY", "TASK", "BUG"]);

export const criarItemSchema = z.object({
  tipo: tipoCard,
  titulo: z.string().trim().min(1, "Informe o título.").max(200),
  descricao: z.string().default(""),
  parentId: z.string().nullable().optional(),
  columnId: z.string().optional(),
  responsaveis: z.array(z.string()).default([]),
  campos: z.record(z.string(), z.unknown()).default({}),
});

async function carregarItem(user: SessaoUsuario, itemId: string, acao: Acao) {
  const item = await db.workItem.findFirst({ where: { id: itemId, deletedAt: null }, include: { column: true } });
  if (!item) throw new NaoEncontradoError("Card não encontrado.");
  const { board, papel } = await obterBoard(user, item.boardId);
  exigir(papel, acao);
  return { item, board };
}

async function log(workItemId: string, userId: string, acao: string, antes?: unknown, depois?: unknown) {
  await db.activityLog.create({
    data: { workItemId, userId, acao, antes: (antes ?? undefined) as Prisma.InputJsonValue | undefined, depois: (depois ?? undefined) as Prisma.InputJsonValue | undefined },
  });
}

/**
 * Valida valores dos campos personalizados contra o formulário do tipo naquele board.
 * `exigirTodos`: na criação, todos os obrigatórios visíveis precisam estar preenchidos.
 * Na edição só falha se o campo enviado for esvaziado.
 */
async function prepararCampos(
  tipo: TipoCard, boardId: string, brutos: Record<string, unknown>, responsaveis: string[] | undefined, exigirTodos: boolean,
) {
  const form = await formularioDoTipo(tipo, boardId);
  const gravar: { fieldId: string; valor: unknown }[] = [];
  const faltando: string[] = [];
  for (const campo of form.flatMap((s) => s.campos)) {
    if (campo.chaveSistema === "status" || campo.tipoDado === "FORMULA") continue;
    const enviado = campo.id in brutos;
    if (campo.chaveSistema === "responsavel") {
      if (campo.obrigatorio && campo.visivelNoFormulario && responsaveis && responsaveis.length === 0 && (exigirTodos || responsaveis !== undefined)) faltando.push(campo.nome);
      continue;
    }
    if (!enviado && !exigirTodos) continue;
    const n = normalizar(campo.tipoDado, campo.config, brutos[campo.id]);
    if (!n.ok) throw new ValidacaoError(`${campo.nome}: ${n.erro}`);
    if (campo.obrigatorio && campo.visivelNoFormulario && vazio(campo.tipoDado, n.valor)) faltando.push(campo.nome);
    if (enviado) gravar.push({ fieldId: campo.id, valor: n.valor });
  }
  if (faltando.length) {
    throw new ValidacaoError(faltando.length === 1 ? `Preencha o campo obrigatório: ${faltando[0]}.` : `Preencha os campos obrigatórios: ${faltando.join(", ")}.`);
  }
  return gravar;
}

async function gravarValores(workItemId: string, userId: string, valores: { fieldId: string; valor: unknown }[]) {
  for (const v of valores) {
    const antes = await db.fieldValue.findUnique({ where: { workItemId_fieldId: { workItemId, fieldId: v.fieldId } } });
    const def = await db.fieldDefinition.findUnique({ where: { id: v.fieldId } });
    if (v.valor === null) await db.fieldValue.deleteMany({ where: { workItemId, fieldId: v.fieldId } });
    else await db.fieldValue.upsert({
      where: { workItemId_fieldId: { workItemId, fieldId: v.fieldId } },
      update: { valor: v.valor as Prisma.InputJsonValue }, create: { workItemId, fieldId: v.fieldId, valor: v.valor as Prisma.InputJsonValue },
    });
    if (JSON.stringify(antes?.valor ?? null) !== JSON.stringify(v.valor)) await log(workItemId, userId, `alterou o campo ${def?.nome ?? ""}`, antes?.valor ?? null, v.valor);
  }
}

export async function criarItem(user: SessaoUsuario, boardId: string, entrada: unknown) {
  const { board, papel } = await obterBoard(user, boardId);
  exigir(papel, "card:editar");
  const d = criarItemSchema.parse(entrada);
  const pai = d.parentId ? await db.workItem.findFirst({ where: { id: d.parentId, deletedAt: null } }) : null;
  if (d.parentId && !pai) throw new NaoEncontradoError("Item pai não encontrado.");
  validarPai({ tipo: d.tipo, boardId }, pai ? { tipo: pai.tipo, boardId: pai.boardId } : null);

  const valores = await prepararCampos(d.tipo, boardId, d.campos, d.responsaveis, true);

  const colunas = board.columns;
  const coluna = d.columnId ? colunas.find((c) => c.id === d.columnId) : colunas[0];
  if (!coluna) throw new ValidacaoError("Coluna inválida.");

  const item = await db.$transaction(async (tx) => {
    const b = await tx.board.update({ where: { id: boardId }, data: { proximoNumero: { increment: 1 } } });
    const topo = await tx.workItem.aggregate({ where: { columnId: coluna.id, deletedAt: null }, _max: { ordemNaColuna: true } });
    return tx.workItem.create({
      data: {
        boardId, numero: b.proximoNumero - 1, tipo: d.tipo, titulo: d.titulo, descricao: d.descricao, columnId: coluna.id,
        parentId: pai?.id ?? null, criadoPorId: user.id, ordemNaColuna: (topo._max.ordemNaColuna ?? -1) + 1,
        assignees: { create: d.responsaveis.map((userId) => ({ userId })) },
      },
    });
  });
  await gravarValores(item.id, user.id, valores);
  await log(item.id, user.id, "criou o card");
  return item;
}

export async function atualizarItem(user: SessaoUsuario, itemId: string, entrada: unknown) {
  const { item } = await carregarItem(user, itemId, "card:editar");
  const d = z.object({
    titulo: z.string().trim().min(1, "Informe o título.").max(200).optional(),
    descricao: z.string().optional(),
    parentId: z.string().nullable().optional(),
    responsaveis: z.array(z.string()).optional(),
    campos: z.record(z.string(), z.unknown()).optional(),
  }).parse(entrada);

  const dados: Prisma.WorkItemUpdateInput = {};
  if (d.titulo !== undefined && d.titulo !== item.titulo) { dados.titulo = d.titulo; await log(item.id, user.id, "alterou o título", item.titulo, d.titulo); }
  if (d.descricao !== undefined && d.descricao !== item.descricao) { dados.descricao = d.descricao; await log(item.id, user.id, "alterou a descrição"); }
  if (d.parentId !== undefined && d.parentId !== item.parentId) {
    const pai = d.parentId ? await db.workItem.findFirst({ where: { id: d.parentId, deletedAt: null } }) : null;
    if (d.parentId && !pai) throw new NaoEncontradoError("Item pai não encontrado.");
    validarPai({ tipo: item.tipo, boardId: item.boardId }, pai ? { tipo: pai.tipo, boardId: pai.boardId } : null);
    dados.parent = pai ? { connect: { id: pai.id } } : { disconnect: true };
    await log(item.id, user.id, "alterou o item pai", item.parentId, d.parentId);
  }
  const valores = d.campos ? await prepararCampos(item.tipo, item.boardId, d.campos, d.responsaveis, false) : [];
  if (d.responsaveis) {
    if (!d.campos) await prepararCampos(item.tipo, item.boardId, {}, d.responsaveis, false);
    const antes = await db.workItemAssignee.findMany({ where: { workItemId: item.id } });
    await db.$transaction([
      db.workItemAssignee.deleteMany({ where: { workItemId: item.id } }),
      db.workItemAssignee.createMany({ data: d.responsaveis.map((userId) => ({ workItemId: item.id, userId })) }),
    ]);
    await log(item.id, user.id, "alterou os responsáveis", antes.map((a) => a.userId), d.responsaveis);
  }
  if (Object.keys(dados).length) await db.workItem.update({ where: { id: item.id }, data: dados });
  else await db.workItem.update({ where: { id: item.id }, data: {} });
  await gravarValores(item.id, user.id, valores);
}

/** Move o card para outra coluna (e posição). Atualiza o status e registra no histórico. */
export async function moverItem(user: SessaoUsuario, itemId: string, columnId: string, posicao?: number) {
  const { item } = await carregarItem(user, itemId, "card:editar");
  const destino = await db.column.findFirst({ where: { id: columnId, boardId: item.boardId } });
  if (!destino) throw new ValidacaoError("Coluna inválida.");
  const irmaos = await db.workItem.findMany({
    where: { columnId, deletedAt: null, id: { not: item.id } }, orderBy: { ordemNaColuna: "asc" }, select: { id: true },
  });
  const ids = irmaos.map((i) => i.id);
  ids.splice(Math.min(Math.max(posicao ?? ids.length, 0), ids.length), 0, item.id);
  await db.$transaction([
    db.workItem.update({ where: { id: item.id }, data: { columnId } }),
    ...ids.map((id, ordemNaColuna) => db.workItem.update({ where: { id }, data: { ordemNaColuna } })),
  ]);
  if (item.columnId !== columnId) await log(item.id, user.id, "alterou o status", item.column.nome, destino.nome);
}

/** Checkbox de conclusão: concluir → 1ª coluna CONCLUIDO; reabrir → 1ª coluna PENDENTE. */
export async function definirConclusao(user: SessaoUsuario, itemId: string, concluido: boolean) {
  const { item } = await carregarItem(user, itemId, "card:editar");
  const cols = await db.column.findMany({ where: { boardId: item.boardId }, orderBy: { ordem: "asc" } });
  const alvo = concluido ? cols.find((c) => c.categoriaStatus === "CONCLUIDO") : cols.find((c) => c.categoriaStatus === "PENDENTE") ?? cols[0];
  if (!alvo) throw new ValidacaoError("O board não tem coluna de conclusão. Configure uma coluna na categoria Concluído.");
  await moverItem(user, itemId, alvo.id);
}

export async function excluirItem(user: SessaoUsuario, itemId: string, modo: "filhos" | "desvincular") {
  const { item } = await carregarItem(user, itemId, "card:editar");
  const ids = [item.id];
  if (modo === "filhos") {
    let nivel = [item.id];
    while (nivel.length) {
      const filhos = await db.workItem.findMany({ where: { parentId: { in: nivel }, deletedAt: null }, select: { id: true } });
      nivel = filhos.map((f) => f.id);
      ids.push(...nivel);
    }
  } else {
    await db.workItem.updateMany({ where: { parentId: item.id }, data: { parentId: null } });
  }
  await db.workItem.updateMany({ where: { id: { in: ids } }, data: { deletedAt: new Date() } });
  return ids.length;
}

const incluirResumo = {
  assignees: { include: { user: { select: { id: true, nome: true, avatarCor: true } } } },
  column: { select: { id: true, nome: true, cor: true, categoriaStatus: true } },
  parent: { select: { id: true, numero: true, tipo: true, titulo: true } },
  values: true,
} satisfies Prisma.WorkItemInclude;

export type ItemResumo = Prisma.WorkItemGetPayload<{ include: typeof incluirResumo }> & {
  filhos: Prisma.WorkItemGetPayload<{ include: typeof incluirResumo }>[];
};

/** Itens dos tipos pedidos, cada um com seus filhos diretos. */
export async function itensDoBoard(user: SessaoUsuario, boardId: string, tipos: TipoCard[]): Promise<ItemResumo[]> {
  await obterBoard(user, boardId);
  const itens = await db.workItem.findMany({
    where: { boardId, deletedAt: null, tipo: { in: tipos } }, include: incluirResumo, orderBy: [{ ordemNaColuna: "asc" }, { numero: "asc" }],
  });
  const filhos = await db.workItem.findMany({
    where: { deletedAt: null, parentId: { in: itens.map((i) => i.id) } }, include: incluirResumo, orderBy: { numero: "asc" },
  });
  return itens.map((i) => ({ ...i, filhos: filhos.filter((f) => f.parentId === i.id) }));
}

/** Todos os itens vivos do board (para backlog em árvore, lista e busca). */
export async function todosItensDoBoard(user: SessaoUsuario, boardId: string) {
  await obterBoard(user, boardId);
  return db.workItem.findMany({ where: { boardId, deletedAt: null }, include: incluirResumo, orderBy: { numero: "asc" } });
}

export async function obterItem(user: SessaoUsuario, itemId: string) {
  const { item, board } = await carregarItem(user, itemId, "card:ver");
  const [completo, filhos, trilha, historico, comentarios, anexos, criador] = await Promise.all([
    db.workItem.findUniqueOrThrow({ where: { id: item.id }, include: incluirResumo }),
    db.workItem.findMany({ where: { parentId: item.id, deletedAt: null }, include: incluirResumo, orderBy: { numero: "asc" } }),
    montarTrilha(item.parentId),
    db.activityLog.findMany({ where: { workItemId: item.id }, orderBy: { createdAt: "desc" }, include: { user: { select: { nome: true } } } }),
    db.comment.findMany({ where: { workItemId: item.id }, orderBy: { createdAt: "asc" }, include: { user: { select: { nome: true, avatarCor: true } } } }),
    db.attachment.findMany({ where: { workItemId: item.id }, orderBy: { createdAt: "desc" }, include: { user: { select: { nome: true } } } }),
    db.user.findUnique({ where: { id: item.criadoPorId }, select: { nome: true } }),
  ]);
  return { item: completo, board, filhos, trilha, historico, comentarios, anexos, criador };
}

async function montarTrilha(parentId: string | null) {
  const out: { id: string; numero: number; tipo: TipoCard; titulo: string }[] = [];
  let id = parentId;
  while (id) {
    const p = await db.workItem.findUnique({ where: { id }, select: { id: true, numero: true, tipo: true, titulo: true, parentId: true } });
    if (!p) break;
    out.unshift(p);
    id = p.parentId;
  }
  return out;
}

export async function comentar(user: SessaoUsuario, itemId: string, texto: string) {
  const { item } = await carregarItem(user, itemId, "card:comentar");
  if (!texto.trim()) throw new ValidacaoError("Escreva o comentário.");
  const c = await db.comment.create({ data: { workItemId: item.id, userId: user.id, texto: texto.trim() } });
  await log(item.id, user.id, "comentou");
  return c;
}

const STORAGE = path.resolve(process.env.STORAGE_DIR ?? "./storage");
const MAX_ANEXO = 10 * 1024 * 1024;

export async function anexar(user: SessaoUsuario, itemId: string, arquivo: { nome: string; mime: string; dados: Buffer }) {
  const { item } = await carregarItem(user, itemId, "card:editar");
  if (arquivo.dados.length > MAX_ANEXO) throw new ValidacaoError("O arquivo excede 10 MB.");
  const key = randomUUID();
  await mkdir(STORAGE, { recursive: true });
  await writeFile(path.join(STORAGE, key), arquivo.dados);
  const a = await db.attachment.create({
    data: { workItemId: item.id, userId: user.id, nome: path.basename(arquivo.nome), mime: arquivo.mime || "application/octet-stream", tamanho: arquivo.dados.length, storageKey: key },
  });
  await log(item.id, user.id, "anexou um arquivo", null, a.nome);
  return a;
}

export async function lerAnexo(user: SessaoUsuario, anexoId: string) {
  const a = await db.attachment.findUnique({ where: { id: anexoId } });
  if (!a) throw new NaoEncontradoError("Anexo não encontrado.");
  await carregarItem(user, a.workItemId, "card:ver");
  return { anexo: a, dados: await readFile(path.join(STORAGE, a.storageKey)) };
}

export const rotuloTipo = (t: TipoCard) => TIPO_INFO[t].nome;
export type { ConfigCampo };

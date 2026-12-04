"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireUser } from "@/server/auth/session";
import { PermissaoError } from "@/server/domain/permissions";
import { NaoEncontradoError, ValidacaoError } from "@/server/services/errors";
import * as boards from "@/server/services/boards";
import * as columns from "@/server/services/columns";
import * as users from "@/server/services/users";

function mensagem(e: unknown): string {
  if (e instanceof ZodError) return e.issues[0]?.message ?? "Dados inválidos.";
  if (e instanceof PermissaoError || e instanceof ValidacaoError || e instanceof NaoEncontradoError) return e.message;
  throw e;
}

/** Executa a ação; erros conhecidos viram mensagem na URL de retorno. */
async function rodar(voltarPara: string, fn: () => Promise<string | void>) {
  let destino: string | void;
  try {
    destino = await fn();
  } catch (e) {
    const msg = mensagem(e);
    redirect(`${voltarPara}${voltarPara.includes("?") ? "&" : "?"}erro=${encodeURIComponent(msg)}`);
  }
  revalidatePath("/", "layout");
  if (destino) redirect(destino);
}

const s = (f: FormData, k: string) => String(f.get(k) ?? "");

export async function criarBoardAction(f: FormData) {
  const user = await requireUser();
  await rodar("/boards/novo", async () => {
    const b = await boards.criarBoard(user, { nome: s(f, "nome"), prefixo: s(f, "prefixo"), cor: s(f, "cor") });
    return `/boards/${b.id}`;
  });
}

export async function editarBoardAction(boardId: string, f: FormData) {
  const user = await requireUser();
  await rodar(`/boards/${boardId}/configuracoes`, async () => {
    await boards.editarBoard(user, boardId, { nome: s(f, "nome"), cor: s(f, "cor") });
    return `/boards/${boardId}/configuracoes?ok=1`;
  });
}

export async function excluirBoardAction(boardId: string) {
  const user = await requireUser();
  await rodar(`/boards/${boardId}/configuracoes`, async () => {
    await boards.excluirBoard(user, boardId);
    return "/";
  });
}

function dadosColuna(f: FormData) {
  const wip = s(f, "limiteWip").trim();
  return { nome: s(f, "nome"), cor: s(f, "cor"), categoriaStatus: s(f, "categoriaStatus"), limiteWip: wip ? Number(wip) : null };
}

export async function criarColunaAction(boardId: string, f: FormData) {
  const user = await requireUser();
  await rodar(`/boards/${boardId}/configuracoes`, async () => {
    await columns.criarColuna(user, boardId, dadosColuna(f));
    return `/boards/${boardId}/configuracoes`;
  });
}

export async function editarColunaAction(boardId: string, colunaId: string, f: FormData) {
  const user = await requireUser();
  await rodar(`/boards/${boardId}/configuracoes`, async () => {
    await columns.editarColuna(user, boardId, colunaId, dadosColuna(f));
    return `/boards/${boardId}/configuracoes`;
  });
}

export async function moverColunaAction(boardId: string, colunaId: string, direcao: -1 | 1) {
  const user = await requireUser();
  await rodar(`/boards/${boardId}/configuracoes`, async () => {
    const { board } = await boards.obterBoard(user, boardId);
    const ids = board.columns.map((c) => c.id);
    const i = ids.indexOf(colunaId);
    const j = i + direcao;
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    await columns.reordenarColunas(user, boardId, ids);
    return `/boards/${boardId}/configuracoes`;
  });
}

export async function excluirColunaAction(boardId: string, colunaId: string) {
  const user = await requireUser();
  await rodar(`/boards/${boardId}/configuracoes`, async () => {
    await columns.excluirColuna(user, boardId, colunaId);
    return `/boards/${boardId}/configuracoes`;
  });
}

export async function criarUsuarioAction(f: FormData) {
  const user = await requireUser();
  await rodar("/admin/usuarios", async () => {
    await users.criarUsuario(user, { nome: s(f, "nome"), email: s(f, "email"), senha: s(f, "senha"), papel: s(f, "papel") });
    return "/admin/usuarios?ok=1";
  });
}

export async function alterarPapelAction(userId: string, f: FormData) {
  const user = await requireUser();
  await rodar("/admin/usuarios", async () => {
    await users.alterarPapel(user, userId, s(f, "papel") as "ADMIN" | "MEMBRO" | "LEITOR");
    return "/admin/usuarios?ok=1";
  });
}

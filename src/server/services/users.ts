import bcrypt from "bcryptjs";
import { db } from "@/server/db";
import { exigir } from "@/server/domain/permissions";
import { usuarioSchema } from "@/lib/schemas";
import { ValidacaoError } from "./errors";
import type { SessaoUsuario } from "@/server/auth/config";

const CORES = ["#0F766E", "#B45309", "#5B21B6", "#BE185D", "#1D4ED8", "#4338CA"];

export async function listarUsuarios(user: SessaoUsuario) {
  exigir(user.papel, "usuario:gerenciar");
  return db.user.findMany({ orderBy: { nome: "asc" }, select: { id: true, nome: true, email: true, papel: true, ativo: true, avatarCor: true } });
}

export async function criarUsuario(user: SessaoUsuario, entrada: unknown) {
  exigir(user.papel, "usuario:gerenciar");
  const d = usuarioSchema.parse(entrada);
  if (await db.user.findUnique({ where: { email: d.email } })) throw new ValidacaoError("Já existe um usuário com este e-mail.");
  const total = await db.user.count();
  return db.user.create({
    data: { nome: d.nome, email: d.email, papel: d.papel, senhaHash: await bcrypt.hash(d.senha, 10), avatarCor: CORES[total % CORES.length] },
  });
}

export async function alterarPapel(user: SessaoUsuario, userId: string, papel: "ADMIN" | "MEMBRO" | "LEITOR") {
  exigir(user.papel, "usuario:gerenciar");
  if (userId === user.id && papel !== "ADMIN") throw new ValidacaoError("Você não pode remover o próprio acesso de administrador.");
  return db.user.update({ where: { id: userId }, data: { papel } });
}

/** Pessoas ativas (para escolher responsáveis). Qualquer usuário logado pode listar. */
export async function listarPessoas() {
  return db.user.findMany({ where: { ativo: true }, orderBy: { nome: "asc" }, select: { id: true, nome: true, avatarCor: true } });
}

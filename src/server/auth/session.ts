import { redirect } from "next/navigation";
import { auth } from "./config";
import { db } from "@/server/db";
import type { SessaoUsuario } from "./config";

/** Carrega o usuário atual do banco (papel sempre fresco). Redireciona ao login se não houver sessão. */
export async function requireUser(): Promise<SessaoUsuario> {
  const u = await getUser();
  if (!u) redirect("/entrar");
  return u;
}

export async function getUser(): Promise<SessaoUsuario | null> {
  const s = await auth();
  if (!s?.user?.id) return null;
  const u = await db.user.findUnique({ where: { id: s.user.id } });
  if (!u || !u.ativo) return null;
  return { id: u.id, nome: u.nome, email: u.email, papel: u.papel, avatarCor: u.avatarCor };
}

import { revalidatePath } from "next/cache";
import { ZodError } from "zod";
import { requireUser } from "@/server/auth/session";
import { PermissaoError } from "@/server/domain/permissions";
import { HierarquiaError } from "@/server/domain/hierarchy";
import { NaoEncontradoError, ValidacaoError } from "@/server/services/errors";
import type { Resultado } from "./resultado";

/** Roda um serviço com o usuário logado e converte erros de negócio em { ok:false, erro }. */
export async function seguro<T>(fn: (u: Awaited<ReturnType<typeof requireUser>>) => Promise<T>): Promise<Resultado<T>> {
  const user = await requireUser();
  try {
    const dados = await fn(user);
    revalidatePath("/", "layout");
    return { ok: true, dados };
  } catch (e) {
    if (e instanceof ZodError) return { ok: false, erro: e.issues[0]?.message ?? "Dados inválidos." };
    if (e instanceof PermissaoError || e instanceof ValidacaoError || e instanceof NaoEncontradoError || e instanceof HierarquiaError) return { ok: false, erro: e.message };
    throw e;
  }
}

import { getUser } from "@/server/auth/session";
import { lerAnexo } from "@/server/services/workItems";

export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getUser();
  if (!user) return new Response("Não autenticado", { status: 401 });
  try {
    const { anexo, dados } = await lerAnexo(user, (await params).id);
    return new Response(new Uint8Array(dados), {
      headers: { "Content-Type": anexo.mime, "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(anexo.nome)}` },
    });
  } catch {
    return new Response("Não encontrado", { status: 404 });
  }
}

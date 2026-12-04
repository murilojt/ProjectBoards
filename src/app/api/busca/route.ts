import { getUser } from "@/server/auth/session";
import { buscar } from "@/server/services/busca";

export async function GET(req: Request) {
  const user = await getUser();
  if (!user) return Response.json({ erro: "Não autenticado" }, { status: 401 });
  const q = new URL(req.url).searchParams.get("q") ?? "";
  return Response.json(await buscar(user, q));
}

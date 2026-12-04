import Link from "next/link";
import { requireUser } from "@/server/auth/session";
import { listarBoards } from "@/server/services/boards";

export default async function Inicio() {
  const user = await requireUser();
  const boards = await listarBoards(user);
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="text-2xl font-semibold">Olá, {user.nome.split(" ")[0]}</h1>
      <p className="mt-1 text-suave">Escolha um board para começar.</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {boards.map((b) => (
          <Link key={b.id} href={`/boards/${b.id}`} className="painel flex items-center gap-3 p-5 hover:border-marca">
            <span className="h-3 w-3 rounded-full" style={{ background: b.cor }} aria-hidden />
            <span className="font-medium">{b.nome}</span>
            <span className="ml-auto text-xs text-suave">{b.prefixo}</span>
          </Link>
        ))}
        <Link href="/boards/novo" className="flex items-center justify-center rounded-xl border-2 border-dashed border-borda p-5 text-suave hover:border-marca hover:text-marca">
          + Novo board
        </Link>
      </div>
    </div>
  );
}

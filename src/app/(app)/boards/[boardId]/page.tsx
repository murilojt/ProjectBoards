import Link from "next/link";
import { notFound } from "next/navigation";
import { Settings } from "lucide-react";
import { requireUser } from "@/server/auth/session";
import { obterBoard } from "@/server/services/boards";
import { NaoEncontradoError } from "@/server/services/errors";

export default async function BoardPage({ params }: { params: Promise<{ boardId: string }> }) {
  const user = await requireUser();
  const { boardId } = await params;
  const { board } = await obterBoard(user, boardId).catch((e) => {
    if (e instanceof NaoEncontradoError) notFound();
    throw e;
  });
  return (
    <div>
      <div className="mb-6 flex items-center gap-3">
        <h1 className="text-2xl font-semibold">{board.nome}</h1>
        <Link href={`/boards/${board.id}/configuracoes`} className="btn ml-auto"><Settings size={16} aria-hidden />Personalizar</Link>
      </div>
      <div className="flex gap-4 overflow-x-auto pb-4">
        {board.columns.map((c) => (
          <section key={c.id} aria-label={c.nome} className="w-72 shrink-0 rounded-xl bg-black/[0.03] p-3">
            <h2 className="flex items-center gap-2 px-1 pb-3 text-sm font-semibold">
              <span className="h-2.5 w-2.5 rounded-full" style={{ background: c.cor }} aria-hidden />
              {c.nome}
              <span className="font-normal text-suave">0</span>
              {c.limiteWip && <span className="ml-1 rounded bg-amber-50 px-1.5 text-xs font-medium text-amber-800">WIP 0 / {c.limiteWip}</span>}
            </h2>
            <p className="px-1 py-6 text-center text-xs text-suave">Sem cards</p>
          </section>
        ))}
      </div>
    </div>
  );
}

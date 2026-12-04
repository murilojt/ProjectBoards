import Link from "next/link";
import { requireUser } from "@/server/auth/session";
import { meusCards } from "@/server/services/busca";
import { TipoChip } from "@/components/board/TipoIcon";

export default async function MeusCards() {
  const user = await requireUser();
  const itens = await meusCards(user);
  return (
    <div className="mx-auto max-w-4xl">
      <h1 className="mb-6 text-2xl font-semibold">Meus cards</h1>
      {itens.length === 0 && <p className="painel p-8 text-center text-suave">Você ainda não é responsável por nenhum card.</p>}
      <ul className="painel divide-y divide-borda">
        {itens.map((i) => (
          <li key={i.id} className="flex items-center gap-3 p-4">
            <TipoChip tipo={i.tipo} /><span className="text-xs text-suave">{i.board.prefixo}-{i.numero}</span>
            <Link href={`/boards/${i.boardId}?card=${i.id}`} className="flex-1 truncate font-medium hover:underline">{i.titulo}</Link>
            <span className="text-xs text-suave">{i.board.nome}</span>
            <span className="rounded-md bg-gray-100 px-2 py-0.5 text-xs">{i.column.nome}</span>
          </li>))}
      </ul>
    </div>
  );
}

import { requireUser } from "@/server/auth/session";
import { exigir } from "@/server/domain/permissions";
import { criarBoardAction } from "@/server/actions";
import { Aviso } from "@/components/layout/Aviso";

export default async function NovoBoard({ searchParams }: { searchParams: Promise<{ erro?: string }> }) {
  const user = await requireUser();
  exigir(user.papel, "board:criar");
  const { erro } = await searchParams;
  return (
    <div className="mx-auto max-w-lg">
      <h1 className="mb-6 text-2xl font-semibold">Novo board</h1>
      <Aviso erro={erro} />
      <form action={criarBoardAction} className="painel space-y-4 p-6">
        <div>
          <label htmlFor="nome" className="rotulo">Nome</label>
          <input id="nome" name="nome" required className="campo" placeholder="Ex.: Sprint 14 – Squad Dados" />
        </div>
        <div>
          <label htmlFor="prefixo" className="rotulo">Prefixo dos IDs</label>
          <input id="prefixo" name="prefixo" required maxLength={6} className="campo uppercase" placeholder="DAD" aria-describedby="prefixo-ajuda" />
          <p id="prefixo-ajuda" className="mt-1 text-xs text-suave">Os cards serão numerados como DAD-1, DAD-2…</p>
        </div>
        <div>
          <label htmlFor="cor" className="rotulo">Cor</label>
          <input id="cor" name="cor" type="color" defaultValue="#0F766E" className="h-9 w-16 rounded border border-borda" />
        </div>
        <p className="text-xs text-suave">O board começa com as colunas: A fazer, Em andamento, Em revisão, Homologação e Concluído. Você pode alterá-las depois.</p>
        <button type="submit" className="btn btn-primario">Criar board</button>
      </form>
    </div>
  );
}

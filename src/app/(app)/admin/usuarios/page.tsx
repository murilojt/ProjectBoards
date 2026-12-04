import { requireUser } from "@/server/auth/session";
import { listarUsuarios } from "@/server/services/users";
import { PAPEIS } from "@/lib/tipos";
import { Aviso } from "@/components/layout/Aviso";
import { Avatar } from "@/components/layout/Avatar";
import { alterarPapelAction, criarUsuarioAction } from "@/server/actions";
import { exigir } from "@/server/domain/permissions";

export default async function Usuarios({ searchParams }: { searchParams: Promise<{ erro?: string; ok?: string }> }) {
  const user = await requireUser();
  exigir(user.papel, "usuario:gerenciar");
  const { erro, ok } = await searchParams;
  const lista = await listarUsuarios(user);
  return (
    <div className="mx-auto max-w-3xl">
      <h1 className="mb-6 text-2xl font-semibold">Usuários</h1>
      <Aviso erro={erro} ok={ok} />
      <ul className="painel divide-y divide-borda">
        {lista.map((u) => (
          <li key={u.id} className="flex items-center gap-3 p-4">
            <Avatar nome={u.nome} cor={u.avatarCor} />
            <div className="min-w-0 flex-1"><p className="truncate font-medium">{u.nome}</p><p className="truncate text-sm text-suave">{u.email}</p></div>
            <form action={alterarPapelAction.bind(null, u.id)} className="flex gap-2">
              <select name="papel" defaultValue={u.papel} aria-label={`Papel de ${u.nome}`} className="campo w-40">
                {Object.entries(PAPEIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
              </select>
              <button className="btn">Salvar</button>
            </form>
          </li>
        ))}
      </ul>
      <h2 className="mb-3 mt-8 font-semibold">Novo usuário</h2>
      <form action={criarUsuarioAction} className="painel grid gap-3 p-6 sm:grid-cols-2">
        <div><label htmlFor="n" className="rotulo">Nome</label><input id="n" name="nome" required className="campo" /></div>
        <div><label htmlFor="e" className="rotulo">E-mail</label><input id="e" name="email" type="email" required className="campo" /></div>
        <div><label htmlFor="s" className="rotulo">Senha inicial</label><input id="s" name="senha" type="password" minLength={8} required className="campo" /></div>
        <div><label htmlFor="p" className="rotulo">Papel</label>
          <select id="p" name="papel" defaultValue="MEMBRO" className="campo">{Object.entries(PAPEIS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <div className="sm:col-span-2"><button className="btn btn-primario">Criar usuário</button></div>
      </form>
    </div>
  );
}

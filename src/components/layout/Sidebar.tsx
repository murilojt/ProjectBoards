import Link from "next/link";
import { Home, Inbox, Plus, Settings, SquareKanban, Users, ListChecks, LogOut } from "lucide-react";
import { signOut } from "@/server/auth/config";
import { Avatar } from "./Avatar";
import { t } from "@/i18n/pt-BR";
import { PAPEIS } from "@/lib/tipos";
import type { SessaoUsuario } from "@/server/auth/config";
import type { Board } from "@prisma/client";

const item = "flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-slate-200 hover:bg-white/10";

export function Sidebar({ user, boards }: { user: SessaoUsuario; boards: Board[] }) {
  return (
    <aside className="flex w-64 shrink-0 flex-col bg-lateral text-slate-200">
      <div className="flex items-center gap-3 px-5 py-5">
        <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-marca text-white"><SquareKanban size={20} aria-hidden /></span>
        <span className="text-lg font-semibold text-white">{t.app}</span>
      </div>
      <nav aria-label="Principal" className="flex-1 space-y-1 overflow-y-auto px-3">
        <Link href="/" className={item}><Home size={18} aria-hidden />{t.inicio}</Link>
        <Link href="/meus-cards" className={item}><Inbox size={18} aria-hidden />{t.meusCards}</Link>

        <p className="px-3 pb-1 pt-5 text-xs font-medium uppercase tracking-wider text-slate-400">{t.boards}</p>
        {boards.map((b) => (
          <Link key={b.id} href={`/boards/${b.id}`} className={item}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: b.cor }} aria-hidden />
            <span className="truncate">{b.nome}</span>
          </Link>
        ))}
        <Link href="/boards/novo" className={`${item} text-slate-400`}><Plus size={18} aria-hidden />{t.novoBoard}</Link>

        {user.papel === "ADMIN" && (
          <>
            <p className="px-3 pb-1 pt-5 text-xs font-medium uppercase tracking-wider text-slate-400">{t.administracao}</p>
            <Link href="/admin/campos" className={item}><ListChecks size={18} aria-hidden />{t.camposPersonalizados}</Link>
            <Link href="/admin/usuarios" className={item}><Users size={18} aria-hidden />{t.usuarios}</Link>
            <Link href="/admin/configuracoes" className={item}><Settings size={18} aria-hidden />{t.configuracoes}</Link>
          </>
        )}
      </nav>
      <div className="flex items-center gap-3 border-t border-white/10 p-4">
        <Avatar nome={user.nome} cor={user.avatarCor} tamanho={34} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-white">{user.nome}</p>
          <p className="truncate text-xs text-slate-400">{PAPEIS[user.papel]}</p>
        </div>
        <form action={async () => { "use server"; await signOut({ redirectTo: "/entrar" }); }}>
          <button type="submit" aria-label={t.sair} title={t.sair} className="rounded-lg p-2 text-slate-300 hover:bg-white/10"><LogOut size={16} aria-hidden /></button>
        </form>
      </div>
    </aside>
  );
}

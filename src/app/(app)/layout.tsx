import { requireUser } from "@/server/auth/session";
import { listarBoards } from "@/server/services/boards";
import { Sidebar } from "@/components/layout/Sidebar";
import { Search } from "lucide-react";
import { t } from "@/i18n/pt-BR";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const boards = await listarBoards(user);
  return (
    <div className="flex h-screen">
      <Sidebar user={user} boards={boards} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-end border-b border-borda bg-white px-8">
          <div className="relative w-96">
            <Search size={16} aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-suave" />
            <input type="search" aria-label="Busca global" placeholder={t.buscar} className="campo pl-9" />
          </div>
        </header>
        <main className="flex-1 overflow-auto p-8">{children}</main>
      </div>
    </div>
  );
}

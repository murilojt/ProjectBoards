import { requireUser } from "@/server/auth/session";
import { listarBoards } from "@/server/services/boards";
import { Sidebar } from "@/components/layout/Sidebar";
import { BuscaGlobal } from "@/components/layout/BuscaGlobal";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const boards = await listarBoards(user);
  return (
    <div className="flex h-screen">
      <Sidebar user={user} boards={boards} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-16 shrink-0 items-center justify-end border-b border-borda bg-white px-8">
          <BuscaGlobal />
        </header>
        <main className="flex-1 overflow-auto p-8">{children}</main>
      </div>
    </div>
  );
}

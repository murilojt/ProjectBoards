export function Aviso({ erro, ok }: { erro?: string; ok?: string }) {
  if (erro) return <p role="alert" className="mb-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p>;
  if (ok) return <p role="status" className="mb-4 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">Alterações salvas.</p>;
  return null;
}

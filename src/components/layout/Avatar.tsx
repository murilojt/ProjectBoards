import { iniciais } from "@/lib/utils";
export function Avatar({ nome, cor, tamanho = 28 }: { nome: string; cor: string; tamanho?: number }) {
  return (
    <span
      title={nome}
      aria-label={nome}
      style={{ background: cor, width: tamanho, height: tamanho, fontSize: tamanho * 0.4 }}
      className="inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white"
    >
      {iniciais(nome)}
    </span>
  );
}

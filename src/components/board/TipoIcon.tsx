import { TIPO_INFO } from "@/lib/tipos";
import type { TipoCard } from "@prisma/client";

export function TipoIcon({ tipo, tamanho = 16 }: { tipo: TipoCard; tamanho?: number }) {
  const i = TIPO_INFO[tipo];
  return (
    <span
      aria-hidden
      style={{ background: i.cor, width: tamanho, height: tamanho, fontSize: tamanho * 0.62 }}
      className="inline-flex shrink-0 items-center justify-center rounded font-bold leading-none text-white"
    >
      {i.letra}
    </span>
  );
}

export function TipoChip({ tipo }: { tipo: TipoCard }) {
  const i = TIPO_INFO[tipo];
  return (
    <span className="inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium" style={{ background: `${i.cor}14`, color: i.cor }}>
      <TipoIcon tipo={tipo} tamanho={14} />
      {i.nome}
    </span>
  );
}

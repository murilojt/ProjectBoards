import type { Chip as ChipT } from "@/lib/cardData";
const tons: Record<ChipT["tom"], string> = {
  alta: "bg-red-50 text-red-800", media: "bg-amber-50 text-amber-900", baixa: "bg-gray-100 text-gray-700",
  neutro: "bg-gray-100 text-gray-800", alerta: "bg-red-600 text-white",
};
export function Chip({ chip }: { chip: Pick<ChipT, "texto" | "tom"> }) {
  return <span className={`rounded-md px-2 py-0.5 text-xs font-medium ${tons[chip.tom]}`}>{chip.texto}</span>;
}

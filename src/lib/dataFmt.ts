export function haTempo(d: Date, agora = new Date()): string {
  const s = Math.max(0, Math.floor((agora.getTime() - d.getTime()) / 1000));
  if (s < 60) return "agora";
  const m = Math.floor(s / 60); if (m < 60) return `há ${m} min`;
  const h = Math.floor(m / 60); if (h < 24) return `há ${h} ${h === 1 ? "hora" : "horas"}`;
  const dd = Math.floor(h / 24); if (dd < 30) return `há ${dd} ${dd === 1 ? "dia" : "dias"}`;
  return d.toLocaleDateString("pt-BR");
}
export const dataCurta = (d: Date) => d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
export const tamanhoLegivel = (b: number) => (b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);

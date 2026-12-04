"use client";
import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { X, Type, AlignLeft, Hash, Calendar, List, ListChecks, User, CheckSquare, Coins, Link as LinkIcon, FunctionSquare, Link2 } from "lucide-react";
import { criarCampoAction } from "@/server/actions-campos";
import { TIPOS, TIPO_INFO } from "@/lib/tipos";
import { TipoIcon } from "@/components/board/TipoIcon";
import { TIPOS_DADO } from "@/lib/camposInfo";
import type { TipoCard, TipoDado } from "@prisma/client";

const ICONES: Record<TipoDado, React.ComponentType<{ size?: number; "aria-hidden"?: boolean }>> = {
  TEXTO_CURTO: Type, TEXTO_LONGO: AlignLeft, NUMERO: Hash, DATA: Calendar, LISTA: List, MULTISSELECAO: ListChecks, USUARIO: User,
  CHECKBOX: CheckSquare, MOEDA: Coins, URL: LinkIcon, FORMULA: FunctionSquare, VINCULO: Link2,
};

/** Painel lateral para criar um campo. */
export function CampoPanel({ tipoInicial, onFechar }: { tipoInicial?: TipoCard; onFechar: () => void }) {
  const router = useRouter();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { ref.current?.showModal(); }, []);
  const [nome, setNome] = useState("");
  const [tipoDado, setTipoDado] = useState<TipoDado>("TEXTO_CURTO");
  const [opcoes, setOpcoes] = useState("");
  const [moeda, setMoeda] = useState("BRL");
  const [casas, setCasas] = useState(2);
  const [expressao, setExpressao] = useState("");
  const [tipos, setTipos] = useState<TipoCard[]>(tipoInicial ? [tipoInicial] : []);
  const [obrig, setObrig] = useState(false);
  const [padrao, setPadrao] = useState(false);
  const [secao, setSecao] = useState("Campos adicionais");
  const [erro, setErro] = useState("");
  const [pendente, start] = useTransition();

  function salvar(e: React.FormEvent) {
    e.preventDefault();
    const config: Record<string, unknown> = {};
    if (tipoDado === "LISTA" || tipoDado === "MULTISSELECAO") config.opcoes = opcoes.split("\n").map((s) => s.trim()).filter(Boolean);
    if (tipoDado === "MOEDA") { config.moeda = moeda; config.casas = casas; }
    if (tipoDado === "FORMULA") config.expressao = expressao;
    start(async () => {
      const r = await criarCampoAction({ nome, tipoDado, config, isSystemDefault: padrao, secaoPadrao: secao, tipos: tipos.map((t) => ({ tipoCard: t, obrigatorio: obrig })) });
      if (!r.ok) { setErro(r.erro); return; }
      onFechar(); router.refresh();
    });
  }

  return (
    <dialog ref={ref} onClose={onFechar} aria-labelledby="cp-titulo" className="fixed inset-y-0 left-auto right-0 m-0 h-full max-h-none w-full max-w-md rounded-none p-0 shadow-xl backdrop:bg-black/40">
      <form onSubmit={salvar} className="flex h-full flex-col">
        <header className="flex items-center border-b border-borda p-5"><h2 id="cp-titulo" className="text-lg font-semibold">Novo campo</h2>
          <button type="button" className="btn ml-auto px-2" aria-label="Fechar" onClick={onFechar}><X size={16} aria-hidden /></button></header>
        <div className="flex-1 space-y-5 overflow-y-auto p-5">
          {erro && <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{erro}</p>}
          <div><label htmlFor="cp-nome" className="rotulo">Nome do campo *</label><input id="cp-nome" className="campo" value={nome} onChange={(e) => setNome(e.target.value)} required /></div>
          <fieldset><legend className="rotulo">Tipo de dado</legend>
            <div className="grid grid-cols-3 gap-2">
              {(Object.keys(TIPOS_DADO) as TipoDado[]).map((t) => { const I = ICONES[t]; return (
                <label key={t} className={`flex cursor-pointer flex-col items-center gap-1 rounded-lg border p-2 text-center text-xs ${tipoDado === t ? "border-marca bg-teal-50 font-medium" : "border-borda"}`}>
                  <input type="radio" name="tipoDado" value={t} checked={tipoDado === t} onChange={() => setTipoDado(t)} className="sr-only" /><I size={18} aria-hidden />{TIPOS_DADO[t]}</label>); })}
            </div>
          </fieldset>
          {(tipoDado === "LISTA" || tipoDado === "MULTISSELECAO") && (
            <div><label htmlFor="cp-op" className="rotulo">Itens da lista (um por linha)</label><textarea id="cp-op" rows={4} className="campo" value={opcoes} onChange={(e) => setOpcoes(e.target.value)} /></div>)}
          {tipoDado === "MOEDA" && (
            <div className="flex gap-3">
              <div className="flex-1"><label htmlFor="cp-moeda" className="rotulo">Moeda</label>
                <select id="cp-moeda" className="campo" value={moeda} onChange={(e) => setMoeda(e.target.value)}>{["BRL", "USD", "EUR"].map((m) => <option key={m}>{m}</option>)}</select></div>
              <div className="flex-1"><label htmlFor="cp-casas" className="rotulo">Casas decimais</label>
                <input id="cp-casas" type="number" min={0} max={6} className="campo" value={casas} onChange={(e) => setCasas(Number(e.target.value))} /></div>
            </div>)}
          {tipoDado === "FORMULA" && (
            <div><label htmlFor="cp-f" className="rotulo">Fórmula</label>
              <textarea id="cp-f" rows={3} className="campo font-mono text-xs" placeholder='[Data de entrega] < HOJE() E [Status] != "Concluído"' value={expressao} onChange={(e) => setExpressao(e.target.value)} />
              <p className="mt-1 text-xs text-suave">Use [Nome do campo], HOJE(), E, OU, NAO e comparações.</p></div>)}
          <div><label htmlFor="cp-sec" className="rotulo">Seção</label><input id="cp-sec" className="campo" value={secao} onChange={(e) => setSecao(e.target.value)} /></div>
          <fieldset><legend className="rotulo">Aplicar nos tipos de card</legend>
            <div className="flex flex-wrap gap-2">{TIPOS.map((t) => (
              <label key={t} className={`flex cursor-pointer items-center gap-1.5 rounded-lg border px-2 py-1 text-sm ${tipos.includes(t) ? "border-marca bg-teal-50" : "border-borda"}`}>
                <input type="checkbox" className="accent-marca" checked={tipos.includes(t) || padrao} disabled={padrao}
                  onChange={(e) => setTipos((c) => (e.target.checked ? [...c, t] : c.filter((x) => x !== t)))} /><TipoIcon tipo={t} />{TIPO_INFO[t].nome}</label>))}</div>
          </fieldset>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-marca" checked={obrig} onChange={(e) => setObrig(e.target.checked)} />Campo obrigatório ao criar o card</label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1 accent-marca" checked={padrao} onChange={(e) => setPadrao(e.target.checked)} />
            <span>Campo padrão do sistema<span className="block text-xs text-suave">Aparece automaticamente em todos os boards, atuais e futuros.</span></span></label>
        </div>
        <footer className="flex justify-end gap-2 border-t border-borda p-4"><button type="button" className="btn" onClick={onFechar}>Cancelar</button><button className="btn btn-primario" disabled={pendente}>Criar campo</button></footer>
      </form>
    </dialog>
  );
}

export function BotaoNovoCampo({ tipoInicial, rotulo = "+ Novo campo", primario = true }: { tipoInicial?: TipoCard; rotulo?: string; primario?: boolean }) {
  const [aberto, setAberto] = useState(false);
  return (<><button type="button" className={`btn ${primario ? "btn-primario" : ""}`} onClick={() => setAberto(true)}>{rotulo}</button>
    {aberto && <CampoPanel tipoInicial={tipoInicial} onFechar={() => setAberto(false)} />}</>);
}

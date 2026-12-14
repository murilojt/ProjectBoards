#!/usr/bin/env python3
"""Lê os cronogramas (.xlsx) de dados-cronogramas/ e gera os dados da demo (docs/index.html).

Regras:
  Epic          = projeto (nome no cabeçalho; gerente de projetos como responsável)
  Feature       = fase (linha "Resumo"); tarefas soltas no nível das fases vão para a Feature "Encerramento"
  User Story    = cada "Tarefa" ou "Marco" do cronograma
  Status        = % avanço informado: 100% Concluído · >0% Em andamento · 0% A fazer
  Data entrega  = término planejado dos itens concluídos
Formato "Modelo para importar" (aba Cronograma, colunas Nº/Nível/Atividade/Tipo/Início/Fim/.../Responsável/% concluído):
  o nome do Epic vem do título da planilha sem o prefixo "SAP - Delivery - "; Nível 1 = Feature, Nível 2 = User Story, Nível 3 = Task.
Arquivo de responsáveis (export do Planner, colunas "Nome" e "Atribuída a"): vale como de-para dos responsáveis do projeto de
mesmo nome; não vira projeto. Cada linha é casada com a do cronograma pelo título, na ordem; o "Proprietário do plano" é o
responsável do Epic.
Uso:  python3 scripts/cronogramas-para-demo.py        (exige openpyxl)
"""
import glob, json, os, re, sys, warnings
from collections import Counter
import openpyxl
warnings.filterwarnings("ignore")

RAIZ = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
HTML = os.path.join(RAIZ, "docs", "index.html")
AVISOS = []

def iso(v):
    return v.strftime("%Y-%m-%d") if hasattr(v, "strftime") else None

def pessoas(txt):
    out = []
    for p in (txt or "").split(";"):
        p = re.sub(r"(\s*\([^)]*\)?)+\s*$", "", p).strip()  # tira (SWO), (MYR), (AMS), "(SWO" sem fechar
        if p and p not in out:
            out.append(p)
    return out

def col_de(av):
    return 4 if av is not None and av >= 0.999 else (1 if av and av > 0 else 0)

def juntar(filhos):
    ini = [f["i"] for f in filhos if f.get("i")]
    fim = [f["f"] for f in filhos if f.get("f")]
    return (min(ini) if ini else None, max(fim) if fim else None)

def col_pai(filhos):
    cols = [f["c"] for f in filhos]
    if cols and all(c == 4 for c in cols): return 4
    return 1 if any(c > 0 for c in cols) else 0

def conc_pai(filhos):
    ks = [f["k"] for f in filhos if f.get("k")]
    return max(ks) if ks else None

RESPONSAVEIS = {}  # nome do projeto -> {"dono": [...], "linhas": {título: [[nomes], ...]}}

def norm(t):
    return re.sub(r"\s+", " ", str(t or "")).strip().casefold()

def ler_planner(ws):
    """Export do Planner: devolve (nome do projeto, dados) ou None se a planilha não for desse formato."""
    cab = {str(ws.cell(r, 1).value or "").strip(): ws.cell(r, 2).value for r in range(1, 9)}
    topo = next((r for r in range(1, 15) if str(ws.cell(r, 4).value or "").startswith("Atribuída")), None)
    if topo is None or not cab.get("Nome do projeto"): return None
    linhas = {}
    for r in range(topo + 1, ws.max_row + 1):
        titulo, quem = ws.cell(r, 3).value, ws.cell(r, 4).value
        if not titulo: continue
        nomes = [re.sub(r"^#\s*", "", x.strip()).strip() for x in str(quem or "").split(",")]
        linhas.setdefault(norm(titulo), []).append([n for n in nomes if n])
    dono = [re.sub(r"^#\s*", "", str(cab.get("Proprietário do plano") or "")).strip()]
    return str(cab["Nome do projeto"]).strip(), dict(dono=[d for d in dono if d], linhas=linhas)

def ler_bitrix(arq, ws):
    titulo = str(ws.cell(1, 1).value or "")
    nome = re.sub(r"^Cronograma do projeto:\s*", "", titulo).strip()
    nome = re.sub(r"^SAP\s*-\s*Delivery\s*-\s*", "", nome).strip() or os.path.basename(arq)
    linhas = []
    for r in range(4, ws.max_row + 1):
        v = [ws.cell(r, c).value for c in range(1, 13)]
        if v[2] is None or not str(v[2]).strip() or v[1] is None: continue
        linhas.append(dict(id=v[0], nivel=int(v[1]), titulo=str(v[2]).strip(), tipo=str(v[3] or "").strip(), ini=iso(v[4]), fim=iso(v[5]),
                           resp=pessoas(v[8]), av=v[9], desc=str(v[10] or "").strip(), linha=r))
    resp_ext = RESPONSAVEIS.get(nome)
    fila = {k: [list(x) for x in v] for k, v in resp_ext["linhas"].items()} if resp_ext else {}
    def no(l, tipo):
        marco = l["tipo"] == "Marco"
        if resp_ext and not l["resp"] and l["nivel"] > 1:
            q = fila.get(norm(l["titulo"]))
            if q: l = dict(l, resp=q.pop(0))
            else: AVISOS.append(f"{nome}: '{l['titulo']}' (linha {l['linha']}) não foi achado na planilha de responsáveis.")
        ini, fim = l["ini"], l["fim"]
        if marco and fim and ini != fim: ini = fim
        c = col_de(l["av"])
        d = l["desc"] or (f"Item {l['id']} do cronograma" + (" (marco)." if marco else "."))
        return dict(t=tipo, n=l["titulo"], r=l["resp"], i=ini, f=fim, c=c, k=fim if c == 4 else None, d=d, h=[])
    def fecha(n):  # pais: datas, status e responsáveis a partir dos filhos
        if not n["h"]: return n
        for h in n["h"]: fecha(h)
        i, f = juntar(n["h"])
        n["i"], n["f"] = n["i"] or i, n["f"] or f
        n["c"] = col_pai(n["h"]); n["k"] = conc_pai(n["h"]) if n["c"] == 4 else None
        if not n["r"]:
            for h in n["h"]:
                for p in h["r"]:
                    if p not in n["r"]: n["r"].append(p)
            n["r"] = n["r"][:3]
        return n
    feats, soltas, fase, us = [], [], None, None
    for l in linhas:
        if l["nivel"] == 1:
            fase = no(l, "FEATURE"); feats.append(fase); us = None
        elif l["nivel"] == 2:
            us = no(l, "USER_STORY")
            if fase is None:
                AVISOS.append(f"{nome}: '{l['titulo']}' (linha {l['linha']}) está fora de uma fase; foi para a Feature 'Encerramento'.")
                soltas.append(us)
            else: fase["h"].append(us)
        else:
            if us is None: AVISOS.append(f"{nome}: '{l['titulo']}' (linha {l['linha']}) não tem item de nível 2 acima; ignorado."); continue
            us["h"].append(no(l, "TASK"))
    if soltas: feats.append(dict(t="FEATURE", n="Encerramento", r=[], i=None, f=None, c=0, k=None, d="", h=soltas))
    for f in feats: fecha(f)
    sem = sum(1 for l in linhas if not l["resp"] and l["nivel"] > 1) if not resp_ext else 0
    if sem: AVISOS.append(f"{nome}: {sem} item(ns) sem responsável (ficam com {PADRAO}).")
    for l in linhas:
        if l["nivel"] == 1 and l["av"] is not None:
            f = next(x for x in feats if x["n"] == l["titulo"])
            if (f["c"] == 4) != (l["av"] >= 0.999): AVISOS.append(f"{nome}: a fase '{l['titulo']}' diz {round(l['av'] * 100)}% concluído, mas os itens dela indicam o contrário; usei o status dos itens.")
    ini, fim = juntar(feats)
    c = col_pai(feats)
    return dict(t="EPIC", n=nome, r=list(resp_ext["dono"]) if resp_ext else [], i=ini, f=fim, c=c, k=conc_pai(feats) if c == 4 else None,
                d=f"Cronograma importado do modelo ({len(linhas)} linhas).", h=feats)

def ler(arq):
    ws = openpyxl.load_workbook(arq, data_only=True).active
    if str(ws.cell(3, 2).value or "").startswith("Nível"):
        return ler_bitrix(arq, ws)
    cab = {str(ws.cell(r, 1).value or "").strip(): ws.cell(r, 3).value or ws.cell(r, 2).value for r in range(1, 9)}
    nome = str(cab.get("Nome do projeto") or os.path.basename(arq)).strip()
    linhas = []
    for r in range(11, ws.max_row + 1):
        v = [ws.cell(r, c).value for c in range(1, 12)]
        if v[0] is None and v[2] is None: continue
        i, tipo, titulo, resp, ini, fim, _d, _dep, av, _ac, _dc = v
        linhas.append(dict(id=str(i).strip(), tipo=str(tipo).strip(), titulo=str(titulo).strip(), resp=pessoas(resp), ini=iso(ini), fim=iso(fim), av=av, linha=r))
    prof = lambda l: l["id"].count(".") + 1
    resumos = [l for l in linhas[1:] if l["tipo"] == "Resumo"]  # linhas[0] = resumo do projeto
    if linhas[0]["titulo"] not in nome:
        AVISOS.append(f"{nome}: o título da linha-resumo do projeto no arquivo é '{linhas[0]['titulo']}'; usei o nome do cabeçalho.")
    prof_fase = Counter(prof(l) for l in resumos).most_common(1)[0][0]
    fases, soltas, atual = [], [], None
    for l in linhas[1:]:
        if l["tipo"] == "Resumo":
            atual = dict(l, cards=[]); fases.append(atual)
        elif prof(l) > prof_fase and atual is not None:
            atual["cards"].append(l)
        else:
            soltas.append(l)
    def card(l):
        marco = l["tipo"] == "Marco"
        ini, fim = l["ini"], l["fim"]
        if marco and fim and ini != fim:
            AVISOS.append(f"{nome}: marco '{l['titulo']}' (linha {l['linha']}) tinha início {ini} e fim {fim}; usei {fim} nos dois.")
            ini = fim
        if not fim: AVISOS.append(f"{nome}: '{l['titulo']}' (linha {l['linha']}) está sem datas.")
        if not l["resp"]: AVISOS.append(f"{nome}: '{l['titulo']}' (linha {l['linha']}) está sem responsável.")
        c = col_de(l["av"])
        return dict(t="USER_STORY", n=l["titulo"], r=l["resp"], i=ini, f=fim, c=c, k=fim if c == 4 else None,
                    d=f"Item {l['id']} do cronograma" + (" (marco)." if marco else "."))
    def feature(titulo, cards, base=None):
        cs = [card(x) for x in cards]
        ini, fim = juntar(cs)
        if base and base["ini"] and base["fim"]: ini, fim = min(ini or base["ini"], base["ini"]), max(fim or base["fim"], base["fim"])
        resp = []
        for c in cs:
            for p in c["r"]:
                if p not in resp: resp.append(p)
        return dict(t="FEATURE", n=titulo, r=resp[:3], i=ini, f=fim, c=col_pai(cs), k=conc_pai(cs) if col_pai(cs) == 4 else None, h=cs)
    feats = [feature(f["titulo"], f["cards"], f) for f in fases]
    if soltas: feats.append(feature("Encerramento", soltas))
    ini, fim = juntar(feats)
    gerente = pessoas(str(cab.get("Gerente de Projetos") or ""))
    atual = cab.get("Última Atualização"); pc = cab.get("% concluída")
    desc = f"Gerente de projetos: {gerente[0] if gerente else '—'}." + (f" Cronograma atualizado em {iso(atual)[8:]}/{iso(atual)[5:7]}/{iso(atual)[:4]}" if iso(atual) else "") + (f" (avanço informado: {round(pc * 100)}%)." if pc is not None else ".")
    h0 = cab.get("Data de Início do projeto"); h1 = cab.get("Data de término do projeto")
    if iso(h0) and ini and iso(h0) != ini: AVISOS.append(f"{nome}: início no cabeçalho ({iso(h0)}) difere da menor data das tarefas ({ini}); usei a das tarefas.")
    if iso(h1) and fim and iso(h1) != fim: AVISOS.append(f"{nome}: término no cabeçalho ({iso(h1)}) difere da maior data das tarefas ({fim}); usei a das tarefas.")
    c = col_pai(feats)
    return dict(t="EPIC", n=nome, r=gerente, i=ini, f=fim, c=c, k=conc_pai(feats) if c == 4 else None, d=desc, h=feats)

PADRAO = "Murilo Tin"  # responsável dos cards que vêm sem responsável na planilha

def preencher(n):
    if not n["r"]: n["r"] = [PADRAO]
    for h in n.get("h", []): preencher(h)

def contar(n, acc):
    acc[n["t"]] += 1
    for h in n.get("h", []): contar(h, acc)

def main():
    arqs = sorted(glob.glob(os.path.join(RAIZ, "dados-cronogramas", "*.xlsx")), key=lambda a: [int(x) if x.isdigit() else x for x in re.split(r"(\d+)", os.path.basename(a))])
    planilhas = []
    for a in arqs:
        pl = ler_planner(openpyxl.load_workbook(a, data_only=True).active)
        if pl: RESPONSAVEIS[pl[0]] = pl[1]
        else: planilhas.append(a)
    projetos = [ler(a) for a in planilhas]
    for p in projetos: preencher(p)
    nomes = []
    def coleta(n):
        for p in n.get("r", []):
            if p not in nomes and p != PADRAO: nomes.append(p)
        for h in n.get("h", []): coleta(h)
    for p in projetos: coleta(p)
    dados = dict(usuarios=sorted(nomes, key=str.casefold), projetos=projetos)
    js = json.dumps(dados, ensure_ascii=False, separators=(",", ":"))
    html = open(HTML, encoding="utf-8").read()
    ini, fim = "/*DADOS_INI*/", "/*DADOS_FIM*/"
    if ini not in html:
        sys.exit("Marcadores /*DADOS_INI*/ ... /*DADOS_FIM*/ não encontrados em docs/index.html")
    a, b = html.index(ini) + len(ini), html.index(fim)
    open(HTML, "w", encoding="utf-8").write(html[:a] + "const DADOS=" + js + ";" + html[b:])
    tot = Counter()
    for p in projetos: contar(p, tot)
    print(f"{len(projetos)} projetos · {tot['FEATURE']} features · {tot['USER_STORY']} user stories · {len(dados['usuarios'])} pessoas")
    for p in projetos: print("  -", p["n"], "|", p["i"], "→", p["f"], "| gerente:", ", ".join(p["r"]))
    print("Pessoas:", "; ".join(dados["usuarios"]))
    for a in AVISOS: print("AVISO:", a)

if __name__ == "__main__":
    main()

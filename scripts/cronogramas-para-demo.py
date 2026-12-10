#!/usr/bin/env python3
"""Lê os cronogramas (.xlsx) de dados-cronogramas/ e gera os dados da demo (docs/index.html).

Regras:
  Epic          = projeto (nome no cabeçalho; gerente de projetos como responsável)
  Feature       = fase (linha "Resumo"); tarefas soltas no nível das fases vão para a Feature "Encerramento"
  User Story    = cada "Tarefa" ou "Marco" do cronograma
  Status        = % avanço informado: 100% Concluído · >0% Em andamento · 0% A fazer
  Data entrega  = término planejado dos itens concluídos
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

def ler(arq):
    ws = openpyxl.load_workbook(arq, data_only=True).active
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

def contar(n, acc):
    acc[n["t"]] += 1
    for h in n.get("h", []): contar(h, acc)

def main():
    arqs = sorted(glob.glob(os.path.join(RAIZ, "dados-cronogramas", "*.xlsx")), key=lambda a: [int(x) if x.isdigit() else x for x in re.split(r"(\d+)", os.path.basename(a))])
    projetos = [ler(a) for a in arqs]
    nomes = []
    def coleta(n):
        for p in n.get("r", []):
            if p not in nomes: nomes.append(p)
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

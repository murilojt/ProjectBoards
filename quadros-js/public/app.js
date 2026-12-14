"use strict";

/* ===== Constantes ===== */
const TIPOS=['INITIATIVE','EPIC','FEATURE','USER_STORY','TASK','BUG'];
const INFO={INITIATIVE:{n:'Initiative',p:'Initiatives',l:'I',c:'#0E7490'},EPIC:{n:'Epic',p:'Epics',l:'E',c:'#C2410C'},FEATURE:{n:'Feature',p:'Features',l:'F',c:'#7C3AED'},USER_STORY:{n:'User Story',p:'User Stories',l:'S',c:'#2563EB'},TASK:{n:'Task',p:'Tasks',l:'T',c:'#B7791F'},BUG:{n:'Bug',p:'Bugs',l:'B',c:'#DC2626'}};
const PAI={EPIC:'INITIATIVE',FEATURE:'EPIC',USER_STORY:'FEATURE',TASK:'USER_STORY',BUG:'USER_STORY'};
const FILHOS={INITIATIVE:['EPIC'],EPIC:['FEATURE'],FEATURE:['USER_STORY'],USER_STORY:['TASK','BUG']};
const NIVEIS=[['INITIATIVE','Direcionadores estratégicos que agrupam Epics'],['EPIC','Iniciativas grandes, várias sprints'],['FEATURE','Entregas que compõem um Epic'],['USER_STORY','Itens da sprint · Tasks e Bugs dentro']];
const TIPOS_DADO={TEXTO_CURTO:'Texto curto',TEXTO_LONGO:'Texto longo',NUMERO:'Número',DATA:'Data',LISTA:'Lista',MULTISSELECAO:'Multisseleção',USUARIO:'Usuário',CHECKBOX:'Checkbox',MOEDA:'Moeda',URL:'URL',FORMULA:'Fórmula'};
const CATS={PENDENTE:'Pendente',EM_PROGRESSO:'Em progresso',CONCLUIDO:'Concluído'};
const PAPEIS={ADMIN:'Administrador',MEMBRO:'Membro',LEITOR:'Leitor'};
const hoje=()=>new Date().toISOString().slice(0,10);
const ISO=d=>d.toISOString().slice(0,10);const msI=iso=>Date.parse(iso+'T00:00:00Z');const diffI=(a,b)=>Math.round((msI(b)-msI(a))/864e5);const addIso=(iso,n)=>ISO(new Date(msI(iso)+n*864e5));
const addDias=n=>{const d=new Date();d.setDate(d.getDate()+n);return d.toISOString().slice(0,10)};
const uid=()=>Math.random().toString(36).slice(2,10);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const fmtData=d=>d?d.split('-').reverse().join('/'):'';
const ha=t=>{const s=(Date.now()-t)/1000;if(s<60)return'agora';const m=s/60;if(m<60)return`há ${Math.floor(m)} min`;const h=m/60;if(h<24)return`há ${Math.floor(h)} h`;return`há ${Math.floor(h/24)} d`};

/* ===== Fórmulas (sem eval) ===== */
function formula(src,res){
  const t=[];let i=0;
  while(i<src.length){const c=src[i];
    if(/\s/.test(c)){i++;continue}
    if(c==='['){const j=src.indexOf(']',i);t.push(['r',src.slice(i+1,j)]);i=j+1;continue}
    if(c==='"'){const j=src.indexOf('"',i+1);t.push(['s',src.slice(i+1,j)]);i=j+1;continue}
    let m;if(m=/^\d+(\.\d+)?/.exec(src.slice(i))){t.push(['n',+m[0]]);i+=m[0].length;continue}
    if(m=/^[A-Za-zÀ-ú_]+/.exec(src.slice(i))){t.push(['i',m[0].toUpperCase()]);i+=m[0].length;continue}
    const d=src.slice(i,i+2);if(['<=','>=','!=','<>'].includes(d)){t.push(['o',d]);i+=2;continue}
    t.push(['o',c]);i++}
  let p=0;const pk=()=>t[p],eat=()=>t[p++];
  const isI=v=>pk()&&pk()[0]==='i'&&pk()[1]===v;
  const ou=()=>{let l=e();while(isI('OU')){eat();const r=e();l=!!l||!!r}return l};
  const e=()=>{let l=nao();while(isI('E')){eat();const r=nao();l=!!l&&!!r}return l};
  const nao=()=>{if(isI('NAO')){eat();return!nao()}return cmp()};
  const cmp=()=>{const l=soma();const o=pk();if(o&&o[0]==='o'&&['<','>','<=','>=','=','!=','<>'].includes(o[1])){eat();const r=soma();
    if(o[1]==='=')return l===r;if(o[1]==='!='||o[1]==='<>')return l!==r;if(l==null||r==null||l===''||r==='')return false;
    return o[1]==='<'?l<r:o[1]==='>'?l>r:o[1]==='<='?l<=r:l>=r}return l};
  const soma=()=>{let l=atom();while(pk()&&pk()[0]==='o'&&'+-'.includes(pk()[1])){const o=eat()[1],r=atom();l=o==='+'?(+l||0)+(+r||0):(+l||0)-(+r||0)}return l};
  const atom=()=>{const x=eat();if(!x)throw 0;if(x[0]==='n'||x[0]==='s')return x[1];if(x[0]==='r')return res(x[1]);
    if(x[0]==='o'&&x[1]==='('){const v=ou();eat();return v}
    if(x[0]==='i'&&x[1]==='HOJE'){eat();eat();return hoje()}throw 0};
  try{return ou()}catch{return null}
}

/* ===== Estado ===== */
let S=null;
const U={page:'inicio',nivelOpen:false,exp:{},dialog:null,card:null,filtro:{q:'',resp:'',prio:''},aba:'com',confirm:false,backAberto:null,drag:null,erro:''};
/* Preferências de interface (visão, nível, zoom...) são salvas por usuário no servidor */
const salvar=()=>{clearTimeout(salvar.t);salvar.t=setTimeout(()=>{if(!S)return;const{papel,...p}=S.ui;fetch('/api/prefs',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(p)}).catch(()=>{})},400)};
function aplicar(e){
  const base={boardId:null,nivel:'USER_STORY',visao:'board',expand:true,g:{modo:'epics',proj:null,zoom:'mes'}};
  const ui={...base,...(S?S.ui:e.prefs)};
  S={users:e.users,boards:e.boards,items:e.items,campos:e.campos,linhasBase:e.linhasBase||[],eu:e.eu,ui:{...ui,papel:e.eu.papel}};
  if(!S.boards.some(b=>b.id===S.ui.boardId))S.ui.boardId=S.boards[0]?.id??null;
}
/* Chamada à API: aplica o estado devolvido; em caso de erro mostra aviso (a menos que quiet) */
async function api(metodo,url,corpo,quiet){
  let r,j={};
  try{r=await fetch(url,{method:metodo,headers:{'Content-Type':'application/json'},body:corpo===undefined?undefined:JSON.stringify(corpo)});j=await r.json().catch(()=>({}))}
  catch{if(!quiet)toast('Sem conexão com o servidor.');return{erro:'Sem conexão com o servidor.'}}
  if(r.status===401){location.href='/entrar.html';return{erro:'Sessão expirada.'}}
  if(!r.ok){if(!quiet)toast(j.erro||'Erro inesperado.');return{erro:j.erro||'Erro inesperado.'}}
  if(j.estado)aplicar(j.estado);
  return j;
}
async function carregar(){
  const r=await fetch('/api/estado');if(r.status===401){location.href='/entrar.html';return}
  aplicar((await r.json()).estado);render();
}
const board=()=>S.boards.find(b=>b.id===S.ui.boardId)||S.boards[0]||null;
const item=id=>S.items.find(i=>i.id===id);
const usr=id=>S.users.find(u=>u.id===id);
const col=(b,id)=>b.colunas.find(c=>c.id===id);
const cat=it=>col(S.boards.find(b=>b.id===it.boardId),it.col)?.cat;
const filhosDe=id=>S.items.filter(i=>i.parent===id);
const codigo=it=>`${S.boards.find(b=>b.id===it.boardId).prefixo}-${it.num}`;
const pode=a=>a==='admin'?S.ui.papel==='ADMIN':S.ui.papel!=='LEITOR';
const pct=it=>{const f=filhosDe(it.id);return f.length?Math.round(f.filter(x=>cat(x)==='CONCLUIDO').length/f.length*100):0};
const camposDe=(tipo,b)=>S.campos.filter(c=>c.tipos[tipo]?.ativo);
const visForm=(b,c)=>b.vis?.[c.id]?.form!==false;
const visCard=(b,c)=>b.vis?.[c.id]?.card??!!c.card;
const toast=m=>{const t=document.createElement('div');t.className='toast';t.setAttribute('role','status');t.textContent=m;document.body.appendChild(t);setTimeout(()=>t.remove(),2600)};

/* ===== Ações (o servidor valida permissões e regras; aqui só enviamos) ===== */
async function criar(d){
  const r=await api('POST','/api/cards',{boardId:board().id,tipo:d.tipo,titulo:d.titulo,parent:d.parent,col:d.col,resp:d.resp,campos:d.campos},true);
  return r.erro||'';
}
async function mover(id,colId,antesDe){
  if(!pode('edit'))return toast('Perfil Leitor não pode mover cards.');
  const it=item(id);if(!it)return;
  // atualização otimista (sem piscar); o estado do servidor substitui em seguida
  S.items=S.items.filter(x=>x.id!==id);let idx=antesDe?S.items.findIndex(x=>x.id===antesDe):-1;if(idx<0)idx=S.items.length;S.items.splice(idx,0,it);it.col=colId;render();
  const r=await api('POST',`/api/cards/${id}/mover`,{col:colId,antesDe});if(r.erro)await carregar();
}
async function concluir(id,v){
  if(!pode('edit'))return toast('Perfil Leitor não pode editar.');
  const b=board();const alvo=v?b.colunas.find(c=>c.cat==='CONCLUIDO'):(b.colunas.find(c=>c.cat==='PENDENTE')||b.colunas[0]);
  if(!alvo)return toast('Configure uma coluna na categoria Concluído.');await mover(id,alvo.id);
}
const excluir=(id,modo)=>api('DELETE',`/api/cards/${id}?modo=${modo}`);
const setCampos=(id,campos,quiet)=>api('PATCH',`/api/cards/${id}`,{campos},quiet);
async function setCampo(it,c,v){return(await setCampos(it.id,{[c.id]:v},true)).erro||''}

/* ===== Visual ===== */
const ic=(t,s=16)=>`<span class="ic" style="background:${INFO[t].c};width:${s}px;height:${s}px;font-size:${s*.62}px" aria-hidden="true">${INFO[t].l}</span>`;
const tchip=t=>`<span class="tc" style="background:${INFO[t].c}18;color:${INFO[t].c}">${ic(t,14)}${INFO[t].n}</span>`;
const av=(id,s=24)=>{const u=usr(id);return u?`<span class="av" title="${esc(u.nome)}" aria-label="${esc(u.nome)}" style="background:${u.cor};width:${s}px;height:${s}px;font-size:${s*.4}px">${u.nome.split(' ').map(p=>p[0]).slice(0,2).join('')}</span>`:''};
const avs=ids=>`<span style="display:flex;padding-left:6px">${ids.map(i=>av(i)).join('')}</span>`;

const ROT_DATA={f_ini:'Início',f_ent:'Fim',f_conc:'Entrega'};
function chipsDe(it,b){
  const out=[];const st=col(b,it.col)?.nome;
  for(const c of camposDe(it.tipo,b)){if(!visCard(b,c)||!visForm(b,c))continue;
    if(c.tipo==='FORMULA'){const r=formula(c.expr,n=>n==='Status'?st:(()=>{const f=S.campos.find(x=>x.nome===n);return f?it.campos[f.id]??null:null})());if(r===true)out.push(`<span class="chip alerta">${esc(c.nome)}</span>`);continue}
    const v=it.campos[c.id];if(v==null||v==='')continue;
    if(c.id==='f_prio')out.push(`<span class="chip ${v==='Alta'?'alta':v==='Média'?'media':'baixa'}">${esc(v)}</span>`);
    else out.push(`<span class="chip">${esc(c.id==='f_pts'?v+' pts':ROT_DATA[c.id]?ROT_DATA[c.id]+' '+fmtData(v).slice(0,5):c.tipo==='DATA'?fmtData(v):Array.isArray(v)?v.join(', '):v)}</span>`)}
  return out.join('');
}
function cardHTML(it,b){
  const tf=FILHOS[it.tipo]||[],fs=filhosDe(it.id),pai=it.parent?item(it.parent):null;
  const aberto=U.exp[it.id]??S.ui.expand;
  const cont=tf.map(t=>{const l=fs.filter(f=>f.tipo===t);return`<button class="cont" data-a="tog" data-id="${it.id}" aria-expanded="${aberto}" aria-label="${INFO[t].p}: ${l.filter(f=>cat(f)==='CONCLUIDO').length} de ${l.length} concluídos">${ic(t,14)}${l.filter(f=>cat(f)==='CONCLUIDO').length}/${l.length}${l.length?(aberto?' ▾':' ▸'):''}</button>`}).join('');
  const lista=tf.length&&aberto?`<div class="fl">${pode('edit')?`<button class="btn s" data-a="addf" data-id="${it.id}">+ Adicionar ${tf.length>1?'Task / Bug':INFO[tf[0]].n}</button>`:''}<ul>${fs.map(f=>{const ok=cat(f)==='CONCLUIDO';return`<li><input type="checkbox" ${ok?'checked':''} ${pode('edit')?'':'disabled'} data-a="chk" data-id="${f.id}" aria-label="Concluir ${esc(f.titulo)}">${ic(f.tipo)}${f.resp[0]?av(f.resp[0],20):''}<button class="lk ${ok?'feito':''}" title="${esc(f.titulo)}" data-a="abrir" data-id="${f.id}">${esc(f.titulo)}</button></li>`}).join('')}</ul></div>`:'';
  return`<article class="card" draggable="${pode('edit')}" data-card="${it.id}" style="border-top:3px solid ${INFO[it.tipo].c}"><div class="in">
    <div class="linha" style="gap:8px">${tchip(it.tipo)}<span style="color:var(--suave);font-size:12px">${codigo(it)}</span><span class="sp">${avs(it.resp)}</span></div>
    <button class="ti" data-a="abrir" data-id="${it.id}">${esc(it.titulo)}</button>
    ${pai?`<div class="pai">${ic(pai.tipo,14)}<span>${esc(pai.titulo)}</span></div>`:''}
    ${chipsDe(it,b)?`<div class="linha" style="gap:6px">${chipsDe(it,b)}</div>`:''}
    ${tf.length&&fs.length?`<div class="bar" role="progressbar" aria-valuenow="${pct(it)}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso dos filhos"><i style="width:${pct(it)}%"></i></div>`:''}
    ${tf.length?`<div class="linha" style="gap:6px">${cont}</div>`:''}</div>${lista}</article>`;
}
function doNivel(b){
  const f=U.filtro;
  return S.items.filter(i=>i.boardId===b.id&&(S.ui.nivel==='USER_STORY'?(i.tipo==='USER_STORY'||(i.tipo==='BUG'&&!i.parent)):i.tipo===S.ui.nivel)
   &&(!f.q||(i.titulo+codigo(i)).toLowerCase().includes(f.q.toLowerCase()))&&(!f.resp||i.resp.includes(f.resp))&&(!f.prio||i.campos.f_prio===f.prio)&&(!epicSel(b)||noEpic(i,epicSel(b))));
}

/* ===== Páginas ===== */
function sidebar(){
  return`<aside class="lat"><div class="logo"><i>▦</i>Quadros</div><nav aria-label="Principal">
  <button class="item ${U.page==='inicio'?'ativo':''}" data-a="inicio">⌂ Início</button>
  <h4>Boards</h4>${S.boards.map(b=>`<button class="item ${U.page==='board'&&b.id===S.ui.boardId?'ativo':''}" data-a="board" data-id="${b.id}"><span class="dot" style="background:${b.cor}"></span>${esc(b.nome)}</button>`).join('')}
  ${pode('admin')?'<button class="item" style="color:#94a3b8" data-a="nboard">＋ Novo board</button>':''}
  <h4>Administração</h4><button class="item ${U.page==='campos'?'ativo':''}" data-a="campos">☰ Campos personalizados</button>
  <button class="item ${U.page==='capacity'?'ativo':''}" data-a="capacity">▤ Capacity</button>
  ${pode('edit')?`<button class="item ${U.page==='importar'?'ativo':''}" data-a="importar">⇪ Importar cards</button><button class="item ${U.page==='atualizar'?'ativo':''}" data-a="atualizar">⟳ Atualizar cronograma</button>`:''}
  ${pode('admin')?`<button class="item ${U.page==='usuarios'?'ativo':''}" data-a="usuarios">👥 Usuários</button>`:''}</nav>
  <div class="rodape"><div style="color:#E5E7EB;font-weight:600">${esc(S.eu.nome)}</div><div style="margin-bottom:8px">${PAPEIS[S.eu.papel]}</div>
  ${S.eu.semLogin?'':'<button data-a="sair">Sair</button>'}</div></aside>`;
}
function topo(){
  const b=board();
  return`<header class="top"><div class="crumb">${U.page==='inicio'?'<b>Início</b>':U.page==='campos'?'<b>Campos personalizados</b>':U.page==='capacity'?'<b>Capacity</b>':U.page==='importar'?'<b>Importar cards</b>':U.page==='atualizar'?'<b>Atualizar cronograma</b>':U.page==='usuarios'?'<b>Usuários</b>':b?`Boards / <b>${esc(b.nome)}</b>`:'<b>Boards</b>'}</div>
  <div class="busca"><input type="search" id="gq" data-in="busca" placeholder="Buscar cards, boards, campos..." aria-label="Busca global" autocomplete="off"><div id="sr" hidden></div></div></header>`;
}
function boardPage(){
  const b=board(),n=S.ui.nivel,v=S.ui.visao;
  const rot=n==='USER_STORY'?'User Story':INFO[n].n;
  const dica={INITIATIVE:'Cada Initiative lista seus Epics',EPIC:'Cada Epic lista suas Features',FEATURE:'Cada Feature lista suas User Stories',USER_STORY:'Cada User Story lista suas Tasks e Bugs'}[n];
  const prios=['Alta','Média','Baixa'];
  let corpo='';
  if(v==='board'){const cards=doNivel(b);corpo=`<div class="cols">${b.colunas.map(c=>{const l=cards.filter(x=>x.col===c.id).sort((a,z)=>a.ordem-z.ordem);const x=c.wip&&l.length>c.wip;
    return`<section class="col" aria-label="${esc(c.nome)}" data-col="${c.id}"><h2><span class="dot" style="background:${c.cor}"></span>${esc(c.nome)} <small>${l.length}</small>${c.wip?`<span class="wip ${x?'x':''}">WIP ${l.length} / ${c.wip}</span>`:''}</h2><div class="cards">${l.map(i=>cardHTML(i,b)).join('')||'<p style="text-align:center;color:var(--suave);font-size:12px">Sem cards</p>'}</div></section>`}).join('')}</div>`}
  else if(v==='lista'){const l=S.items.filter(i=>i.boardId===b.id&&(!U.filtro.q||(i.titulo+codigo(i)).toLowerCase().includes(U.filtro.q.toLowerCase()))&&(!U.filtro.resp||i.resp.includes(U.filtro.resp))&&(!U.filtro.prio||i.campos.f_prio===U.filtro.prio)&&(!epicSel(b)||noEpic(i,epicSel(b))));
    corpo=`<div class="painel" style="overflow:auto"><table><caption style="position:absolute;left:-9999px">Lista de cards</caption><thead><tr><th>ID</th><th>Tipo</th><th>Título</th><th>Pai</th><th>Status</th><th>Responsável</th><th>Campos</th></tr></thead><tbody>${l.map(i=>`<tr><td style="color:var(--suave)">${codigo(i)}</td><td>${tchip(i.tipo)}</td><td><button class="lk" style="font-weight:600;text-decoration:none" data-a="abrir" data-id="${i.id}">${esc(i.titulo)}</button></td><td style="color:var(--suave)">${esc(i.parent?item(i.parent)?.titulo:'—')}</td><td>${esc(col(b,i.col)?.nome)}</td><td>${avs(i.resp)}</td><td><div class="linha" style="gap:5px">${chipsDe(i,b)}</div></td></tr>`).join('')||'<tr><td colspan="7" style="text-align:center;padding:40px;color:var(--suave)">Nenhum card encontrado.</td></tr>'}</tbody></table></div>`}
  else if(v==='gantt')corpo=gantt(b);
  else if(v==='cronograma')corpo=cronograma(b);
  else corpo=backlog(b);
  return`${v!=='backlog'?`<div class="linha" style="margin-bottom:14px"><h1>${esc(b.nome)}</h1><span class="sp"></span>
   <div class="rel"><button class="btn" data-a="nivel" aria-haspopup="listbox" aria-expanded="${U.nivelOpen}" aria-label="Nível do board">${ic(n,20)} ${INFO[n].p} ▾</button>${U.nivelOpen?`<div class="pop" role="listbox"><div class="mini" style="padding:6px 10px;text-transform:uppercase;letter-spacing:.06em">Nível do board</div>${NIVEIS.map(([t,d])=>`<button role="option" aria-selected="${t===n}" class="${t===n?'on':''}" data-a="setnivel" data-id="${t}">${ic(t,28)}<span><b>${INFO[t].p}</b><br><small style="color:var(--suave)">${d}</small></span>${t===n?'<span style="margin-left:auto;color:var(--marca)">✓</span>':''}</button>`).join('')}<div class="mini" style="padding:8px 10px;border-top:1px solid var(--borda)">${ic('TASK')} ${ic('BUG')} Tasks e Bugs aparecem como filhos do card</div></div>`:''}</div>
   <div class="tabs" role="tablist" aria-label="Visão"><button role="tab" aria-selected="${v==='board'}" class="${v==='board'?'on':''}" data-a="visao" data-id="board">Board</button><button role="tab" aria-selected="${v==='lista'}" class="${v==='lista'?'on':''}" data-a="visao" data-id="lista">Lista</button><button role="tab" aria-selected="${v==='gantt'}" class="${v==='gantt'?'on':''}" data-a="visao" data-id="gantt">Gantt</button><button role="tab" aria-selected="${v==='cronograma'}" class="${v==='cronograma'?'on':''}" data-a="visao" data-id="cronograma">Cronograma</button></div>
   <button class="btn" data-a="visao" data-id="backlog">Ver como backlog</button><button class="btn" data-a="config">⚙ Personalizar</button>
   <button class="btn p" data-a="novo" ${pode('edit')?'':'disabled'}>＋ Novo ${rot}</button></div>
  ${v==='gantt'?ganttBar(b):''}<div class="linha" style="margin-bottom:16px;${v==='gantt'||v==='cronograma'?'display:none':''}"><input class="c" id="fq" data-in="fq" placeholder="Buscar neste board…" aria-label="Buscar neste board" value="${esc(U.filtro.q)}">
   ${v==='lista'||v==='board'?epicSelect(b):''}
   <select class="c" data-in="fresp" aria-label="Responsável"><option value="">Responsável: todos</option>${S.users.map(u=>`<option value="${u.id}" ${U.filtro.resp===u.id?'selected':''}>${esc(u.nome)}</option>`).join('')}</select>
   <select class="c" data-in="fprio" aria-label="Prioridade"><option value="">Prioridade: todas</option>${prios.map(p=>`<option ${U.filtro.prio===p?'selected':''}>${p}</option>`).join('')}</select>
   <select class="c" data-in="fexp" aria-label="Mostrar filhos"><option value="1" ${S.ui.expand?'selected':''}>Mostrar filhos: expandidos</option><option value="0" ${S.ui.expand?'':'selected'}>Mostrar filhos: recolhidos</option></select>
   <span class="sp" style="color:var(--suave)">${ic(n)} ${dica}</span></div>
  ${U.filtro.q||U.filtro.resp||U.filtro.prio?`<div class="linha" style="margin-bottom:12px;gap:6px" aria-label="Filtros ativos">${[['q','Busca: '+U.filtro.q,U.filtro.q],['resp','Responsável: '+usr(U.filtro.resp)?.nome,U.filtro.resp],['prio','Prioridade: '+U.filtro.prio,U.filtro.prio]].filter(x=>x[2]).map(([k,t])=>`<span class="chip" style="background:#CCFBF1;color:#115E59;padding:3px 4px 3px 12px">${esc(t)} <button class="btn s" style="border:0;background:none;padding:0 6px" data-a="limpar" data-id="${k}" aria-label="Remover filtro ${esc(t)}">✕</button></span>`).join('')}</div>`:''}`:''}${corpo}`;
}
function backlog(b){
  const todos=S.items.filter(i=>i.boardId===b.id);const filhos=p=>todos.filter(i=>i.parent===p);
  const abertos=U.backAberto||(U.backAberto=new Set(todos.filter(i=>i.tipo==='INITIATIVE'||i.tipo==='EPIC').map(i=>i.id)));
  const raiz=todos.filter(i=>!i.parent);
  const lin=raiz.flatMap(i=>rec(i,0));
  function rec(i,n){const ab=abertos.has(i.id),tem=filhos(i.id).length;const self=linhasLinha(i,n,ab,tem);return[self,...(ab?filhos(i.id).flatMap(f=>rec(f,n+1)):[])]}
  function linhasLinha(i,n,ab,tem){const ok=cat(i)==='CONCLUIDO',pc=tem?pct(i):ok?100:0,neg=i.tipo==='INITIATIVE'||i.tipo==='EPIC'||i.tipo==='FEATURE';
    return`<li class="bk" draggable="${pode('edit')}" data-bk="${i.id}" style="list-style:none"><div class="linha" style="gap:8px;padding-left:${n*22}px;flex-wrap:nowrap;min-width:0">${tem?`<button class="btn s" style="border:0;background:none" data-a="bkt" data-id="${i.id}" aria-expanded="${ab}" aria-label="${ab?'Recolher':'Expandir'} ${esc(i.titulo)}">${ab?'▾':'▸'}</button>`:'<span style="width:30px"></span>'}${ic(i.tipo,18)}<span style="color:var(--suave);font-size:12px">${codigo(i)}</span><button class="lk" style="text-decoration:none;${neg?'font-weight:700':''}" data-a="abrir" data-id="${i.id}">${esc(i.titulo)}</button></div>
     <span class="chip" style="width:fit-content">${esc(col(b,i.col)?.nome)}</span>${i.resp[0]?av(i.resp[0]):'<span></span>'}<span style="color:var(--suave);font-size:12px">${i.campos.f_pts!=null?i.campos.f_pts+' pts':''}</span>
     <span class="linha" style="gap:8px;flex-wrap:nowrap"><span class="bar" style="flex:1" role="progressbar" aria-valuenow="${pc}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso de ${esc(i.titulo)}"><i style="width:${pc}%"></i></span><span style="font-size:12px;color:var(--suave);width:34px;text-align:right">${pc}%</span></span></li>`}
  return`<div class="linha" style="margin-bottom:14px"><h1>Backlog · ${esc(b.nome)}</h1><span class="sp"></span><button class="btn" data-a="bkall">Expandir tudo</button><button class="btn" data-a="bknone">Recolher tudo</button>
   <select class="c" data-in="bknivel" aria-label="Nível inicial"><option value="INITIATIVE">Nível inicial: Initiatives</option><option value="EPIC">Nível inicial: Epics</option><option value="FEATURE">Nível inicial: Features</option><option value="USER_STORY">Nível inicial: User Stories</option></select>
   <button class="btn" data-a="visao" data-id="board">Ver como board</button><button class="btn p" data-a="novo" ${pode('edit')?'':'disabled'}>＋ Novo item</button></div>
   <div class="painel" style="overflow:hidden"><div class="bk" style="background:var(--fundo);font-size:12px;text-transform:uppercase;color:var(--suave)"><span>Item</span><span>Status</span><span></span><span>Pontos</span><span>Progresso</span></div><ul style="margin:0;padding:0">${lin.join('')||'<p style="padding:30px;text-align:center;color:var(--suave)">Nenhum item.</p>'}</ul></div>
   <p style="font-size:12px;color:var(--suave)">Dica: arraste um item sobre outro para mudar o vínculo (só quando a hierarquia permite).</p>`;
}
function camposPage(){
  const adm=pode('admin');
  const grupos={};S.campos.forEach(c=>{const k=c.sistema?'Campos padrão do sistema':'Campos do projeto';(grupos[k]??=[]).push(c)});
  return`<div class="linha" style="margin-bottom:8px"><h1>Campos personalizados por tipo</h1><span class="sp"></span><button class="btn p" data-a="ncampo" ${adm?'':'disabled'}>＋ Novo campo</button></div>
  ${adm?'':'<div class="err" style="background:#FEF3C7;color:#92400E">Somente administradores podem criar, alterar ou excluir campos. Peça a um administrador para fazer alterações aqui.</div>'}
  <p style="color:var(--suave);font-size:13px">■ aparece no tipo &nbsp; ▢ não usado &nbsp; <b style="color:#DC2626">*</b> obrigatório. Clique na célula para alternar e no asterisco para exigir o preenchimento.</p>
  <div class="painel" style="overflow:auto"><table><thead><tr><th>Campo</th><th>Tipo de dado</th>${TIPOS.map(t=>`<th style="text-align:center">${ic(t,20)}<br>${INFO[t].n}</th>`).join('')}<th style="text-align:center">Excluir</th></tr></thead><tbody>
  ${Object.entries(grupos).map(([g,l])=>`<tr><th colspan="8" style="background:var(--fundo)">${g}</th></tr>${l.map(c=>`<tr><td style="font-weight:600">${esc(c.nome)}</td><td><span class="chip">${TIPOS_DADO[c.tipo]}</span></td>${TIPOS.map(t=>{const x=c.tipos[t];const on=!!x?.ativo;return`<td style="text-align:center"><span class="linha" style="justify-content:center;gap:4px;flex-wrap:nowrap"><button class="cel ${on?'on':''}" ${adm?'':'disabled'} style="${on?'background:'+INFO[t].c:''}" data-a="cel" data-id="${c.id}" data-t="${t}" aria-pressed="${on}" aria-label="${esc(c.nome)} em ${INFO[t].n}">${on?'✓':''}</button>${on?`<button class="ast ${x.obrig?'on':''}" ${adm?'':'disabled'} data-a="obr" data-id="${c.id}" data-t="${t}" aria-pressed="${!!x.obrig}" aria-label="${esc(c.nome)} obrigatório em ${INFO[t].n}">*</button>`:''}</span></td>`}).join('')}
  <td style="text-align:center">${c.sistema?'—':`<details class="conf"><summary class="btn s" aria-label="Excluir campo ${esc(c.nome)}" ${adm?'':'style="opacity:.4;pointer-events:none"'}>🗑</summary><div class="pop" role="alertdialog"><p style="margin:0 0 10px">Excluir o campo ‘${esc(c.nome)}’? Ele será removido de todos os boards mas os valores já preenchidos nos cards ficam preservados.</p><div class="linha" style="justify-content:flex-end"><button class="btn" data-a="cancel">Cancelar</button><button class="btn d" data-a="delc" data-id="${c.id}">Excluir campo</button></div></div></details>`}</td></tr>`).join('')}`).join('')}</tbody></table></div>`;
}

/* Início: cards atribuídos à pessoa logada (S.eu.id vem do servidor; com login ligado é o usuário da sessão) */
function inicioPage(){
  const meus=S.items.filter(i=>i.resp.includes(S.eu.id));
  const prazo=i=>i.campos.f_ent||'9999-99-99';
  const ord=(a,b)=>prazo(a)<prazo(b)?-1:prazo(a)>prazo(b)?1:a.num-b.num;
  const grupos=[['EM_PROGRESSO','Em andamento'],['PENDENTE','A fazer'],['CONCLUIDO','Concluídos']].map(([k,n])=>[k,n,meus.filter(i=>cat(i)===k).sort(ord)]);
  const abertos=meus.filter(i=>cat(i)!=='CONCLUIDO'),atrasados=abertos.filter(i=>diasAtraso(i)>0);
  const linha=it=>{const b=S.boards.find(x=>x.id===it.boardId),c=col(b,it.col),at=diasAtraso(it),ent=it.campos.f_ent,entregue=it.campos.f_conc;
    return`<button class="meu ${at?'late':''}" data-a="meu" data-id="${it.id}" style="display:flex;align-items:center;gap:10px;width:100%;text-align:left;background:${at?'#FEF2F2':'#fff'};border:0;border-bottom:1px solid var(--borda);padding:10px 14px;cursor:pointer">
      ${ic(it.tipo,20)}<span style="color:var(--suave);font-size:12px">${codigo(it)}</span><span style="flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;${at?'font-weight:700;color:#991B1B':''}">${esc(it.titulo)}</span>
      <span class="chip">${esc(b.nome)}</span><span class="chip" style="font-weight:500">${esc(c?.nome||'')}</span>
      <span style="min-width:150px;text-align:right;font-size:12px;${at?'color:#B91C1C;font-weight:700':'color:var(--suave)'}">${at?`⚠ ${at} ${at===1?'dia':'dias'} de atraso`:cat(it)==='CONCLUIDO'&&entregue?`Entregue em ${fmtData(entregue)}`:ent?`Prazo ${fmtData(ent)}`:'Sem data fim'}</span></button>`};
  const kpi=(n,t,cor)=>`<div class="painel" style="padding:14px 18px;min-width:150px"><div style="font-size:26px;font-weight:700;${cor?'color:'+cor:''}">${n}</div><div style="color:var(--suave);font-size:13px">${t}</div></div>`;
  return`<h1 style="margin:0 0 4px">Olá, ${esc(S.eu.nome.split(' ')[0])}</h1><p style="color:var(--suave);margin:0 0 16px">Seus cards em todos os boards.</p>
  <div class="linha" style="gap:12px;margin-bottom:20px">${kpi(abertos.length,'cards abertos')}${kpi(atrasados.length,'em atraso',atrasados.length?'#DC2626':'')}${kpi(meus.length-abertos.length,'concluídos')}</div>
  <h2 style="font-size:16px;margin:0 0 10px">Meus cards</h2>
  ${meus.length?grupos.filter(g=>g[2].length).map(([k,n,l])=>`<h3 style="font-size:13px;color:var(--suave);margin:16px 0 6px">${n} · ${l.length}</h3><div class="painel" style="overflow:hidden">${l.map(linha).join('')}</div>`).join(''):`<div class="painel" style="padding:32px;text-align:center;color:var(--suave)">Nenhum card atribuído a você. Defina o responsável no detalhe de um card para ele aparecer aqui.</div>`}`;
}
/* ===== Importação por planilha Excel ===== */
async function enviarPlanilha(simular,ctx){
  const im=ctx||U.imp;if(!im?.buf)return;im.busy=true;im.feito=null;render();
  try{
    const r=await fetch(`/api/importar?boardId=${encodeURIComponent(im.boardId)}${simular?'&simular=1':''}${!simular&&im.nb&&im.nbNome.trim()?`&novaBase=${encodeURIComponent(im.nbNome.trim())}`:''}`,{method:'POST',headers:{'Content-Type':'application/octet-stream','X-Requested-With':'quadros'},body:im.buf});
    if(r.status===401){location.href='/entrar.html';return}
    const j=await r.json().catch(()=>({}));
    if(!r.ok)im.res={falha:j.erro||'Não foi possível processar a planilha.'};
    else if(simular)im.res=j;
    else if(j.ok){im.feito={criados:j.linhas.length,atualizados:j.atualizados.length,semMudanca:j.semMudanca,base:j.novaBase};im.res=null;im.buf=null;im.nome='';im.nb=false;aplicar(j.estado)}
    else im.res=j;
  }catch{im.res={falha:'Sem conexão com o servidor.'}}
  im.busy=false;render();
}
function atualizarPage(){
  if(!S.boards.length)return vazioPage();
  const a=U.atu||(U.atu={boardId:S.ui.boardId||S.boards[0].id,ep:'',nome:'',buf:null,res:null,busy:false,feito:null,nb:false,nbNome:''});
  const b=S.boards.find(x=>x.id===a.boardId)||S.boards[0];a.boardId=b.id;
  if(a.ep&&item(a.ep)?.boardId!==b.id)a.ep='';
  const r=a.res,bases=LB.lista(b);
  const tbl=(cab,l)=>`<div class="painel" style="overflow:auto;max-height:360px;margin-top:8px"><table><thead><tr>${cab.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${l.join('')}</tbody></table></div>`;
  const eps=S.items.filter(i=>i.boardId===b.id&&(i.tipo==='INITIATIVE'||i.tipo==='EPIC')).sort((x,y)=>x.num-y.num);
  const nAt=r?.atualizados?.length||0,nNov=r?.linhas?.length||0,nSem=r?.semMudanca||0;
  return`<h1 style="margin:0 0 4px">Atualizar cronograma</h1>
  <p style="color:var(--suave);margin:0 0 16px">Exporte os cards, ajuste datas e status no Excel e envie de volta. As datas originais ficam guardadas na linha de base.</p>
  <div class="painel" style="padding:18px;margin-bottom:14px">
    <h3 style="margin:0 0 10px">1. Exporte os cards</h3>
    <div class="linha">
      <select class="c" data-in="atu-board" aria-label="Board" style="min-width:220px">${S.boards.map(x=>`<option value="${x.id}" ${x.id===b.id?'selected':''}>${esc(x.nome)} (${esc(x.prefixo)})</option>`).join('')}</select>
      <select class="c" data-in="atu-ep" aria-label="Escopo da exportação" style="min-width:240px;max-width:340px"><option value="">Board inteiro</option>${eps.map(i=>`<option value="${i.id}" ${a.ep===i.id?'selected':''}>${codigo(i)} · ${esc(i.titulo)}</option>`).join('')}</select>
      <button class="btn p" data-a="atu-exp">⇩ Exportar (.xlsx)</button>
    </div>
  </div>
  <div class="painel" style="padding:18px;margin-bottom:14px">
    <h3 style="margin:0 0 10px">2. Envie a planilha alterada</h3>
    <label class="btn" for="atu-arq" style="display:inline-block;cursor:pointer">📎 Escolher arquivo .xlsx</label>
    <input type="file" id="atu-arq" data-in="atu-arq" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style="position:absolute;opacity:0;width:1px;height:1px">
    <span style="margin-left:10px">${a.nome?esc(a.nome):'<span style="color:var(--suave)">nenhum arquivo selecionado</span>'}</span>
    ${a.busy?'<p role="status" style="color:var(--suave)">Processando…</p>':''}
    ${a.feito!=null?`<div role="status" class="err" style="background:#D1FAE5;color:#065F46;margin-top:12px">✔ ${[a.feito.atualizados?`${a.feito.atualizados} ${a.feito.atualizados===1?'card atualizado':'cards atualizados'}`:'',a.feito.criados?`${a.feito.criados} ${a.feito.criados===1?'card novo':'cards novos'}`:'',a.feito.semMudanca?`${a.feito.semMudanca} sem alteração`:''].filter(Boolean).join(' · ')||'Nada a alterar'}${a.feito.base?` · linha de base salva: <b>${esc(a.feito.base)}</b>`:''}. <button class="btn s" data-a="board" data-id="${b.id}">Abrir o board</button></div>`:''}
    ${r?.falha?`<div class="err" role="alert" style="margin-top:12px">${esc(r.falha)}</div>`:''}
    ${r&&!r.falha?`
      ${r.avisos.map(x=>`<p class="mini" style="margin:6px 0 0;color:#92400E">⚠ ${esc(x)}</p>`).join('')}
      ${r.ok?`<p style="margin:14px 0 0">${[nAt?`<b>${nAt}</b> ${nAt===1?'card será atualizado':'cards serão atualizados'}`:'',nNov?`<b>${nNov}</b> ${nNov===1?'card novo será criado':'cards novos serão criados'}`:'',nSem?`${nSem} sem alteração`:''].filter(Boolean).join(' · ')||'Nenhuma diferença encontrada'}.</p>
        ${nAt?tbl(['Linha','Card','Mudanças'],r.atualizados.slice(0,300).map(x=>`<tr><td>${x.linha}</td><td style="white-space:nowrap">${ic(x.tipo,16)} <b>${esc(x.codigo)}</b> ${esc(x.titulo)}</td><td>${x.mudancas.map(m=>`<div><b>${esc(m.campo)}</b>: <span style="color:var(--suave)">${esc(String(m.de))}</span> → ${esc(String(m.para))}</div>`).join('')}</td></tr>`)):''}
        ${nNov?`<details style="margin-top:10px"><summary style="cursor:pointer">Ver os ${nNov} ${nNov===1?'card novo':'cards novos'}</summary>${tbl(['Linha','Tipo','Título','Pai','Status'],r.linhas.slice(0,300).map(l=>`<tr><td>${l.linha}</td><td>${ic(l.tipo,16)} ${INFO[l.tipo].n}</td><td>${esc(l.titulo)}</td><td>${esc(l.pai)}</td><td>${esc(l.status)}</td></tr>`))}</details>`:''}
        ${nAt||nNov?`<div class="linha" style="margin-top:14px;align-items:center">${bases.length?`<label class="linha" style="gap:6px"><input type="checkbox" data-in="atu-nb" ${a.nb?'checked':''}> Salvar como nova linha de base</label>${a.nb?`<input class="c" data-in="atu-nbn" value="${esc(a.nbNome)}" placeholder="Nome (ex.: Replanejamento dezembro)" aria-label="Nome da nova linha de base" style="min-width:260px">`:''}`:`<span class="mini" style="color:var(--suave)">Este board ainda não tem linha de base: esta carga será salva como a original.</span>`}<span class="sp"></span><button class="btn p" data-a="atu-go" ${a.busy?'disabled':''}>Aplicar atualização</button></div>`:''}`
      :`<p style="margin:14px 0 0"><b style="color:#B91C1C">${r.erros.length} ${r.erros.length===1?'erro':'erros'}</b> — corrija a planilha e envie novamente (nada foi alterado).</p>${tbl(['Linha','Problema'],r.erros.slice(0,200).map(e=>`<tr><td style="white-space:nowrap">${e.linha}</td><td style="color:#B91C1C">${esc(e.mensagem)}</td></tr>`))}`}`:''}
  </div>
  <div class="painel" style="padding:18px">
    <div class="linha" style="margin-bottom:8px"><h3 style="margin:0">Linhas de base de ${esc(b.nome)}</h3><span class="sp"></span>${pode('edit')?`<button class="btn" data-a="lb-save" data-board="${b.id}">＋ Salvar linha de base agora</button>`:''}</div>
    ${bases.length?tbl(['#','Nome','Criada em','Cards com datas'],bases.map((l,k)=>`<tr><td>${k+1}</td><td>${esc(l.nome)}</td><td>${LB.data(l.criada)}</td><td>${Object.keys(l.dados).length}</td></tr>`)):'<p style="color:var(--suave);margin:0">Nenhuma ainda. A primeira é criada ao carregar o primeiro cronograma do board.</p>'}
  </div>`;
}
function importarPage(){
  if(!S.boards.length)return vazioPage();
  const im=U.imp||(U.imp={boardId:S.ui.boardId||S.boards[0].id,nome:'',buf:null,res:null,busy:false,feito:null});
  const b=S.boards.find(x=>x.id===im.boardId)||S.boards[0];im.boardId=b.id;
  const r=im.res;
  const tbl=(cab,linhas)=>`<div class="painel" style="overflow:auto;max-height:340px;margin-top:8px"><table><thead><tr>${cab.map(c=>`<th>${c}</th>`).join('')}</tr></thead><tbody>${linhas.join('')}</tbody></table></div>`;
  return`<h1 style="margin:0 0 4px">Importar cards por planilha</h1>
  <p style="color:var(--suave);margin:0 0 16px">Cada linha da planilha Excel vira um card e cada coluna preenche um campo com o valor da célula.</p>
  <div class="painel" style="padding:18px;margin-bottom:14px">
    <label class="r" for="imp-b" style="margin-top:0">Board de destino</label>
    <select class="c" id="imp-b" data-in="imp-board" style="min-width:260px">${S.boards.map(x=>`<option value="${x.id}" ${x.id===b.id?'selected':''}>${esc(x.nome)} (${esc(x.prefixo)})</option>`).join('')}</select>
  </div>
  <div class="painel" style="padding:18px;margin-bottom:14px">
    <h3 style="margin:0 0 6px">1. Baixe a planilha modelo</h3>
    <p style="margin:0 0 10px;color:var(--suave)">O modelo já vem com as colunas dos campos atuais do sistema, linhas de exemplo (apague-as antes de importar) e uma aba <b>Instruções</b> com os valores aceitos em cada campo. A coluna <b>ID</b> já vem numerada de 1 a 200: em <b>Pai (ID)</b>, digite o número do ID da linha do card pai (em qualquer ordem) ou, para um card que já existe, o código dele (ex.: ${esc(b.prefixo)}-1).</p>
    <a class="btn p" href="/api/modelo-importacao?boardId=${encodeURIComponent(b.id)}" download style="text-decoration:none;display:inline-block">⬇ Baixar planilha modelo (.xlsx)</a>
  </div>
  <div class="painel" style="padding:18px">
    <h3 style="margin:0 0 6px">2. Envie a planilha preenchida</h3>
    <label class="btn" for="imp-arq" style="display:inline-block;cursor:pointer">📎 Escolher arquivo .xlsx</label>
    <input type="file" id="imp-arq" data-in="imp-arq" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" style="position:absolute;opacity:0;width:1px;height:1px">
    <span style="margin-left:10px">${im.nome?esc(im.nome):'<span style="color:var(--suave)">nenhum arquivo selecionado</span>'}</span>
    ${im.busy?'<p role="status" style="color:var(--suave)">Processando…</p>':''}
    ${im.feito!=null?`<div role="status" class="err" style="background:#D1FAE5;color:#065F46;margin-top:12px">✔ ${[im.feito.criados?`${im.feito.criados} ${im.feito.criados===1?'card criado':'cards criados'}`:'',im.feito.atualizados?`${im.feito.atualizados} ${im.feito.atualizados===1?'card atualizado':'cards atualizados'}`:'',im.feito.semMudanca?`${im.feito.semMudanca} sem alteração`:''].filter(Boolean).join(' · ')||'Nada a alterar'} em ${esc(b.nome)}${im.feito.base?` · linha de base salva: <b>${esc(im.feito.base)}</b>`:''}. <button class="btn s" data-a="board" data-id="${b.id}">Abrir o board</button></div>`:''}
    ${r?.falha?`<div class="err" role="alert" style="margin-top:12px">${esc(r.falha)}</div>`:''}
    ${r&&!r.falha?`
      <p style="margin:14px 0 6px"><b>${r.total}</b> ${r.total===1?'linha lida':'linhas lidas'}: ${r.ok?`<b style="color:#047857">todas válidas</b>`:`<b style="color:#B91C1C">${r.erros.length} ${r.erros.length===1?'erro':'erros'}</b> — corrija a planilha e envie novamente (nada foi criado)`}.</p>
      ${r.avisos.map(a=>`<p class="mini" style="margin:2px 0;color:#92400E">⚠ ${esc(a)}</p>`).join('')}
      ${r.erros.length?tbl(['Linha','Problema'],r.erros.slice(0,200).map(e=>`<tr><td style="white-space:nowrap">${e.linha}</td><td style="color:#B91C1C">${esc(e.mensagem)}</td></tr>`)):''}
      ${r.ok&&(r.atualizados?.length||r.semMudanca)?`<div class="err" role="alert" style="margin-top:12px">Esta planilha tem linhas com <b>Código</b> (cards que já existem). Aqui só são criados cards novos. Para atualizar cards existentes, use <button class="btn s" data-a="atualizar">Atualizar cronograma</button> ou apague a coluna Código.</div>`:''}
      ${r.ok&&!r.atualizados?.length&&!r.semMudanca?(r.linhas.length?tbl(['Linha','Tipo','Título','Pai','Status'],r.linhas.slice(0,300).map(l=>`<tr><td>${l.linha}</td><td>${ic(l.tipo,16)} ${INFO[l.tipo].n}</td><td>${esc(l.titulo)}</td><td>${esc(l.pai)}</td><td>${esc(l.status)}</td></tr>`))+`<div class="linha" style="justify-content:flex-end;margin-top:12px"><button class="btn p" data-a="imp-go" ${im.busy?'disabled':''}>Importar ${r.linhas.length} ${r.linhas.length===1?'card':'cards'}</button></div>`:''):''}`:''}
  </div>`;
}
function vazioPage(){return`<div class="painel" style="padding:40px;text-align:center"><h2 style="margin-top:0">Nenhum board ainda</h2><p style="color:var(--suave)">${pode('admin')?'Crie o primeiro board para começar a organizar seus cards.':'Peça a um administrador para criar um board.'}</p>${pode('admin')?'<button class="btn p" data-a="nboard">＋ Novo board</button>':''}</div>`}
function usuariosPage(){
  return`<div class="linha" style="margin-bottom:12px"><h1>Usuários</h1></div>
  <div class="painel" style="overflow:auto;margin-bottom:16px"><table><thead><tr><th>Nome</th><th>E-mail</th><th>Perfil</th></tr></thead><tbody>
  ${S.users.map(u=>`<tr><td style="font-weight:600">${av(u.id,22)} ${esc(u.nome)}</td><td>${esc(u.email||'')}</td><td><select class="c" data-in="u-papel" data-id="${u.id}" aria-label="Perfil de ${esc(u.nome)}">${Object.entries(PAPEIS).map(([k,v])=>`<option value="${k}" ${u.papel===k?'selected':''}>${v}</option>`).join('')}</select></td></tr>`).join('')}</tbody></table></div>
  <form class="painel" data-form="nusuario" style="padding:16px;max-width:520px"><h3 style="margin-top:0">Novo usuário</h3>${U.erro?`<div class="err" role="alert">${esc(U.erro)}</div>`:''}
  <label class="r" for="nu-n">Nome</label><input class="c" style="width:100%" id="nu-n" required>
  <label class="r" for="nu-e">E-mail</label><input class="c" style="width:100%" id="nu-e" type="email" required>
  <label class="r" for="nu-s">Senha (mín. 8 caracteres)</label><input class="c" style="width:100%" id="nu-s" type="password" minlength="8" required autocomplete="new-password">
  <label class="r" for="nu-p">Perfil</label><select class="c" id="nu-p">${Object.entries(PAPEIS).map(([k,v])=>`<option value="${k}" ${k==='MEMBRO'?'selected':''}>${v}</option>`).join('')}</select>
  <div class="linha" style="justify-content:flex-end;margin-top:14px"><button class="btn p">Criar usuário</button></div></form>`;
}

/* ===== Campos: editores ===== */
function editor(c,v,id,extra=''){
  const a=`id="${id}" ${extra}`;
  switch(c.tipo){
    case'TEXTO_CURTO':return`<input class="c" style="width:100%" ${a} value="${esc(v)}">`;
    case'TEXTO_LONGO':return`<textarea class="c" rows="3" ${a}>${esc(v)}</textarea>`;
    case'NUMERO':case'MOEDA':return`<input class="c" style="width:100%" type="number" step="any" ${a} value="${esc(v)}">`;
    case'DATA':return`<input class="c" style="width:100%" type="date" ${a} value="${esc(v)}">`;
    case'URL':return`<input class="c" style="width:100%" type="url" placeholder="https://" ${a} value="${esc(v)}">`;
    case'LISTA':return`<select class="c" style="width:100%" ${a}><option value="">—</option>${(c.opcoes||[]).map(o=>`<option ${v===o?'selected':''}>${esc(o)}</option>`).join('')}</select>`;
    case'MULTISSELECAO':return`<div class="fl2" ${a}>${(c.opcoes||[]).map(o=>`<label><input type="checkbox" value="${esc(o)}" ${(v||[]).includes(o)?'checked':''} ${extra}>${esc(o)}</label>`).join('')}</div>`;
    case'USUARIO':return`<select class="c" style="width:100%" ${a}><option value="">—</option>${S.users.map(u=>`<option value="${u.id}" ${v===u.id?'selected':''}>${esc(u.nome)}</option>`).join('')}</select>`;
    case'CHECKBOX':return`<label style="display:flex;gap:6px"><input type="checkbox" ${a} ${v?'checked':''}> ${v?'Sim':'Não'}</label>`;
    case'FORMULA':return`<div class="chip" style="font-weight:400" id="${id}">calculado automaticamente</div>`;
  }return'';
}
function lerEditor(c,raiz,id){
  const el=raiz.querySelector('#'+CSS.escape(id));if(!el)return null;
  if(c.tipo==='MULTISSELECAO')return[...el.querySelectorAll('input:checked')].map(i=>i.value);
  if(c.tipo==='CHECKBOX')return el.checked;
  if(c.tipo==='NUMERO'||c.tipo==='MOEDA')return el.value===''?null:Number(el.value);
  return el.value===''?null:el.value;
}

/* ===== Diálogos ===== */
function paiSel(it,ed){const t=PAI[it.tipo],cand=S.items.filter(i=>i.boardId===it.boardId&&i.tipo===t).sort((a,z)=>a.num-z.num);
  return`<div class="linha" style="margin:12px 0 0;gap:8px;flex-wrap:nowrap"><label class="r" for="d-pai" style="margin:0;white-space:nowrap">Pai (${INFO[t].n})</label><select class="c" id="d-pai" data-in="d-pai" style="flex:1;min-width:0" ${ed?'':'disabled'}><option value="">Sem pai</option>${cand.map(c=>`<option value="${c.id}" ${c.id===it.parent?'selected':''}>${codigo(c)} · ${esc(c.titulo)}</option>`).join('')}</select></div>`}
function vincSel(it,tf){const grupos=tf.map(t=>{const l=S.items.filter(i=>i.boardId===it.boardId&&i.tipo===t&&i.parent!==it.id).sort((a,z)=>(!!a.parent-!!z.parent)||a.num-z.num);
  return l.length?`<optgroup label="${INFO[t].p}">${l.map(i=>`<option value="${i.id}">${codigo(i)} · ${esc(i.titulo)}${i.parent?` — hoje em ${codigo(item(i.parent))}`:' — sem pai'}</option>`).join('')}</optgroup>`:''}).join('');
  return grupos?`<select class="c" data-in="d-vinc" aria-label="Vincular item existente" style="margin-top:8px;max-width:100%"><option value="">＋ Vincular ${tf.map(t=>INFO[t].n).join(' / ')} existente…</option>${grupos}</select>`:''}
async function setPai(id,paiId){const it=item(id),pai=paiId?item(paiId):null;if(!it)return;
  if(pai&&PAI[it.tipo]!==pai.tipo){toast(`${INFO[it.tipo].n} não pode ficar dentro de ${INFO[pai.tipo].n}: a hierarquia não permite.`);render();return}
  const r=await api('PATCH',`/api/cards/${id}`,{parent:paiId||null});if(!r.erro)toast(pai?`Vinculado a ${codigo(pai)}.`:'Vínculo removido.');render()}
function detalhe(){
  const it=item(U.card);if(!it){U.card=null;return''}
  const b=S.boards.find(x=>x.id===it.boardId),fs=filhosDe(it.id),tf=FILHOS[it.tipo]||[],ed=pode('edit');
  const trilha=[];let p=it.parent?item(it.parent):null;while(p){trilha.unshift(p);p=p.parent?item(p.parent):null}
  const feitos=fs.filter(f=>cat(f)==='CONCLUIDO').length;
  const st=col(b,it.col)?.nome;
  const camposHTML=`<div class="mini" style="font-size:13px"><b style="font-size:15px;color:var(--texto)">Campos</b> definidos pelo board</div>
   <label class="r" for="d-st">Status</label><p class="mini">Fluxo</p><select class="c" style="width:100%" id="d-st" data-in="d-st" ${ed?'':'disabled'}>${b.colunas.map(c=>`<option value="${c.id}" ${c.id===it.col?'selected':''}>${esc(c.nome)}</option>`).join('')}</select>
   <label class="r">Responsável</label><p class="mini">Usuário</p><div class="fl2" id="d-resp">${S.users.map(u=>`<label><input type="checkbox" value="${u.id}" ${it.resp.includes(u.id)?'checked':''} ${ed?'':'disabled'} data-in="d-resp">${esc(u.nome)}</label>`).join('')}</div>
   ${camposDe(it.tipo,b).filter(c=>visForm(b,c)).map(c=>{const ob=c.tipos[it.tipo].obrig;
     const val=c.tipo==='FORMULA'?(()=>{const r=formula(c.expr,n=>n==='Status'?st:(()=>{const f=S.campos.find(x=>x.nome===n);return f?it.campos[f.id]??null:null})());return r===true?'Sim':r===false?'Não':r??'—'})():null;
     return`<label class="r" for="d-${c.id}">${esc(c.nome)}${ob?' <span style="color:#DC2626">*</span>':''}</label><p class="mini">${TIPOS_DADO[c.tipo]}</p>${c.tipo==='FORMULA'?`<div class="chip" style="font-weight:400" id="d-${c.id}">${esc(val)}</div>`:editor(c,it.campos[c.id]??'',`d-${c.id}`,ed?`data-in="d-campo" data-id="${c.id}"`:'disabled')}`}).join('')}`;
  const aba=U.aba==='com'?`<div>${it.coms.map(c=>`<div class="linha" style="align-items:flex-start;flex-wrap:nowrap;margin-bottom:10px">${av(c.q,30)}<div><b>${esc(usr(c.q)?.nome)}</b> <span style="color:var(--suave)">· ${ha(c.t)}</span><br>${esc(c.x)}</div></div>`).join('')}
    ${ed?`<form data-form="com" class="linha" style="flex-wrap:nowrap"><label class="mini" for="d-com" style="position:absolute;left:-9999px">Comentário</label><input class="c" style="flex:1" id="d-com" placeholder="Escreva um comentário..." autocomplete="off"><button class="btn p">Comentar</button></form>`:''}</div>`
   :U.aba==='hist'?`<ul style="padding:0;margin:0;list-style:none">${it.hist.map(h=>`<li style="margin-bottom:8px"><b>${esc(usr(h.q)?.nome)}</b> ${esc(h.a)} <span style="color:var(--suave)">· ${ha(h.t)}</span></li>`).join('')}</ul>`
   :`<p style="color:var(--suave)">Anexos não estão disponíveis na demonstração (no sistema completo, são gravados no servidor).</p>`;
  return`<div class="ov" data-a="fechar"><div class="md" role="dialog" aria-modal="true" aria-label="Detalhe do card" data-stop>
   <div class="mh">${tchip(it.tipo)}<b>${codigo(it)}</b><span style="color:var(--suave)">· ${esc(b.nome)}</span><span class="sp"></span><button class="btn" data-a="copiar">Compartilhar</button><button class="btn" data-a="fechar" aria-label="Fechar">✕</button></div>
   <div class="mb"><div>${U.erro?`<div class="err" role="alert">${esc(U.erro)}</div>`:''}
    ${trilha.length?`<nav aria-label="Hierarquia" class="linha" style="gap:6px;color:var(--suave);font-size:13px">${trilha.map(t=>`${ic(t.tipo)}<button class="lk" style="flex:none" data-a="abrir" data-id="${t.id}">${codigo(t)} ${esc(t.titulo)}</button> ›`).join(' ')} ${ic(it.tipo)} <b style="color:var(--texto)">${codigo(it)}</b></nav>`:''}
    <label for="d-tit" style="position:absolute;left:-9999px">Título</label><input class="t" id="d-tit" data-in="d-tit" value="${esc(it.titulo)}" ${ed?'':'disabled'}>
    ${PAI[it.tipo]?paiSel(it,ed):''}
    <label class="r" for="d-desc">Descrição</label><textarea class="c" rows="4" id="d-desc" data-in="d-desc" placeholder="Adicione uma descrição…" ${ed?'':'disabled'}>${esc(it.desc)}</textarea>
    ${tf.length?`<div class="linha" style="margin:22px 0 8px"><b style="font-size:15px">Itens filhos</b><span style="color:var(--suave)">${feitos} de ${fs.length} concluídos</span><span class="sp"></span>${ed?tf.map(t=>`<button class="btn s" style="border:0;color:var(--marca)" data-a="addf2" data-id="${it.id}" data-t="${t}">＋ ${INFO[t].n}</button>`).join(''):''}</div>
     <div class="bar" role="progressbar" aria-valuenow="${pct(it)}" aria-valuemin="0" aria-valuemax="100" aria-label="Progresso dos filhos"><i style="width:${pct(it)}%"></i></div>
     ${ed?vincSel(it,tf):''}
     <ul style="padding:0;margin:8px 0 0;list-style:none">${fs.map(f=>{const ok=cat(f)==='CONCLUIDO';return`<li class="linha" style="padding:8px 0;border-bottom:1px solid var(--borda);flex-wrap:nowrap">${ic(f.tipo,18)}<button class="lk ${ok?'feito':''}" data-a="abrir" data-id="${f.id}">${esc(f.titulo)}</button><span class="chip">${esc(col(b,f.col)?.nome)}</span>${f.resp[0]?av(f.resp[0]):''}${ed?`<button class="btn s" style="border:0;color:var(--suave)" data-a="desv" data-id="${f.id}" title="Desvincular de ${codigo(it)}" aria-label="Desvincular ${esc(f.titulo)}">✕</button>`:''}</li>`}).join('')||'<li style="color:var(--suave);padding:10px 0">Nenhum item filho ainda.</li>'}</ul>`:''}
    <div class="tabs" role="tablist" style="margin:22px 0 12px;width:fit-content">${[['com',`Comentários (${it.coms.length})`],['hist','Histórico'],['anx','Anexos']].map(([k,n])=>`<button role="tab" aria-selected="${U.aba===k}" class="${U.aba===k?'on':''}" data-a="aba" data-id="${k}">${n}</button>`).join('')}</div>${aba}</div>
   <aside aria-label="Campos">${camposHTML}<div style="margin-top:24px;padding-top:12px;border-top:1px solid var(--borda);font-size:12px;color:var(--suave)">
    ${ed?(U.confirm?`<div class="err" style="color:#7f1d1d">${fs.length?`Este item tem ${fs.length} filho(s). O que fazer com eles?`:'Excluir este item?'}<div style="display:grid;gap:6px;margin-top:8px">${fs.length?`<button class="btn d" data-a="exc" data-id="filhos">Excluir item e filhos</button><button class="btn" data-a="exc" data-id="desv">Excluir e desvincular filhos</button>`:`<button class="btn d" data-a="exc" data-id="desv">Excluir</button>`}<button class="btn" data-a="nconf">Cancelar</button></div></div>`:`<button class="lk" style="color:#DC2626;flex:none" data-a="conf">🗑 Excluir card</button>`):''}
    <p>Criado por ${esc(usr(it.hist[it.hist.length-1]?.q)?.nome||'—')} em ${new Date(it.criado).toLocaleDateString('pt-BR')} · Atualizado ${ha(it.atual)}</p></div></aside></div></div></div>`;
}
function dlgNovo(){
  const d=U.dialog,b=board(),tipo=d.tipo;
  const cand=S.items.filter(i=>i.boardId===b.id&&i.tipo===PAI[tipo]);
  const rascunho=d.rasc||{};
  return`<div class="ov" data-a="cdlg"><form class="md sm" data-form="novo" data-stop role="dialog" aria-modal="true" aria-label="Novo card" style="padding:22px">
   <div class="linha"><h2 style="margin:0">Novo ${INFO[tipo].n}</h2><span class="sp"></span><button type="button" class="btn" data-a="cdlg" aria-label="Fechar">✕</button></div>
   ${d.erro?`<div class="err" role="alert">${esc(d.erro)}</div>`:''}
   ${d.tipos.length>1?`<label class="r" for="n-tipo">Tipo</label><select class="c" style="width:100%" id="n-tipo" data-in="n-tipo">${d.tipos.map(t=>`<option value="${t}" ${t===tipo?'selected':''}>${INFO[t].n}</option>`).join('')}</select>`:''}
   <label class="r" for="n-tit">Título *</label><input class="c" style="width:100%" id="n-tit" value="${esc(rascunho.titulo||'')}" required>
   ${PAI[tipo]?`<label class="r" for="n-pai">Item pai (${INFO[PAI[tipo]].n})</label><select class="c" style="width:100%" id="n-pai"><option value="">Sem pai</option>${cand.map(i=>`<option value="${i.id}" ${d.parent===i.id?'selected':''}>${codigo(i)} ${esc(i.titulo)}</option>`).join('')}</select>`:''}
   <label class="r" for="n-col">Status</label><select class="c" style="width:100%" id="n-col">${b.colunas.map(c=>`<option value="${c.id}" ${d.col===c.id?'selected':''}>${esc(c.nome)}</option>`).join('')}</select>
   <label class="r">Responsável</label><div class="fl2" id="n-resp">${S.users.map(u=>`<label><input type="checkbox" value="${u.id}">${esc(u.nome)}</label>`).join('')}</div>
   ${camposDe(tipo,b).filter(c=>visForm(b,c)&&c.tipo!=='FORMULA').map(c=>`<label class="r" for="n-${c.id}">${esc(c.nome)}${c.tipos[tipo].obrig?' <span style="color:#DC2626">*</span>':''}</label>${editor(c,'',`n-${c.id}`)}`).join('')}
   <div class="linha" style="justify-content:flex-end;margin-top:18px"><button type="button" class="btn" data-a="cdlg">Cancelar</button><button class="btn p">Criar ${INFO[tipo].n}</button></div></form></div>`;
}
function dlgCampo(){
  const d=U.dialog;
  return`<div class="ov" data-a="cdlg"><form class="md sm" data-form="ncampo" data-stop role="dialog" aria-modal="true" aria-label="Novo campo" style="padding:22px">
   <div class="linha"><h2 style="margin:0">Novo campo</h2><span class="sp"></span><button type="button" class="btn" data-a="cdlg" aria-label="Fechar">✕</button></div>
   ${d.erro?`<div class="err" role="alert">${esc(d.erro)}</div>`:''}
   <label class="r" for="c-nome">Nome do campo *</label><input class="c" style="width:100%" id="c-nome" required>
   <label class="r" for="c-tipo">Tipo de dado</label><select class="c" style="width:100%" id="c-tipo" data-in="c-tipo">${Object.entries(TIPOS_DADO).map(([k,v])=>`<option value="${k}" ${d.tipoDado===k?'selected':''}>${v}</option>`).join('')}</select>
   ${['LISTA','MULTISSELECAO'].includes(d.tipoDado)?`<label class="r" for="c-op">Itens da lista (um por linha)</label><textarea class="c" rows="3" id="c-op"></textarea>`:''}
   ${d.tipoDado==='FORMULA'?`<label class="r" for="c-ex">Fórmula</label><textarea class="c" rows="2" id="c-ex" placeholder='[Data fim] < HOJE() E [Status] != "Concluído"'></textarea>`:''}
   <label class="r">Aplicar nos tipos de card</label><div class="fl2" id="c-tipos">${TIPOS.map(t=>`<label><input type="checkbox" value="${t}" ${d.tipoIni===t?'checked':''}>${INFO[t].n}</label>`).join('')}</div>
   <label style="display:flex;gap:6px;margin-top:12px"><input type="checkbox" id="c-ob"> Campo obrigatório ao criar o card</label>
   <label style="display:flex;gap:6px;margin-top:8px"><input type="checkbox" id="c-sis"> Campo padrão do sistema (aparece em todos os boards)</label>
   <div class="linha" style="justify-content:flex-end;margin-top:18px"><button type="button" class="btn" data-a="cdlg">Cancelar</button><button class="btn p">Criar campo</button></div></form></div>`;
}
function dlgConfig(){
  const b=board();
  return`<div class="ov" data-a="cdlg"><div class="md sm" data-stop role="dialog" aria-modal="true" aria-label="Personalizar board" style="padding:22px">
   <div class="linha"><h2 style="margin:0">Personalizar board</h2><span class="sp"></span><button class="btn" data-a="cdlg" aria-label="Fechar">✕</button></div>
   <h3>Colunas e fluxo</h3>${b.colunas.map((c,i)=>`<div class="linha" style="margin-bottom:6px;flex-wrap:nowrap"><span class="dot" style="background:${c.cor}"></span><input class="c" style="flex:1" value="${esc(c.nome)}" data-in="col-nome" data-id="${c.id}" aria-label="Nome da coluna"><select class="c" data-in="col-cat" data-id="${c.id}" aria-label="Categoria de status">${Object.entries(CATS).map(([k,v])=>`<option value="${k}" ${c.cat===k?'selected':''}>${v}</option>`).join('')}</select><input class="c" type="number" min="1" style="width:70px" placeholder="WIP" value="${c.wip??''}" data-in="col-wip" data-id="${c.id}" aria-label="Limite de WIP"></div>`).join('')}
   <button class="btn" data-a="addcol" ${pode('edit')?'':'disabled'}>＋ Adicionar coluna</button>
   <h3>Campos visíveis neste board</h3><p class="mini">O administrador define quais campos existem em cada tipo; aqui você escolhe o que aparece neste board.</p>
   ${S.campos.map(c=>`<div class="linha" style="margin-bottom:4px"><span style="flex:1">${esc(c.nome)}</span><label class="fl2"><label><input type="checkbox" data-in="vis-form" data-id="${c.id}" ${visForm(b,c)?'checked':''}>Formulário</label><label><input type="checkbox" data-in="vis-card" data-id="${c.id}" ${visCard(b,c)?'checked':''}>No card</label></label></div>`).join('')}
   <h3>Tipos de card e hierarquia</h3><p class="linha" style="gap:6px">${ic('INITIATIVE')}Initiative › ${ic('EPIC')}Epic › ${ic('FEATURE')}Feature › ${ic('USER_STORY')}User Story › ${ic('TASK')}Task / ${ic('BUG')}Bug</p>
   <p class="mini">Regras e automações · Permissões: em breve.</p></div></div>`;
}
function dlgBoard(){return`<div class="ov" data-a="cdlg"><form class="md sm" data-form="nboard" data-stop role="dialog" aria-modal="true" aria-label="Novo board" style="padding:22px"><h2 style="margin-top:0">Novo board</h2>${U.dialog.erro?`<div class="err" role="alert">${esc(U.dialog.erro)}</div>`:''}<label class="r" for="nb-n">Nome</label><input class="c" style="width:100%" id="nb-n" required><label class="r" for="nb-p">Prefixo dos IDs (2 a 6 letras)</label><input class="c" id="nb-p" maxlength="6" required><div class="linha" style="justify-content:flex-end;margin-top:18px"><button type="button" class="btn" data-a="cdlg">Cancelar</button><button class="btn p">Criar board</button></div></form></div>`}


/* adaptadores das linhas de base (usados em linhabase.js) */
async function salvarLinhaBase(boardId,nome){return api('POST',`/api/boards/${boardId}/linhas-base`,{nome})}
function exportarCards(boardId,epic){location.href=`/api/exportar?boardId=${encodeURIComponent(boardId)}${epic?`&epic=${encodeURIComponent(epic)}`:''}`}
/* ===== Gantt ===== */
const gcfg=()=>(S.ui.g??={epic:'',zoom:'mes'});
const GPX={semana:26,mes:8,trimestre:3};
function proprio(it){const a=it.campos.f_ini,z=it.campos.f_ent;if(!a&&!z)return null;const i=a||z,f=z||a;return i<=f?{ini:i,fim:f,der:false}:{ini:f,fim:i,der:false}}
function juntar(l){return l.length?{ini:l.reduce((m,x)=>x.ini<m?x.ini:m,l[0].ini),fim:l.reduce((m,x)=>x.fim>m?x.fim:m,l[0].fim),der:true}:null}
function spanDe(it){const fs=()=>filhosDe(it.id).filter(f=>f.tipo!=='BUG').map(spanDe).filter(Boolean);
  if(['INITIATIVE','EPIC','FEATURE'].includes(it.tipo))return juntar(fs())||proprio(it);
  if(it.tipo==='USER_STORY')return proprio(it)||juntar(fs());return proprio(it)}
function diasAtraso(it){const sp=spanDe(it);if(!sp||cat(it)==='CONCLUIDO'||(it.tipo!=='TASK'&&it.tipo!=='USER_STORY'))return 0;const h=hoje();return sp.fim<h?diffI(sp.fim,h):0}
function contaAtrasos(it){const fs=filhosDe(it.id).filter(f=>f.tipo!=='BUG');const dos=fs.reduce((t,f)=>t+contaAtrasos(f),0);const p=diasAtraso(it)>0?1:0;return it.tipo==='USER_STORY'&&dos>0?dos:p+dos}
function pctG(it){const f=filhosDe(it.id).filter(x=>x.tipo!=='BUG'||it.tipo==='USER_STORY');if(!f.length)return cat(it)==='CONCLUIDO'?100:0;return Math.round(f.filter(x=>cat(x)==='CONCLUIDO').length/f.length*100)}
const epicSel=b=>{const e=item(gcfg().epic);return e&&e.boardId===b.id&&(e.tipo==='EPIC'||e.tipo==='INITIATIVE')?e.id:''};
const noEpic=(it,id)=>{for(let x=it;x;x=x.parent?item(x.parent):null)if(x.id===id)return true;return false};
const epicSelect=b=>{const sel=epicSel(b),ord=(a,z)=>a.num-z.num,its=S.items.filter(i=>i.boardId===b.id&&(i.tipo==='INITIATIVE'||i.tipo==='EPIC'));
  const inis=its.filter(i=>i.tipo==='INITIATIVE').sort(ord),eps=its.filter(i=>i.tipo==='EPIC').sort(ord);
  const op=(e,rec)=>`<option value="${e.id}" ${e.id===sel?'selected':''}>${rec?'\u2003':''}${codigo(e)} · ${esc(e.titulo)}${e.tipo==='INITIATIVE'?' (Initiative)':''}</option>`;
  const lista=inis.flatMap(i=>[op(i,0),...eps.filter(e=>e.parent===i.id).map(e=>op(e,1))]).concat(eps.filter(e=>!inis.some(i=>i.id===e.parent)).map(e=>op(e,0)));
  return`<label class="linha" style="gap:6px">${inis.length?'Initiative / Epic':'Epic'}: <select class="c" data-in="gepic" aria-label="Filtrar por ${inis.length?'Initiative ou Epic':'Epic'}" style="min-width:250px;max-width:300px"><option value="">${inis.length?`Todas (${its.length})`:`Todos os epics (${eps.length})`}</option>${lista.join('')}</select></label>`};
const COR={INITIATIVE:'#0E7490',EPIC:'#C2410C',FEATURE:'#7C3AED',USER_STORY:'#2563EB',TASK:'#B7791F',BUG:'#DC2626'};
function ganttRows(b){
  const g=gcfg(),F=U.gFech||(U.gFech=new Set()),rows=[];
  const ord=(a,z)=>TIPOS.indexOf(a.tipo)-TIPOS.indexOf(z.tipo)||a.num-z.num;
  const add=(it,n)=>{const fs=filhosDe(it.id).sort(ord);rows.push({it,n,tem:fs.length>0});if(!F.has(it.id))fs.forEach(f=>add(f,n+1))};
  const sel=item(g.epic);
  if(sel&&sel.boardId===b.id)add(sel,0);
  else S.items.filter(i=>i.boardId===b.id&&!i.parent).sort(ord).forEach(r=>add(r,0));
  return rows;
}
function ganttBar(b){
  const g=gcfg(),epics=S.items.filter(i=>i.boardId===b.id&&i.tipo==='EPIC').sort((a,z)=>a.num-z.num);
  const sel=item(g.epic)&&item(g.epic).boardId===b.id?g.epic:'';
  const raiz=sel?[item(sel)]:S.items.filter(i=>i.boardId===b.id&&!i.parent);
  const todosAtr=raiz.reduce((t,e)=>t+contaAtrasos(e),0);
  return`<div class="linha" style="margin-bottom:14px">${epicSelect(b)}
   ${todosAtr?`<span class="atrchip" role="status">⚠ ${todosAtr} ${todosAtr===1?'item em atraso':'itens em atraso'}</span>`:''}
   <span class="sp"></span><div class="seg" role="group" aria-label="Zoom">${[['semana','Semana'],['mes','Mês'],['trimestre','Trimestre']].map(([k,n])=>`<button class="${g.zoom===k?'on':''}" data-a="gzoom" data-id="${k}">${n}</button>`).join('')}</div>
   <button class="btn" data-a="ghoje">Hoje</button><button class="btn" data-a="gexp">Expandir tudo</button><button class="btn" data-a="gcol">Recolher tudo</button></div>
   <div class="linha" style="margin:-4px 0 14px">${LB.bar(b)}</div>`;
}
function gantt(b){
  const g=gcfg(),rows=ganttRows(b),px=GPX[g.zoom];U.gpx=px;
  const base=LB.sel(b),bspans=rows.map(r=>base?LB.span(r.it,base):null);
  const spans=rows.map(r=>spanDe(r.it)),ds=spans.concat(bspans).filter(Boolean),h=hoje();
  let min=ds.length?ds.reduce((m,x)=>x.ini<m?x.ini:m,ds[0].ini):h,max=ds.length?ds.reduce((m,x)=>x.fim>m?x.fim:m,ds[0].fim):h;
  if(h<min)min=h;if(h>max)max=h;
  let A=addIso(min,-7);const dow=new Date(msI(A)).getUTCDay();A=addIso(A,-((dow+6)%7));const B0=addIso(max,21),dias=Math.max(diffI(A,B0),Math.ceil(900/px)),B=addIso(A,dias),W=dias*px;U.gA=A;
  const X=iso=>diffI(A,iso)*px;
  const meses=[];for(let m=new Date(msI(A));m<msI(B);){const ini=ISO(m);const nx=new Date(Date.UTC(m.getUTCFullYear(),m.getUTCMonth()+1,1));const f=Math.min(+nx,msI(B));meses.push([Math.max(msI(ini),msI(A)),f]);m=nx}
  const head=meses.map(([a,f])=>{const d0=new Date(a),l=(a-msI(A))/864e5*px,w=(f-a)/864e5*px;
    const sem=g.zoom==='trimestre'?'':Array.from({length:Math.ceil((f-a)/864e5/7)+1},(_,k)=>{const t=msI(A)+Math.floor(((a-msI(A))/864e5+6)/7)*7*864e5+k*7*864e5;return t>=a&&t<f?`<span style="position:absolute;top:30px;left:${(t-a)/864e5*px}px;font-size:10px">${new Date(t).getUTCDate()}</span>`:''}).join('');
    return`<div style="left:${l}px;width:${w}px"><b>${(t=>t[0].toUpperCase()+t.slice(1))(d0.toLocaleDateString('pt-BR',{month:'long',timeZone:'UTC'}))} ${d0.getUTCFullYear()}</b>${sem}</div>`}).join('');
  const lin=rows.map((r,i)=>{const it=r.it,sp=spans[i],cor=COR[it.tipo],pc=pctG(it),atr=diasAtraso(it),nAtr=contaAtrasos(it),sum=['INITIATIVE','EPIC','FEATURE'].includes(it.tipo);
    const neg=['INITIATIVE','EPIC','FEATURE'].includes(it.tipo);
    const L=`<div class="gl" style="padding-left:${12+r.n*22}px">${r.tem?`<button class="btn s" style="border:0;background:none;padding:0 4px" data-a="gtog" data-id="${it.id}" aria-expanded="${!U.gFech.has(it.id)}" aria-label="${U.gFech.has(it.id)?'Expandir':'Recolher'} ${esc(it.titulo)}">${U.gFech.has(it.id)?'▸':'▾'}</button>`:'<span style="width:22px"></span>'}${atr?'<span title="Em atraso" aria-label="Em atraso" style="color:#DC2626;font-weight:700">⚠</span>':''}${ic(it.tipo,18)}<span style="color:var(--suave);font-size:12px">${codigo(it)}</span><button class="lk" style="text-decoration:none;${neg?'font-weight:700':''}${atr?';color:#991B1B;font-weight:700':''}" data-a="abrir" data-id="${it.id}" title="${esc(it.titulo)}">${esc(it.titulo)}</button>${!atr&&nAtr?`<span class="badge" title="${nAtr} em atraso">⚠ ${nAtr}</span>`:''}${it.resp[0]?av(it.resp[0],22):''}<span style="width:34px;text-align:right;font-size:12px;color:var(--suave)">${pc}%</span></div>`;
    let T='';
    if(!sp)T=`<button class="btn s" style="position:absolute;left:${X(hoje())+8}px;top:8px" data-a="gdef" data-id="${it.id}" ${pode('edit')?'':'disabled'}>definir datas</button>`;
    else{const x=X(sp.ini),w=Math.max((diffI(sp.ini,sp.fim)+1)*px,8),dt=`${fmtData(sp.ini).slice(0,5)} → ${fmtData(sp.fim).slice(0,5)}`;
      const lab=atr?`<span class="glab r" style="left:${x+w+8}px">⚠ ${atr} ${atr===1?'dia':'dias'} de atraso · ${dt}</span>`:`<span class="glab" style="left:${x+w+8}px">${dt}</span>`;
      if(sum)T=`<div class="gsum" style="left:${x}px;width:${w}px;background:${cor};color:${cor}"></div>${lab}${nAtr?`<span class="glab r" style="left:${x+w+8+100}px;display:none"></span>`:''}`;
      else{const own=!sp.der&&pode('edit');T=`<div class="gbar ${atr?'late':''} ${own?'mv':''}" data-g="${it.id}" style="left:${x}px;width:${w}px;background:${cor}" role="img" aria-label="${esc(it.titulo)}: ${dt}${atr?', '+atr+' dias de atraso':''}"><i style="width:${pc}%"></i><span>${pc}%</span>${own?'<b class="rz l" data-edge="l"></b><b class="rz r" data-edge="r"></b>':''}</div>${lab}`}}
    const bs=bspans[i];if(bs){const bx=X(bs.ini),bw=Math.max((diffI(bs.ini,bs.fim)+1)*px,6),dv=sp?diffI(bs.fim,sp.fim):0;T+=`<div class="gbase" style="left:${bx}px;width:${bw}px" title="Linha de base: ${fmtData(bs.ini).slice(0,5)} → ${fmtData(bs.fim).slice(0,5)}${sp?' ('+LB.txtDesvio(dv)+' no fim)':''}"></div>`}
    return`<div class="grow ${atr?'atr':''}">${L}<div class="gt" style="width:${W}px;background-size:${px*7}px 100%">${T}</div></div>`}).join('');
  const nome=item(g.epic)&&item(g.epic).boardId===b.id?'Projeto: '+esc(item(g.epic).titulo):'Todos os cards';
  return`<div class="gwrap" id="gw"><div class="gin" style="width:${430+W}px"><div class="ghead"><div class="gl">${nome}</div><div class="gtime" style="width:${W}px">${head}</div></div>${lin||'<p style="padding:30px;color:var(--suave)">Nenhum item para exibir.</p>'}
   <div class="gtoday" style="left:${430+X(h)+px/2}px"><em>Hoje</em></div></div></div>
   <div class="linha" style="margin-top:10px;gap:16px;font-size:12px;color:var(--suave)">${['INITIATIVE','EPIC','FEATURE','USER_STORY','TASK','BUG'].map(t=>`<span>${ic(t,12)} ${INFO[t].n}</span>`).join('')}<span><i style="display:inline-block;width:14px;height:10px;border-radius:3px;background:repeating-linear-gradient(45deg,#DC2626 0 4px,#991B1B 4px 8px)"></i> Em atraso</span><span>Initiative, Epic e Feature: datas calculadas pelos filhos · arraste a barra de Story/Task para mudar as datas, ou a ponta para redimensionar</span></div>`;
}
/* Arrastar barras do Gantt */
let gd=null;
document.addEventListener('pointerdown',e=>{const bar=e.target.closest('.gbar.mv');if(!bar||!pode('edit'))return;const it=item(bar.dataset.g),sp=proprio(it);if(!sp)return;
  gd={bar,it,sp,x:e.clientX,mode:e.target.dataset.edge||'m',l:parseFloat(bar.style.left),w:parseFloat(bar.style.width),dd:0};bar.setPointerCapture(e.pointerId);e.preventDefault()});
document.addEventListener('pointermove',e=>{if(!gd)return;const px=U.gpx;gd.dd=Math.round((e.clientX-gd.x)/px);const{bar,mode,l,w,dd}=gd;
  if(mode==='m')bar.style.left=(l+dd*px)+'px';else if(mode==='l'){const d=Math.min(dd,Math.round(w/px)-1);bar.style.left=(l+d*px)+'px';bar.style.width=(w-d*px)+'px';gd.dd=d}else{const d=Math.max(dd,-(Math.round(w/px)-1));bar.style.width=(w+d*px)+'px';gd.dd=d}});
document.addEventListener('pointerup',async()=>{if(!gd)return;const{it,sp,mode,dd}=gd;gd=null;if(!dd){render();return}
  let ini=sp.ini,fim=sp.fim;if(mode==='m'){ini=addIso(ini,dd);fim=addIso(fim,dd)}else if(mode==='l')ini=addIso(ini,dd);else fim=addIso(fim,dd);
  const r=await setCampos(it.id,{f_ini:ini,f_ent:fim});if(!r.erro)toast('Datas atualizadas.');render()});

/* ===== Render ===== */
function render(){
  {const w=document.getElementById('gw');if(w)U.gSc=[w.scrollLeft,w.scrollTop]}
  const cont=document.getElementById('conteudo');const sc=cont?[cont.scrollLeft,cont.scrollTop]:[0,0];
  const foco=document.activeElement?.id;
  const pagina=U.page==='inicio'?inicioPage():U.page==='campos'?camposPage():U.page==='usuarios'?usuariosPage():U.page==='importar'?importarPage():U.page==='atualizar'?atualizarPage():U.page==='capacity'?Cap.pagina(S,U,{esc,av,fmtData,hoje:hoje(),codigo,tchip}):S.boards.length?boardPage():vazioPage();
  document.getElementById('app').innerHTML=`${sidebar()}<main class="corpo">${topo()}<div id="conteudo">${pagina}</div></main>${U.card&&item(U.card)?detalhe():''}${U.dialog?({novo:dlgNovo,campo:dlgCampo,config:dlgConfig,board:dlgBoard})[U.dialog.t]():''}`;
  const n=document.getElementById('conteudo');n.scrollLeft=sc[0];n.scrollTop=sc[1];
  const gw=document.getElementById('gw');if(gw){if(U.gFocus){gw.scrollLeft=Math.max(0,diffI(U.gA,hoje())*U.gpx-120);U.gFocus=false}else if(U.gSc){gw.scrollLeft=U.gSc[0];gw.scrollTop=U.gSc[1]}}
  if(foco&&!U.card&&!U.dialog){const f=document.getElementById(foco);if(f&&f.tagName==='INPUT'&&foco==='fq'){f.focus();f.setSelectionRange(f.value.length,f.value.length)}}
}
const R=()=>{salvar();render()};

/* ===== Eventos ===== */
document.addEventListener('click',async e=>{
  if(!e.target.closest('.busca'))document.getElementById('sr')?.setAttribute('hidden','');
  const el=e.target.closest('[data-a]');
  if(!el){if(U.nivelOpen&&!e.target.closest('.pop')){U.nivelOpen=false;render()}return}
  if(el.dataset.a==='fechar'||el.dataset.a==='cdlg'){if(e.target.closest('[data-stop]')&&e.target===el&&!el.matches('button'))return;if(e.target.closest('[data-stop]')&&!el.matches('button'))return}
  const id=el.dataset.id,a=el.dataset.a;
  switch(a){
    case'board':S.ui.boardId=id;U.page='board';U.card=null;U.backAberto=null;U.filtro={q:'',resp:'',prio:''};R();break;
    case'campos':U.page='campos';R();break;
    case'importar':U.page='importar';U.imp=null;R();break;
    case'atualizar':U.page='atualizar';U.atu=null;R();break;
    case'atu-go':await enviarPlanilha(false,U.atu);break;
    case'atu-exp':exportarCards(U.atu.boardId,U.atu.ep);break;
    case'capacity':U.page='capacity';U.card=null;R();break;
    case'cap':Cap.acao(U,el.dataset,hoje());R();break;
    case'imp-go':await enviarPlanilha(false);break;
    case'imp-val':await enviarPlanilha(true);break;
    case'inicio':U.page='inicio';U.card=null;render();break;
    case'meu':{const it=item(id);if(it){S.ui.boardId=it.boardId;U.card=id;U.aba='com';U.confirm=false;U.erro='';render()}break}
    case'usuarios':if(pode('admin')){U.page='usuarios';U.erro='';R()}break;
    case'sair':await api('POST','/api/sair',{},true);location.href='/entrar.html';break;
    case'nivel':U.nivelOpen=!U.nivelOpen;render();break;
    case'setnivel':S.ui.nivel=id;U.nivelOpen=false;R();break;
    case'visao':S.ui.visao=id;U.backAberto=null;U.gFocus=true;R();break;
    case'tog':U.exp[id]=!(U.exp[id]??S.ui.expand);render();break;
    case'abrir':U.card=id;U.aba='com';U.confirm=false;U.erro='';render();break;
    case'fechar':U.card=null;U.confirm=false;render();break;
    case'chk':await concluir(id,el.checked);render();break;
    case'limpar':U.filtro[id]='';render();break;
    case'novo':{const n=S.ui.nivel,tp=S.ui.visao==='backlog'?TIPOS:n==='USER_STORY'?['USER_STORY','BUG']:[n];U.dialog={t:'novo',tipos:tp,tipo:tp[0],col:board().colunas[0].id};render();break}
    case'addf':{const it=item(id),tp=FILHOS[it.tipo];U.dialog={t:'novo',tipos:tp,tipo:tp[0],parent:id,col:board().colunas[0].id};render();break}
    case'desv':await setPai(id,null);break;
    case'addf2':{U.dialog={t:'novo',tipos:[el.dataset.t],tipo:el.dataset.t,parent:id,col:board().colunas[0].id};render();break}
    case'cdlg':U.dialog=null;render();break;
    case'config':U.dialog={t:'config'};render();break;
    case'nboard':U.dialog={t:'board'};render();break;
    case'ncampo':U.dialog={t:'campo',tipoDado:'TEXTO_CURTO'};render();break;
    case'addcol':await api('POST',`/api/boards/${board().id}/colunas`,{});render();break;
    case'cel':{if(!pode('admin'))break;const c=S.campos.find(x=>x.id===id),t=el.dataset.t;await api('PATCH',`/api/campos/${id}/celula`,{tipo:t,ativo:!c.tipos[t]?.ativo});render();break}
    case'obr':{if(!pode('admin'))break;const c=S.campos.find(x=>x.id===id),t=el.dataset.t;await api('PATCH',`/api/campos/${id}/celula`,{tipo:t,obrig:!c.tipos[t].obrig});render();break}
    case'delc':{if(!pode('admin'))break;const r=await api('DELETE',`/api/campos/${id}`);if(!r.erro)toast('Campo excluído.');render();break}
    case'cancel':el.closest('details').removeAttribute('open');break;
    case'aba':U.aba=id;render();break;
    case'conf':U.confirm=true;render();break;
    case'nconf':U.confirm=false;render();break;
    case'exc':{const r=await excluir(U.card,id==='filhos'?'filhos':'desv');if(!r.erro){U.card=null;U.confirm=false;toast('Card excluído.')}render();break}
    case'copiar':navigator.clipboard?.writeText(location.href);toast('Link copiado.');break;
    case'bkt':{const s=U.backAberto;s.has(id)?s.delete(id):s.add(id);render();break}
    case'bkall':U.backAberto=new Set(S.items.filter(i=>i.boardId===board().id&&filhosDe(i.id).length).map(i=>i.id));render();break;
    case'bknone':U.backAberto=new Set();render();break;
    case'gzoom':gcfg().zoom=id;U.gFocus=true;R();break;
    case'ghoje':U.gFocus=true;render();break;
    case'gtog':{const F=U.gFech||(U.gFech=new Set());F.has(id)?F.delete(id):F.add(id);render();break}
    case'gexp':U.gFech=new Set();render();break;
    case'gcol':U.gFech=new Set(ganttRows(board()).filter(r=>r.tem).map(r=>r.it.id));render();break;
    case'gdef':await setCampos(id,{f_ini:hoje(),f_ent:addIso(hoje(),7)});render();break;
  }
});
document.addEventListener('change',async e=>{
  const el=e.target.closest('[data-in]');if(!el)return;const k=el.dataset.in,id=el.dataset.id;
  if(k==='cap-concl'){Cap.acao(U,{op:'concl',v:el.checked},hoje());R();return}
  if(k==='imp-board'){U.imp.boardId=el.value;U.imp.res=null;U.imp.feito=null;U.imp.ep='';render();return}
  if(k==='atu-board'){U.atu.boardId=el.value;U.atu.res=null;U.atu.feito=null;U.atu.ep='';U.atu.buf=null;U.atu.nome='';render();return}
  if(k==='atu-ep'){U.atu.ep=el.value;render();return}
  if(k==='atu-nb'){U.atu.nb=el.checked;if(el.checked&&!U.atu.nbNome)U.atu.nbNome=`Linha de base ${LB.lista(S.boards.find(x=>x.id===U.atu.boardId)).length+1}`;render();return}
  if(k==='atu-arq'){const f=el.files[0],a=U.atu;if(!f)return;a.res=null;a.feito=null;
    if(!/\.xlsx$/i.test(f.name)){a.buf=null;a.nome='';a.res={falha:'Selecione um arquivo do Excel no formato .xlsx.'};render();return}
    if(f.size>5e6){a.buf=null;a.nome='';a.res={falha:'O arquivo tem mais de 5 MB.'};render();return}
    a.buf=await f.arrayBuffer();a.nome=f.name;await enviarPlanilha(true,a);return}
  if(k==='imp-arq'){const f=el.files[0];if(!f)return;U.imp.res=null;U.imp.feito=null;
    if(!/\.xlsx$/i.test(f.name)){U.imp.buf=null;U.imp.nome='';U.imp.res={falha:'Selecione um arquivo do Excel no formato .xlsx.'};render();return}
    if(f.size>5e6){U.imp.buf=null;U.imp.nome='';U.imp.res={falha:'O arquivo tem mais de 5 MB.'};render();return}
    U.imp.buf=await f.arrayBuffer();U.imp.nome=f.name;await enviarPlanilha(true);return}
  if(k==='u-papel'){await api('PATCH',`/api/usuarios/${id}`,{papel:el.value});render();return}
  if(k==='gepic'){gcfg().epic=el.value;U.gFech=new Set();U.gFocus=true;R();return}
  if(k==='fresp'){U.filtro.resp=el.value;render();return}
  if(k==='fprio'){U.filtro.prio=el.value;render();return}
  if(k==='fexp'){S.ui.expand=el.value==='1';U.exp={};R();return}
  if(k==='fq'){U.filtro.q=el.value;render();return}
  if(k==='bknivel'){const lim={INITIATIVE:0,EPIC:1,FEATURE:2,USER_STORY:3}[el.value];U.backAberto=new Set(S.items.filter(i=>i.boardId===board().id&&TIPOS.indexOf(i.tipo)<=lim&&filhosDe(i.id).length).map(i=>i.id));render();return}
  if(k==='n-tipo'){U.dialog.tipo=el.value;render();return}
  if(k==='c-tipo'){U.dialog.tipoDado=el.value;U.dialog.tipoIni=null;render();return}
  if(k==='col-nome'){await api('PATCH',`/api/colunas/${id}`,{nome:el.value});render();return}
  if(k==='col-cat'){await api('PATCH',`/api/colunas/${id}`,{cat:el.value});render();return}
  if(k==='col-wip'){await api('PATCH',`/api/colunas/${id}`,{wip:el.value?Math.max(1,+el.value):null});render();return}
  if(k==='vis-form'||k==='vis-card'){await api('PATCH',`/api/boards/${board().id}/visibilidade`,{campoId:id,[k==='vis-form'?'form':'card']:el.checked});render();return}
  const it=item(U.card);if(!it||!pode('edit'))return;
  if(k==='d-tit'){if(el.value.trim()&&el.value!==it.titulo)await api('PATCH',`/api/cards/${it.id}`,{titulo:el.value});render();return}
  if(k==='d-desc'){if(el.value!==it.desc)await api('PATCH',`/api/cards/${it.id}`,{desc:el.value});render();return}
  if(k==='d-pai'){await setPai(it.id,el.value);return}
  if(k==='d-vinc'){if(el.value)await setPai(el.value,it.id);return}
  if(k==='d-st'){await mover(it.id,el.value);U.erro='';render();return}
  if(k==='d-resp'){await api('PATCH',`/api/cards/${it.id}`,{resp:[...document.querySelectorAll('#d-resp input:checked')].map(i=>i.value)});render();return}
  if(k==='d-campo'){const c=S.campos.find(x=>x.id===id);const v=lerEditor(c,document,`d-${id}`);U.erro=await setCampo(it,c,v);render()}
});
document.addEventListener('input',e=>{
  if(e.target.dataset?.in==='atu-nbn'){U.atu.nbNome=e.target.value;return}
  if(e.target.dataset?.in==='busca'){
    const q=e.target.value.trim().toLowerCase(),sr=document.getElementById('sr');
    if(q.length<2){sr.setAttribute('hidden','');return}
    const cards=S.items.filter(i=>(i.titulo+' '+codigo(i)).toLowerCase().includes(q)).slice(0,8);
    const bds=S.boards.filter(b=>b.nome.toLowerCase().includes(q));const cps=S.campos.filter(c=>c.nome.toLowerCase().includes(q));
    sr.innerHTML=[...cards.map(i=>`<button data-sa="card" data-id="${i.id}">${ic(i.tipo)}<span style="color:var(--suave);font-size:12px">${codigo(i)}</span>${esc(i.titulo)}</button>`),...bds.map(b=>`<button data-sa="board" data-id="${b.id}">▦ ${esc(b.nome)}</button>`),...cps.map(c=>`<button data-sa="campo">☰ Campo: ${esc(c.nome)}</button>`)].join('')||'<p style="padding:12px;color:var(--suave);margin:0">Nada encontrado.</p>';
    sr.removeAttribute('hidden');
  }
  if(e.target.dataset?.in==='fq'){clearTimeout(window._fq);window._fq=setTimeout(()=>{U.filtro.q=e.target.value;render()},300)}
});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-sa]');if(!b)return;
  if(b.dataset.sa==='card'){const it=item(b.dataset.id);S.ui.boardId=it.boardId;U.page='board';U.card=it.id;U.aba='com';U.erro=''}
  else if(b.dataset.sa==='board'){S.ui.boardId=b.dataset.id;U.page='board'}else U.page='campos';
  document.getElementById('sr').setAttribute('hidden','');R();
});
document.addEventListener('submit',async e=>{
  e.preventDefault();const f=e.target.dataset.form;
  if(f==='com'){const v=document.getElementById('d-com').value.trim();if(!v)return;await api('POST',`/api/cards/${U.card}/comentarios`,{texto:v});render();return}
  if(f==='novo'){const d=U.dialog,tipo=d.tipo,b=board(),campos={};
    for(const c of camposDe(tipo,b)){if(!visForm(b,c)||c.tipo==='FORMULA')continue;const v=lerEditor(c,document,`n-${c.id}`);if(v!=null&&!(c.tipo==='CHECKBOX'&&v===false))campos[c.id]=v}
    const err=await criar({tipo,titulo:document.getElementById('n-tit').value,parent:document.getElementById('n-pai')?.value||null,col:document.getElementById('n-col').value,resp:[...document.querySelectorAll('#n-resp input:checked')].map(i=>i.value),campos});
    if(err){d.erro=err;d.rasc={titulo:document.getElementById('n-tit').value};d.parent=document.getElementById('n-pai')?.value||null;d.col=document.getElementById('n-col').value;render();return}
    U.dialog=null;toast(`${INFO[tipo].n} criado.`);render();return}
  if(f==='ncampo'){
    const tipoDado=document.getElementById('c-tipo').value;
    const corpo={nome:document.getElementById('c-nome').value,tipo:tipoDado,sistema:document.getElementById('c-sis').checked,obrig:document.getElementById('c-ob').checked,
      tipos:[...document.querySelectorAll('#c-tipos input:checked')].map(i=>i.value),
      opcoes:(document.getElementById('c-op')?.value||'').split('\n').map(s=>s.trim()).filter(Boolean),expr:document.getElementById('c-ex')?.value||''};
    const r=await api('POST','/api/campos',corpo,true);
    if(r.erro){U.dialog.erro=r.erro;render();return}
    U.dialog=null;toast('Campo criado.');render();return}
  if(f==='nboard'){
    const r=await api('POST','/api/boards',{nome:document.getElementById('nb-n').value,prefixo:document.getElementById('nb-p').value},true);
    if(r.erro){U.dialog.erro=r.erro;render();return}
    S.ui.boardId=r.id;U.dialog=null;U.page='board';R();return}
  if(f==='nusuario'){
    const r=await api('POST','/api/usuarios',{nome:document.getElementById('nu-n').value,email:document.getElementById('nu-e').value,senha:document.getElementById('nu-s').value,papel:document.getElementById('nu-p').value},true);
    U.erro=r.erro||'';if(!r.erro)toast('Usuário criado.');render()}
});
/* Arrastar e soltar (HTML5) */
document.addEventListener('dragstart',e=>{const c=e.target.closest('[data-card]'),k=e.target.closest('[data-bk]');const id=c?.dataset.card||k?.dataset.bk;if(!id)return;U.drag=id;e.dataTransfer.effectAllowed='move';e.dataTransfer.setData('text/plain',id);(c||k).classList.add('drag')});
document.addEventListener('dragend',()=>{U.drag=null;document.querySelectorAll('.drag,.over').forEach(x=>x.classList.remove('drag','over'))});
document.addEventListener('dragover',e=>{if(!U.drag)return;const c=e.target.closest('[data-col]'),k=e.target.closest('[data-bk]');if(c||k){e.preventDefault();document.querySelectorAll('.over').forEach(x=>x.classList.remove('over'));(c||k).classList.add('over')}});
document.addEventListener('drop',async e=>{
  if(!U.drag)return;const id=U.drag;U.drag=null;
  const k=e.target.closest('[data-bk]');
  if(k){e.preventDefault();const alvo=item(k.dataset.bk),it=item(id);if(!it||!alvo||it.id===alvo.id||it.parent===alvo.id)return render();
    if(PAI[it.tipo]!==alvo.tipo){toast(`${INFO[it.tipo].n} não pode ficar dentro de ${INFO[alvo.tipo].n}: a hierarquia não permite.`);return render()}
    if(!pode('edit')){toast('Perfil Leitor não pode editar.');return render()}
    U.backAberto?.add(alvo.id);await api('PATCH',`/api/cards/${it.id}`,{parent:alvo.id});render();return}
  const c=e.target.closest('[data-col]');if(!c)return;e.preventDefault();
  const sobre=e.target.closest('[data-card]');await mover(id,c.dataset.col,sobre&&sobre.dataset.card!==id?sobre.dataset.card:null);render();
});
document.addEventListener('keydown',e=>{if(e.key==='Escape'){if(U.dialog){U.dialog=null;render()}else if(U.card){U.card=null;render()}}});
carregar();

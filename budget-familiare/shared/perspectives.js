/* V74.3.1: one selector, the existing screens. No alternative reporting interface. */
(function(root){
"use strict";
const STORAGE="bf-perspective-v1";
const MODES={MASSIMO:"Massimo",LUISA:"Luisa",FAMILY:"Famiglia"};
function stored(){
 try{const value=root.localStorage?.getItem(STORAGE);return Object.hasOwn(MODES,value)?value:"MASSIMO"}catch(_){return "MASSIMO"}
}
function mount({app,area="reporting",onChange}={}){
 if(!app)return stored();
 if(app.querySelector("[data-bf-perspective-header]"))return stored();
 const top=app.querySelector(".top");if(!top)return stored();
 const bar=root.document.createElement("div");
 bar.className="bf-sp-bar";bar.setAttribute("data-bf-perspective-header","");
 bar.setAttribute("role","group");bar.setAttribute("aria-label","Prospettiva finanziaria");
 const current=stored();
 bar.innerHTML='<div class="bf-sp-label"><small>MODALITÀ DI ANALISI</small><strong>'+MODES[current]+'</strong></div>'+
  '<div class="bf-sp-switch">'+Object.entries(MODES).map(([code,name])=>
   '<button type="button" data-sp-mode="'+code+'" class="'+(current===code?"active":"")+'" aria-pressed="'+(code===current)+'">'+name+'</button>').join("")+'</div>'+
  '<span class="bf-sp-context">'+(area==="management"?
   'Panoramica filtrata per modalità. Import, movimenti da verificare, regole e anagrafiche operano su tutti i conti.':
   current==="MASSIMO"?'Analisi e Piano storico Massimo':'Analisi storica · Piano e Controllo non ancora disponibili per '+MODES[current])+'</span>';
 top.insertAdjacentElement("afterend",bar);
 bar.addEventListener("click",e=>{
  const target=e.target.closest?.("[data-sp-mode]");if(!target)return;
  const value=target.getAttribute("data-sp-mode");
  if(!Object.hasOwn(MODES,value)||value===stored())return;
  try{root.localStorage?.setItem(STORAGE,value)}catch(_){}
  if(typeof onChange==="function")onChange(value);
  else root.location?.reload?.();
 });
 root.addEventListener?.("storage",e=>{if(e.key===STORAGE&&e.newValue!==null&&Object.hasOwn(MODES,e.newValue))root.location?.reload?.()});
 return current;
}
root.BudgetFamilyPerspectives={mount,current:stored,labels:MODES};
if(typeof module!=="undefined"&&module.exports)module.exports={mount,current:stored,labels:MODES};
})(typeof window!=="undefined"?window:globalThis);
/* Shared navigation for the dashboard, reporting and standalone tools. */
(function (root) {
  "use strict";
  const doc = root.document;
  if (!doc?.currentScript?.src) return;
  const base = new URL("../", doc.currentScript.src);
  const routes = {
    control: ["Controllo", "reporting/?view=control", '[data-process-route="control"]'],
    overview: ["Panoramica dati", "?tab=overview", '[data-tab="overview"]'],
    import: ["Importa", "?tab=import", "#processImportTab"],
    categorization: ["Movimenti e verifica", "?tab=categorization", '[data-tab="categorization"]'],
    coherence: ["Coerenza", "?tab=coherence", '[data-tab="coherence"]'],
    flow: ["Flusso economico", "reporting/?view=flow", "#scenarioViewTab"],
    cashflow: ["Cash flow", "reporting/?view=cashflow", "#cashflowViewTab"],
    analysis: ["Analisi storico", "reporting/?view=analysis", "#reportingViewTab"],
    baseline: ["Baseline", "reporting/?view=baseline-board", "#baselineWhereTab"],
    plan: ["Scenari e piano", "reporting/?view=simulator", "#planningSimulatorTab"],
    receipts: ["Scontrini", "reporting/scontrini/"],
    loans: ["Prestiti", "reporting/estinzione-prestiti/"],
    catalogs: ["Anagrafiche", "?tab=catalogs", '[data-tab="catalogs"]']
  };
  const groups = [
    ["data", "Dati e movimenti", ["overview", "import", "categorization", "coherence"]],
    ["analysis", "Analisi", ["flow", "cashflow", "analysis"]],
    ["plan", "Pianificazione", ["baseline", "plan"]],
    ["tools", "Strumenti e configurazione", ["receipts", "loans", "catalogs"]]
  ];
  const paths = {
    control:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    data:"M3 7h18v13H3z M3 7l3-4h5l2 4",analysis:"M3 3v17h18 M6 15l4-5 4 2 6-7",
    plan:"M4 5h16v16H4z M8 3v4m8-4v4M7 11h10m-10 4h6",
    tools:"M4 7h16M4 17h16 M9 4v6m6 4v6",collapse:"M3 4h18v16H3z M9 4v16 M16 9l-3 3 3 3",
    menu:"M3 6h18M3 12h18M3 18h18",close:"M5 5l14 14M19 5L5 19"
  };
  const icon = key => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>';
  const labels = root.BudgetFamilyPerspectives.labels;
  const mobile = root.matchMedia("(max-width:760px)");
  let sidebar, bar, shade, host, active, selectedGroup, compact=false, returnFocus;
  try { compact=root.localStorage.getItem("bf-menu-compact")==="1"; } catch (_) {}
  function link(key) {
    return '<a data-bfn-page="'+key+'" href="'+new URL(routes[key][1],base).href+'" title="'+routes[key][0]+'">'+(key==="control"?icon(key):"")+'<span>'+routes[key][0]+'</span></a>';
  }
  function draw() {
    const slim=compact&&!mobile.matches;
    doc.body.classList.toggle("bfn-compact",slim);
    sidebar.querySelectorAll("[data-bfn-group]").forEach(b=>{
      const open=b.dataset.bfnGroup===selectedGroup&&!slim;
      b.setAttribute("aria-expanded",String(open));
      doc.getElementById(b.getAttribute("aria-controls")).hidden=!open;
      b.classList.toggle("bfn-containing",groups.find(g=>g[0]===b.dataset.bfnGroup)[2].includes(active));
    });
    for(const a of sidebar.querySelectorAll("[data-bfn-page]")) {
      if(a.dataset.bfnPage===active)a.setAttribute("aria-current","page");
      else a.removeAttribute("aria-current");
    }
    const label=slim?"Espandi menù":"Comprimi menù";
    const toggle=sidebar.querySelector(".bfn-collapse");
    toggle.title=label; toggle.setAttribute("aria-label",label);
  }
  function select(key) {
    if(!sidebar||!routes[key])return;
    if(active!==key)selectedGroup=groups.find(g=>g[2].includes(key))?.[0];
    active=key;
    bar.querySelector(".bfn-title").textContent=routes[key][0];
    bar.querySelector(".bfn-crumb").textContent=(groups.find(g=>g[2].includes(key))?.[1]||"Budget Familiare")+" /";
    const globalData=["import","categorization","coherence","receipts","loans","catalogs"].includes(key);
    const note=bar.querySelector(".bfn-data-scope");
    note.hidden=!globalData;
    note.textContent=key==="receipts"?"Archivio scontrini":key==="loans"?"Archivio prestiti":"Tutti i conti";
    draw();
  }
  function drawer(open,restore=true) {
    doc.body.classList.toggle("bfn-open",open);
    bar.querySelector(".bfn-menu").setAttribute("aria-expanded",String(open));
    if(open){returnFocus=doc.activeElement; sidebar.querySelector(".bfn-close").focus();}
    else if(restore)returnFocus?.focus();
  }
  function mount(app,area,key) {
    if(sidebar)return;
    host=app;
    sidebar=doc.createElement("aside"); sidebar.className="bfn-side"; sidebar.id="bfSidebar";
    sidebar.innerHTML='<div class="bfn-brand"><i aria-hidden="true"><svg viewBox="0 0 24 24" fill="currentColor"><path d="M3 19V9h4v10zm7 0V4h4v15zm7 0v-7h4v7z"/></svg></i><span>Budget Familiare</span><button class="bfn-close" aria-label="Chiudi menù">'+icon("close")+'</button></div><nav aria-label="Navigazione principale">'+link("control")+'<hr>'+groups.map(([id,label,keys])=>'<button type="button" class="bfn-group" data-bfn-group="'+id+'" aria-controls="bfn-'+id+'" aria-label="'+label+'" title="'+label+'">'+icon(id)+'<span>'+label+'</span><i aria-hidden="true">⌄</i></button><div class="bfn-children" id="bfn-'+id+'">'+keys.map(link).join("")+'</div>').join("")+'</nav><button type="button" class="bfn-collapse">'+icon("collapse")+'<span>Comprimi menù</span></button>';
    shade=doc.createElement("button");shade.type="button";shade.className="bfn-shade";shade.tabIndex=-1;shade.setAttribute("aria-label","Chiudi navigazione");
    bar=doc.createElement("div");bar.className="bfn-bar";
    bar.innerHTML='<button class="bfn-menu" type="button" aria-controls="bfSidebar" aria-expanded="false" aria-label="Apri menù">'+icon("menu")+'</button><span class="bfn-crumb"></span><strong class="bfn-title"></strong><small class="bfn-data-scope" hidden></small><label class="bfn-scope"><span>Perimetro</span><select aria-label="Perimetro">'+Object.entries(labels).map(([v,n])=>'<option value="'+v+'">'+n+'</option>').join("")+'</select></label>';
    const scopeSelect=bar.querySelector("select");scopeSelect.value=root.BudgetFamilyPerspectives.current();
    const settings=doc.createElement("details");settings.className="bfn-settings";
    settings.innerHTML='<summary title="Opzioni e versione" aria-label="Opzioni e versione">•••</summary><div class="bfn-options"></div>';
    const options=settings.lastElementChild;
    const desc=doc.createElement("p");desc.textContent=area==="tool"?"Questo strumento usa il proprio insieme di dati.":app.querySelector(".bf-sp-context")?.textContent||"";options.append(desc);
    const diagnostics=app.querySelector(".rpc-version-line");
    if(diagnostics)options.append(diagnostics);
    else {const v=doc.createElement("small");v.textContent=root.BudgetFamiliareApp?.version||"";options.append(v);}
    const userbar=app.querySelector(".userbar");if(userbar)options.append(userbar);
    bar.append(settings);
    app.prepend(sidebar,shade,bar);app.classList.add("bfn-host");doc.body.classList.add("bfn-installed");
    scopeSelect.addEventListener("change",()=>{
      const mode=scopeSelect.value;
      const native=app.querySelector('[data-sp-mode="'+mode+'"]');
      if(native){native.click();return;}
      try {root.localStorage.setItem("bf-perspective-v1",mode);}catch(_){}
    });
    sidebar.addEventListener("click",e=>{
      const group=e.target.closest("[data-bfn-group]");
      if(group){
        const id=group.dataset.bfnGroup;
        selectedGroup=(selectedGroup===id&&(!compact||mobile.matches))?null:id;
        if(!mobile.matches&&compact)setCompact(false);
        draw();return;
      }
      const a=e.target.closest("[data-bfn-page]");
      if(!a||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
      const key=a.dataset.bfnPage,selector=routes[key][2];
      const native=selector&&host.querySelector(selector);
      if(!native||native.disabled)return;
      e.preventDefault();
      drawer(false,false);
      native.click();
      if(area==="management"){
        const url=new URL(a.href);
        root.history.replaceState(null,"",url);
      }
      if(mobile.matches)bar.querySelector(".bfn-menu").focus();
    });
    function setCompact(value){compact=value;try{root.localStorage.setItem("bf-menu-compact",value?"1":"0");}catch(_){}}
    sidebar.querySelector(".bfn-collapse").onclick=()=>{setCompact(!compact);draw()};
    sidebar.querySelector(".bfn-close").onclick=shade.onclick=()=>drawer(false);
    bar.querySelector(".bfn-menu").onclick=()=>drawer(true);
    mobile.addEventListener("change",()=>{drawer(false,false);draw()});
    doc.addEventListener("keydown",e=>{
      if(!doc.body.classList.contains("bfn-open"))return;
      if(e.key==="Escape"){drawer(false);return;}
      if(e.key!=="Tab")return;
      const controls=Array.from(sidebar.querySelectorAll("a,button")).filter(el=>el.offsetWidth>0);
      if(e.shiftKey&&doc.activeElement===controls[0]){e.preventDefault();controls.at(-1).focus();}
      else if(!e.shiftKey&&doc.activeElement===controls.at(-1)){e.preventDefault();controls[0].focus();}
    });
    doc.addEventListener("click",e=>{if(settings.open&&!settings.contains(e.target))settings.open=false});
    select(key);
  }
  root.BudgetFamilyNavigation={mount,select};
})(typeof window!=="undefined"?window:globalThis);

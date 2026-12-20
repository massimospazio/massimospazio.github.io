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
    coherence: ["Qualità dei dati", "?tab=coherence", '[data-tab="coherence"]'],
    flow: ["Flusso economico", "reporting/?view=flow", "#scenarioViewTab"],
    cashflow: ["Cash flow", "reporting/?view=cashflow", "#cashflowViewTab"],
    analysis: ["Analisi storico", "reporting/?view=analysis", "#reportingViewTab"],
    baseline: ["Baseline", "reporting/?view=baseline-board", "#baselineWhereTab"],
    plan: ["Scenari e piano", "reporting/?view=simulator", "#planningSimulatorTab"],
    receipts: ["Scontrini", "reporting/scontrini/"],
    loans: ["Prestiti", "reporting/estinzione-prestiti/"],
    assidim: ["ASSIDIM", "reporting/assidim/"],
    catalogs: ["Anagrafiche", "?tab=catalogs", '[data-tab="catalogs"]']
  };
  const groups = [
    ["data", "Dati e movimenti", ["overview", "import", "categorization", "coherence"]],
    ["analysis", "Analisi", ["flow", "cashflow", "analysis"]],
    ["plan", "Pianificazione", ["baseline", "plan"]],
    ["tools", "Strumenti e configurazione", ["receipts", "loans", "assidim", "catalogs"]]
  ];
  const paths = {
    control:"M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    data:"M3 7h18v13H3z M3 7l3-4h5l2 4",analysis:"M3 3v17h18 M6 15l4-5 4 2 6-7",
    plan:"M4 5h16v16H4z M8 3v4m8-4v4M7 11h10m-10 4h6",
    tools:"M4 7h16M4 17h16 M9 4v6m6 4v6",collapse:"M3 4h18v16H3z M9 4v16 M16 9l-3 3 3 3",
    account:"M8 8a4 4 0 1 0 8 0 4 4 0 1 0-8 0 M4 21a8 8 0 0 1 16 0",diagnostics:"M3 5h18v14H3z M6 12h3l2-4 3 8 2-4h2",menu:"M3 6h18M3 12h18M3 18h18",close:"M5 5l14 14M19 5L5 19"
  };
  const icon = key => '<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="'+paths[key]+'"/></svg>';
  const labels = root.BudgetFamilyPerspectives.labels;
  const mobile = root.matchMedia("(max-width:760px)");
  let sidebar, bar, shade, host, active, selectedGroup, compact=false, returnFocus;
  try { compact=root.localStorage.getItem("bf-menu-compact")==="1"; } catch (_) {}
  // Preserve the saved day/night choice from the original Controllo screen.
  const themeKey="budget-familiare.controllo.tema";
  const systemTheme=root.matchMedia("(prefers-color-scheme:dark)");
  function currentTheme(){
    try{
      const value=root.localStorage.getItem(themeKey);
      if(value==="day"||value==="night")return value;
    }catch(_){}
    return systemTheme.matches?"night":"day";
  }
  doc.documentElement.dataset.bfTheme=currentTheme();

  // The legacy tables, editors and tools use literal colors as well as tokens.
  // Build their night palette once, using CSS rules (no layout reads or DOM traversal).
  let nightSheet;
  function nightColor(r,g,b,alpha,role){
    const high=Math.max(r,g,b),low=Math.min(r,g,b),chroma=high-low;
    const hue=chroma===0?0:60*(high===r?(g-b)/chroma:high===g?2+(b-r)/chroma:4+(r-g)/chroma);
    const lum=(r*.213+g*.715+b*.072)/255;
    const neutral=chroma<32;
    const h=neutral?217:Math.round((hue+360)%360);
    let light,sat;
    if(role==="surface"){
      light=neutral?Math.round(21-lum*7):Math.round(35-lum*15);
      sat=neutral?35:48;
    }else if(role==="edge"){
      light=neutral?30:48;sat=neutral?23:43;
    }else{
      light=neutral?Math.round(88-lum*12):Math.round(82-lum*7);
      sat=neutral?35:70;
    }
    return "hsl("+h+" "+sat+"% "+light+"% / "+alpha+")";
  }
  function recolor(value,role){
    return value.replace(/#[a-f\d]{3,8}\b|rgba?\([\d.,%\s]+\)|\b(?:white|black|navy|gray|grey|red|green|blue)\b/gi, token=>{
      const named={white:"#ffffff",black:"#000000",navy:"#000080",gray:"#808080",grey:"#808080",red:"#ff0000",green:"#008000",blue:"#0000ff"};
      token=named[token.toLowerCase()]||token;
      if(token[0]==="#"){
        let hex=token.slice(1);
        if(hex.length===3||hex.length===4)hex=Array.from(hex,x=>x+x).join("");
        if(hex.length!==6&&hex.length!==8)return token;
        const [r,g,b,a=255]=hex.match(/../g).map(x=>parseInt(x,16));
        return nightColor(r,g,b,a/255,role);
      }
      const nums=token.match(/[\d.]+%?/g)||[];
      if(nums.length<3)return token;
      const rgb=nums.slice(0,3).map(n=>n.endsWith("%")?parseFloat(n)*2.55:Number(n));
      return nightColor(...rgb,nums[3]||1,role);
    });
  }
  function nightRules(rules){
    const result=[];
    for(const rule of rules){
      if(rule.type===CSSRule.MEDIA_RULE||rule.type===CSSRule.SUPPORTS_RULE){
        const body=nightRules(rule.cssRules);
        if(body)result.push((rule.type===CSSRule.MEDIA_RULE?"@media ":"@supports ")+rule.conditionText+"{"+body+"}");
        continue;
      }
      if(rule.type!==CSSRule.STYLE_RULE||/\.bfn-|data-bf-theme|data-theme=/.test(rule.selectorText))continue;
      const colors=[];
      for(const prop of rule.style){
        let role;
        if(prop==="color"||prop==="text-decoration-color")role="ink";
        else if(prop.startsWith("background"))role="surface";
        else if(prop.startsWith("border")||prop.startsWith("outline"))role="edge";
        else if(prop.startsWith("--"))role=/bg|background|surface|card$|panel$|soft|tint/i.test(prop)?"surface":/line|border|edge/i.test(prop)?"edge":"ink";
        else continue;
        const value=rule.style.getPropertyValue(prop);
        const mapped=recolor(value,role);
        if(mapped!==value||value.includes("var("))colors.push(prop+":"+mapped+(rule.style.getPropertyPriority(prop)?" !important":""));
      }
      if(colors.length)result.push(rule.selectorText+"{"+colors.join(";")+"}");
    }
    return result.join("\n");
  }
  function applyTheme(){
    const mode=currentTheme(),night=mode==="night";
    doc.documentElement.dataset.bfTheme=mode;
    if(night&&!nightSheet){
      const parts=[];
      for(const sheet of doc.styleSheets){
        try{parts.push(nightRules(sheet.cssRules));}catch(_){/* External stylesheets keep their own palette. */}
      }
      nightSheet=doc.createElement("style");nightSheet.id="bf-legacy-night";
      nightSheet.textContent=parts.join("\n");doc.head.append(nightSheet);
    }
    if(nightSheet)nightSheet.disabled=!night;
    sidebar?.querySelectorAll("[data-bfn-theme]").forEach(b=>b.setAttribute("aria-pressed",String(b.dataset.bfnTheme===mode)));
    const chart=root.Chart;
    if(chart?.defaults){
      chart.defaults.color=night?"#c3d0e2":"#475a74";
      chart.defaults.borderColor=night?"#39485d":"rgba(0,0,0,.1)";
      Object.values(chart.instances||{}).forEach(c=>c.update("none"));
    }
    root.dispatchEvent(new CustomEvent("bf-theme-change",{detail:mode}));
  }
  function chooseTheme(mode){
    try{root.localStorage.setItem(themeKey,mode);}catch(_){}
    applyTheme();
  }
  root.addEventListener("storage",e=>{if(e.key===themeKey||e.key===null)applyTheme()});
  systemTheme.addEventListener("change",applyTheme);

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
    root.dispatchEvent(new Event("bf-nav-layout"));
  }
  function select(key) {
    if(!sidebar||!routes[key])return;
    if(active!==key)selectedGroup=groups.find(g=>g[2].includes(key))?.[0];
    active=key;
    bar.querySelector(".bfn-title").textContent=routes[key][0];

    const globalData=["import","categorization","coherence","receipts","loans","assidim","catalogs"].includes(key);
    const note=bar.querySelector(".bfn-data-scope");
    note.hidden=!globalData;
    bar.querySelector(".bfn-quick-scope").hidden=globalData;
    const headings={analysis:"#standardReportingView .section-title h2",flow:"#balanceHubTitle",cashflow:"#balanceHubTitle",
      baseline:"#planningBoardHeading",plan:"#planningBoardHeading",receipts:"main h1",loans:"main h1",assidim:"main h1"};
    const heading=host.classList.contains("bfn-unavailable")?doc.querySelector("#bfnUnavailable h2"):headings[key]&&host.querySelector(headings[key]);
    host.querySelectorAll(".bfn-attached-title").forEach(el=>el.classList.remove("bfn-attached-title"));
    bar.classList.toggle("bfn-inline",Boolean(heading));
    if(heading){heading.classList.add("bfn-attached-title");heading.after(bar);}
    else sidebar.after(bar);
    note.textContent=key==="receipts"?"Archivio scontrini":key==="loans"?"Archivio prestiti":key==="assidim"?"Assistiti della copertura":"Tutti i conti";
    draw();
  }
  function drawer(open,restore=true) {
    if(open&&mobile.matches&&doc.body.classList.contains("bfn-compact"))draw();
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
    const scopeOptions=Object.entries(labels).map(([v,n])=>'<option value="'+v+'">'+n+'</option>').join("");
    const scope=doc.createElement("label");scope.className="bfn-scope";
    scope.innerHTML='<span>Perimetro</span><select aria-label="Perimetro">'+scopeOptions+'</select>';
    sidebar.querySelector("nav").before(scope);

    const foot=doc.createElement("div");foot.className="bfn-foot";
    foot.innerHTML='<div class="bfn-theme" role="group" aria-label="Aspetto"><button type="button" data-bfn-theme="day" title="Giorno" aria-label="Giorno">☀ <span>Giorno</span></button><button type="button" data-bfn-theme="night" title="Notte" aria-label="Notte">☾ <span>Notte</span></button></div>';
    sidebar.querySelector(".bfn-collapse").before(foot);
    foot.querySelectorAll("[data-bfn-theme]").forEach(b=>b.onclick=()=>chooseTheme(b.dataset.bfnTheme));

    const diagnostics=app.querySelector(".rpc-version-line");
    if(diagnostics){
      const launch=diagnostics.querySelector(".version-diagnostics");
      launch.insertAdjacentHTML("afterbegin",icon("diagnostics"));
      launch.setAttribute("aria-label","Versione "+root.BudgetFamiliareApp.version+" e diagnostica");
      foot.append(diagnostics);
      diagnostics.addEventListener("click",()=>drawer(false,false));
    }else{
      const launch=doc.createElement("a");
      launch.className="bfn-tool-version";launch.title="Apri diagnostica Reporting";
      launch.href=new URL("reporting/?view=analysis&diagnostica=1",base).href;
      launch.innerHTML=icon("diagnostics")+"<span>"+root.BudgetFamiliareApp.version+"</span>";
      foot.append(launch);
    }
    const account=doc.createElement("button");account.type="button";account.title="Account";account.setAttribute("aria-label","Account");
    account.innerHTML=icon("account")+"<span>Account</span>";foot.append(account);
    const dialog=doc.createElement("dialog");dialog.className="bfn-account";
    dialog.innerHTML='<h2>Account</h2><div class="bfn-account-info"></div><form method="dialog"><button class="btn ghost" type="submit">Chiudi</button></form>';
    dialog.setAttribute("aria-label","Account");app.append(dialog);
    const userbar=app.querySelector(".userbar");
    if(userbar){
      dialog.querySelector(".bfn-account-info").append(userbar);
      userbar.querySelector("#logoutBtn").addEventListener("click",()=>dialog.close());
    }
    account.onclick=async()=>{
      drawer(false,false);
      dialog.showModal();
      if(userbar)return;
      const info=dialog.querySelector(".bfn-account-info");
      info.textContent="Lettura della sessione…";
      try{
        const {data,error}=await root.appSupabase.auth.getSession();
        if(error)throw error;
        info.textContent=data.session?.user?.email||"Sessione non attiva";
        if(!data.session)return;
        const exit=doc.createElement("button");exit.type="button";exit.textContent="Esci";info.append(exit);
        exit.onclick=async()=>{
          exit.disabled=true;
          try{const res=await root.appSupabase.auth.signOut();if(res.error)throw res.error;root.location.assign(base.href);}
          catch(_){exit.disabled=false;info.prepend(doc.createTextNode("Uscita non riuscita. "));}
        };
      }catch(_){info.textContent="Sessione non disponibile."}
    };

    bar=doc.createElement("div");bar.className="bfn-bar";
    bar.innerHTML='<button class="bfn-menu" type="button" aria-controls="bfSidebar" aria-expanded="false" aria-label="Apri menù">'+icon("menu")+'</button><strong class="bfn-title"></strong><small class="bfn-data-scope" hidden></small><select class="bfn-quick-scope" aria-label="Cambia perimetro">'+scopeOptions+'</select>';
    const scopeSelect=scope.querySelector("select"),quick=bar.querySelector("select");
    scopeSelect.value=quick.value=root.BudgetFamilyPerspectives.current();
    function changeScope(mode){
      scopeSelect.value=quick.value=mode;
      const native=app.querySelector('[data-sp-mode="'+mode+'"]');
      if(native){native.click();return;}
      try{root.localStorage.setItem("bf-perspective-v1",mode);}catch(_){}
    }
    scopeSelect.onchange=()=>changeScope(scopeSelect.value);quick.onchange=()=>changeScope(quick.value);
    app.prepend(sidebar,shade,bar);app.classList.add("bfn-host");doc.body.classList.add("bfn-installed");
    applyTheme();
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
    mobile.addEventListener("change",()=>{if(!mobile.matches)drawer(false,false);draw()});
    doc.addEventListener("keydown",e=>{
      if(!doc.body.classList.contains("bfn-open"))return;
      if(e.key==="Escape"){drawer(false);return;}
      if(e.key!=="Tab")return;
      const controls=Array.from(sidebar.querySelectorAll("a,button,select")).filter(el=>el.offsetWidth>0);
      if(e.shiftKey&&doc.activeElement===controls[0]){e.preventDefault();controls.at(-1).focus();}
      else if(!e.shiftKey&&doc.activeElement===controls.at(-1)){e.preventDefault();controls[0].focus();}
    });

    select(key);
  }
  root.BudgetFamilyNavigation={mount,select,openMenu:()=>drawer(true),
    changeScope:mode=>{if(labels[mode])host?.querySelector('[data-sp-mode="'+mode+'"]')?.click();},
    theme:currentTheme};
})(typeof window!=="undefined"?window:globalThis);


/* V74.0.0 · Monthly control cockpit. Read only.
   An approved Plan is the immutable benchmark. Actual and Forecast are live.
   Never convert historic Actual into a retroactive target. */
(function(root){
"use strict";
const num=x=>Number.isFinite(Number(x))?Number(x):0;
const round=x=>Math.round((num(x)+Number.EPSILON)*100)/100;
const money=x=>new Intl.NumberFormat("it-IT",{style:"currency",currency:"EUR",maximumFractionDigits:0,useGrouping:"always"}).format(num(x));
const esc=x=>String(x??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&quot;","'":"&#39;"}[c]));
function annualTotal(d){
 if(!d)return 0;
 const year=String(d.current_year_start||"").slice(0,4),current=String(d.current_month||"");
 const actual=(d.actual_monthly||[]).filter(m=>String(m.month||"").startsWith(year)&&String(m.month||"")<current);
 const forecast=(d.forecast_monthly||[]).filter(m=>String(m.month||"").startsWith(year)&&String(m.month||"")>=current);
 return round(actual.reduce((a,m)=>a+num(m.amount),0)+forecast.reduce((a,m)=>a+num(m.effective_amount),0));
}
function monthTotals(d,month){
 const items=(d?.forecast_monthly||[]).filter(m=>String(m.month||"")===month);
 return {forecast:round(items.reduce((a,m)=>a+num(m.effective_amount),0)),
  actual:round(items.reduce((a,m)=>a+num(m.actual_to_date),0))};
}
function categoryRows(approved,live,month,direction){
 const from=(d)=>new Map((d?.forecast_monthly||[]).filter(m=>String(m.month||"")===month).map(m=>[String(m.category_id),m]));
 const plan=from(approved),now=from(live);
 const labels=new Map([...((approved?.categories)||[]),...((live?.categories)||[])].map(c=>[String(c.category_id),String(c.l2_name||c.name||"Categoria")]));
 const ids=[...new Set([...plan.keys(),...now.keys()])];
 return ids.map(id=>{
  const a=plan.get(id),b=now.get(id),planned=num(a?.effective_amount),
   current=num(b?.effective_amount),actual=num(b?.actual_to_date),
   atApproval=num(a?.actual_to_date);
  return {id,direction,name:labels.get(id)||"Categoria",
   planned:round(planned),forecast:round(current),actual:round(actual),
   initialActual:round(atApproval),sinceApproval:round(Math.max(0,actual-atApproval)),
   remaining:round(planned-actual),delta:round(current-planned)};
 });
}
// Adapt immutable continuous monthly targets to the existing Plan-vs-Actual cockpit.
function fromContinuous(record,live){
 if(!record?.revision||!record.month_targets||!live?.expense||!live?.income)return null;
 const make=(direction)=>{
  const original=live[direction],approved=record[direction+"_at_approval"];
  const initial=new Map((approved?.forecast_monthly||[]).map(m=>[String(m.category_id)+":"+m.month,num(m.actual_to_date)]));
  const prefix=direction==="expense"?"EXPENSE:":"INCOME:";
  return {...original,forecast_monthly:(original.forecast_monthly||[]).map(m=>{
   const target=record.month_targets[prefix+String(m.category_id)]?.[m.month];
   const atApproval=initial.get(String(m.category_id)+":"+m.month)||0;
   return {...m,effective_amount:target===undefined?num(m.effective_amount):num(target),actual_to_date:atApproval};
  })};
 };
 return {revision:record.revision,approved_at:record.approved_at,
  snapshot_month:String(record.approved_at||"").slice(0,7)+"-01",
  expense:make("expense"),income:make("income")};
}
function compare(plan,live){
 if(!plan?.expense||!plan?.income||!live?.expense||!live?.income)return {error:"Piano o proiezione incompleti"};
 const year=String(live.expense.current_year_start||"").slice(0,4);
 const month=String(live.expense.current_month||"");
 const planYear=String(plan.expense.current_year_start||"").slice(0,4);
 if(year!==planYear)return {error:"Il Piano approvato riguarda un anno diverso dal controllo"};
 const totalPlan=round(annualTotal(plan.income)-annualTotal(plan.expense));
 const totalLive=round(annualTotal(live.income)-annualTotal(live.expense));
 const planExp=monthTotals(plan.expense,month),exp=monthTotals(live.expense,month);
 const planInc=monthTotals(plan.income,month),inc=monthTotals(live.income,month);
 const rows=categoryRows(plan.expense,live.expense,month,"EXPENSE")
  .concat(categoryRows(plan.income,live.income,month,"INCOME"));
 const worsening=rows.map(r=>({...r,effect:r.direction==="INCOME"?r.delta:-r.delta}))
  .filter(r=>Math.abs(r.effect)>=.5).sort((a,b)=>a.effect-b.effect);
 const begun=String(plan.snapshot_month||plan.expense.current_month||"")<=month;
 return {
  year,month,planRevision:plan.revision,
  approvedAt:plan.approved_at||"",snapshotMonth:plan.snapshot_month||"",
  annual:{plan:totalPlan,forecast:totalLive,delta:round(totalLive-totalPlan)},
  expenses:{plan:planExp.forecast,forecast:exp.forecast,actual:exp.actual,
   atApproval:planExp.actual,sinceApproval:round(Math.max(0,exp.actual-planExp.actual)),
   remaining:round(planExp.forecast-exp.actual),delta:round(exp.forecast-planExp.forecast)},
  incomes:{plan:planInc.forecast,forecast:inc.forecast,actual:inc.actual,delta:round(inc.forecast-planInc.forecast)},
  rows,worsening,trackingValid:begun
 };
}
function render(rootEl,model){
 if(!rootEl)return;
 if(model.error){rootEl.innerHTML='<p class="bf-control-notice">'+esc(model.error)+'</p>';return}
 const fmtDate=s=>{const d=new Date(s);return Number.isNaN(+d)?s:new Intl.DateTimeFormat("it-IT",{day:"2-digit",month:"2-digit",year:"numeric"}).format(d)};
 const label=new Intl.DateTimeFormat("it-IT",{month:"long",year:"numeric"}).format(new Date(model.month+"T12:00:00"));
 const status=model.annual.delta<-.005?
  "L'avanzo previsto è inferiore al Piano: verifica gli scostamenti prima di modificare i target.":
  model.annual.delta>.005?"L'avanzo previsto è superiore al Piano: non trasformare automaticamente tutto il margine in nuovi consumi.":
  "Il risultato di fine anno è in linea con il Piano approvato.";
 const focus=model.worsening.slice(0,6);
 const table=focus.length?
  '<div class="bf-control-overflow"><table class="bf-control-table"><thead><tr><th>Voce</th><th>Piano mese</th><th>Actual</th><th>Proiezione di chiusura</th><th>Impatto sull’avanzo</th></tr></thead><tbody>'+
  focus.map(r=>'<tr><td>'+esc(r.name)+(r.direction==="INCOME"?' <small>Entrata</small>':'')+'</td><td>'+money(r.planned)+'</td><td>'+money(r.actual)+'</td><td>'+money(r.forecast)+'</td><td class="'+(r.effect>=0?'bf-positive':'bf-negative')+'">'+(r.effect>0?'+':'')+money(r.effect)+'</td></tr>').join('')+
  '</tbody></table></div>':
  '<p class="bf-control-muted">Nessuna differenza significativa fra la previsione di chiusura mese e il Piano sulle singole categorie.</p>';
 rootEl.innerHTML='<div class="bf-control-header"><div><h2>Controllo · '+esc(label)+'</h2><p>Piano approvato V'+esc(model.planRevision)+
   ' · '+(model.approvedAt?'approvato il '+esc(fmtDate(model.approvedAt)):'riferimento annuale')+
   ' · confronto con consuntivi e proiezione tecnica</p></div><button type="button" class="btn compact ghost" data-bf-control-reload>↻ Aggiorna</button></div>'+
   '<p class="bf-control-notice"><strong>Da quando vale il confronto?</strong> Per il mese in corso, il Piano contiene anche gli importi già spesi quando è stato approvato. Li conserviamo come punto di partenza, non come spese evitabili: i movimenti successivi alimentano il controllo. I mesi precedenti sono storia, non obiettivi fissati retroattivamente.</p>'+
   '<div class="bf-control-kpis">'+
   '<div><small>Avanzo previsto fine '+esc(model.year)+'</small><strong>'+money(model.annual.forecast)+'</strong><span>Piano '+money(model.annual.plan)+'</span></div>'+
   '<div><small>Δ Avanzo vs Piano</small><strong class="'+(model.annual.delta>=0?'bf-positive':'bf-negative')+'">'+(model.annual.delta>0?'+':'')+money(model.annual.delta)+'</strong><span>Confronto dell’intero anno</span></div>'+
   '<div><small>Spese registrate '+esc(label)+'</small><strong>'+money(model.expenses.actual)+'</strong><span>Dopo approvazione '+money(model.expenses.sinceApproval)+'</span></div>'+
   '<div><small>Budget spese ancora disponibile</small><strong class="'+(model.expenses.remaining>=0?'':'bf-negative')+'">'+money(model.expenses.remaining)+'</strong><span>Piano del mese − Actual a oggi</span></div></div>'+
   '<div class="bf-control-monthly"><div><h3>Previsione chiusura mese</h3><p>Spese: '+money(model.expenses.forecast)+' vs Piano '+money(model.expenses.plan)+' (Δ '+money(model.expenses.delta)+')</p><p>Entrate: '+money(model.incomes.forecast)+' vs Piano '+money(model.incomes.plan)+' (Δ '+money(model.incomes.delta)+')</p></div>'+
   '<div><h3>Cosa significa</h3><p>'+esc(status)+'</p></div></div>'+
   '<h3>Le voci che spiegano il cambiamento del mese</h3>'+table+
   '<p class="bf-control-muted">L’Actual riflette soltanto i movimenti importati e classificati fino all’ultimo aggiornamento. Il residuo non è una disponibilità di liquidità bancaria. Gli investimenti seguono la semantica del Tabellone e non vanno confusi con il consumo. Non stimiamo ancora automaticamente il ritmo di spesa giornaliero né suggeriamo tagli sulla base del solo calendario.</p>';
}

// V74.2 — one approved monthly ledger; never convert missing targets to Plan values.
const addMonth=(iso,offset)=>{
 const y=Number(String(iso).slice(0,4)),m=Number(String(iso).slice(5,7));
 const d=new Date(Date.UTC(y,m-1+offset,1));
 return d.toISOString().slice(0,10);
};
const displayMonth=m=>new Intl.DateTimeFormat("it-IT",{month:"short",year:"2-digit",timeZone:"UTC"}).format(new Date(m+"T12:00:00Z"));
const has=(o,k)=>Object.prototype.hasOwnProperty.call(o||{},k);
const eur=n=>n===null||n===undefined?"—":money(n);
function buildControl(approved,live,meta={},horizon="PLAN"){
 const exp=live?.expense,inc=live?.income;
 if(!exp||!inc||!approved?.month_targets)return {error:"Piano o proiezione mancanti"};
 const current=String(exp.current_month||"");
 if(!/^\d{4}-\d\d-01$/.test(current))return {error:"Mese di proiezione non valido"};
 const approvedMonths=Object.values(approved.month_targets).flatMap(r=>Object.keys(r||{}))
  .filter(m=>/^\d{4}-\d\d-01$/.test(m)).sort();
 if(!approvedMonths.length)return {error:"Il Piano approvato non contiene mesi: verifica il Piano salvato."};
 const approvedStart=approvedMonths[0],approvedEnd=approvedMonths[approvedMonths.length-1];
 const approvedDate=Number.isFinite(Date.parse(approved.approved_at))?
  new Intl.DateTimeFormat("sv-SE",{timeZone:"Europe/Rome",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date(approved.approved_at)):"";
 const start=horizon==="CALENDAR"?current.slice(0,4)+"-01-01":horizon==="ROLLING_12"?current:approvedStart;
 const end=horizon==="CALENDAR"||horizon==="ROLLING_12"?addMonth(start,11):approvedEnd;
 const months=[];for(let m=start;m<=end&&months.length<120;m=addMonth(m,1))months.push(m);
 const metaMap=new Map((meta?.rows||[]).map(r=>[String(r.category_id),r]));
 const reliabilityMap=meta?.reliability&&typeof meta.reliability==="object"?meta.reliability:null;
 const rows=[];
 for(const [direction,data] of [["EXPENSE",exp],["INCOME",inc]]){
  const forecast=new Map((data.forecast_monthly||[]).map(m=>[String(m.category_id)+"|"+String(m.month),m]));
  const forecastMonths=new Set((data.forecast_monthly||[]).map(m=>String(m.month)));
  const historic=new Map((data.actual_monthly||[]).map(m=>[String(m.category_id)+"|"+String(m.month),m]));
  const snapshot=approved?.[direction.toLowerCase()+"_at_approval"];
  const atApprovalMap=new Map((snapshot?.forecast_monthly||[]).map(m=>[String(m.category_id)+"|"+String(m.month),m]));
  const categories=[...(data.categories||[])];
  const categoryIds=new Set(categories.map(c=>String(c.category_id)));
  for(const compound of Object.keys(approved.month_targets)){
   if(!compound.startsWith(direction+":"))continue;
   const id=compound.slice(direction.length+1);
   // Historic/archived categories may still be present in approved revisions.
  // Retain the saved target but do not silently invent forecast for them.
  if(!categoryIds.has(id))categories.push({category_id:id,l2_name:"Categoria archiviata",l1_name:"Da verificare",_archived:true});
  }
  for(const cat of categories){
   const id=String(cat.category_id),entry=approved.month_targets[direction+":"+id]||{};
   const natureMeta=metaMap.get(id)||{};
   const actualHistory=(data.actual_monthly||[]).filter(a=>String(a.category_id)===id&&String(a.month)<current).map(a=>({month:String(a.month),amount:num(a.amount)}));
   const actualByMonth=Object.fromEntries(actualHistory.map(a=>[a.month,a.amount]));
   const reliabilityValue=reliabilityMap?Number(reliabilityMap[id]):NaN;
   const rec={id:direction+":"+id,direction,categoryId:id,
    name:String(cat.l2_name||cat.name||"Categoria"),
    l1Id:String(cat.l1_id||cat.l1_name||"Senza L1"),
    l1Name:String(cat.l1_name||"Senza L1"),
    nature:String(direction==="EXPENSE"?(natureMeta.expense_nature||cat.expense_nature||""):(natureMeta.income_nature||cat.income_nature||"")),
    temporality:String(natureMeta.temporality||""),
    method:String(natureMeta.forecast_method||""),
    scope:String(natureMeta.forecast_scope||"CATEGORY"),
    counterpartyMethods:String(natureMeta.counterparty_methods||""),
    reliability:reliabilityMap?(Number.isInteger(reliabilityValue)&&reliabilityValue>=1&&reliabilityValue<=5?reliabilityValue:0):null,
    history:actualHistory,actualByMonth,approvedTargets:entry,
    months:{}};
   for(const month of months){
    const old=month<current;
    const f=forecast.get(id+"|"+month),a=historic.get(id+"|"+month);
    const atApproval=atApprovalMap.get(id+"|"+month);
    const approvalEstimate=!old&&atApproval&&Number.isFinite(Number(atApproval.effective_amount))?num(atApproval.effective_amount):null;
    const actual=old?(a?num(a.amount):0):(month===current?num(f?.actual_to_date):0);
    const predicted=old?actual:(f?num(f.effective_amount):(cat._archived?null:0));
    const rawTarget=entry[month],planned=has(entry,month)&&rawTarget!==null&&rawTarget!==""&&Number.isFinite(Number(rawTarget))?num(rawTarget):null;
     const rawApproval=atApproval?.effective_amount;
     const approvalForecast=approvedDate&&rawApproval!==null&&rawApproval!==undefined&&rawApproval!==""&&Number.isFinite(Number(rawApproval))?Number(rawApproval):null;
     const savedForecast=approvedDate&&approvedDate<month?approvalForecast:null;
     const rawForecast=f?.effective_amount;
     const forecastKnown=old||(!f&&!cat._archived&&forecastMonths.has(month))||(rawForecast!==null&&rawForecast!==undefined&&rawForecast!==""&&Number.isFinite(Number(rawForecast)));
    const status=old?"CLOSED":planned!==null?"APPROVED":"PROVISIONAL";
    const delta=(!old&&planned!==null&&predicted!==null)?
       round(direction==="EXPENSE"?planned-predicted:predicted-planned):null;
    rec.months[month]={month,actual,forecast:predicted,forecastKnown,approvalForecast,savedForecast,atApproval:approvalEstimate,plan:planned,status,delta};
   }
   rows.push(rec);
  }
 }
 const series=months.map(month=>{
  const active=month>=current,records=rows.map(r=>({...r.months[month],direction:r.direction}));
  const incRows=records.filter(x=>x.direction==="INCOME"),expRows=records.filter(x=>x.direction==="EXPENSE");
  const total=(a,k)=>a.reduce((n,x)=>n+num(x[k]),0);
  const completeForecast=records.every(r=>r.forecast!==null);
  const missing=active?records.filter(x=>x.plan===null).length:0;
  const comparable=active?records.filter(x=>x.plan!==null&&x.forecast!==null):[];
  const incForecast=completeForecast?round(total(incRows,"forecast")):null;
  const expForecast=completeForecast?round(total(expRows,"forecast")):null;
  const forecastNet=completeForecast?round(incForecast-expForecast):null;
  const planIncome=round(total(incRows.filter(x=>x.plan!==null),"plan"));
  const planExpense=round(total(expRows.filter(x=>x.plan!==null),"plan"));
  const planNet=records.every(x=>x.plan!==null)?round(planIncome-planExpense):null;
  const deltaComparable=active?round(comparable.reduce((n,x)=>n+num(x.delta),0)):null;
  return {month,active,income:incForecast,expense:expForecast,net:forecastNet,
   planIncome,planExpense,planNet,actualIncome:round(total(incRows,"actual")),
   actualExpense:round(total(expRows,"actual")),
   missing,totalCategories:records.length,compared:comparable.length,deltaComparable,
   completeForecast};
 });
 let cumulative=0,cumulativeKnown=true;
 for(const m of series){
  if(m.net===null)cumulativeKnown=false;
  if(cumulativeKnown)cumulative=round(cumulative+m.net);
  m.cumulative=cumulativeKnown?cumulative:null;
 }
 const activeRows=series.filter(m=>m.active);
 const complete=activeRows.length>0&&activeRows.every(m=>m.missing===0&&m.completeForecast);
 const totalForecast=series.every(m=>m.net!==null)?round(series.reduce((n,m)=>n+m.net,0)):null;
 const futureForecast=activeRows.every(m=>m.net!==null)?round(activeRows.reduce((n,m)=>n+m.net,0)):null;
 const plannedCells=rows.flatMap(r=>months.map(m=>r.months[m].plan));
 const planTotal=plannedCells.every(x=>x!==null)?round(rows.reduce((n,r)=>n+months.reduce((v,m)=>v+(r.direction==="INCOME"?1:-1)*num(r.months[m].plan),0),0)):null;
 const remainingPlan=activeRows.length&&activeRows.every(m=>m.planNet!==null)?round(activeRows.reduce((n,m)=>n+m.planNet,0)):null;
 // Distinguish an inherited technical gap at approval from later recomputations.
 // If the stored approval snapshot is missing, the split is explicitly unavailable.
 const approvalCells=rows.flatMap(r=>months.filter(m=>m>=current).map(m=>({direction:r.direction,...r.months[m]})));
 const hasApprovalSnapshot=complete&&approvalCells.length>0&&approvalCells.every(x=>x.plan!==null&&x.forecast!==null&&x.atApproval!==null);
 const initialGap=hasApprovalSnapshot?round(approvalCells.reduce((n,x)=>n+(x.direction==="INCOME"?x.atApproval-x.plan:x.plan-x.atApproval),0)):null;
 const afterApprovalGap=hasApprovalSnapshot?round(approvalCells.reduce((n,x)=>n+(x.direction==="INCOME"?x.forecast-x.atApproval:x.atApproval-x.forecast),0)):null;
 const coverage={approved:activeRows.reduce((n,m)=>n+(m.totalCategories-m.missing),0),
   expected:activeRows.reduce((n,m)=>n+m.totalCategories,0),
   missing:activeRows.reduce((n,m)=>n+m.missing,0)};
 const selectedRisks=(month)=>rows
   .filter(r=>r.direction==="EXPENSE"&&r.months[month]?.delta!==null&&r.months[month].delta<-.005)
   .map(r=>({...r,metric:r.months[month]}))
   .sort((a,b)=>a.metric.delta-b.metric.delta);
 const worst=activeRows.filter(r=>r.net!==null).sort((a,b)=>a.net-b.net)[0]||null;
 return {kind:"extended",revision:approved.revision,approvedAt:approved.approved_at||"",
  current,horizon,months,series,rows,complete,coverage,approvedStart,approvedEnd,
  totalForecast,futureForecast,planTotal,remainingPlan,initialGap,afterApprovalGap,freshness:meta?.freshness||null,
  delta:futureForecast!==null&&remainingPlan!==null?round(futureForecast-remainingPlan):null,
  worst:worst?{month:worst.month,net:worst.net}:null,
  risksForMonth:selectedRisks,notes:"Il saldo cumulato è economico, non liquidità bancaria"};
}

// Self-contained, actionable help for every key metric and section. No external service.
const controlHelp={
 incomeprogress:["Entrate effettive vs Piano","Quanto è stato incassato rispetto alle entrate pianificate nel mese selezionato.","Percentuale = Consuntivo entrate diviso Piano entrate.","Un accredito può arrivare negli ultimi giorni: nessun allarme automatico dal ritmo."],
 expenseprogress:["Uscite effettive vs Piano","Budget spese e movimenti registrati separati dal Piano.","Percentuale = Consuntivo uscite diviso Piano uscite.","Un mese parziale non dimostra risparmio strutturale."],
 freshness:["Ultima data movimento e import","Data dell'ultimo movimento registrato e dell'ultima importazione per ING e Trade Republic.","La data del file può essere successiva all'ultimo movimento contenuto.","Le date indicano aggiornamento, non certificano completezza bancaria."],
 natureprogress:["Avanzamento per natura","Le barre aggregano O, N, D, NC e l'eventuale risparmio/investimenti dalla tassonomia di pianificazione.","Mese e Cumulato sono selezionabili; le due percentuali sono sempre visibili e non vengono inventate se il Piano è zero.","Cumulato dai mesi approvati, non da gennaio. Nel mese aperto il budget residuo non è risparmio consolidato."],
 controlboard:["Tabellone L1/L2","Due viste: L1 aggregate oppure L2 in elenco unico con etichetta L1. Ordinamenti L1 e L2 indipendenti, su tutte le colonne.","Mese/Cumulato per gli importi, entrambe le percentuali visibili. Δ = Consuntivo − Piano; con Piano zero Δ% e avanzamento non sono calcolabili. Il riepilogo conta le L2 sopra/sotto Piano e il saldo netto (anche nella vista L1); nel mese aperto sotto Piano è provvisorio. Le righe con Piano e Consuntivo entrambi zero sono nascoste.","Cumulato da inizio Piano. Le icone di affidabilità sono le stesse cinque barre della Baseline/Piano; il livello L1 è quello meno affidabile oppure non disponibile."],
 modes:["Quattro lenti di controllo","Tre modalità principali sono assegnate a ciascuna L2 usando natura, temporalità e metodo Baseline. La quarta segnala le voci da rivedere.","Programmate = metodo fisso e ricorrenza nota; Da storico = metodo storico; Discrezionali = natura D. Da rivedere incrocia bassa affidabilità, assenza di valutazione ed evidenze reali.","L’affidabilità è trasversale: gli importi della quarta lente non devono essere sommati ai primi tre. Il mese corrente ha consuntivi parziali; il metodo Baseline mostrato è quello attuale, mentre il Piano è quello approvato."],
 outcome:["Piano approvato","Risultato economico programmato nei mesi del periodo selezionato.","Somma dei target mensili approvati di entrata meno i target di uscita.","È il riferimento principale: non cambia quando si aggiornano i movimenti. Non è il saldo del conto."],
 deviation:["Confronto tecnico non validato","Accosta la stima live al Piano approvato, senza presentarla come un Forecast deliberato.","Differenza = saldo economico della stima tecnica meno saldo economico del Piano, per gli stessi mesi. Dove disponibile si distingue la differenza iniziale da quella sorta nei ricalcoli successivi.","Una differenza negativa non prova nuove spese o un peggioramento dopo l’approvazione. Controlla le categorie, il consuntivo e l’origine del divario."],
 remaining:["Budget residuo del mese","Quanto rimane del budget di uscita del mese approvato dopo i movimenti registrati.","Budget mensile di spesa del Piano − uscite registrate nel mese.","Non è disponibilità bancaria; il mese può ancora avere altre spese, e non è una proiezione di chiusura."],
 overspend:["Categorie oltre budget effettivo","Numero di categorie con uscite effettive già superiori al target mensile.","Per ciascuna L2 di uscita: consuntivo registrato > budget mensile approvato.","Sono sforamenti già registrati, da verificare per possibili errori di classificazione o importazione."],
 sensitivity:["Sensibilità degli avvisi","Stabilisce quando un peggioramento viene evidenziato in rosso o genera un messaggio.","Sono richieste entrambe le condizioni: scostamento di almeno 15€/30€/75€ e di almeno 5%/10%/20% del valore Piano, secondo il livello scelto.","Alta individua scostamenti più piccoli; Bassa lascia emergere solo quelli maggiori. I calcoli economici non cambiano."],
 coverage:["Copertura degli obiettivi","Percentuale delle coppie categoria–mese del periodo futuro con target esplicitamente approvato.","100 × obiettivi categoria–mese approvati / totale categoria–mese attesi nel periodo.","100% è una condizione di qualità della pianificazione, non un risultato economico. Se è inferiore, alcuni confronti non sono attendibili."],
 worst:["Saldo mese stimato più basso","Identifica il mese con entrate meno uscite più basse nella stima tecnica.","Minimo del saldo economico mensile stimato tra i mesi ancora aperti.","Non è il saldo del conto. Può essere previsto dal Piano, ad esempio per vacanze o acquisti programmati."],
 months:["Piano e Consuntivo mese per mese","Ogni scheda presenta saldi Piano e Consuntivo, importi sopra/sotto target delle uscite e cumulati.","Saldo mensile = entrate meno uscite; scostamenti = differenze delle L2 di spesa confrontabili; cumulato dal primo mese di Piano.","Il mese aperto è parziale, nei futuri il Consuntivo non è disponibile; il sotto Piano corrente non rappresenta risparmio definitivo."],
 expenseTrend:["Uscite: Piano e Consuntivo","Confronta le uscite economiche pianificate con quelle registrate, mese per mese e cumulate.","Le curve cumulate partono dal primo mese del Piano approvato. Margine cumulato = uscite Piano − uscite Consuntivo: positivo se sotto Piano, negativo se oltre.","Sono inclusi risparmio e investimenti presenti nel Piano. Il mese corrente è parziale; i mesi futuri non hanno Consuntivo. Lo scostamento non è liquidità né una previsione."],
 trend:["Saldi mensili e cumulati","Confronta il saldo economico Piano con quello effettivamente registrato.","Mensile: barre Piano e punti Consuntivo, verdi se positivi e rossi se negativi; le linee mostrano i cumulati dal primo mese approvato. Cumulato: solo linee.","Non sono saldi bancari né previsioni future. Il Consuntivo corrente è parziale."],
 actions:["Scostamenti cumulati da verificare","Dopo almeno tre mesi chiusi, segnala categorie con spesa cumulata significativamente sopra il Piano.","Confronta, su ciascuna L2, Consuntivo e target dal primo mese del Piano all’ultimo mese chiuso usando una soglia materiale.","Verificare anticipi e concentrazioni delle spese e aggiornamento degli import prima di intervenire."],
 monthbalance:["Obiettivi e consuntivo del mese","Riepiloga entrate, uscite e saldo del Piano e i movimenti effettivamente registrati.","Entrate e uscite Piano provengono dai target approvati; i consuntivi sono la somma dei movimenti importati e classificati.","Il consuntivo è parziale fino alla chiusura del mese e non è automaticamente confrontabile con un budget per il mese completo."],
 periodimpact:["Differenze tecniche per categoria","Mostra quale categoria contribuisce maggiormente alla differenza fra Piano approvato e stima tecnica nei mesi confrontabili.","Uscite: Piano − stima tecnica; entrate: stima tecnica − Piano. La somma degli impatti ricompone il delta complessivo.","Clicca la categoria per confrontare i mesi, distinguere l’eventuale gap iniziale e verificare il reale andamento prima di intervenire."],
 categories:["Tracking delle categorie L1/L2","Mostra per ciascuna categoria il budget approvato, il consuntivo e il residuo.","Residuo budget = target mensile − movimenti effettivi registrati.","Le categorie con spese già oltre budget possono essere filtrate. Non compare la stima tecnica in questa vista ordinaria."],
 categorytrend:["Dettaglio categoria","Mostra gli obiettivi della categoria mese per mese con il consuntivo corrente disponibile.","Il grafico mostra budget mensile e consuntivo parziale del mese corrente.","Non interpreta la mancata spesa nei mesi futuri come risparmio reale."],
 flows:["Flussi economici del Piano","Mostra entrate, uscite, saldi e cumulati derivati dal Piano approvato.","Saldo Piano = entrate target − uscite target; cumulato = somma progressiva dei saldi del Piano da zero.","Non è il saldo previsto dei conti: non include liquidità iniziale, giroconti e timing effettivo dei pagamenti."],
 chartflows:["Grafico dei flussi del Piano","Visualizza i saldi economici mensili dell'intervallo.","Barre = saldo mensile del Piano; punto = consuntivo parziale del mese corrente.","Non include proiezioni automatiche non validate né saldi bancari."],
 breakdown:["Categorie oltre budget","Conta le uscite già registrate sopra i rispettivi target mensili.","Per ogni uscita, se consuntivo > Piano, la differenza è il superamento effettivo del budget.","Verifica prima la qualità dei movimenti e la categoria. Non confonderlo con le differenze tecniche fra due previsioni."],
};
function infoButton(id){
 const h=controlHelp[id];if(!h)return "";
 const opened=controlUi.openHelp===id;
 return '<span class="bf-info-wrap"><button type="button" class="bf-info-trigger" data-bf-control-help="'+esc(id)+'" aria-label="Informazioni: '+esc(h[0])+'" aria-expanded="'+opened+'" title="Spiegazione di '+esc(h[0])+'">i</button>'+
 (opened?'<span class="bf-help-card" role="note"><strong>'+esc(h[0])+'</strong>'+
 '<span><b>Cos’è e a cosa serve</b>'+esc(h[1])+'</span>'+
 '<span><b>Come si calcola</b>'+esc(h[2])+'</span>'+
 '<span><b>Come leggerlo</b>'+esc(h[3])+'</span>'+
 '<button type="button" data-bf-control-help-close aria-label="Chiudi spiegazione">Chiudi ×</button></span>':'')+'</span>';
}
function sectionHeading(title,id){
 return '<div class="bf-section-heading"><h3>'+esc(title)+'</h3>'+infoButton(id)+'</div>';
}
function kpi(title,id,amount,detail,tone=""){
 return '<div class="bf-kpi-card '+(tone?'bf-kpi-'+tone:'')+'"><div class="bf-kpi-caption">'+
 '<span>'+esc(title)+'</span>'+infoButton(id)+'</div><strong>'+amount+'</strong><span>'+detail+'</span></div>';
}
function monthTone(m,model){
 if(!m.active||m.missing||m.planNet===null||m.net===null)return "neutral";
 // Unvalidated technical differences are signals to inspect, not verified overspends.
 // Reserve red for actual spending that already exceeded a monthly approved target.
 const verifiedExpenseBreach=m.month===model.current&&model.rows.some(r=>{
  if(r.direction!=="EXPENSE")return false;
  const x=r.months[m.month];
  return x?.plan!==null&&x?.plan!==undefined&&x?.actual>x.plan+.005&&materialDelta(x.actual-x.plan,x.plan);
 });
 if(verifiedExpenseBreach)return "danger";
 const diff=round(m.net-m.planNet);
 if(materialDelta(diff,m.planNet))return "caution";
 if(model?.risksForMonth(m.month).some(r=>materialDelta(r.metric.delta,r.metric.plan)))return "caution";
 return "neutral";
}

const controlUi={period:"PLAN",tab:"SUMMARY",month:null,direction:"EXPENSE",onlyRisks:false,expanded:{},sort:"IMPACT",selectedCategory:null,openHelp:null,sensitivity:"STANDARD",mode:"ALL",modeShowAll:false,boardExpanded:{},boardSort:"NAME",boardSortAscending:true,boardDirection:"EXPENSE",boardNature:"ALL",boardScope:"MONTH",boardView:"L1",boardL1Sort:"NAME",boardL1SortAscending:true,boardL2Sort:"NAME",boardL2SortAscending:true,boardFocusL1:null,chartScope:"MONTH",categoryGraphL1:"",categoryGraphL2:""};
try{const saved=root.localStorage?.getItem("bf-control-sensitivity");if(["HIGH","STANDARD","LOW"].includes(saved))controlUi.sensitivity=saved}catch(e){}
const sensitivityLimits={HIGH:{eur:15,pct:.05},STANDARD:{eur:30,pct:.10},LOW:{eur:75,pct:.20}};
function materialDelta(delta,plan){
 if(delta===null||delta===undefined)return false;
 const config=sensitivityLimits[controlUi.sensitivity]||sensitivityLimits.STANDARD;
 return Math.abs(delta)>=config.eur&&Math.abs(delta)>=Math.abs(num(plan))*config.pct;
}

let currentControlRecord=null,currentControlLive=null,currentControlMeta=null,currentControlHost=null,currentControlModel=null;
function safeClass(n){return n===null?"":n<-.005?"bf-negative":n>.005?"bf-positive":""}
function humanDelta(n){return n===null?"—":(n>0?"+":"")+money(n)}
function statusText(s){return s==="APPROVED"?"Target approvato":s==="CLOSED"?"Consuntivo":"Target provvisorio"}
function showMonth(model,month){
 const m=model.series.find(x=>x.month===month);return m||model.series.find(x=>x.month===model.current)||(model.current>model.approvedEnd?model.series[model.series.length-1]:model.series[0]);
}
function monthCategory(model,month){
 return model.rows.map(r=>({...r,metric:r.months[month]}))
  .filter(r=>r.direction===controlUi.direction);
}
function alerts(model,month){
 const items=[];
 if(model.series.some(m=>m.active&&!m.completeForecast))items.push({type:"quality",title:"Previsioni incomplete",
  text:"Almeno una categoria non ha una previsione mensile disponibile. I totali dipendenti da questi dati non vengono calcolati.",
  action:"Verifica la configurazione della Baseline e aggiorna i dati prima di trarre conclusioni."});
 if(model.coverage.missing>0)items.push({type:"quality",title:"Copertura del Piano incompleta",
  text:model.coverage.missing+" obiettivi mensili non approvati nel periodo. Le proiezioni di questi mesi non vengono conteggiati come Piano.",
  action:"Rivedi la copertura e approva i nuovi mesi quando sono stati decisi."});
 const risks=model.risksForMonth(month).filter(r=>materialDelta(r.metric.delta,r.metric.plan)).slice(0,3);
 for(const r of risks){
  const amount=round(-r.metric.delta);
  items.push({type:"quality",title:r.name+" · differenza tecnica da verificare",
   text:"Stima live "+money(r.metric.forecast)+" contro Piano "+money(r.metric.plan)+" ("+money(amount)+" in più nella stima).",
   action:"Non è uno sforamento accertato: verifica i movimenti e le ipotesi di previsione prima di modificare il Piano."});
 }
 if(model.totalForecast!==null&&model.totalForecast<0)
  items.push({type:"quality",title:"La stima tecnica del periodo è negativa",
   text:"Il saldo ricalcolato è "+money(model.totalForecast)+", ma non è una previsione revisionata o approvata; non equivale al saldo bancario.",
   action:"Confronta prima le differenze già presenti all’approvazione e quelle emerse dopo."});
 if(!items.length)items.push({type:"ok",title:"Nessun rischio significativo rilevato",
   text:"Nelle categorie con Piano approvato non emergono differenze tecniche negative significative per "+displayMonth(month)+".",
   action:"Continua ad aggiornare e classificare i movimenti."});
 return items;
}
function tableMonth(model,month){
 const rows=monthCategory(model,month);
 const groups=new Map();
 for(const r of rows){
  const id=r.l1Id+"|"+r.l1Name;
  if(!groups.has(id))groups.set(id,{id,name:r.l1Name,items:[]});
  groups.get(id).items.push(r);
 }
 const isCurrent=month===model.current;
 const exceeded=r=>isCurrent&&r.metric.plan!==null&&r.metric.actual>r.metric.plan+.005;
 let ordered=[...groups.values()].sort((x,y)=>controlUi.sort==="NAME"
   ?x.name.localeCompare(y.name,"it")
   :y.items.reduce((n,r)=>n+Math.max(0,r.metric.actual-num(r.metric.plan)),0)-
    x.items.reduce((n,r)=>n+Math.max(0,r.metric.actual-num(r.metric.plan)),0));
 let result="";
 function makeRow(label,metric,cls,partial,status){
  const plan=partial?null:metric.plan;
  const actual=month>model.current?null:metric.actual;
  const remaining=plan===null||month<model.current?null:round(plan-num(actual));
  return '<tr class="'+cls+'"><td>'+label+'</td>'+
    '<td>'+eur(plan)+'</td><td>'+eur(actual)+'</td>'+
    '<td class="'+safeClass(remaining)+'">'+eur(remaining)+'</td>'+
    '<td><span class="bf-status bf-status-'+esc(status.toLowerCase())+'">'+esc(statusText(status))+'</span></td></tr>';
 }
 for(const group of ordered){
  const visible=controlUi.onlyRisks?group.items.filter(exceeded):group.items;
  if(!visible.length)continue;
  const full=group.items;
  const partial=full.some(r=>r.metric.plan===null);
  const aggregate={plan:partial?null:round(full.reduce((n,r)=>n+num(r.metric.plan),0)),
    actual:round(full.reduce((n,r)=>n+num(r.metric.actual),0))};
  const expanded=!!controlUi.expanded[group.id],code=encodeURIComponent(group.id);
  result+=makeRow('<button class="bf-tree-toggle" type="button" data-bf-control-expand="'+esc(code)+'" aria-expanded="'+expanded+'">'+(expanded?"▾":"▸")+' '+esc(group.name)+' <small>('+full.length+')</small></button>',
    aggregate,"bf-control-group",partial,partial?"PROVISIONAL":month<model.current?"CLOSED":"APPROVED");
  if(expanded){
   const sorted=visible.slice().sort((x,y)=>controlUi.sort==="NAME"
    ?x.name.localeCompare(y.name,"it")
    :(y.metric.actual-num(y.metric.plan))-(x.metric.actual-num(x.metric.plan)));
   for(const r of sorted)
    result+=makeRow('<button type="button" class="bf-tree-toggle bf-control-indent" data-bf-control-category="'+esc(r.id)+'">'+esc(r.name)+'</button>',
     r.metric,"bf-control-child",r.metric.plan===null,r.metric.status);
  }
 }
 return result||'<tr><td colspan="5">'+(controlUi.onlyRisks?"Nessuna categoria ha già superato il target nel mese selezionato.":"Nessuna categoria disponibile.")+'</td></tr>';
}
function categoryTimeline(model){
 const selected=model.rows.find(r=>r.id===controlUi.selectedCategory&&r.direction===controlUi.direction);
 if(!selected)return "";
 const currentData=selected.months[model.current];
 return '<section class="bf-panel bf-control-category-timeline"><div class="bf-control-section-head">'+
  sectionHeading(selected.l1Name+" / "+selected.name+" · dettaglio del Piano","categorytrend")+
  '<button type="button" data-bf-control-category="CLOSE" class="btn compact ghost">✕ Chiudi dettaglio</button></div>'+
  '<p class="bf-control-muted">Lungo i 12 mesi sono mostrati gli obiettivi approvati. Per il mese corrente è disponibile il consuntivo parziale, non una previsione di chiusura.</p>'+
  '<div class="bf-category-compare"><div><small>Budget mese corrente</small><strong>'+eur(currentData?.plan)+'</strong></div>'+
  '<div><small>Già registrato</small><strong>'+money(currentData?.actual)+'</strong></div>'+
  '<div><small>Budget residuo</small><strong>'+eur(currentData?.plan===null?null:round(currentData.plan-currentData.actual))+'</strong></div></div>'+
  '<div class="bf-control-visual bf-control-category-visual"><canvas data-bf-control-category-chart role="img" aria-label="Target mensili approvati e consuntivo parziale per '+esc(selected.name)+'"></canvas></div>'+
  '<div class="bf-control-overflow"><table class="bf-control-table"><thead><tr><th>Mese</th><th>Budget approvato</th><th>Consuntivo</th><th>Residuo budget</th><th>Stato target</th></tr></thead><tbody>'+
  model.months.map(m=>{
   const x=selected.months[m],seen=m<=model.current?x.actual:null;
   const remaining=x.plan===null||m<model.current?null:round(x.plan-num(seen));
   return '<tr><td>'+esc(displayMonth(m))+'</td><td>'+eur(x.plan)+'</td><td>'+eur(seen)+'</td>'+
    '<td class="'+safeClass(remaining)+'">'+eur(remaining)+'</td>'+
    '<td><span class="bf-status bf-status-'+esc(x.status.toLowerCase())+'">'+esc(statusText(x.status))+'</span></td></tr>';
  }).join('')+'</tbody></table></div></section>';
}

function periodEffects(model){
 return model.rows.map(r=>{
  const comparable=model.months.filter(m=>m>=model.current).map(m=>r.months[m])
    .filter(x=>x.plan!==null&&x.forecast!==null&&x.delta!==null);
  return {id:r.id,direction:r.direction,name:r.name,l1Name:r.l1Name,
    effect:round(comparable.reduce((total,x)=>total+x.delta,0)),count:comparable.length};
 }).filter(x=>x.count>0&&Math.abs(x.effect)>.005)
  .sort((a,b)=>a.effect-b.effect);
}
function impactBars(model){
 const rows=periodEffects(model),neg=rows.filter(r=>r.effect<0).slice(0,5),
  pos=rows.filter(r=>r.effect>0).reverse().slice(0,5);
 const max=Math.max(1,...neg.map(r=>-r.effect),...pos.map(r=>r.effect));
 const render=(arr,type)=>arr.length?arr.map(r=>{
  const w=Math.max(3,Math.round(100*Math.abs(r.effect)/max));
  return '<button type="button" class="bf-impact-row bf-impact-action" data-bf-control-open-risk="'+encodeURIComponent(r.id)+'" title="Apri confronto mensile di '+esc(r.name)+'"><div class="bf-impact-head"><span>'+esc(r.l1Name)+' / <b>'+esc(r.name)+'</b></span>'+
   '<strong class="'+(type==="negative"?'bf-negative':'bf-positive')+'">'+humanDelta(r.effect)+'</strong></div>'+
   '<div class="bf-impact-track"><div class="bf-impact-fill bf-impact-'+type+'" style="width:'+w+'%"></div></div></button>';
 }).join(''):'<p class="bf-control-muted">Nessun contributo significativo nei mesi confrontabili.</p>';
 const worst=neg[0]||null;
 const offset=model.delta!==null&&worst?round(model.delta-worst.effect):null;
 return '<div class="bf-impact-grid"><div><h4>Penalizzazioni</h4>'+render(neg,"negative")+'</div>'+
 '<div><h4>Compensazioni</h4>'+render(pos,"positive")+'</div></div>'+
 (offset!==null?'<p class="bf-impact-insight">La voce peggiore pesa '+money(Math.abs(worst.effect))+
 ' sul risultato; il contributo netto delle altre categorie è <strong>'+humanDelta(offset)+
 '</strong>. Questi valori sono differenze tecniche fra Piano e stima live, non pagamenti già avvenuti.</p>':'');
}
let visualControlChart=null;
let visualCategoryChart=null;
function drawControlChart(host,model){
 if(visualControlChart){visualControlChart.destroy();visualControlChart=null}
 const canvas=host?.querySelector?.("[data-bf-control-chart]");
 const ChartCtor=root.Chart;
 if(!canvas||!ChartCtor||!canvas.getContext)return;
 const ctx=canvas.getContext("2d");
 if(!ctx)return;
 const shown=model.series,ledger=shown.map(m=>controlTimelineMetric(model,m.month));
 const cumulative=controlUi.chartScope==="CUMULATIVE";
 const overview=canvas.getAttribute("data-bf-control-chart")==="overview";
 const plan=ledger.map(x=>x.planMonthNet),actual=ledger.map(x=>x.actualMonthNet);
 const planCumulative=ledger.map(x=>x.planCumulativeNet),actualCumulative=ledger.map(x=>x.actualCumulativeNet);
 const signColor=v=>v===null||v===undefined?"transparent":num(v)>0?"#14815d":num(v)<0?"#d84e5b":"#718096";
 const cumulativeDatasets=[
  {type:"line",label:"Saldo cumulato Piano",data:planCumulative,borderColor:"#315bbc",backgroundColor:"#315bbc",
   spanGaps:false,tension:0,pointRadius:3,pointHoverRadius:6,borderWidth:2.5,order:1},
  {type:"line",label:"Saldo cumulato Consuntivo",data:actualCumulative,borderColor:"#8353a3",backgroundColor:"#8353a3",
   borderDash:[6,4],pointBackgroundColor:actualCumulative.map(signColor),pointBorderColor:"#ffffff",pointBorderWidth:1.5,spanGaps:false,tension:0,pointRadius:4,pointHoverRadius:6,borderWidth:2.5,order:0}
 ];
 const datasets=cumulative?cumulativeDatasets:[
  {type:"bar",label:"Saldo mensile Piano (+ verde / − rosso)",data:plan,backgroundColor:plan.map(signColor),borderRadius:4,maxBarThickness:36,order:3},
  {type:"line",label:"Saldo mensile Consuntivo (+ verde / − rosso)",data:actual,backgroundColor:actual.map(signColor),
   pointBackgroundColor:actual.map(signColor),pointBorderColor:"#ffffff",pointBorderWidth:1.5,
   pointRadius:5,pointHoverRadius:8,showLine:false,borderWidth:0,spanGaps:false,order:0},
  ...(overview?cumulativeDatasets:[])
 ];
 visualControlChart=new ChartCtor(ctx,{
  type:cumulative?"line":"bar",
  data:{labels:shown.map(m=>displayMonth(m.month)),datasets},
  options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},
   onClick(_event,elements){if(elements.length){
    controlUi.month=shown[elements[0].index].month;
    renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);
   }},
   plugins:{legend:{position:"bottom",labels:{usePointStyle:true,boxWidth:10,font:{size:11}}},
    tooltip:{callbacks:{label(context){const partial=context.dataset.label.includes("Consuntivo")&&shown[context.dataIndex]?.month===model.current?" (mese in corso, parziale)":"";
      return context.dataset.label+partial+": "+(context.parsed.y===null?"—":money(context.parsed.y))}}}},
   scales:{x:{grid:{display:false},ticks:{maxRotation:0,minRotation:0,font:{size:10}}},
    y:{beginAtZero:true,grid:{color:ctx=>ctx.tick.value===0?"#64748b":"rgba(103,122,148,.13)",lineWidth:ctx=>ctx.tick.value===0?2:1},ticks:{callback:v=>new Intl.NumberFormat("it-IT",{notation:"compact",maximumFractionDigits:0}).format(v)+" €"}}}
  }
 });
}
let visualExpenseMonthlyChart=null,visualExpenseCumulativeChart=null;
function drawExpenseCharts(host,model){
 if(visualExpenseMonthlyChart){visualExpenseMonthlyChart.destroy();visualExpenseMonthlyChart=null}
 if(visualExpenseCumulativeChart){visualExpenseCumulativeChart.destroy();visualExpenseCumulativeChart=null}
 const monthly=host?.querySelector?.("[data-bf-expense-chart='monthly']");
 const cumulative=host?.querySelector?.("[data-bf-expense-chart='cumulative']");
 const ChartCtor=root.Chart;
 if(!monthly||!cumulative||!ChartCtor||!monthly.getContext||!cumulative.getContext)return;
 const mctx=monthly.getContext("2d"),cctx=cumulative.getContext("2d");if(!mctx||!cctx)return;
 const shown=model.series,ledger=shown.map(x=>controlExpenseTimelineMetric(model,x.month)),labels=shown.map(x=>displayMonth(x.month));
 const choose=(_event,elements)=>{if(elements.length){controlUi.month=shown[elements[0].index].month;renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta)}};
 const tooltip={callbacks:{label(context){const row=ledger[context.dataIndex],partial=context.dataset.label.includes("Consuntivo")&&row?.month===model.current?" (mese in corso, parziale)":"";
  return context.dataset.label+partial+": "+(context.parsed.y===null?"—":money(context.parsed.y))},
  afterBody(items){const row=ledger[items[0]?.dataIndex];if(!row||row.gap===null)return [];
   const label=row.gap>=0?"Sotto Piano":"Oltre Piano",partial=row.month===model.current?" · parziale":"";
   return [label+" cumulato"+partial+": "+money(Math.abs(row.gap))]}}};
 const makeScales=()=>({x:{offset:true,grid:{display:false},ticks:{maxRotation:0,minRotation:0,font:{size:10}}},
  y:{beginAtZero:true,afterFit(scale){scale.width=86},grid:{color:"rgba(103,122,148,.13)"},ticks:{callback:v=>new Intl.NumberFormat("it-IT",{notation:"compact",maximumFractionDigits:0}).format(v)+" €"}}});
 const makeOptions=()=>({responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},onClick:choose,
  plugins:{legend:{position:"bottom",labels:{usePointStyle:true,boxWidth:10,font:{size:11}}},tooltip},scales:makeScales()});
 visualExpenseMonthlyChart=new ChartCtor(mctx,{type:"bar",data:{labels,datasets:[
  {label:"Uscite Piano",data:ledger.map(x=>x.planMonth),backgroundColor:"#4d7fc1",borderRadius:3,maxBarThickness:32},
  {label:"Uscite Consuntivo",data:ledger.map(x=>x.actualMonth),backgroundColor:"#d68742",borderRadius:3,maxBarThickness:32}
 ]},options:makeOptions()});
 visualExpenseCumulativeChart=new ChartCtor(cctx,{type:"line",data:{labels,datasets:[
  {label:"Uscite cumulate Piano",data:ledger.map(x=>x.planCumulative),borderColor:"#315bbc",backgroundColor:"#315bbc",pointRadius:3,spanGaps:false,tension:0},
  {label:"Uscite cumulate Consuntivo",data:ledger.map(x=>x.actualCumulative),borderColor:"#c46a2d",backgroundColor:"#c46a2d",borderDash:[6,4],pointRadius:4,spanGaps:false,tension:0}
 ]},options:makeOptions()});
}
function drawCategoryChart(host,model){
 if(visualCategoryChart){visualCategoryChart.destroy();visualCategoryChart=null}
 const canvas=host?.querySelector?.("[data-bf-control-category-chart]");
 const selected=model.rows.find(r=>r.id===controlUi.selectedCategory&&r.direction===controlUi.direction);
 const ChartCtor=root.Chart;
 if(!canvas||!selected||!ChartCtor||!canvas.getContext)return;
 const ctx=canvas.getContext("2d");if(!ctx)return;
 visualCategoryChart=new ChartCtor(ctx,{
  type:"bar",
  data:{labels:model.months.map(displayMonth),datasets:[
   {type:"bar",label:"Budget mensile approvato",data:model.months.map(m=>selected.months[m].plan),
    backgroundColor:"#6F83A6",borderRadius:3,maxBarThickness:23},
   {type:"line",label:"Consuntivo parziale mese corrente",data:model.months.map(m=>m===model.current?selected.months[m].actual:null),
    borderColor:"#247D68",backgroundColor:"#247D68",pointRadius:6,showLine:false,borderWidth:0}
  ]},
  options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},
   plugins:{legend:{position:"bottom",labels:{usePointStyle:true,boxWidth:10,font:{size:11}}},
    tooltip:{callbacks:{label(c){return c.dataset.label+": "+(c.parsed.y===null?"—":money(c.parsed.y))}}}},
   scales:{x:{grid:{display:false},ticks:{maxRotation:0,minRotation:0,font:{size:10}}},
    y:{beginAtZero:true,grid:{color:"rgba(103,122,148,.13)"},ticks:{callback:v=>new Intl.NumberFormat("it-IT",{notation:"compact",maximumFractionDigits:0}).format(v)+" €"}}}
  }
 });
}
// V74.2.6 — derived classifications; never persist a duplicate classification.
// Mode is a control lens, while low reliability is an independent overlay.
const controlModeInfo={
 EXECUTION:{label:"Programmate",detail:"Verifica le registrazioni attese, senza inventare date di pagamento.",mark:"calendar-check"},
 HISTORY:{label:"Da storico",detail:"Confronto con un mese storico intero; a mese aperto il consuntivo è parziale.",mark:"chart-line"},
 DISCRETIONARY:{label:"Discrezionali",detail:"Rispetto dell'obiettivo volontario e budget ancora disponibile.",mark:"target"},
 ATTENTION:{label:"Da rivedere",detail:"Ipotesi a bassa affidabilità o evidenze concrete: importi non sommabili agli altri gruppi.",mark:"alert"},
 UNCLASSIFIED:{label:"Da classificare",detail:"Metadati insufficienti o combinazioni non riconosciute: nessuna assegnazione inventata.",mark:"help"}
};
const historicalMethods=new Set(["AVG6","AVG12","MEDIAN12","SAME_MONTH_LAST_YEAR","LAST_VALUE"]);
const confidenceLabels=["Non valutata","Certa","Alta","Consolidata","Stimata","Incerta"];
function controlMethodName(m){
 const names={AVG6:"Media 6 mesi",AVG12:"Media 12 mesi",MEDIAN12:"Mediana 12 mesi",SAME_MONTH_LAST_YEAR:"Stesso mese A-1",LAST_VALUE:"Ultimo valore",FIXED:"Fisso manuale",RANGE:"Intervallo",ZERO:"Non si ripeterà"};
 return names[m]||"Metodo non specificato";
}
function controlMode(r){
 if(r.nature==="DISCRETIONARY")return "DISCRETIONARY";
 const method=r.method;
 if(r.scope==="COUNTERPARTIES"){
  const methods=r.counterpartyMethods.split(",").map(m=>m.trim()).filter(Boolean);
  if(!methods.length)return "UNCLASSIFIED";
  if(methods.every(m=>historicalMethods.has(m)))return "HISTORY";
  if(methods.every(m=>m==="FIXED"||m==="ZERO")&&["RECURRING","PLANNED_OCCASIONAL","EXCEPTIONAL"].includes(r.temporality))return "EXECUTION";
  return "UNCLASSIFIED"; // Mixed methods: a single treatment would be misleading.
 }
 if(historicalMethods.has(method))return "HISTORY";
 if(method==="FIXED"&&["RECURRING","PLANNED_OCCASIONAL","EXCEPTIONAL"].includes(r.temporality))return "EXECUTION";
 return "UNCLASSIFIED";
}
function controlHistoricalReference(row,month,current){
 const method=row.method,history=new Map((row.history||[]).map(x=>[x.month,num(x.amount)]));
 if(row.scope==="COUNTERPARTIES"||!historicalMethods.has(method))return null;
 if(method==="SAME_MONTH_LAST_YEAR"){
  const prev=addMonth(month,-12);
  return history.has(prev)?{value:round(history.get(prev)),label:"Stesso mese "+displayMonth(prev),basis:"Mese intero, anno precedente"}:null;
 }
 const last=addMonth(current,-1),count=method==="AVG6"?6:12;
 if(method==="LAST_VALUE"){
  const entries=(row.history||[]).filter(x=>x.month<=last).sort((a,b)=>b.month.localeCompare(a.month));
  return entries.length?{value:round(entries[0].amount),label:"Ultimo mese registrato "+displayMonth(entries[0].month),basis:"Un solo mese storico: riferimento debole"}:null;
 }
 const arr=Array.from({length:count},(_,i)=>addMonth(last,-i));
 const observed=arr.filter(m=>history.has(m)).length;
 if(observed<(count===6?3:6))return null;
 const nums=arr.map(m=>history.get(m)||0);
 const value=method==="MEDIAN12"?nums.slice().sort((a,b)=>a-b)[5]+(nums.slice().sort((a,b)=>a-b)[6]-nums.slice().sort((a,b)=>a-b)[5])/2:nums.reduce((a,b)=>a+b,0)/count;
 return {value:round(value),label:(method==="MEDIAN12"?"Mediana":"Media")+" ultimi "+count+" mesi",basis:observed+"/"+count+" mesi con movimenti; i mesi senza movimenti valgono zero solo come riferimento indicativo"};
}
function buildModeTracking(model,month){
 const current=month===model.current,past=month<model.current,realAvailable=month<=model.current;
 const expenses=model.rows.filter(r=>r.direction==="EXPENSE").map(r=>{
  const metric=r.months[month];
  const planned=metric.plan,spent=realAvailable?num(metric.actual):null,remaining=planned===null||spent===null?null:round(planned-spent);
  const dormant=r.method==="ZERO"&&planned===0&&(spent===0||spent===null);
  const mode=dormant?"DORMANT":controlMode(r);
  const historical=mode==="HISTORY"?controlHistoricalReference(r,month,model.current):null;
  const breach=spent!==null&&planned!==null&&spent>planned+.005;
  const near=mode==="DISCRETIONARY"&&spent!==null&&planned!==null&&planned>0&&spent>=planned*.80&&!breach;
  const historyExceeded=mode==="HISTORY"&&current&&historical&&spent!==null&&spent>historical.value+30&&spent>historical.value*1.2;
  const unreliable=r.reliability!==null&&[4,5].includes(r.reliability);
  const unreviewed=r.reliability===0;
  const hasExposure=(planned!==null&&planned>=100)||(spent!==null&&spent>=100);
  const attention=(unreliable||unreviewed)&&hasExposure||breach||historyExceeded;
  let status="In osservazione",tone="neutral";
  if(planned===null){status="Piano non approvato";tone="neutral"}
  else if(!realAvailable){status="In programma";tone="neutral"}
  else if(breach){status="Budget già superato";tone="danger"}
  else if(historyExceeded){status="Parziale sopra storico intero";tone="caution"}
  else if(near){status="Residuo limitato";tone="caution"}
  else if(mode==="EXECUTION"){status=spent===0?"Non ancora registrata":spent>=planned&&planned>0?"Importo registrato":"Registrazione parziale"}
  else if(mode==="HISTORY"){status=historical?"Storico disponibile":"Storico insufficiente";tone=historical?"neutral":"muted"}
  else if(mode==="DISCRETIONARY"){status=planned===0?"Nessuna spesa pianificata":"Budget sotto controllo"}
  else{status="Metadati da verificare";tone="muted"}
  return {...r,metric,mode,planned,spent,remaining,historical,breach,near,historyExceeded,
   attention,unreliable,unreviewed,status,tone,hasExposure};
 });
 const groups={};
 for(const code of ["EXECUTION","HISTORY","DISCRETIONARY","UNCLASSIFIED","ATTENTION"]){
  const arr=code==="ATTENTION"?expenses.filter(r=>r.attention&&r.mode!=="DORMANT"):expenses.filter(r=>r.mode===code);
  groups[code]={items:arr,count:arr.length,
   plan:arr.reduce((n,r)=>n+num(r.planned),0),
   actual:realAvailable?arr.reduce((n,r)=>n+num(r.spent),0):null,
   missing:arr.filter(r=>r.planned===null).length,
   confirmed:arr.filter(r=>r.breach).length};
 }
 return {month,current,past,expenses,groups,realAvailable,excludedZero:expenses.filter(r=>r.mode==="DORMANT").length,knownReliability:expenses.some(r=>r.reliability!==null)};
}
function modeDetail(row,month,current){
 const confidence=row.reliability===null?"Dati affidabilità non disponibili":confidenceLabels[row.reliability]||"Non valutata";
 const why=row.mode==="EXECUTION"?"Importo impostato manualmente e spesa ricorrente o programmata. Non significa che il pagamento sia certo.":
   row.mode==="HISTORY"?"Metodo basato sullo storico: il riferimento è un mese intero, mentre il consuntivo corrente è parziale.":
   row.mode==="DISCRETIONARY"?"La natura Discrezionale prevale sul metodo di previsione: si controlla l'obiettivo scelto.":
   "Metodo assente, non ripetibile o composto: è richiesta una verifica manuale della classificazione.";
 const hist=row.historical?'<p><strong>Riferimento storico:</strong> '+money(row.historical.value)+' · '+esc(row.historical.label)+' ('+esc(row.historical.basis)+').</p>':
   row.mode==="HISTORY"?'<p>Non è disponibile uno storico sufficiente e comparabile per applicare automaticamente questo confronto.</p>':'';
 const detail=row.scope==="COUNTERPARTIES"?"Controparti · "+row.counterpartyMethods:controlMethodName(row.method);
 return '<div class="bf-mode-row-content"><p>'+esc(why)+'</p><p><strong>Metodo Baseline attuale:</strong> '+esc(detail)+
  ' · <strong>Temporalità:</strong> '+esc(row.temporality||"non definita")+
  ' · <strong>Affidabilità:</strong> '+esc(confidence)+'.</p>'+hist+
  '<p class="bf-control-muted">'+(month>current?"Mese futuro: nessun consuntivo registrabile al momento.":month===current?"Mese in corso: il consuntivo è parziale e non prova una tendenza mensile.":"Mese chiuso: confronta solo dati di periodi completi.")+'</p>'+
  '<button type="button" class="bf-risk-jump" data-bf-control-open-risk="'+encodeURIComponent(row.id)+'">Apri la categoria e i 12 mesi</button></div>';
}
function modeRow(row,month,current){
 const pct=row.planned>0&&row.spent!==null?Math.max(0,Math.min(100,Math.round(100*row.spent/row.planned))):0;
 const rl=row.reliability===null?"Affid. n/d":row.reliability===0?"Non valutata":confidenceLabels[row.reliability];
 return '<details class="bf-mode-row bf-mode-tone-'+row.tone+'"><summary>'+
   '<span class="bf-mode-row-name"><strong>'+esc(row.name)+'</strong><small>'+esc(row.l1Name)+' · '+esc(rl)+'</small></span>'+
   '<span class="bf-mode-row-num"><small>Piano cumulato</small><b>'+eur(row.planned)+'</b></span>'+
   '<span class="bf-mode-row-num"><small>Registrato</small><b>'+eur(row.spent)+'</b></span>'+
   '<span class="bf-mode-row-num"><small>Residuo</small><b>'+eur(row.remaining)+'</b></span>'+
   '<span class="bf-mode-state">'+esc(row.status)+'</span></summary>'+
   (row.planned>0&&row.spent!==null?'<div class="bf-mode-row-progress"><span style="width:'+pct+'%"></span></div>':'')+
   modeDetail(row,month,current)+'</details>';
}
function renderModeTracking(model,month){
 const data=buildModeTracking(model,month),selected=controlUi.mode||"ALL";
 const order=["EXECUTION","HISTORY","DISCRETIONARY","ATTENTION"];
 const cards='<div class="bf-mode-cards">'+order.map(code=>{
  const x=data.groups[code],labels=controlModeInfo[code],overlay=code==="ATTENTION";
  return '<button type="button" class="bf-mode-card '+(selected===code?'active ':'')+(overlay?'overlay':'')+'" data-bf-control-mode="'+code+'" aria-pressed="'+(selected===code)+'">'+
   '<span>'+esc(labels.label)+'</span><strong>'+x.count+' <small>L2</small></strong>'+
   '<span class="bf-mode-card-amount">'+(overlay?"Voci da esaminare · non sommabili":'Piano mese '+money(x.plan))+'</span>'+
   '<small>'+(overlay?'Affidabilità bassa o anomalie reali':x.confirmed?x.confirmed+' già oltre target':'Nessuno sforamento reale')+'</small></button>';
 }).join('')+'</div>';
 const natureCodes=[["MANDATORY","Obbligatorie"],["NECESSARY","Necessarie"],["DISCRETIONARY","Discrezionali"],["","Non classificate"]];
 const totalKnown=data.expenses.filter(r=>r.planned!==null).reduce((n,r)=>n+num(r.planned),0);
 const nature='<details class="bf-mode-natures"><summary>Composizione del budget per natura · vista indipendente dalle modalità</summary><div class="bf-nature-list">'+natureCodes.map(([code,label])=>{
  const cells=data.expenses.filter(r=>r.nature===code&&r.planned!==null);
  const amount=round(cells.reduce((n,r)=>n+r.planned,0));
  return '<div><span>'+esc(label)+'</span><strong>'+money(amount)+'</strong><small>'+(totalKnown?Math.round(100*amount/totalKnown):0)+'% del budget spese</small></div>';
 }).join('')+'</div><p class="bf-control-muted">Le nature ripartiscono ogni uscita una volta sola; l’affidabilità è un livello trasversale e non va sommata alle altre.</p></details>';
 const filter=selected==="ALL"?"":selected;
 const chunks=(filter?[filter]:["ATTENTION","DISCRETIONARY","HISTORY","EXECUTION","UNCLASSIFIED"]).map(code=>{
  const group=data.groups[code],limit=filter?(controlUi.modeShowAll?999:12):code==="ATTENTION"?5:code==="UNCLASSIFIED"?3:4;
  let arr=group.items.slice().sort((a,b)=>
   Number(b.breach)-Number(a.breach)||Number(b.historyExceeded)-Number(a.historyExceeded)||
   Number(b.near)-Number(a.near)||Number(b.unreliable)-Number(a.unreliable)||num(b.planned)-num(a.planned));
  const count=arr.length;arr=arr.slice(0,limit);
  if(!group.count&&code==="UNCLASSIFIED")return "";
  return '<div class="bf-mode-subsection"><div class="bf-mode-subhead"><b>'+esc(controlModeInfo[code].label)+'</b><small>'+
   group.count+' categorie · '+(code==="ATTENTION"?"vista trasversale, non sommabile":money(group.plan)+" da Piano")+'</small></div>'+
   '<p class="bf-control-muted">'+esc(controlModeInfo[code].detail)+'</p>'+
   (arr.length?arr.map(r=>modeRow(r,month,model.current)).join(''):'<p class="bf-control-muted">Nessuna categoria in questa modalità.</p>')+
   (count>limit?'<button type="button" class="bf-mode-more" data-bf-control-mode="'+code+'">Vedi tutte le '+count+' categorie</button>':'')+'</div>';
 }).join('');
 return '<section class="bf-panel bf-mode-tracking">'+sectionHeading("Dove concentrare il Controllo · "+displayMonth(month),"modes")+
 '<p class="bf-control-muted">Modalità principale assegnata automaticamente per <strong>natura, metodo e temporalità</strong>. Affidabilità trasversale. Non sono quattro budget distinti.</p>'+
 cards+'<div class="bf-mode-toolbar"><button type="button" data-bf-control-mode="ALL" class="btn compact '+(selected==="ALL"?"":"ghost")+'">Panoramica</button>'+
 (selected!=="ALL"&&data.groups[selected]?.count>12?'<button type="button" class="btn compact ghost" data-bf-control-mode-more="'+(controlUi.modeShowAll?'LESS':'ALL')+'">'+(controlUi.modeShowAll?'Mostra meno':'Mostra tutte le L2')+'</button>':'')+
 '<small>'+(data.realAvailable?'Consuntivi parziali o effettivi, senza proiezione giornaliera':'Mese futuro: solo obiettivi, nessun consuntivo')+'</small></div>'+
 chunks+nature+
 '<p class="bf-control-muted">I metodi riportati provengono dalla <strong>Baseline corrente</strong>, non da una fotografia dei metadati al momento dell’approvazione. Il budget deriva invece esclusivamente dal Piano approvato. Le categorie con metodo “Non si ripeterà”, budget zero e nessuna spesa sono escluse dagli elenchi operativi ('+data.excludedZero+' L2 inattive). Una nuova spesa le riporta in evidenza.</p></section>';
}
function actualOverBudget(model,month){
 return model.rows.filter(r=>r.direction==="EXPENSE").map(r=>({...r,metric:r.months[month]}))
 .filter(r=>r.metric&&r.metric.plan!==null&&r.metric.actual>r.metric.plan+.005)
 .sort((a,b)=>(b.metric.actual-b.metric.plan)-(a.metric.actual-a.metric.plan));
}
function actualControlAlerts(model,month){
 if(month!==model.current)return [{type:"ok",title:"Mese futuro · verifica del Piano",
  text:"I risultati effettivi di questo mese non sono ancora disponibili: qui puoi esaminare gli obiettivi approvati.",
  action:"Le differenze tecniche della Baseline non sono segnali di spesa già avvenuta."}];
 const overs=actualOverBudget(model,month);
 if(overs.length)return overs.slice(0,5).map(r=>({type:"risk",title:r.name+" · budget già superato",
  text:"Spesa registrata "+money(r.metric.actual)+" contro target mese "+money(r.metric.plan)+"; superamento effettivo "+money(r.metric.actual-r.metric.plan)+".",
  action:"Verifica transazioni, categorie e possibili errori di importazione prima di intervenire."}));
 return [{type:"ok",title:"Nessuna categoria ha già superato il budget mensile",
  text:"Con i movimenti attualmente importati, le uscite registrate restano entro i target del mese approvato.",
  action:"Il mese non è chiuso. Questo non costituisce una previsione di fine mese: aggiorna regolarmente i movimenti."}];
}
function technicalCategoryDetail(model,risk){
 const record=model.rows.find(r=>r.id===risk.id);
 if(!record)return "";
 const cells=model.months.filter(m=>m>=model.current).map(m=>record.months[m]);
 const comparable=cells.filter(x=>x.plan!==null&&x.forecast!==null);
 const sum=x=>round(comparable.reduce((a,c)=>a+num(c[x]),0));
 const planSum=sum("plan"),technicalSum=sum("forecast");
 const snapshotComplete=comparable.length===cells.length&&comparable.every(c=>c.atApproval!==null);
 const approvalSum=snapshotComplete?sum("atApproval"):null;
 const impact=record.direction==="EXPENSE"?planSum-technicalSum:technicalSum-planSum;
 const max=Math.max(1,...comparable.flatMap(c=>[c.plan,c.forecast]).map(num));
 const bar=(val,kind)=>'<span class="bf-tech-bar '+kind+'" style="width:'+Math.max(val>0?2:0,Math.round(100*num(val)/max))+'%"></span>';
 return '<div class="bf-tech-category-compare"><span><b>Piano:</b> '+money(planSum)+'</span><span><b>Stima:</b> '+money(technicalSum)+'</span><span><b>Impatto:</b> '+humanDelta(impact)+'</span></div>'+
  '<p class="bf-control-muted">'+(snapshotComplete?
   'Differenza già presente all’approvazione: '+humanDelta(record.direction==="EXPENSE"?planSum-approvalSum:approvalSum-planSum)+
   '. Differenza da aggiornamenti successivi: '+humanDelta(record.direction==="EXPENSE"?approvalSum-technicalSum:technicalSum-approvalSum)+'.':
   'Non esiste una fotografia iniziale completa per questa categoria; origine della differenza non attribuibile.')+'</p>'+
  '<div class="bf-tech-legend"><span><i class="bf-tech-plan"></i>Piano</span><span><i class="bf-tech-live"></i>Stima tecnica</span></div>'+
  '<div class="bf-tech-months">'+model.months.filter(m=>m>=model.current).map(m=>{
    const c=record.months[m];return '<div class="bf-tech-month-row"><b>'+esc(displayMonth(m))+'</b>'+
     '<div class="bf-tech-bars"><span>'+bar(c.plan,"plan")+'</span><span>'+bar(c.forecast,"live")+'</span></div>'+
     '<small>'+eur(c.plan)+' / '+eur(c.forecast)+'</small></div>';
  }).join('')+'</div>'+
  '<p class="bf-control-muted">Il confronto è fra due previsioni, non fra movimenti reali. Apri la scheda Categorie per vedere anche il consuntivo disponibile.</p>';
}
function technicalDetails(model){
 const effects=periodEffects(model);
 const penalties=effects.filter(r=>r.effect<-.005).slice(0,8);
 const compensations=effects.filter(r=>r.effect>.005).reverse().slice(0,8);
 const showCategory=r=>'<details class="bf-tech-category"><summary><span>'+esc(r.l1Name)+' / <b>'+esc(r.name)+'</b></span><strong class="'+safeClass(r.effect)+'">'+humanDelta(r.effect)+'</strong><span class="bf-tech-open-hint">Apri grafico mensile</span></summary>'+
  technicalCategoryDetail(model,r)+'</details>';
 const gap=model.initialGap===null||model.afterApprovalGap===null
 ?'Fotografia tecnica iniziale incompleta: origine del divario non calcolabile.'
 :'Differenza già presente al momento dell’approvazione: <b>'+humanDelta(model.initialGap)+
 '</b>; differenza successiva: <b>'+humanDelta(model.afterApprovalGap)+'</b>.';
 return '<details class="bf-technical-panel"><summary>Approfondimento facoltativo · come funziona la stima tecnica (non validata)</summary>'+
  '<div class="bf-technical-inner"><p>Questa stima <b>non è un Forecast revisionato</b> e non misura automaticamente il peggioramento dopo l’approvazione. Il motore calcola le previsioni L2 tramite le regole della Baseline e gli eventuali override mensili; per il mese corrente usa il maggiore fra previsione e consuntivo registrato. Il saldo tecnico è la somma delle entrate previste meno le uscite previste dei mesi selezionati.</p>'+
  '<div class="bf-tech-category-compare"><span><b>Piano mesi da confrontare:</b> '+eur(model.remainingPlan)+'</span><span><b>Stima:</b> '+eur(model.futureForecast)+'</span><span><b>Differenza:</b> '+humanDelta(model.delta)+'</span></div>'+
  '<p>'+gap+'</p>'+
  '<p class="bf-control-muted">Le differenze esistenti già all’approvazione non sono spese nuove. Il metodo di proiezione futura non è ancora stato validato statisticamente.</p>'+
  '<h4>Penalizzazioni (aumentano la differenza negativa)</h4>'+
  (penalties.length?penalties.map(showCategory).join(''):'<p>Nessuna penalizzazione tecnica.</p>')+
  '<h4>Compensazioni (riduccono la differenza negativa)</h4>'+
  (compensations.length?compensations.map(showCategory).join(''):'<p>Nessuna compensazione tecnica.</p>')+
  '</div></details>';
}

/* V74.2.8: Plan / Actual board, no forecast assumptions. */
const controlNatures=[["MANDATORY","O · Obbligatorie","#d95762"],["NECESSARY","N · Necessarie","#d7a03d"],["DISCRETIONARY","D · Discrezionali","#2f9a81"],["OTHER","NC · Non classificate","#8999b0"],["SAVINGS","Risparmio / investimenti","#4e95ba"]];
const controlKind=n=>n==="SAVINGS"||n==="INVESTMENT"?"SAVINGS":["MANDATORY","NECESSARY","DISCRETIONARY"].includes(n)?n:"OTHER";
const controlPct=n=>n===null?"—":new Intl.NumberFormat("it-IT",{maximumFractionDigits:1}).format(n)+"%";
const controlHasPercentDenominator=plan=>plan!==null&&Number.isFinite(Number(plan))&&round(plan)>=.5;
const controlRatio=(actual,plan)=>actual===null||!controlHasPercentDenominator(plan)?null:Math.round(1000*actual/plan)/10;
const controlDayLabel=d=>/^\d{4}-\d{2}-\d{2}/.test(String(d||""))?String(d).slice(8,10)+"/"+String(d).slice(5,7)+"/"+String(d).slice(0,4):"n/d";
function controlMonthProgress(month,date){
 const today=String(date||new Date().toISOString().slice(0,10)).slice(0,10);
 if(today.slice(0,7)<month.slice(0,7))return 0;
 if(today.slice(0,7)>month.slice(0,7))return 100;
 const y=+month.slice(0,4),m=+month.slice(5,7),total=new Date(Date.UTC(y,m,0)).getUTCDate();
 return Math.max(0,Math.min(100,Math.round((+today.slice(8,10))*100/total)));
}
function controlDirectionTotals(model,month,direction){
 const list=model.rows.filter(r=>r.direction===direction).map(r=>r.months[month]);
 const plan=list.every(x=>x.plan!==null)?round(list.reduce((n,x)=>n+num(x.plan),0)):null;
 const actual=month<=model.current?round(list.reduce((n,x)=>n+num(x.actual),0)):null;
 return {plan,actual,ratio:controlRatio(actual,plan),remaining:plan!==null&&actual!==null?round(plan-actual):null};
}
function controlBankFreshness(model){
 const banks=model.freshness?.banks;
 if(!Array.isArray(banks)||!banks.length)return "Ultima data movimento e import: informazioni non disponibili";
 return banks.map(b=>'<span><b>'+esc(String(b.bank||"Banca"))+'</b>: ultimo movimento '+esc(controlDayLabel(b.last_movement_date))+
   ' · ultimo import '+esc(controlDayLabel(b.last_import_at))+'</span>').join('');
}
function controlProgressCard(title,key,data,month,elapsedPlan){
 const pct=data.ratio,bar=Math.max(0,Math.min(100,pct||0));
 return '<section class="bf-v828-card"><div class="bf-kpi-caption"><span>'+esc(title)+' cumulate · fino a '+esc(displayMonth(month))+'</span>'+infoButton(key)+'</div>'+
  '<div class="bf-v828-values"><div><small>Consuntivo</small><strong>'+eur(data.actual)+'</strong></div>'+
  '<div><small>Piano cumulato</small><strong>'+eur(data.plan)+'</strong></div></div>'+
  '<div class="bf-v828-meter"><i style="width:'+bar+'%"></i></div>'+
  '<p><b>'+controlPct(pct)+'</b> del Piano totale ('+eur(data.periodPlan)+') · <b>tempo trascorso '+controlPct(elapsedPlan)+'</b></p><p>Scostamento cumulato: '+humanDelta(data.actual===null||data.plan===null?null:round(data.actual-data.plan))+'</p><small>Il Piano cumulato include l’intero mese corrente. Le spese programmate non sono uniformi nel tempo.</small></section>';
}
function renderNatureProgress(model,month){
 const visible=month<=model.current,scope=controlUi.boardScope;
 const rows=model.rows.filter(r=>r.direction==="EXPENSE");
 const items=controlNatures.map(([kind,title,color])=>{
  const chosen=rows.filter(r=>controlKind(r.nature)===kind);
  if(kind==="SAVINGS"&&!chosen.length)return "";
  function totals(metric){
   const list=chosen.map(r=>metric==="MONTH"?r.months[month]:controlRowCumulative(r,month,model));
   const plan=list.every(x=>x.plan!==null)?round(list.reduce((n,x)=>n+num(x.plan),0)):null;
   const actual=list.every(x=>x.actual!==null)?round(list.reduce((n,x)=>n+num(x.actual),0)):null;
   return {plan,actual,percent:controlRatio(actual,plan)};
  }
  const m=totals("MONTH"),c=totals("CUMULATIVE"),focus=scope==="CUMULATIVE"?c:m;
  return '<div class="bf-v828-nature-item"><div class="bf-v828-nature-head"><b><i style="background:'+color+'"></i>'+esc(title)+'</b>'+
   '<span>'+eur(focus.actual)+' / '+eur(focus.plan)+'</span></div>'+
   '<div class="bf-v828-meter"><i style="background:'+color+';width:'+Math.min(100,Math.max(0,focus.percent||0))+'%"></i></div>'+
   '<div class="bf-v829-nature-compare"><span class="'+(scope==="MONTH"?"focused":"")+'">Mese <b>'+controlPct(m.percent)+'</b></span>'+
   '<span class="'+(scope==="CUMULATIVE"?"focused":"")+'">Cumulato <b>'+controlPct(c.percent)+'</b></span></div>'+
   '<small>Residuo '+eur(focus.plan===null||focus.actual===null?null:round(focus.plan-focus.actual))+
   ' · '+chosen.length+' L2</small></div>';
 }).filter(Boolean).join('');
 const button=(mode,label)=>'<button type="button" class="btn compact '+(scope===mode?'':'ghost')+
  '" data-bf-control-board-scope="'+mode+'" aria-pressed="'+(scope===mode)+'">'+label+'</button>';
 return '<section class="bf-panel bf-v828-natures">'+
  '<div class="bf-control-section-head">'+sectionHeading("Avanzamento per natura · O / N / D","natureprogress")+
  '<div class="bf-control-buttons">'+button("MONTH","Mese")+button("CUMULATIVE","Cumulato")+'</div></div>'+
  '<p class="bf-control-muted">I valori della barra seguono il periodo selezionato; entrambe le percentuali restano visibili. Il cumulato parte da '+
   esc(displayMonth(model.approvedStart))+'. Il mese aperto è parziale, NC resta esplicita e gli investimenti sono separati.</p>'+
  '<div class="bf-v828-nature-grid">'+items+'</div></section>';
}
/* V74.2.9 · One table / two views / two time-scopes. Percentages need a >0 denominator. */
const controlReliabilityLabels=["Non valutata","Certa","Alta","Consolidata","Stimata","Incerta"];
function controlReliability(value){
 if(value===null||value===undefined)return "n/d";
 if(value===0)return "N/V";
 return controlReliabilityLabels[value]||"n/d";
}
function controlApprovedMonthList(row){
 return Object.keys(row.approvedTargets||{}).filter(m=>/^\d{4}-\d\d-01$/.test(m)).sort();
}
function controlRowCumulative(row,month,model){
 const start=model.approvedStart;
 if(!start||month<start)return {plan:null,actual:null};
 const keys=controlApprovedMonthList(row).filter(m=>m>=start&&m<=month);
 const range=[];for(let d=start;d<=month;d=addMonth(d,1))range.push(d);
 if(!range.length||keys.length!==range.length||range.some(m=>!has(row.approvedTargets,m)))return {plan:null,actual:null};
 const plan=round(range.reduce((n,m)=>n+num(row.approvedTargets[m]),0));
 // Past actuals are provided by the historical projection dataset; the current month is a partial amount.
 if(month>model.current)return {plan,actual:null};
 const actual=round(range.reduce((n,m)=>{
  if(m===model.current)return n+num(row.months[model.current]?.actual);
  return n+num(row.actualByMonth?.[m]);
 },0));
 return {plan,actual};
}
function controlBoardMetric(plan,actual){
 const delta=plan===null||actual===null?null:round(actual-plan);
 return {plan,actual,delta,residual:delta===null?null:round(-delta),
  variancePct:delta===null||!controlHasPercentDenominator(plan)?null:round(delta*100/plan),
  progress:controlRatio(actual,plan)};
}
function controlBoardEntries(model,month,direction){
 return model.rows.filter(r=>r.direction===direction).map(r=>{
  const entry=r.months[month],monthPlan=entry.plan,monthActual=month<=model.current?num(entry.actual):null;
  const cumulative=controlRowCumulative(r,month,model);
  const monthMetric=controlBoardMetric(monthPlan,monthActual),cumulativeMetric=controlBoardMetric(cumulative.plan,cumulative.actual);
  const plannedMonths=controlApprovedMonthList(r).filter(m=>num(r.approvedTargets[m])!==0);
  const metric=controlUi.boardScope==="CUMULATIVE"?cumulativeMetric:monthMetric;
  return {...r,...metric,monthMetric,cumulativeMetric,monthsCount:plannedMonths.length,
   plannedMonthKeys:plannedMonths,sourceIds:[r.id]};
 });
}
function controlBoardSummary(items,groupName,groupId){
 function aggregate(field){
  const src=items.map(r=>r[field]);
  const plan=src.every(x=>x.plan!==null)?round(src.reduce((n,x)=>n+x.plan,0)):null;
  const actual=src.every(x=>x.actual!==null)?round(src.reduce((n,x)=>n+x.actual,0)):null;
  return controlBoardMetric(plan,actual);
 }
 const monthMetric=aggregate("monthMetric"),cumulativeMetric=aggregate("cumulativeMetric");
 const selected=controlUi.boardScope==="CUMULATIVE"?cumulativeMetric:monthMetric;
 const natures=[...new Set(items.map(r=>controlKind(r.nature)))];
 const rel=items.every(r=>Number.isInteger(r.reliability)&&r.reliability>=1&&r.reliability<=5)?
   Math.max(...items.map(r=>r.reliability)):null;
 const planned=[...new Set(items.flatMap(r=>r.plannedMonthKeys))];
 return {name:groupName,id:groupId,items,...selected,monthMetric,cumulativeMetric,
  nature:natures.length===1?natures[0]:"MIXED",reliability:rel,
  monthsCount:planned.length,plannedMonthKeys:planned,sourceIds:items.map(r=>r.id)};
}

function controlBaselineReliabilityBars(level,labelHint){
 const n=Number.isInteger(level)&&level>=1&&level<=5?level:0;
 const label=n?controlReliabilityLabels[n]:(level===null?"Non disponibile":"Non valutata");
 // Reuse the five-bar icon and the exact color palette used by Baseline and Piano.
 const colors=["#64748b","#15803d","#2563eb","#b08900","#ea580c","#dc2626"];
 const filled=n?6-n:0;
 return '<span class="bf-reliability-bars" role="img" aria-label="'+esc("Affidabilità "+label)+
  '" title="'+esc(label+" · "+(labelHint||"Valutazione Baseline"))+'">'+
   [1,2,3,4,5].map(i=>'<i class="'+(i<=filled?'on':'')+'" style="'+(i<=filled?'background:'+colors[n]:'')+'"></i>').join("")+
  '</span>';
}
function controlL1Tag(label){
 const name=String(label||"Altro"),colors=[["#e0ecff","#20589a"],["#e1f5ec","#176c4b"],["#f2e8ff","#7042a4"],["#fff0dc","#97591d"],["#ffe5e8","#a33350"],["#dbf1f4","#136779"]];
 let hash=0;for(const ch of name)hash=(hash*31+ch.charCodeAt(0))>>>0;
 const [bg,fg]=colors[hash%colors.length];
 return '<span class="bf-l1-tag" style="background:'+bg+';color:'+fg+'" title="L1 · '+esc(name)+'">'+
  esc(name.length>14?name.slice(0,13)+"…":name)+'</span>';
}
function controlBoardVisibleItem(r){
 // The filter applies to the selected scope; a zero Plan with nonzero Actual remains visible.
 return !(r.plan!==null&&Math.abs(r.plan)<.005&&
    (r.actual===null||Math.abs(r.actual)<.005));
}
function controlBoardCompare(key,ascending){
 const val=r=>key==="L1NAME"?r.l1Name:key==="nature"?(r.nature==="MIXED"?"MIXED":controlKind(r.nature)):r[key==="NAME"?"name":key];
 return (x,y)=>{
  const a=val(x),b=val(y);
  // Unavailable/missing values sort last regardless of direction.
  if(a===null||a===undefined)return b===null||b===undefined?x.name.localeCompare(y.name,"it"):1;
  if(b===null||b===undefined)return -1;
  let cmp=typeof a==="string"?a.localeCompare(b,"it"):a-b;
  if(cmp===0&&key==="L1NAME")cmp=x.name.localeCompare(y.name,"it");
  return cmp?(ascending?cmp:-cmp):x.name.localeCompare(y.name,"it");
 };
}
let boardMovements=null,boardMovementSeq=0;
function controlMovementRange(model,month,scope){
 if(!/^\d{4}-\d\d-01$/.test(String(month||""))||!/^\d{4}-\d\d-01$/.test(String(model?.current||"")))return null;
 if(month>model.current)return null;
 const start=scope==="CUMULATIVE"?model.approvedStart:month;
 if(!/^\d{4}-\d\d-01$/.test(String(start||""))||start>month)return null;
 return {start,end:addMonth(month,1)};
}
function boardMovementKey(model,month,scope,direction){
 return [model?.revision,model?.current,model?.approvedStart,month,scope,direction].join("|");
}
function moneyExact(n){return new Intl.NumberFormat("it-IT",{style:"currency",currency:"EUR",minimumFractionDigits:2,maximumFractionDigits:2}).format(num(n))}
function renderBoardMovements(model,month){
 const state=boardMovements;
 if(!state||state.key!==boardMovementKey(model,month,controlUi.boardScope,controlUi.boardDirection))return "";
 const heading=state.scope==="CUMULATIVE"?"Cumulato · "+displayMonth(state.start)+" – "+displayMonth(state.month):"Mese · "+displayMonth(state.month);
 let content="";
 if(state.loading)content='<p class="bf-control-muted">Carico i movimenti…</p>';
 else if(state.error)content='<p class="bf-control-notice">'+esc(state.error)+'</p>';
 else if(state.unavailable)content='<p class="bf-control-muted">Il consuntivo non è disponibile per il periodo selezionato.</p>';
 else{
  const rows=Array.isArray(state.result?.rows)?state.result.rows:[],total=num(state.result?.total);
  const delta=state.expected===null?null:round(total-state.expected);
  const check=delta===null?"Confronto con il totale del tabellone non disponibile.":Math.abs(delta)<=.02?"Il totale coincide con il Consuntivo del tabellone.":"Differenza rispetto al Consuntivo del tabellone: "+moneyExact(delta)+". Verifica i dati prima di confrontarli.";
  content='<p class="bf-control-muted">'+rows.length+' quote · Totale '+moneyExact(total)+' · '+esc(check)+'</p>';
  if(rows.length){
   content+='<div class="bf-control-overflow"><table class="bf-control-table"><thead><tr><th>Data</th><th>Controparte e descrizione</th><th>Categoria</th><th>Conto</th><th>Importo</th></tr></thead><tbody>'+
    rows.map(x=>{const gross=Math.abs(num(x.bank_amount)),amount=num(x.amount),split=Math.abs(gross-amount)>.005;
     const date=String(x.date||"").slice(0,10).split("-").reverse().join("/");
     return '<tr><td>'+esc(date)+'</td><td><strong>'+esc(x.counterparty||"Senza controparte")+'</strong><div class="bf-control-muted">'+esc(x.description||"")+'</div>'+(x.note?'<div class="bf-control-muted">'+esc(x.note)+'</div>':'')+'</td><td>'+esc(x.category||"—")+'</td><td>'+esc([x.bank,x.account].filter(Boolean).join(" · ")||"—")+'</td><td>'+moneyExact(amount)+(split?'<div class="bf-control-muted">Quota di '+moneyExact(gross)+'</div>':'')+'</td></tr>';
    }).join("")+'</tbody></table></div>';
  }else content+='<p class="bf-control-muted">Nessun movimento per la selezione.</p>';
 }
 return '<section class="bf-control-movements" aria-live="polite"><div class="bf-control-section-head"><div><h3>Movimenti · '+esc(state.name)+'</h3><p>'+esc(heading)+(state.month===model.current?' · mese in corso parziale':'')+'</p></div><button type="button" class="btn compact ghost" data-bf-control-close-movements>Chiudi</button></div>'+content+'</section>';
}
async function openBoardMovements(raw){
 const model=currentControlModel,host=currentControlHost;
 if(!model||!host)return;
 let payload;try{payload=JSON.parse(decodeURIComponent(raw))}catch(_){return}
 if(!Array.isArray(payload.ids)||payload.ids.length===0||payload.ids.length>100)return;
 const ids=[...new Set(payload.ids.map(String))],direction=controlUi.boardDirection,month=controlUi.month,scope=controlUi.boardScope;
 const entries=controlBoardEntries(model,month,direction).filter(r=>ids.includes(String(r.categoryId)));
 if(entries.length!==ids.length)return;
 const expected=entries.every(r=>r.actual!==null)?round(entries.reduce((n,r)=>n+num(r.actual),0)):null;
 const range=controlMovementRange(model,month,scope),seq=++boardMovementSeq;
 const key=boardMovementKey(model,month,scope,direction);
 boardMovements={key,month,scope,name:String(payload.name||"Categoria"),start:range?.start||month,loading:!!range,unavailable:!range,expected};
 renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);
 if(!range)return;
 try{
  if(typeof root.budgetFamilyPlanRpc!=="function")throw new Error("Connessione ai movimenti non disponibile.");
  const result=await root.budgetFamilyPlanRpc("dashboard_control_category_movements_v1",{
   p_category_ids:ids,p_direction:direction,p_start:range.start,p_end:range.end
  });
  if(seq!==boardMovementSeq||!boardMovements||boardMovements.key!==key||boardMovementKey(currentControlModel,controlUi.month,controlUi.boardScope,controlUi.boardDirection)!==key)return;
  if(!result||!Array.isArray(result.rows)||!Number.isFinite(Number(result.total)))throw new Error("Risposta movimenti incompleta.");
  boardMovements={...boardMovements,loading:false,result};
 }catch(e){
  if(seq!==boardMovementSeq||!boardMovements||boardMovements.key!==key)return;
  boardMovements={...boardMovements,loading:false,error:String(e?.message||"Errore nel caricamento dei movimenti.")};
 }
 if(seq===boardMovementSeq&&currentControlHost===host)renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);
}
function controlBoardRow(r,group){
 const nature=group?r.nature:controlKind(r.nature),income=controlUi.boardDirection==="INCOME";
 const badges={MANDATORY:"O",NECESSARY:"N",DISCRETIONARY:"D",OTHER:"NC",SAVINGS:"I",MIXED:"M"};
 const payload=encodeURIComponent(JSON.stringify({ids:(group?r.items:[r]).map(x=>x.categoryId),name:r.name}));
 const label=group?'<button type="button" class="bf-tree-toggle bf-v829-group-btn" data-bf-control-board-l1="'+encodeURIComponent(r.id)+'" title="Apri le L2 di questa L1">'+
   esc(r.name)+' <small>('+r.items.length+')</small></button> <button type="button" class="bf-control-movements-link" data-bf-control-board-movements="'+esc(payload)+'" aria-label="Movimenti '+esc(r.name)+'">Movimenti</button>':
   controlL1Tag(r.l1Name)+'<button type="button" class="bf-tree-toggle bf-v829-l2-name" data-bf-control-board-movements="'+esc(payload)+'" title="Mostra movimenti del periodo selezionato">'+esc(r.name)+'</button>';
 const pctLabel=v=>v===null?"—":controlPct(v);
 const deltaFmt=r.delta===null?"—":(r.delta>0?"+":"")+money(r.delta);
 const monthPct=pctLabel(r.monthMetric.progress),cumPct=pctLabel(r.cumulativeMetric.progress);
 const monthsLabel=r.plannedMonthKeys.length?r.plannedMonthKeys.map(displayMonth).join(", "):"Nessun mese con importo pianificato";
 const isBad=r.delta!==null&&(income?r.delta<-.005:r.delta>.005);
 const isGood=r.delta!==null&&(income?r.delta>.005:r.delta<-.005);
 const level=Number.isInteger(r.reliability)?r.reliability:null;
 return '<tr class="'+(group?'bf-v828-l1 planning-l1-row ':'bf-v828-l2 planning-l2-row ')+(isBad?'bf-v828-over':isGood?'bf-v828-under':'')+'">'+
  '<td class="bf-v829-category">'+label+'</td>'+
  '<td><span class="bf-v828-nature-pill nature-'+nature.toLowerCase()+'">'+(badges[nature]||"?")+'</span></td>'+
  '<td class="bf-v829-trust">'+controlBaselineReliabilityBars(level,group?"Livello meno affidabile delle L2; n/d quando la valutazione non è completa":"Valutazione Baseline")+'</td>'+
  '<td class="bf-v828-number" title="'+esc(monthsLabel)+'">'+r.monthsCount+'</td>'+
  '<td class="bf-v828-number">'+eur(r.plan)+'</td><td class="bf-v828-number">'+eur(r.actual)+'</td>'+
  '<td class="bf-v828-number">'+eur(r.residual)+'</td><td class="bf-v828-number">'+deltaFmt+'</td>'+
  '<td class="bf-v828-number">'+pctLabel(r.variancePct)+'</td>'+
  '<td class="bf-v829-progress"><div class="bf-v829-dual"><span class="'+(controlUi.boardScope==="MONTH"?'focused':'')+'"><small>Mese</small> '+monthPct+'</span>'+
  '<span class="'+(controlUi.boardScope==="CUMULATIVE"?'focused':'')+'"><small>Cum.</small> '+cumPct+'</span></div></td></tr>';
}

/* V74.2.10 — aggregate L2 only, not L1 and L2 together. */
function controlBoardStatistics(items,direction){
 const comparable=items.filter(r=>r.plan!==null&&r.actual!==null&&r.delta!==null);
 const above=comparable.filter(r=>r.delta>.005),below=comparable.filter(r=>r.delta<-.005);
 const aboveAmount=round(above.reduce((sum,r)=>sum+r.delta,0));
 const belowAmount=round(-below.reduce((sum,r)=>sum+r.delta,0));
 const netEffect=round(direction==="INCOME"?aboveAmount-belowAmount:belowAmount-aboveAmount);
 return {comparable:comparable.length,unavailable:items.length-comparable.length,
  aboveCount:above.length,belowCount:below.length,aboveAmount,belowAmount,netEffect};
}
function renderControlBoardStatistics(items,direction){
 const stat=controlBoardStatistics(items,direction),ready=stat.comparable>0,income=direction==="INCOME";
 const value=n=>ready?eur(n):"—",count=n=>ready?n+" categorie L2":"— categorie L2";
 const signed=n=>n>0?"+"+eur(n):eur(n);
 const card=(tone,name,number,amount)=>'<div class="bf-v830-stat bf-v830-stat-'+tone+'">'+
  '<small>'+name+' · '+count(number)+'</small><strong>'+value(amount)+'</strong></div>';
 return '<div class="bf-v830-summary" role="group" aria-label="Riepilogo scostamenti rispetto al Piano">'+
  card(income?"good":"bad","Sopra Piano",stat.aboveCount,stat.aboveAmount)+
  card(income?"bad":"good","Sotto Piano",stat.belowCount,stat.belowAmount)+
  '<div class="bf-v830-stat bf-v830-stat-'+(ready?(stat.netEffect>.005?"good":stat.netEffect<-.005?"bad":"neutral"):"neutral")+'">'+
   '<small>Effetto netto sull’avanzo</small><strong>'+(ready?signed(stat.netEffect):"—")+'</strong></div></div>'+
  '<p class="bf-v830-summary-note">'+(ready?'Conteggio delle L2 confrontabili, incluse le spese con Piano zero. ':
   'Nessun consuntivo confrontabile per il periodo selezionato. ')+
   (income?'Per le entrate, sopra Piano migliora l’avanzo. ':'Per le uscite, sotto Piano migliora l’avanzo. ')+
   'Le L1 non si contano due volte; sotto Piano nel mese aperto non è risparmio definitivo.'+
   (stat.unavailable?' '+stat.unavailable+' L2 non confrontabili.':'')+'</p>';
}

 function categoryGraphData(model,month,rows){
  const end=month<model.current?month:model.current, months=[];
  for(let m=model.approvedStart;m&&m<=end&&months.length<120;m=addMonth(m,1))months.push(m);
  const historicMonths=new Set(model.rows.flatMap(r=>(r.history||[]).map(h=>h.month)));
  let prior=0,priorKnown=true;
  const values=months.map(m=>{
   const priorMonth=addMonth(m,-12);
   priorKnown=priorKnown&&m<model.current&&historicMonths.has(priorMonth);
   if(priorKnown)prior=round(prior+rows.reduce((sum,r)=>sum+num(r.actualByMonth?.[priorMonth]),0));
   const metrics=rows.map(r=>controlRowCumulative(r,m,model));
   const plan=metrics.every(x=>x.plan!==null)?round(metrics.reduce((a,x)=>a+x.plan,0)):null;
   const actual=metrics.every(x=>x.actual!==null)?round(metrics.reduce((a,x)=>a+x.actual,0)):null;
   return {month:m,plan,actual,prior:priorKnown?prior:null};
  });
  const deviations=rows.map(r=>months.map(m=>{
   if(!has(r.approvedTargets,m)||!Number.isFinite(Number(r.approvedTargets[m])))return null;
   const actual=m===model.current?num(r.months[model.current]?.actual):num(r.actualByMonth?.[m]);
   return round(actual-num(r.approvedTargets[m]));
  }));
  return {months,values,deviations};
 }
 let categoryGraphCharts=[];
 function drawBoardCategoryGraphs(host,model,month){
  categoryGraphCharts.forEach(c=>c.destroy());categoryGraphCharts=[];
  const first=host.querySelector?.('[data-bf-category-graph="monthly"]'),second=host.querySelector?.('[data-bf-category-graph="cumulative"]');
  if(!first||!second||!root.Chart)return;
  const rows=model.rows.filter(r=>r.direction===controlUi.boardDirection&&r.l1Id+"|"+r.l1Name===controlUi.categoryGraphL1&&(!controlUi.categoryGraphL2||r.id===controlUi.categoryGraphL2));
  if(!rows.length)return;
  const d=categoryGraphData(model,month,rows),colors=["#315bbc","#dd8c2d","#8059b4","#178b79","#c55769","#817336","#5f83a8","#a2643f"];
  const common={responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},plugins:{legend:{position:"bottom",labels:{usePointStyle:true,boxWidth:9,font:{size:11}}},tooltip:{callbacks:{label:c=>c.dataset.label+": "+(c.parsed.y===null?"—":money(c.parsed.y))}}},scales:{x:{grid:{display:false},ticks:{maxRotation:0}},y:{ticks:{callback:v=>new Intl.NumberFormat("it-IT",{notation:"compact",maximumFractionDigits:1}).format(v)+" €"}}}};
  categoryGraphCharts.push(new root.Chart(first.getContext("2d"),{type:"bar",data:{labels:d.months.map(displayMonth),datasets:rows.map((r,i)=>({label:r.name,data:d.deviations[i],backgroundColor:colors[i%colors.length],stack:"scostamenti"}))},options:{...common,scales:{...common.scales,x:{...common.scales.x,stacked:true},y:{...common.scales.y,stacked:true}}}}));
  categoryGraphCharts.push(new root.Chart(second.getContext("2d"),{type:"line",data:{labels:d.months.map(displayMonth),datasets:[{label:"Piano cumulato",data:d.values.map(x=>x.plan),borderColor:"#315bbc",backgroundColor:"#315bbc",pointRadius:3,tension:0,spanGaps:false},{label:"Consuntivo cumulato",data:d.values.map(x=>x.actual),borderColor:"#c46a2d",backgroundColor:"#c46a2d",borderDash:[6,4],pointRadius:4,tension:0,spanGaps:false},{label:"Stesso periodo anno precedente",data:d.values.map(x=>x.prior),borderColor:"#9874d3",backgroundColor:"#9874d3",borderDash:[2,4],pointRadius:3,tension:0,spanGaps:false}]},options:common}));
 }
 function renderBoardCategoryGraphs(model,month){
  const rows=model.rows.filter(r=>r.direction===controlUi.boardDirection), groups=new Map();
  rows.forEach(r=>{const key=r.l1Id+"|"+r.l1Name;if(!groups.has(key))groups.set(key,[]);groups.get(key).push(r)});
  const keys=[...groups.keys()].sort((a,b)=>groups.get(a)[0].l1Name.localeCompare(groups.get(b)[0].l1Name,"it"));
  if(!keys.length)return "";
  if(!groups.has(controlUi.categoryGraphL1)){controlUi.categoryGraphL1=keys[0];controlUi.categoryGraphL2=""}
  const items=groups.get(controlUi.categoryGraphL1).sort((a,b)=>a.name.localeCompare(b.name,"it"));
  if(controlUi.categoryGraphL2&&!items.some(r=>r.id===controlUi.categoryGraphL2))controlUi.categoryGraphL2="";
  const selected=items.filter(r=>!controlUi.categoryGraphL2||r.id===controlUi.categoryGraphL2);
  const d=categoryGraphData(model,month,selected),last=d.values[d.values.length-1];
  const delta=last&&last.plan!==null&&last.actual!==null?round(last.actual-last.plan):null;
  let cutoff=month<model.current?month:addMonth(model.current,-1),closed=0;
  for(let m=model.approvedStart;m&&m<=cutoff&&closed<120;m=addMonth(m,1))closed++;
  const check=closed>=3?categoryGraphData(model,cutoff,selected).values.at(-1):null;
  const checkDelta=check&&check.plan!==null&&check.actual!==null?round(check.actual-check.plan):null;
  const advice=closed<3?"Servono almeno tre mesi chiusi per valutare uno scostamento.":checkDelta===null?"Valutazione non disponibile: mancano obiettivi approvati.":materialDelta(checkDelta,check.plan)?"Scostamento significativo sui mesi chiusi: verifica anticipi, spese periodiche e importazioni; valuta se aggiornare il forecast.":"Nessuno scostamento significativo sui mesi chiusi secondo la sensibilità selezionata.";
  return '<section class="bf-panel bf-chart-panel"><div class="bf-control-section-head"><h3>Andamento categorie · Piano e Consuntivo</h3></div>'+
   '<div class="bf-category-graph-select"><label>Categoria L1 <select data-bf-category-graph-l1>'+keys.map(k=>'<option value="'+esc(k)+'"'+(k===controlUi.categoryGraphL1?' selected':'')+'>'+esc(groups.get(k)[0].l1Name)+'</option>').join('')+'</select></label> '+
   '<label>Dettaglio L2 <select data-bf-category-graph-l2><option value="">Tutte le L2</option>'+items.map(r=>'<option value="'+esc(r.id)+'"'+(r.id===controlUi.categoryGraphL2?' selected':'')+'>'+esc(r.name)+'</option>').join('')+'</select></label></div>'+
   '<p class="bf-control-muted">Dal '+esc(displayMonth(model.approvedStart))+' a '+(last?esc(displayMonth(last.month)):'—')+(last&&last.month===model.current?' · mese corrente parziale':'')+'. Scostamento = Consuntivo − Piano; '+(controlUi.boardDirection==='EXPENSE'?'positivo significa maggiori uscite':'positivo significa maggiori entrate')+'.</p>'+
   '<p><strong>Piano cumulato: '+eur(last?.plan)+' · Consuntivo cumulato: '+eur(last?.actual)+' · Scostamento: '+humanDelta(delta)+' · Anno precedente: '+eur(last?.prior)+'</strong></p>'+
   '<h4>Scostamenti mensili per L2</h4><div class="bf-control-visual bf-control-visual-short"><canvas data-bf-category-graph="monthly" role="img" aria-label="Scostamenti mensili per categoria L2"></canvas></div>'+
   '<h4>Piano e Consuntivo cumulati</h4><div class="bf-control-visual bf-control-visual-short"><canvas data-bf-category-graph="cumulative" role="img" aria-label="Piano e consuntivo cumulati per categoria"></canvas></div>'+
   '<p class="bf-control-notice">'+esc(advice)+'</p><p class="bf-control-muted">Le barre sopra e sotto zero mostrano la compensazione tra L2 e mesi; le curve mostrano lo scostamento che resta nel cumulato. La valutazione usa solo mesi chiusi e la sensibilità degli avvisi: è un invito alla verifica, non un aggiornamento automatico. Il consuntivo del mese aperto è parziale; i mesi futuri non sono inclusi.</p></section>';
 }
function renderControlBoard(model,month){
 const direction=controlUi.boardDirection;
 const entries=controlBoardEntries(model,month,direction).filter(r=>
   controlBoardVisibleItem(r)&&
   (direction==="INCOME"||controlUi.boardNature==="ALL"||controlKind(r.nature)===controlUi.boardNature));
 const groups=new Map();
 for(const r of entries){const id=r.l1Id+"|"+r.l1Name;if(!groups.has(id))groups.set(id,[]);groups.get(id).push(r);}
 const summaries=[...groups].map(([id,items])=>controlBoardSummary(items,items[0].l1Name,id));
 const flat=controlUi.boardView==="L1_L2";
 const focus=flat&&controlUi.boardFocusL1?controlUi.boardFocusL1:null;
 const subset=focus?entries.filter(r=>r.l1Id+"|"+r.l1Name===focus):entries;
 const orderKey=flat?controlUi.boardL2Sort:controlUi.boardL1Sort;
 const sortAsc=flat?controlUi.boardL2SortAscending:controlUi.boardL1SortAscending;
 const currentRows=flat?subset.sort(controlBoardCompare(orderKey,sortAsc)):summaries.sort(controlBoardCompare(orderKey,sortAsc));
 const activeAttr=flat?"data-bf-control-board-sort-l2":"data-bf-control-board-sort-l1";
 const sortButton=(key,label)=>'<button type="button" class="bf-sort-head bf-v828-sort" '+activeAttr+'="'+key+'" aria-label="Ordina '+(flat?"L2":"L1")+' per '+esc(label)+'">'+
   esc(label)+(orderKey===key?(sortAsc?' ↑':' ↓'):' ↕')+'</button>';
 const nameHeading=flat?sortButton("L1NAME","L1")+' '+sortButton("NAME","L2"):sortButton("NAME","L1");
 const scopeName=controlUi.boardScope==="CUMULATIVE"?"cumulato":"mese";
 const headings=[
  nameHeading,sortButton("nature","Natura"),sortButton("reliability","Affidabilità"),sortButton("monthsCount","Mesi Piano"),
  sortButton("plan","Piano "+scopeName),sortButton("actual","Consuntivo "+scopeName),
  sortButton("residual","Residuo"),sortButton("delta","Δ €"),sortButton("variancePct","Δ %"),sortButton("progress","Avanzamento")];
 const th=headings.map(h=>'<th>'+h+'</th>').join("");
 const body=currentRows.map(r=>controlBoardRow(r,!flat)).join("");
 const filters=direction==="INCOME"?"":'<div class="bf-v828-filters">'+[["ALL","Tutte"],["MANDATORY","O"],["NECESSARY","N"],["DISCRETIONARY","D"],["OTHER","NC"],["SAVINGS","I"]].map(([k,label])=>
  '<button type="button" class="btn compact '+(controlUi.boardNature===k?'':'ghost')+'" data-bf-control-board-nature="'+k+'">'+label+'</button>').join("")+'</div>';
 const viewButton=(value,label)=>'<button type="button" data-bf-control-board-view="'+value+'" class="btn compact '+(controlUi.boardView===value?'':'ghost')+'" aria-pressed="'+(controlUi.boardView===value)+'">'+label+'</button>';
 const scopeButton=(value,label)=>'<button type="button" data-bf-control-board-scope="'+value+'" class="btn compact '+(controlUi.boardScope===value?'':'ghost')+'" aria-pressed="'+(controlUi.boardScope===value)+'">'+label+'</button>';
 return '<section class="bf-panel bf-v828-board bf-v829-board" id="bfControlBoard">'+
  '<div class="bf-control-section-head">'+sectionHeading("Tabellone di Controllo · L1 / L2","controlboard")+
  '<div class="bf-control-buttons">'+[["EXPENSE","Uscite"],["INCOME","Entrate"]].map(([k,label])=>'<button type="button" class="btn compact '+(direction===k?'':'ghost')+'" data-bf-control-board-direction="'+k+'">'+label+'</button>').join("")+'</div></div>'+
  '<div class="bf-v829-controls"><div class="bf-v829-switch"><strong>Vista</strong>'+viewButton("L1","Solo L1")+viewButton("L1_L2","L1 + L2")+'</div>'+
  '<div class="bf-v829-switch"><strong>Periodo</strong>'+scopeButton("MONTH","Mese")+scopeButton("CUMULATIVE","Cumulato")+'</div>'+
  '<div class="bf-v829-period-note">Cumulato dal '+esc(displayMonth(model.approvedStart))+' al '+esc(displayMonth(month))+'</div></div>'+
  '<p class="bf-control-muted">Δ = Consuntivo − Piano. Le percentuali sono <strong>—</strong> quando il Piano è zero (o visualizzato come €0). '+
   'Sono nascoste le categorie con Piano e Consuntivo entrambi a zero nel periodo selezionato. '+
   (flat?'L2 ordinate su tutta la selezione, indipendentemente dalle L1. ':'L1 aggregate. ')+
   'Durante il mese il Consuntivo è parziale.</p>'+
   filters+(focus?'<div class="bf-v829-filter-note">L1 selezionata: '+esc(summaries.find(g=>g.id===focus)?.name||"")+
     ' <button type="button" class="btn compact ghost" data-bf-control-board-clear-l1>Mostra tutte le L2</button></div>':"")+
  renderControlBoardStatistics(subset,direction)+
   '<div class="planning-board-card bf-v829-panel"><div class="planning-board-table-wrap bf-control-overflow"><table class="planning-board-table bf-v828-table bf-v829-table"><thead><tr>'+th+'</tr></thead><tbody>'+
  (body||'<tr><td colspan="10">Nessuna categoria con importi nel periodo selezionato.</td></tr>')+
  '</tbody></table></div></div>'+
  renderBoardMovements(model,month)+
  '<p class="bf-control-muted">Affidabilità con le cinque barre della Baseline/Piano. Mesi Piano = mesi con importo previsto diverso da zero; con valutazioni incomplete la L1 mostra icona neutra.</p></section>';
}


/* V74.2.11 — one comparable ledger for tiles and chart, with historical approved targets. */
function controlTimelineMetric(model,month){
 const rowsFor=direction=>model.rows.filter(r=>r.direction===direction);
 const metric=(row,cumulative)=>{
  if(cumulative)return controlRowCumulative(row,month,model);
  const v=row.approvedTargets?.[month];
  const plan=has(row.approvedTargets,month)&&v!==null&&Number.isFinite(Number(v))?round(Number(v)):null;
  return {plan,actual:month<=model.current?round(num(row.months?.[month]?.actual)):null};
 };
 const total=(rows,cumulative)=>{
  const cells=rows.map(r=>metric(r,cumulative));
  return {plan:cells.every(c=>c.plan!==null)?round(cells.reduce((n,c)=>n+c.plan,0)):null,
   actual:month<=model.current&&cells.every(c=>c.actual!==null)?round(cells.reduce((n,c)=>n+c.actual,0)):null};
 };
 const net=(inc,exp,key)=>inc[key]===null||exp[key]===null?null:round(inc[key]-exp[key]);
 const inc=total(rowsFor("INCOME"),false),exp=total(rowsFor("EXPENSE"),false);
 const cumInc=total(rowsFor("INCOME"),true),cumExp=total(rowsFor("EXPENSE"),true);
 const expenseMetrics=rowsFor("EXPENSE").map(r=>{const cell=metric(r,false);return controlBoardMetric(cell.plan,cell.actual)});
 return {month,planMonthNet:net(inc,exp,"plan"),actualMonthNet:net(inc,exp,"actual"),
  planCumulativeNet:net(cumInc,cumExp,"plan"),actualCumulativeNet:net(cumInc,cumExp,"actual"),
  expenseMonth:controlBoardStatistics(expenseMetrics,"EXPENSE")};
}
function controlExpenseTimelineMetric(model,month){
 const rows=model.rows.filter(r=>r.direction==="EXPENSE");
 if(!rows.length)return {month,planMonth:null,actualMonth:null,planCumulative:null,actualCumulative:null,gap:null};
 const hasPlan=r=>has(r.approvedTargets,month)&&r.approvedTargets[month]!==null&&r.approvedTargets[month]!==""&&Number.isFinite(Number(r.approvedTargets[month]));
 const monthlyPlan=rows.every(hasPlan)?round(rows.reduce((n,r)=>n+num(r.approvedTargets[month]),0)):null;
 const monthlyActual=month<=model.current&&rows.every(r=>r.months?.[month]?.actual!==undefined&&r.months?.[month]?.actual!==null)?
  round(rows.reduce((n,r)=>n+num(r.months[month].actual),0)):null;
 const cumulative=rows.map(r=>{
  const start=model.approvedStart;
  if(!start||month<start)return {plan:null,actual:null};
  for(let d=start;d<=month;d=addMonth(d,1)){
   const v=r.approvedTargets?.[d];
   if(!has(r.approvedTargets,d)||v===null||v===""||!Number.isFinite(Number(v)))return {plan:null,actual:null};
  }
  return controlRowCumulative(r,month,model);
 });
 const cumPlan=cumulative.every(c=>c.plan!==null)?round(cumulative.reduce((n,c)=>n+c.plan,0)):null;
 const cumActual=cumulative.every(c=>c.actual!==null)?round(cumulative.reduce((n,c)=>n+c.actual,0)):null;
 return {month,planMonth:monthlyPlan,actualMonth:monthlyActual,planCumulative:cumPlan,actualCumulative:cumActual,
  gap:cumPlan!==null&&cumActual!==null?round(cumPlan-cumActual):null};
}
function controlCumulativeSignals(model){
 const start=model.approvedStart;
 if(!start||start>=model.current)return {closedMonths:0,signals:[]};
 let closedMonths=0;
 for(let m=start;m<model.current&&m<=model.approvedEnd&&closedMonths<120;m=addMonth(m,1))closedMonths++;
 if(closedMonths<3)return {closedMonths,signals:[]};
 const cutoff=addMonth(model.current,-1)<model.approvedEnd?addMonth(model.current,-1):model.approvedEnd;
 const signals=model.rows.filter(r=>r.direction==="EXPENSE").map(r=>{
  const metric=controlRowCumulative(r,cutoff,model);
  if(metric.plan===null||metric.actual===null)return null;
  const extra=round(metric.actual-metric.plan);
  return extra>.005&&materialDelta(extra,metric.plan)?
   {name:r.name,l1Name:r.l1Name,extra,plan:metric.plan,actual:metric.actual}:null;
 }).filter(Boolean).sort((a,b)=>b.extra-a.extra).slice(0,5);
 return {closedMonths,cutoff,signals};
}
function renderCumulativeSignals(model){
 const result=controlCumulativeSignals(model);
 if(result.closedMonths<3||!result.signals.length)return "";
 const cards=result.signals.map(r=>'<div class="bf-v831-signal"><b>'+esc(r.l1Name)+' / '+esc(r.name)+'</b>'+
  '<span>Consuntivo '+eur(r.actual)+' · Piano '+eur(r.plan)+' · sopra '+eur(r.extra)+'</span></div>').join("");
 return '<section class="bf-panel bf-v831-signals">'+sectionHeading("Scostamenti cumulati da verificare · fino a "+displayMonth(result.cutoff),"actions")+
  '<p class="bf-control-muted">Valutati '+result.closedMonths+' mesi chiusi dall’inizio del Piano. Possibili anticipi o concentrazioni di spesa, non errori accertati: verifica anche l’aggiornamento degli import.</p>'+
  '<div class="bf-v831-signal-list">'+cards+'</div></section>';
}

function renderExpenseTracking(model,month){
 const metric=controlExpenseTimelineMetric(model,month),partial=month===model.current;
 const gap=metric.gap,kind=gap===null?"Non disponibile":gap>=0?"Sotto Piano":"Oltre Piano";
 const tone=gap===null?"":gap>=0?"positive":"negative";
 const amount=gap===null?"—":money(Math.abs(gap));
 return '<section class="bf-panel bf-chart-panel"><div class="bf-control-section-head">'+sectionHeading("Uscite: Piano e Consuntivo","expenseTrend")+'</div>'+
  '<p class="bf-control-muted">Importi mensili e cumulati dal primo mese del Piano approvato · clicca un mese per il dettaglio.</p>'+
  '<div class="bf-expense-gap '+tone+'" aria-live="polite"><strong>'+esc(kind)+' cumulato · '+esc(displayMonth(month))+'</strong> <b>'+amount+'</b>'+(partial?' <span>Consuntivo parziale</span>':'')+'</div>'+
  '<h4>Uscite mensili</h4><div class="bf-control-visual bf-control-visual-short"><canvas data-bf-expense-chart="monthly" role="img" aria-label="Uscite mensili Piano e Consuntivo"></canvas></div>'+
  '<h4>Uscite cumulate</h4><div class="bf-control-visual bf-control-visual-short"><canvas data-bf-expense-chart="cumulative" role="img" aria-label="Uscite cumulate Piano e Consuntivo"></canvas></div>'+
  '<p class="bf-control-muted">Sotto Piano = uscite pianificate meno consuntivate; oltre Piano indica l’eccedenza. Le differenze si compensano nel tempo e non sono liquidità. Include risparmio e investimenti del Piano. Il mese corrente è parziale; verifica che gli import siano aggiornati.</p></section>';
}
function approvedClosingAmount(cell,month,current){
 if(month<current)return Number.isFinite(cell?.actual)?cell.actual:null;
 if(!Number.isFinite(cell?.plan))return null;
 if(month>current)return cell.plan;
 return Number.isFinite(cell.actual)?Math.max(cell.plan,cell.actual):null;
}
function approvedPlanProjection(model){
 const projection={income:[],expense:[],net:[]};
 for(const month of model.months){
  const totals={INCOME:0,EXPENSE:0};
  for(const row of model.rows){
   const direction=row.direction,amount=approvedClosingAmount(row.months[month],month,model.current);
   totals[direction]=amount===null||totals[direction]===null?null:totals[direction]+amount;
  }
  const income=totals.INCOME,expense=totals.EXPENSE;
  projection.income.push(income===null?null:round(income));
  projection.expense.push(expense===null?null:round(expense));
  projection.net.push(income===null||expense===null?null:round(income-expense));
 }
 return projection;
}
function planLiquidityEstimate(model,balances,today){
 if(!Array.isArray(balances)||!balances.length)return {reason:"Nessun conto disponibile nel perimetro del Piano."};
 if(balances.some(b=>b.calculated_balance===null||b.calculated_balance===undefined||!Number.isFinite(Number(b.calculated_balance))))return {reason:"Inserisci il saldo iniziale di ogni conto per ricostruire la liquidità."};
 if(!today||today.slice(0,7)!==model.current.slice(0,7))return {reason:"Il mese del Piano e la data attuale non sono allineati: aggiorna i dati."};
 if(model.current>model.approvedEnd)return {reason:"Il Piano è terminato: approva un nuovo Piano per stimare il saldo futuro."};
 if(model.current<model.approvedStart)return {reason:"Il Piano non è ancora iniziato: mancano i flussi tra oggi e l’inizio del Piano."};
 let income=0,expense=0;
 for(const row of model.rows){
  for(const month of model.months.filter(m=>m>=model.current)){
   const entry=row.months[month];
   const closing=approvedClosingAmount(entry,month,model.current);
   if(closing===null)return {reason:"Mancano importi approvati o consuntivi per alcuni mesi o categorie."};
   const remaining=month===model.current?closing-entry.actual:closing;
   if(row.direction==="INCOME")income+=remaining;else if(row.direction==="EXPENSE")expense+=remaining;
  }
 }
 const start=round(balances.reduce((sum,b)=>sum+Number(b.calculated_balance),0));
 return {start,income:round(income),expense:round(expense),end:round(start+income-expense)};
}

const balanceCurrency=new Intl.NumberFormat("it-IT",{style:"currency",currency:"EUR",minimumFractionDigits:2,maximumFractionDigits:2,useGrouping:"always"});
const balanceEur=value=>value===null||value===undefined?"—":balanceCurrency.format(value);
function parseControlBalance(value){
 const raw=String(value).trim().replace(/^−/,"-");
 let canonical;
 if(/^[+-]?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw))canonical=raw.replace(/\./g,"").replace(",",".");
 else if(/^[+-]?\d+\.\d{1,2}$/.test(raw))canonical=raw;
 else return null;
 const n=Number(canonical);
 return Number.isFinite(n)&&Math.abs(n)<Number.MAX_SAFE_INTEGER/100?n:null;
}
function controlLiquiditySummary(model,meta){
 const balances=meta?.balances||[];
 const result=planLiquidityEstimate(model,balances,meta?.balanceToday);
 const reference=Number.isFinite(meta?.balanceOpening)&&model.planTotal!==null?round(meta.balanceOpening+model.planTotal):null;
 const gap=reference!==null&&result.end!==undefined?round(result.end-reference):null;
 const start=balances.length&&balances.every(b=>b.calculated_balance!==null&&b.calculated_balance!==undefined&&Number.isFinite(Number(b.calculated_balance)))?
  round(balances.reduce((sum,b)=>sum+Number(b.calculated_balance),0)):null;
 return '<div class="bf-v8-liquidity-grid"><div><small>Saldo riconciliato al '+esc(meta?.balanceToday||"—")+'</small><strong>'+balanceEur(start)+'</strong></div>'+
  '<div><small>Stima a '+esc(displayMonth(model.approvedEnd))+'</small><strong>'+balanceEur(result.end)+'</strong></div>'+
  '<div><small>Riferimento fine Piano</small><strong>'+balanceEur(reference)+'</strong><small>'+(gap===null?"Saldo di apertura e Piano":balanceEur(gap)+' vs riferimento')+'</small></div></div>'+
  (result.reason||meta?.balanceError?'<p class="bf-control-muted">'+esc(meta?.balanceError||result.reason)+'</p>':"");
}
function controlBalanceDetails(row){
 const recorded=row.balance===null||row.balance===undefined?"Saldo iniziale da registrare":"Registrato: "+balanceEur(row.balance)+" · "+(row.snapshot_date||"—");
 return '<span>'+esc(recorded)+'</span><strong>Saldo ricostruito '+balanceEur(row.calculated_balance)+'</strong>';
}
function renderPlanLiquidity(model,meta){
 const balances=meta?.balances||[],today=meta?.balanceToday||"";
 const forms=balances.map(b=>'<form class="bf-v8-balance-form" data-control-balance-form="'+esc(b.account_id)+'"><h4>'+esc([b.bank,b.account].filter(Boolean).join(" · ")||"Conto")+'</h4>'+
  '<div class="bf-v8-balance-info" data-control-balance-info="'+esc(b.account_id)+'">'+controlBalanceDetails(b)+'</div><div class="bf-v8-balance-fields">'+
  '<label>Saldo rilevato (€)<input name="amount" class="input" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00" required></label>'+
  '<label>Data rilevazione<input name="observedOn" class="input" type="date" max="'+esc(today)+'" value="'+esc(today)+'" required></label>'+
  '<button type="submit" class="btn">Salva saldo</button></div><p data-control-balance-message role="status" aria-live="polite"></p></form>').join("");
 return '<section class="bf-panel bf-v8-liquidity"><div class="bf-control-section-head"><h3>Liquidità dei conti</h3>'+
  '<button type="button" class="btn ghost compact" data-bf-v8-accounts>Dettaglio e saldi ↗</button></div><div data-bf-v8-liquidity-values>'+controlLiquiditySummary(model,meta)+'</div>'+
  '<dialog class="bf-v8-drawer" data-bf-v8-drawer aria-labelledby="bf-v8-drawer-title"><header><div><small>Liquidità · '+esc(today)+'</small><h3 id="bf-v8-drawer-title">Saldi dei conti</h3></div>'+
  '<button type="button" class="btn ghost compact" data-bf-v8-close aria-label="Chiudi dettaglio saldi">×</button></header>'+
  '<div class="bf-v8-drawer-body"><p>Inserisci il saldo contabilizzato a fine giornata per ciascun conto.</p>'+
  (forms||'<p class="bf-control-muted">Nessun conto disponibile nel perimetro del Piano.</p>')+
  '<p class="bf-control-muted">Il saldo a oggi usa la rilevazione più recente e i movimenti importati dalla giornata successiva. La stima usa i flussi residui del Piano economico. Il riferimento di fine Piano somma saldo di apertura e avanzo approvato.</p>'+
  '<div data-bf-v8-liquidity-values>'+controlLiquiditySummary(model,meta)+'</div></div></dialog></section>';
}
function updateControlBalances(meta){
 if(!currentControlMeta||!currentControlModel||!currentControlHost)return;
 Object.assign(currentControlMeta,meta);
 for(const target of currentControlHost.querySelectorAll("[data-bf-v8-liquidity-values]")){
  target.innerHTML=controlLiquiditySummary(currentControlModel,currentControlMeta);
 }
 const byAccount=new Map((meta.balances||[]).map(b=>[String(b.account_id),b]));
 for(const target of currentControlHost.querySelectorAll("[data-control-balance-info]")){
  const balance=byAccount.get(target.dataset.controlBalanceInfo);
  if(balance)target.innerHTML=controlBalanceDetails(balance);
 }
}

const cockpitPreference={scope:"TODAY",metric:"NET",theme:""};
try{const theme=root.localStorage?.getItem("bf-control-theme");if(theme==="day"||theme==="night")cockpitPreference.theme=theme}catch{}
const cockpitTheme=()=>cockpitPreference.theme||(root.matchMedia?.("(prefers-color-scheme: dark)").matches?"night":"day");
const cockpitLimits={eur:25,pct:.10};
function cockpitTone(actual,plan,metric){
 if(actual===null||plan===null)return "neutral";
 const delta=round((actual-plan)*(metric==="EXPENSE"?-1:1));
 const threshold=Math.max(cockpitLimits.eur,Math.abs(plan)*cockpitLimits.pct);
 return delta>=threshold?"good":delta<=-threshold?"bad":"watch";
}
const cockpitIcons={good:"✓",bad:"!",watch:"≈",neutral:"–"};
function cockpitBadge(actual,plan,metric){
 const tone=cockpitTone(actual,plan,metric);
 const labels=metric==="EXPENSE"?{good:"Spese sotto Piano",bad:"Spese sopra Piano"}:{good:"Sopra Piano",bad:"Sotto Piano"};
 const label=labels[tone]||(tone==="watch"?(actual===plan?"In linea":"Entro tolleranza"):"Confronto non disponibile");
 return '<span class="bf-v8-badge '+tone+'"><b aria-hidden="true">'+cockpitIcons[tone]+'</b> '+label+'</span>'+
  (tone==="neutral"?"":'<small class="bf-v8-delta">'+humanDelta(round(actual-plan))+' vs Piano</small>');
}
function cockpitDates(model,month,scope=cockpitPreference.scope){
 const dates=model.months.filter(m=>m>=model.approvedStart&&m<=model.approvedEnd);
 if(scope==="MONTH")return dates.includes(month)?[month]:[];
 return dates.filter(m=>scope==="CLOSED"?m<model.current:m<=model.current);
}
function cockpitMetric(model,month,metric){
 const rows=model.rows.filter(r=>metric==="NET"||r.direction===metric);
 const cells=rows.map(r=>({row:r,cell:r.months[month]}));
 const total=key=>round(cells.reduce((sum,{row,cell})=>sum+(metric==="NET"&&row.direction==="EXPENSE"?-1:1)*num(cell?.[key]),0));
 return {month,
  actual:month<=model.current?total("actual"):null,
  plan:cells.every(({cell})=>cell?.plan!==null&&cell?.plan!==undefined)?total("plan"):null,
  forecast:month<model.current?null:cells.every(({cell})=>cell?.forecastKnown)?total("forecast"):null};
}
function cockpitHeadline(model,month){
 const dates=cockpitDates(model,month),closed=dates.filter(m=>m<model.current);
 const partial=dates.includes(model.current);
 const period=dates.length?(dates.length===1?displayMonth(dates[0]):displayMonth(dates[0])+" – "+displayMonth(dates.at(-1))):"Nessun mese";
 const cards=[["NET","Avanzo economico","↗"],["FORECAST","Avanzo a fine Forecast","→"],["INCOME","Entrate","↓"],["EXPENSE","Uscite","↑"]];
 return '<div class="bf-v8-kpis">'+cards.map(([metric,title,icon])=>{
  const future=metric==="FORECAST",basis=future?"NET":metric;
  const list=(future?model.months:dates).map(m=>cockpitMetric(model,m,basis));
  const combine=(items,key)=>items.length&&items.every(x=>x[key]!==null)?round(items.reduce((n,x)=>n+x[key],0)):null;
  const actual=future?combine(list.map(x=>({value:x.month<model.current?x.actual:x.forecast})),"value"):combine(list,"actual");
  const plan=combine(list,"plan");
  const closedList=future?[]:closed.map(m=>cockpitMetric(model,m,basis));
  const closedActual=combine(closedList,"actual"),closedPlan=combine(closedList,"plan");
  const alternate=partial&&!future&&closedActual!==null&&closedPlan!==null;
  const comparePlan=partial&&!future?closedPlan:plan;
  const compareActual=partial&&!future?closedActual:actual;
  const reference=future?'Previsione a '+displayMonth(model.approvedEnd)+' · Avanzo Piano approvato '+eur(plan):
   period+(partial?' · parziale':' · Piano '+eur(plan));
  return '<article class="bf-v8-kpi '+(future?"forecast":metric==="NET"?"hero":"")+'"><span class="bf-v8-kpi-label"><b aria-hidden="true">'+icon+'</b> '+title+(metric==="NET"?infoButton("outcome"):future?infoButton("deviation"):"")+'</span><strong>'+eur(actual)+'</strong><p>'+esc(reference)+'</p><div class="bf-v8-status">'+
   (alternate?'<small>Confronto sui mesi chiusi · Piano '+eur(closedPlan)+'</small>':"")+
   (partial&&!future&&!alternate?'<span class="bf-v8-badge neutral">Mese aperto · confronto a fine mese</span>':cockpitBadge(compareActual,comparePlan,basis))+'</div></article>';
 }).join("")+'</div>';
}
function cockpitControls(model,month){
 const scope=[["TODAY","A oggi"],["CLOSED","Ultimo mese chiuso"],["MONTH","Singolo mese"]];
 return '<div class="bf-v8-top-controls"><div class="bf-v8-segments" aria-label="Periodo di analisi">'+scope.map(([value,label])=>
  '<button type="button" data-bf-v8-scope="'+value+'" aria-pressed="'+(value===cockpitPreference.scope)+'">'+label+'</button>').join("")+'</div>'+
  (cockpitPreference.scope==="MONTH"?'<label>Mese <select data-bf-v8-month>'+model.months.map(m=>'<option value="'+m+'"'+(m===month?' selected':'')+'>'+esc(displayMonth(m))+(m===model.current?' · in corso':m>model.current?' · futuro':'')+'</option>').join("")+'</select></label>':"")+
  '<div class="bf-v8-segments" aria-label="Tema del Controllo">'+[["day","☀ Giorno"],["night","☾ Notte"]].map(([value,label])=>
   '<button type="button" data-bf-v8-theme="'+value+'" aria-pressed="'+(cockpitTheme()===value)+'">'+label+'</button>').join("")+'</div></div>';
}
function cockpitRanking(model,month){
 const dates=cockpitDates(model,month).filter(m=>m<model.current);
 const deltas=dates.length?model.rows.filter(r=>r.direction==="EXPENSE").flatMap(row=>{
  const items=dates.map(m=>row.months[m]);
  if(items.some(c=>c?.plan===null||c?.plan===undefined))return [];
  return [{row,delta:round(items.reduce((sum,c)=>sum+c.actual-c.plan,0))}];
 }):[];
 const rank=(better)=>deltas.filter(x=>better?x.delta<0:x.delta>0).sort((a,b)=>better?a.delta-b.delta:b.delta-a.delta).slice(0,5);
 const list=(better)=>'<div><h4 class="bf-v8-badge '+(better?"good":"bad")+'">'+(better?"✓ Migliori 5":"! Peggiori 5")+'</h4>'+
  (rank(better).map(({row,delta})=>'<button type="button" class="bf-v8-rank" data-bf-v8-rank="'+esc(row.id)+'"><span>'+esc(row.name)+'</span><strong>'+humanDelta(delta)+'</strong></button>').join("")||'<p class="bf-control-muted">Nessuna voce</p>')+'</div>';
 const label=dates.length?"Categorie L2 · fino a "+displayMonth(dates.at(-1)):"Il confronto richiede un mese chiuso";
 return '<section class="bf-panel bf-v8-ranking"><h3>Scostamenti di spesa</h3><p class="bf-control-muted">'+esc(label)+'</p><div class="bf-v8-ranking-grid">'+list(false)+list(true)+'</div><button type="button" class="btn ghost compact" data-bf-v8-board>Apri tabellone categorie ↓</button></section>';
}
function cockpitOverview(model,month){
 const cards=model.months.map(m=>{
  const {actual,plan,forecast}=cockpitMetric(model,m,"NET");
  const tone=m<model.current?cockpitTone(actual,plan,"NET"):"neutral";
  const detail=m<model.current&&plan!==null?humanDelta(round(actual-plan)):m===model.current?"Parziale":"Stima";
  return '<button type="button" class="bf-v8-month '+tone+'" data-bf-v8-tile="'+m+'" aria-pressed="'+(m===month&&cockpitPreference.scope==="MONTH")+'"><span>'+esc(displayMonth(m))+' <b aria-hidden="true">'+cockpitIcons[tone]+'</b></span><strong>'+eur(m>model.current?forecast:actual)+'</strong><small>'+detail+'</small></button>';
 }).join("");
 const choices=(attr,values,current)=>'<div class="bf-v8-segments">'+values.map(([value,label])=>'<button type="button" '+attr+'="'+value+'" aria-pressed="'+(value===current)+'">'+label+'</button>').join("")+'</div>';
 return '<div class="bf-v8-overview"><section class="bf-panel bf-v8-chart-panel"><div class="bf-control-section-head"><h3>Andamento dei KPI</h3><div class="bf-control-buttons">'+
  choices("data-bf-v8-metric",[["NET","Avanzo"],["INCOME","Entrate"],["EXPENSE","Uscite"]],cockpitPreference.metric)+
  choices("data-bf-control-chart-scope",[["MONTH","Mensile"],["CUMULATIVE","Cumulato"]],controlUi.chartScope)+'</div></div>'+
  '<div class="bf-v8-chart"><canvas data-bf-v8-chart role="img" aria-label="Andamento di Consuntivo, Piano e Forecast"></canvas></div><div class="bf-control-muted">Avanzo mensile rispetto al Piano · ✓ favorevole · ≈ in tolleranza · ! sfavorevole</div><div class="bf-v8-months">'+cards+'</div>'+
  '<p class="bf-control-muted">Il mese aperto mostra il consuntivo parziale e il Piano dell’intero mese. Lo scostamento è evidenziato sui mesi chiusi. Semaforo da ±10%, con scarto minimo di 25 €.</p></section>'+
  cockpitRanking(model,month)+'</div>';
}

let cockpitChart=null;
function drawCockpitChart(host,model){
 if(cockpitChart){cockpitChart.destroy();cockpitChart=null}
 const canvas=host?.querySelector?.("[data-bf-v8-chart]"),Ctor=root.Chart;
 if(!canvas?.getContext||!Ctor)return;
 const metric=cockpitPreference.metric,night=cockpitTheme()==="night";
 const cumulative=controlUi.chartScope==="CUMULATIVE";
 const data=model.months.map(m=>cockpitMetric(model,m,metric));
 const actual=data.map(x=>x.actual),plan=data.map(x=>x.plan);
 const forecast=data.map(x=>x.month<model.current?x.actual:x.forecast);
 const acc=list=>{let total=0,missing=false;return list.map(n=>{if(n===null)missing=true;if(missing)return null;total=round(total+n);return total})};
 const cumulActual=acc(actual),cumulPlan=acc(plan),cumulForecast=acc(forecast);
 const ink=night?"#dceaff":"#28445d",planned=night?"#a8b7cc":"#667994",future=night?"#a9b9ff":"#5063bf";
 const note=night?"#c3d0e6":"#52637b",grid=night?"#344761":"#e0e7f2";
 const fills=night?{bad:"#974b62",watch:"#886b31",good:"#397a65",neutral:"#435778"}:
  {bad:"#ee9da9",watch:"#f3d37e",good:"#9bd3bb",neutral:"#bac8d8"};
 const legend=[["Consuntivo",ink],["Piano",planned],["Forecast",future]];
 const line=(i,values,dash=[])=>({type:"line",label:legend[i][0],data:values,borderColor:legend[i][1],backgroundColor:legend[i][1],borderDash:dash,pointRadius:2,spanGaps:false});
 const forecastStart=data.findIndex(x=>x.month>=model.current);
 const forecastCumulative=cumulForecast.map((n,i)=>forecastStart<0||i<forecastStart-1?null:n);
 const monthlyForecast=data.map(x=>x.forecast);
 const bar=(label,values,color)=>({type:"bar",label,data:values,backgroundColor:color,grouped:false,maxBarThickness:26});
 const compare=data.map((x,i)=>x.month<model.current&&x.actual!==null&&x.plan!==null?[plan[i],actual[i]]:null);
 const statusColors=data.map(x=>fills[cockpitTone(x.actual,x.plan,metric)]);
 const monthly=[
  {...bar("Scostamento",compare,statusColors),order:0},
  {...line(1,plan,[3,3]),showLine:false,pointStyle:"line",pointRadius:10,pointBorderWidth:2,order:1},
  {...bar("Consuntivo",actual,ink),maxBarThickness:18,order:3},
  {...bar("Forecast",monthlyForecast,future),maxBarThickness:10,order:2}
 ];
 const band={id:"bf-cockpit-gap",beforeDatasetsDraw(chart){
  if(!cumulative)return;
  const scale=chart.scales.y,positions=chart.getDatasetMeta(0).data,ctx=chart.ctx;
  if(!scale||!positions)return;
  const interpolate=(a,b,t)=>a+(b-a)*t;
  for(let i=1;i<data.length&&data[i].month<model.current;i++){
   const a0=cumulActual[i-1],a1=cumulActual[i],p0=cumulPlan[i-1],p1=cumulPlan[i];
   if([a0,a1,p0,p1].some(v=>v===null)||!positions[i-1]||!positions[i])continue;
   const d0=a0-p0,d1=a1-p1,r=cockpitLimits.pct,m=cockpitLimits.eur;
   const boundaries=[[d0,d1],[d0-m,d1-m],[d0+m,d1+m],[d0-r*p0,d1-r*p1],[d0+r*p0,d1+r*p1]];
   const cuts=[0,...new Set(boundaries.map(([a,b])=>-a/(b-a)).filter(t=>t>0&&t<1)),1].sort((a,b)=>a-b);
   for(let j=1;j<cuts.length;j++){
    const start=cuts[j-1],end=cuts[j],mid=(start+end)/2;
    const x=t=>interpolate(positions[i-1].x,positions[i].x,t);
    const y=(a,b,t)=>scale.getPixelForValue(interpolate(a,b,t));
    ctx.beginPath();ctx.moveTo(x(start),y(a0,a1,start));ctx.lineTo(x(end),y(a0,a1,end));
    ctx.lineTo(x(end),y(p0,p1,end));ctx.lineTo(x(start),y(p0,p1,start));ctx.closePath();
    ctx.fillStyle=fills[cockpitTone(interpolate(a0,a1,mid),interpolate(p0,p1,mid),metric)];ctx.fill();
   }
  }
 }};
 cockpitChart=new Ctor(canvas.getContext("2d"),{type:cumulative?"line":"bar",plugins:[band],
  data:{labels:data.map(x=>displayMonth(x.month)),datasets:cumulative?
   [line(0,cumulActual),line(1,cumulPlan,[3,3]),line(2,forecastCumulative,[6,4])]:monthly},
  options:{responsive:true,maintainAspectRatio:false,animation:false,interaction:{mode:"index",intersect:false},
   plugins:{legend:{position:"bottom",labels:{color:note,usePointStyle:true,filter:item=>item.text!=="Scostamento"}},
    tooltip:{filter:item=>item.dataset.label!=="Scostamento",callbacks:{label:item=>{
     const partial=item.dataset.label==="Consuntivo"&&data[item.dataIndex]?.month===model.current;
     return item.dataset.label+(partial?" (parziale)":"")+": "+eur(item.parsed.y);
    }}}},
   scales:{x:{grid:{display:false},ticks:{color:note,maxRotation:0}},y:{beginAtZero:true,grid:{color:grid},ticks:{color:note,callback:v=>eur(v)}}}
  }
 });
}
function cockpitTrend(model){
 const closed=model.months.filter(m=>m<model.current);
 let baselines=0;
 const signals=model.rows.filter(r=>r.direction==="EXPENSE").flatMap(row=>{
  const points=closed.map(month=>{
   const cell=row.months[month];
   return Number.isFinite(cell?.plan)&&Number.isFinite(cell.actual)?{
    month,expected:cell.plan,actual:cell.actual,gap:round(cell.actual-cell.plan)
   }:null;
  });
  if(points.filter(Boolean).length>=3)baselines++;
  const scan=(size,minimum,hits)=>{
   const items=points.slice(-size);
   if(items.length<size||items.some(x=>x===null))return null;
   const delta=round(items.reduce((sum,x)=>sum+x.gap,0)),sign=Math.sign(delta);
   const target=round(items.reduce((sum,x)=>sum+x.expected,0));
   return Math.abs(delta)>=Math.max(minimum,Math.abs(target)*.10)&&items.filter(x=>Math.sign(x.gap)===sign&&Math.abs(x.gap)>=Math.max(25,Math.abs(x.expected)*.12)).length>=hits?
    {items,delta,target}:null;
  };
  const lastThree=points.slice(-3);
  const detected=scan(3,100,3)||scan(6,150,4);
  const weak=lastThree.length===3&&lastThree.every(x=>x&&x.gap!==0&&Math.sign(x.gap)===Math.sign(lastThree[0]?.gap))?
   round(lastThree.reduce((sum,x)=>sum+x.gap,0)):0;
  if(!detected&&Math.abs(weak)<25)return [];
  const evidence=detected||{items:lastThree,delta:weak};
  const programmed=/PROGRAM|PLANNED|EXCEPTION/i.test(row.temporality);
  const nature=String(row.nature).toUpperCase();
  const classification=evidence.delta<0?"cushion":!detected||programmed?"monitor":
   ["D","DISCRETIONARY"].includes(nature)?"act":["N","NECESSARY"].includes(nature)?"check":"monitor";
  const months=model.months.filter(m=>m>model.current);
  const known=model.months.every(m=>Number.isFinite(row.months[m]?.plan));
  const historical=closed.reduce((n,m)=>n+row.months[m].actual,0);
  const open=approvedClosingAmount(row.months[model.current],model.current,model.current);
  const amount=known&&open!==null&&months.length?
   round(model.months.reduce((sum,m)=>sum+row.months[m].plan,0)-historical-open):null;
  return [{row,...evidence,classification,amount,months:months.length}];
 });
 return {closed:closed.length,baselines,signals};
}
function renderCockpitTrend(model){
 const {closed,baselines,signals}=cockpitTrend(model);
 const groups=[["act","! Intervenire sulle discrezionali"],["check","≈ Approfondire le necessarie"],["cushion","✓ Margine potenziale"],["monitor","Da monitorare"]];
 const explain=closed<3?"Servono almeno tre mesi chiusi.":!baselines?"Mancano importi a Piano per i mesi da valutare.":!signals.length?"Nessun andamento persistente nelle categorie confrontabili.":"";
 return '<section class="bf-panel bf-v8-signals"><h3>Segnali di tendenza</h3><p class="bf-control-muted">Confronto con il Piano approvato sui mesi chiusi.</p>'+
 (explain?'<p class="bf-control-muted">'+esc(explain)+'</p>':groups.map(([kind,title])=>{
  const rows=signals.filter(x=>x.classification===kind).sort((a,b)=>Math.abs(b.delta)-Math.abs(a.delta));
  const color={act:"bad",check:"watch",cushion:"good",monitor:"neutral"}[kind];
  if(!rows.length)return "";
  return '<h4 class="bf-v8-badge '+color+'">'+title+'</h4>'+rows.map(s=>{
   const action=kind==="cushion"?"Verifica se il margine è disponibile o deriva da spese rinviate.":
    kind==="monitor"?"Verifica il calendario degli impegni e l’aggiornamento degli import.":"Verifica i costi e gli impegni prima di rivedere il Piano.";
   const budget=(kind==="act"||kind==="check")&&s.amount!==null?
    (s.amount<0?'<p>Il budget del Piano è già superato di '+money(Math.abs(s.amount))+' includendo la chiusura del mese in corso.</p>':
     '<p><strong>'+money(Math.floor(s.amount/s.months))+'/mese</strong> per rientrare nel Piano, nei '+s.months+' mesi ancora da iniziare, considerando il residuo stimato del mese aperto.</p>'):"";
   return '<details><summary><strong>'+esc(s.row.l1Name+" / "+s.row.name)+'</strong> · '+humanDelta(s.delta)+'</summary><p>'+
    s.items.map(x=>esc(displayMonth(x.month))+" "+humanDelta(x.gap)).join(" · ")+'</p><p>'+action+'</p>'+budget+'</details>';
  }).join("");
 }).join(""))+'</section>';
}
function renderExtended(host,model){
 if(!host||!model||model.error){if(host)host.innerHTML='<p class="bf-control-notice">'+esc(model?.error||"Dati assenti")+'</p>';return}
 const sm=showMonth(model,controlUi.month);
 controlUi.month=sm.month;
 const label="Piano approvato · "+displayMonth(model.approvedStart)+" – "+displayMonth(model.approvedEnd);
 const closed=sm.month<model.current;
 const coveragePct=model.coverage.expected?Math.round(100*model.coverage.approved/model.coverage.expected):0;
 const buttons='<div class="bf-control-buttons">'+
  ["SUMMARY","CATEGORIES","FLOWS"].map((v,i)=>'<button type="button" data-bf-control-tab="'+v+'" class="btn compact '+(controlUi.tab===v?'':'ghost')+'">'+["Sintesi","Categorie","Flussi del Piano"][i]+'</button>').join('')+'</div>';
 const select='<span class="bf-control-muted">Periodo del Piano approvato</span>';
 const sensitivity='<div class="bf-control-sensitivity"><label for="bfControlSensitivity">Avvisi</label>'+
  '<select id="bfControlSensitivity" data-bf-control-sensitivity aria-label="Sensibilità dei warning">'+
  [["HIGH","Alta"],["STANDARD","Standard"],["LOW","Bassa"]].map(([val,label])=>
   '<option value="'+val+'"'+(controlUi.sensitivity===val?' selected':'')+'>'+label+'</option>').join('')+
  '</select>'+infoButton("sensitivity")+'</div>';
 const partial=model.coverage.missing>0;
 const monthlyResidue=closed?"—":sm.missing?"Parziale "+money(sm.planExpense-sm.actualExpense):money(sm.planExpense-sm.actualExpense);


 const elapsed=controlMonthProgress(sm.month,model.freshness?.as_of_date);
 const hero=cockpitHeadline(model,sm.month);
 const progressText=sm.month===model.current?"Mese in corso":sm.month<model.current?"Mese chiuso":"Mese futuro";
 const freshness='<section class="bf-v828-freshness"><div><b>'+progressText+' · '+elapsed+'% trascorso</b>'+
  '<span>Confronta questa percentuale con l’avanzamento del Piano: non indica da sola se sei sopra o sotto budget.</span></div>'+
  '<div class="bf-v828-freshness-banks">'+controlBankFreshness(model)+'</div>'+infoButton("freshness")+'</section>';
 const targetQuality=partial?'<p class="bf-control-notice"><strong>Attenzione:</strong> alcuni obiettivi mensili non risultano approvati. I valori mancanti restano non confrontabili.</p>':'';
 const stageNotice='<p class="bf-control-notice"><strong>Controllo operativo:</strong> il confronto del singolo mese è informativo, non un warning. I segnali cumulati iniziano dopo almeno tre mesi chiusi dal primo mese del Piano. Nel mese aperto il Consuntivo è parziale e il sotto Piano non equivale a risparmio definitivo.</p>';
 const top='<div class="bf-control-header"><div><h2>Controllo · '+esc(label)+'</h2>'+
  '<p>Piano approvato V'+esc(model.revision)+' · Consuntivi importati · Forecast tecnico</p></div>'+
  '<button class="btn compact ghost" data-bf-control-reload>↻ Aggiorna dati</button></div>'+
  '<div class="bf-control-controls">'+select+buttons+'</div>'+
  (controlUi.tab==="SUMMARY"?cockpitControls(model,sm.month)+hero+freshness+targetQuality+cockpitOverview(model,sm.month)+renderPlanLiquidity(model,currentControlMeta):stageNotice+targetQuality);
 const tiles=model.series.map(m=>controlTimelineMetric(model,m.month));
 const signed=n=>n===null?"—":(n>0?"+":"")+money(n);
 const monthMenu='<div class="bf-months-block">'+sectionHeading("Piano e Consuntivo · mese per mese","months")+
  '<p class="bf-control-muted">Sopra/Sotto Piano sono gli scostamenti delle <b>uscite L2</b>, non del saldo. Cumulati economici dal primo mese del Piano approvato, anche se precedente al periodo visualizzato. Consuntivo del mese aperto parziale, futuri senza consuntivo.</p>'+
  '<div class="bf-month-strip bf-v831-months" aria-label="Piano e Consuntivo mese per mese">'+model.series.map((m,i)=>{
   const t=tiles[i],future=m.month>model.current,open=m.month===model.current,stat=t.expenseMonth;
   const delta=t.actualCumulativeNet===null||t.planCumulativeNet===null?null:round(t.actualCumulativeNet-t.planCumulativeNet);
   return '<button type="button" data-bf-control-month="'+m.month+'" aria-pressed="'+(m.month===sm.month)+'" class="'+(m.month===sm.month?'active ':'')+'bf-month-neutral" title="Saldo economico mensile e cumulato">'+
    '<span>'+esc(displayMonth(m.month))+(open?' <em>parziale</em>':future?' <em>futuro</em>':'')+'</span>'+
    '<div class="bf-v831-tile-pair"><small>Saldo Piano</small><strong>'+eur(t.planMonthNet)+'</strong></div>'+
    (future?'<small class="bf-v831-future-note">Consuntivo non ancora disponibile</small>':
     '<div class="bf-v831-tile-pair"><small>Saldo Cons.</small><b>'+eur(t.actualMonthNet)+'</b></div>'+
     '<div class="bf-v831-tile-deviations"><span>Sopra '+(stat.comparable?eur(stat.aboveAmount):"—")+'</span>'+
     '<span>Sotto '+(stat.comparable?eur(stat.belowAmount):"—")+'</span></div>'+'<small class="bf-v831-tile-spend-net '+(stat.netEffect>.005?'positive':stat.netEffect<-.005?'negative':'')+'">Netto spese '+(stat.comparable?signed(stat.netEffect):"—")+'</small>')+
    '<div class="bf-v831-tile-cumulative"><small>Cumulato Piano</small><b>'+eur(t.planCumulativeNet)+'</b>'+
    (!future?'<small>Cumulato Cons.</small><b>'+eur(t.actualCumulativeNet)+'</b>'+
      (delta!==null?'<small>Δ cumulato '+signed(delta)+'</small>':''):'')+
    '</div></button>';
  }).join('')+'</div></div>';
 let panel='';
 if(controlUi.tab==="SUMMARY"){
  panel=renderCockpitTrend(model)+renderNatureProgress(model,sm.month)+renderControlBoard(model,sm.month)+renderBoardCategoryGraphs(model,sm.month)+
   renderCumulativeSignals(model)+renderExpenseTracking(model,sm.month)+technicalDetails(model);
 }else if(controlUi.tab==="CATEGORIES"){
  const table='<div class="bf-control-overflow"><table class="bf-control-table bf-control-detail"><thead><tr><th>Categoria L1 / L2</th><th>Budget Piano</th><th>Consuntivo registrato</th><th>Residuo</th><th>Stato target</th></tr></thead><tbody>'+
   tableMonth(model,sm.month)+'</tbody></table></div>';
  panel='<section class="bf-panel"><div class="bf-control-section-head">'+sectionHeading("Dettaglio per categoria · "+displayMonth(sm.month),"categories")+'<div class="bf-control-buttons">'+
   ["EXPENSE","INCOME"].map((v,i)=>'<button class="btn compact '+(controlUi.direction===v?'':'ghost')+'" data-bf-control-direction="'+v+'">'+['Uscite','Entrate'][i]+'</button>').join('')+
   '<button class="btn compact ghost" data-bf-control-risk-filter="'+(controlUi.onlyRisks?'ALL':'RISK')+'">'+(controlUi.onlyRisks?'Mostra tutte':'Solo oltre budget')+'</button>'+
   '<button class="btn compact ghost" data-bf-control-sort="'+(controlUi.sort==="IMPACT"?'NAME':'IMPACT')+'">Ordine: '+(controlUi.sort==="IMPACT"?'spesa oltre budget':'nome')+'</button></div></div>'+
   table+'<p class="bf-control-muted">Espandi una L1 e seleziona una L2 per vedere Piano e consuntivo mensile. Il residuo è budget non ancora utilizzato: non è liquidità bancaria. Nei mesi futuri il consuntivo non è disponibile.</p></section>'+categoryTimeline(model);
 }else{
  let cumulativePlan=0,completeCumulative=true;
  panel='<section class="bf-panel">'+sectionHeading("Flussi economici del Piano · "+label,"flows")+
   '<div class="bf-control-visual bf-control-visual-short"><canvas data-bf-control-chart="flows" role="img" aria-label="Saldo mensile economico previsto dal Piano approvato"></canvas></div>'+
   '<div class="bf-control-overflow"><table class="bf-control-table bf-control-timeline"><thead><tr><th>Mese</th><th>Entrate Piano</th><th>Uscite Piano</th><th>Saldo Piano</th><th>Cumulato Piano*</th><th>Consuntivo mese**</th><th>Copertura target</th></tr></thead><tbody>'+
   model.series.map(m=>{
    if(m.planNet===null)completeCumulative=false;
    if(completeCumulative)cumulativePlan=round(cumulativePlan+m.planNet);
    const actual=m.month===model.current?money(round(m.actualIncome-m.actualExpense)):'—';
    return '<tr><td><button class="bf-tree-toggle" data-bf-control-month="'+m.month+'">'+esc(displayMonth(m.month))+'</button></td>'+
    '<td>'+eur(m.planIncome)+'</td><td>'+eur(m.planExpense)+'</td><td>'+eur(m.planNet)+'</td>'+
    '<td>'+eur(completeCumulative?cumulativePlan:null)+'</td><td>'+actual+'</td>'+
    '<td>'+(m.active?(m.missing?'<span class="bf-status bf-status-provisional">'+m.missing+' obiettivi mancanti</span>':'<span class="bf-status bf-status-approved">Approvato</span>'):'Consuntivo')+'</td></tr>';
   }).join('')+'</tbody></table></div>'+
   '<p class="bf-control-muted">* Cumulato dei saldi del Piano, a partire convenzionalmente da zero: non è la giacenza dei conti. ** Per il mese corrente sono mostrati solo i movimenti registrati, senza proiezioni automatiche.</p></section>';

 }
 if(host.dataset)host.dataset.bfV8Theme=cockpitTheme();
 host.innerHTML=top+(controlUi.tab==="SUMMARY"?panel:monthMenu+panel);
 drawCockpitChart(host,model);
 drawControlChart(host,model);
 drawExpenseCharts(host,model);
 drawBoardCategoryGraphs(host,model,sm.month);
 drawCategoryChart(host,model);
}
function periodRiskTable(model){
 const items=model.rows.filter(r=>r.direction==="EXPENSE").map(r=>{
  const cells=model.months.filter(m=>m>=model.current).map(m=>r.months[m])
   .filter(c=>c.plan!==null&&c.forecast!==null);
  return {...r,totalDelta:round(cells.reduce((n,c)=>n+c.delta,0)),months:cells.length};
 }).filter(r=>r.totalDelta<-.005).sort((a,b)=>a.totalDelta-b.totalDelta).slice(0,8);
 if(!items.length)return '<p class="bf-control-muted">Nessuna differenza tecnica negativa nelle categorie con target approvato.</p>';
 return '<div class="bf-control-overflow"><table class="bf-control-table"><thead><tr><th>Categoria</th><th>Mesi confrontabili</th><th>Impatto periodo</th></tr></thead><tbody>'+
  items.map(r=>'<tr><td>'+esc(r.l1Name)+' / '+esc(r.name)+'</td><td>'+r.months+'</td><td class="bf-negative">'+humanDelta(r.totalDelta)+'</td></tr>').join('')+
 '</tbody></table></div><p class="bf-control-muted">Somma dei soli mesi con target esplicitamente approvato e forecast disponibile; le categorie senza target non vengono confrontate.</p>';
}
function riskTable(items){
 if(!items.length)return '<p class="bf-control-muted">Nessuna categoria di uscita mostra differenze tecniche negative significative nel mese selezionato.</p>';
 return '<div class="bf-control-overflow"><table class="bf-control-table"><thead><tr><th>Categoria</th><th>Piano</th><th>Proiezione tecnica</th><th>Δ sul risultato</th></tr></thead><tbody>'+
  items.slice(0,12).map(r=>'<tr><td>'+esc(r.l1Name)+' / '+esc(r.name)+'</td><td>'+money(r.metric.plan)+'</td><td>'+money(r.metric.forecast)+'</td><td class="bf-negative">'+humanDelta(r.metric.delta)+'</td></tr>').join('')+'</tbody></table></div>';
}
function renderTracking(host,approved,live,meta){
 if(currentControlModel?.current&&currentControlModel.current!==live?.expense?.current_month)controlUi.month=null;
 currentControlHost=host;currentControlRecord=approved;currentControlLive=live;currentControlMeta=meta;
 const result=buildControl(approved,live,meta,controlUi.period);
 currentControlModel=result;
 return renderExtended(host,result);
}
function handleControlClick(e){
 if(!currentControlHost)return false;
 const target=e.target;
 const theme=target?.closest?.("button[data-bf-v8-theme]");
 const scope=target?.closest?.("[data-bf-v8-scope]");
 const metric=target?.closest?.("[data-bf-v8-metric]");
 const tile=target?.closest?.("[data-bf-v8-tile]");
 const rank=target?.closest?.("[data-bf-v8-rank]");
 const drawer=currentControlHost.querySelector?.("[data-bf-v8-drawer]");
 if(target?.closest?.("[data-bf-v8-accounts]")&&drawer?.showModal){if(!drawer.open)drawer.showModal();return true}
 if(target?.closest?.("[data-bf-v8-close]")&&drawer?.close){drawer.close();return true}
 if(target?.closest?.("[data-bf-v8-board]")){
  currentControlHost.querySelector?.(".bf-v829-board")?.scrollIntoView?.({behavior:"smooth",block:"start"});return true;
 }
 if(theme||scope||metric||tile||rank){
  const button=theme||scope||metric||tile||rank;
  const attribute=theme?"data-bf-v8-theme":scope?"data-bf-v8-scope":metric?"data-bf-v8-metric":tile?"data-bf-v8-tile":"data-bf-v8-rank";
  const value=button.getAttribute(attribute);
  if(theme){
   cockpitPreference.theme=value;
   try{root.localStorage?.setItem("bf-control-theme",value)}catch{}
  }else if(scope)cockpitPreference.scope=value;
  else if(metric)cockpitPreference.metric=value;
  else if(tile){cockpitPreference.scope="MONTH";controlUi.month=value;boardMovementSeq++;boardMovements=null;}
  else {
   const row=currentControlModel.rows.find(r=>r.id===value);
   if(row){controlUi.boardDirection=row.direction;controlUi.categoryGraphL1=row.l1Id+"|"+row.l1Name;controlUi.categoryGraphL2=row.id;}
  }
  renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);
  if(rank)currentControlHost.querySelector?.("[data-bf-category-graph-l2]")?.scrollIntoView?.({behavior:"smooth",block:"center"});
  else Array.from(currentControlHost.querySelectorAll?.("["+attribute+"]")||[]).find(el=>el.getAttribute(attribute)===value)?.focus?.({preventScroll:true});
  return true;
 }
 const closeMovements=e.target?.closest?.("[data-bf-control-close-movements]");
 if(closeMovements){boardMovementSeq++;boardMovements=null;renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);return true}
 const movementButton=e.target?.closest?.("[data-bf-control-board-movements]");
 if(movementButton){void openBoardMovements(movementButton.getAttribute("data-bf-control-board-movements"));return true}
 const jump=e.target?.closest?.("[data-bf-control-open-risk]");
 if(jump){
  const id=decodeURIComponent(jump.getAttribute("data-bf-control-open-risk")||"");
  const category=currentControlModel?.rows?.find(r=>r.id===id);
  if(!category)return false;
  controlUi.tab="CATEGORIES";controlUi.direction=category.direction;controlUi.onlyRisks=false;
  controlUi.selectedCategory=id;
  controlUi.expanded[category.l1Id+"|"+category.l1Name]=true;
  renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);
  currentControlHost.querySelector?.(".bf-control-category-timeline")?.scrollIntoView?.({behavior:"smooth",block:"start"});
  return true;
 }
 const help=e.target?.closest?.("[data-bf-control-help]");
 if(help){
  const id=help.getAttribute("data-bf-control-help");
  if(!Object.prototype.hasOwnProperty.call(controlHelp,id))return false;
  controlUi.openHelp=controlUi.openHelp===id?null:id;
  renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);
  currentControlHost.querySelector?.('[data-bf-control-help="'+id+'"]')?.focus?.();
  return true;
 }
 if(e.target?.closest?.("[data-bf-control-help-close]")){
  controlUi.openHelp=null;
  renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);
  return true;
 }
 const attr=[
  ["data-bf-control-board-sort-l1","boardSortL1"],
  ["data-bf-control-board-sort-l2","boardSortL2"],
  ["data-bf-control-board-l1","boardSelectL1"],
  ["data-bf-control-board-clear-l1","boardClearL1"],
  ["data-bf-control-board-view","boardView"],
  ["data-bf-control-board-scope","boardScope"],
  ["data-bf-control-chart-scope","chartScope"],
  ["data-bf-control-board-expand-all","boardExpandAll"],
  ["data-bf-control-board-expand","boardExpand"],
  ["data-bf-control-board-sort","boardSort"],
  ["data-bf-control-board-direction","boardDirection"],
  ["data-bf-control-board-nature","boardNature"],
  ["data-bf-control-tab","tab"],
  ["data-bf-control-mode","mode"],
  ["data-bf-control-mode-more","modeMore"],
  ["data-bf-control-period","period"],
  ["data-bf-control-month","month"],
  ["data-bf-control-direction","direction"],
  ["data-bf-control-expand","expand"],
  ["data-bf-control-category","category"],
  ["data-bf-control-risk-filter","risk"],
  ["data-bf-control-sort","sort"]
 ];
 for(const [name,field] of attr){
  const el=e.target?.closest?.("["+name+"]");if(!el)continue;
  const value=el.getAttribute(name);
  if(["month","period","boardScope","boardDirection"].includes(field)){boardMovementSeq++;boardMovements=null}
  if(field==="boardView"){controlUi.boardView=value;controlUi.boardFocusL1=null;}
  else if(field==="boardSelectL1"){controlUi.boardView="L1_L2";controlUi.boardFocusL1=decodeURIComponent(value);controlUi.boardL2Sort="NAME";controlUi.boardL2SortAscending=true;}
  else if(field==="boardClearL1"){controlUi.boardFocusL1=null;}
  else if(field==="boardSortL1"||field==="boardSortL2"){
   const prefix=field==="boardSortL1"?"boardL1":"boardL2";
   const key=prefix+"Sort",asc=prefix+"SortAscending";
   if(controlUi[key]===value)controlUi[asc]=!controlUi[asc];
   else{controlUi[key]=value;controlUi[asc]=["NAME","L1NAME","nature"].includes(value);}
  }
  else if(field==="boardScope"){controlUi.boardScope=value;}
  else if(field==="boardExpandAll"){
   controlUi.boardExpanded={};
   if(value==="ALL")for(const r of currentControlModel?.rows||[])if(r.direction===controlUi.boardDirection)
     controlUi.boardExpanded[r.l1Id+"|"+r.l1Name]=true;
  }else if(field==="boardExpand"){
   const id=decodeURIComponent(value);
   if(controlUi.boardView==="L1"){controlUi.boardView="L1_L2";controlUi.boardExpanded[id]=true;}
   else controlUi.boardExpanded[id]=!controlUi.boardExpanded[id];
  }else if(field==="boardSort"){
   if(controlUi.boardSort===value)controlUi.boardSortAscending=!controlUi.boardSortAscending;
   else {controlUi.boardSort=value;controlUi.boardSortAscending=value==="NAME"||value==="nature";}
  }
  else if(field==="boardDirection"){controlUi.boardDirection=value;controlUi.boardNature="ALL";controlUi.boardFocusL1=null;}
  else if(field==="boardNature"){controlUi.boardNature=value;}
  else if(field==="modeMore")controlUi.modeShowAll=value==="ALL";
  else if(field==="mode"){controlUi.mode=value;controlUi.modeShowAll=false}
  else if(field==="expand"){const key=decodeURIComponent(value);controlUi.expanded[key]=!controlUi.expanded[key]}
  else if(field==="category")controlUi.selectedCategory=value==="CLOSE"?null:value;
  else if(field==="risk")controlUi.onlyRisks=value==="RISK";
  else controlUi[field]=value;
  renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);
  return true;
 }
 return false;
}

function handleControlChange(e){
 const month=e.target?.closest?.("[data-bf-v8-month]");
 if(month&&currentControlHost){controlUi.month=month.value;boardMovementSeq++;boardMovements=null;renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);currentControlHost.querySelector?.("[data-bf-v8-month]")?.focus?.({preventScroll:true});return true;}
 const graphL1=e.target?.closest?.("[data-bf-category-graph-l1]"),graphL2=e.target?.closest?.("[data-bf-category-graph-l2]");
 if((graphL1||graphL2)&&currentControlHost){
  if(graphL1){controlUi.categoryGraphL1=graphL1.value;controlUi.categoryGraphL2=""}else controlUi.categoryGraphL2=graphL2.value;
  renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);return true;
 }
 const el=e.target?.closest?.("[data-bf-control-sensitivity]");
 if(!el||!currentControlHost)return false;
 const value=el.value;
 if(!Object.prototype.hasOwnProperty.call(sensitivityLimits,value))return false;
 controlUi.sensitivity=value;
 try{root.localStorage?.setItem("bf-control-sensitivity",value)}catch(e){}
 renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);
 return true;
}
function handleControlKey(e){
 if(e?.key!=="Escape"||!controlUi.openHelp||!currentControlHost)return false;
 const id=controlUi.openHelp;controlUi.openHelp=null;
 renderTracking(currentControlHost,currentControlRecord,currentControlLive,currentControlMeta);
 currentControlHost.querySelector?.('[data-bf-control-help="'+id+'"]')?.focus?.();
 return true;
}
const api={annualTotal,monthTotals,categoryRows,fromContinuous,compare,render,buildControl,controlMode,controlHistoricalReference,buildModeTracking,renderModeTracking,renderTracking,handleControlClick,handleControlKey,handleControlChange,controlBoardMetric,controlBoardStatistics,controlTimelineMetric,controlExpenseTimelineMetric,drawExpenseCharts,controlCumulativeSignals,controlMovementRange,categoryGraphData,approvedPlanProjection,planLiquidityEstimate,parseControlBalance,updateControlBalances,cockpitMetric,cockpitDates,cockpitTrend,cockpitTone};
root.BudgetFamilyMonthlyControl=api;
if(typeof module!=="undefined"&&module.exports)module.exports=api;
})(typeof window!=="undefined"?window:globalThis);



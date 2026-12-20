(function(){
  'use strict';
  const sb=window.appSupabase,model=window.BudgetFamilyHealthClaims,$=id=>document.getElementById(id);
  const money=cents=>new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'}).format(cents/100);
  const pct=value=>value===null?'—':new Intl.NumberFormat('it-IT',{minimumFractionDigits:1,maximumFractionDigits:1}).format(value)+'%';
  const esc=value=>String(value).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
  let data=null,selectedYears=[],requestId=0,currentUser=null;
  function reset(){requestId++;data=null;currentUser=null;$('dashboard').hidden=true;$('appView').hidden=true;$('loginView').hidden=false;for(const id of ['summary','caps','otherCaps','types','people','claims','legend','yearFilter','personFilter','asOf'])$(id).replaceChildren();}
  function series(year){return year===model.years(data)[0]?'':'prior';}
  function rows(year,person){return model.select(data,[year],person);}
  function chart(target,key,person){
    const filtered=model.select(data,selectedYears,person),groups=model.group(filtered,key);
    const max=Math.max(1,...groups.flatMap(g=>selectedYears.map(y=>model.total(rows(y,person).filter(r=>r[key]===g.name)).paid)));
    $(target).innerHTML=groups.map(g=>'<div class="bar-group"><h3>'+esc(g.name)+'</h3>'+selectedYears.map((y,index)=>{
      const total=model.total(rows(y,person).filter(r=>r[key]===g.name));
      return '<div class="bar-year"><div class="bar-line"><span class="year">'+y+'</span><div class="track" aria-hidden="true"><div class="fill '+series(y)+'" style="width:'+total.paid/max*100+'%"></div></div><span class="amount">'+money(total.paid)+'</span></div><div class="bar-note">'+(total.count?pct(model.ratio(total.paid,total.requested))+' di '+money(total.requested)+' richiesti':'Nessuna pratica di questa tipologia')+'</div></div>';
    }).join('')+'</div>').join('')||'<p class="scope-note">Nessuna pratica nel periodo selezionato.</p>';
  }
  function render(){
    if(!data)return;
    selectedYears=$('yearFilter').value==='both'?model.years(data).slice(0,2):[Number($('yearFilter').value)];
    const person=$('personFilter').value,visible=model.select(data,selectedYears,person);
    $('asOf').textContent='Dati al '+new Date(data.asOf+'T00:00:00Z').toLocaleDateString('it-IT',{timeZone:'UTC'});
    $('summary').innerHTML=selectedYears.map(year=>{const t=model.total(rows(year,person));return '<div class="stat"><div class="stat-label">Liquidato personale · '+year+(person?' · '+esc(person):'')+'</div><div class="stat-value">'+money(t.paid)+'</div><div class="stat-ratio">'+pct(model.ratio(t.paid,t.requested))+' di '+money(t.requested)+' richiesti</div><small>'+t.count+' pratiche con rimborso positivo</small></div>';}).join('');
    $('legend').innerHTML=selectedYears.map(year=>'<span><i class="dot '+series(year)+'"></i>'+year+'</span>').join('');
    $('caps').innerHTML=data.caps.map(cap=>'<div class="cap"><div><h3>'+esc(cap.name)+'</h3><p>'+esc(cap.detail)+'</p></div>'+selectedYears.map(year=>{const v=cap.years[year];if(!v)return '<div class="cap-year">'+year+' · non esposto</div>';const percentage=model.consumption(v);return '<div class="cap-year"><div class="cap-line"><span>'+year+'</span><strong>'+pct(percentage)+' consumato</strong></div><div class="track" role="progressbar" aria-label="'+esc(cap.name)+' '+year+'" aria-valuenow="'+(percentage||0).toFixed(2)+'" aria-valuemin="0" aria-valuemax="100"><div class="fill '+series(year)+'" style="width:'+(percentage||0)+'%"></div></div><div class="cap-foot">'+money(v.used)+' utilizzati · '+money(v.left)+' residui</div></div>';}).join('')+'</div>').join('');
    $('otherCaps').innerHTML='<thead><tr><th>Categoria</th>'+selectedYears.map(y=>'<th class="numeric">'+y+' · residuo</th><th class="numeric">Consumo</th>').join('')+'</tr></thead><tbody>'+data.otherCaps.map(c=>'<tr><td>'+esc(c.name)+'</td>'+selectedYears.map(y=>{const v=c.years[y];return '<td class="numeric">'+(v==null?'—':money(v))+'</td><td class="numeric">'+(v==null?'—':'0%')+'</td>';}).join('')+'</tr>').join('')+'</tbody>';
    chart('types','type',person);chart('people','person',person);
    const total=model.total(visible);
    $('claims').innerHTML='<thead><tr><th>Anno</th><th>Pratica</th><th>Assistito</th><th>Tipologia</th><th class="numeric">Richiesto</th><th class="numeric">Liquidato</th><th class="numeric">% rimborsata</th></tr></thead><tbody>'+visible.map(r=>'<tr><td>'+r.year+'</td><td>'+esc(r.id)+'</td><td>'+esc(r.person)+'</td><td>'+esc(r.type)+'</td><td class="numeric">'+money(r.requested)+'</td><td class="numeric">'+money(r.paid)+'</td><td class="numeric">'+pct(model.ratio(r.paid,r.requested))+'</td></tr>').join('')+'</tbody><tfoot><tr><td colspan="4">Totale selezionato</td><td class="numeric">'+money(total.requested)+'</td><td class="numeric">'+money(total.paid)+'</td><td class="numeric">'+pct(model.ratio(total.paid,total.requested))+'</td></tr></tfoot>';
  }
  async function load(session){
    if(!session){reset();return;}
    if(currentUser===session.user.id&&data)return;
    const token=++requestId;currentUser=session.user.id;
    $('loginView').hidden=true;$('appView').hidden=false;$('status').hidden=false;$('status').textContent='Caricamento dei dati salvati…';$('dashboard').hidden=true;
    try{
      const result=await sb.rpc('dashboard_assidim_snapshot_read_v1');
      if(token!==requestId)return;
      if(result.error)throw result.error;
      window.BudgetFamilyNavigation?.mount($('appView'),'tool','assidim');
      if(!result.data){$('status').textContent='Nessuna fotografia ASSIDIM disponibile per questo account.';return;}
      data=model.validate(result.data);
      const available=model.years(data);
      $('yearFilter').innerHTML=(available.length>1?'<option value="both">Confronto '+available.slice(0,2).join(' / ')+'</option>':'')+available.map(y=>'<option value="'+y+'">Anno '+y+'</option>').join('');
      $('personFilter').innerHTML='<option value="">Tutti gli assistiti</option>'+[...new Set(data.claims.map(r=>r.person))].sort((a,b)=>a.localeCompare(b,'it')).map(p=>'<option value="'+esc(p)+'">'+esc(p)+'</option>').join('');
      $('status').hidden=true;$('dashboard').hidden=false;render();
    }catch(error){
      if(token!==requestId)return;
      data=null;$('dashboard').hidden=true;
      $('status').textContent=error.code==='42501'?'Questo account non è abilitato alla consultazione dei dati.':'Non è stato possibile caricare i dati ASSIDIM. Riapri il modulo o accedi nuovamente.';
    }
  }
  $('yearFilter').addEventListener('change',render);$('personFilter').addEventListener('change',render);
  $('loginForm').addEventListener('submit',async event=>{
    event.preventDefault();$('loginButton').disabled=true;$('loginMessage').textContent='';
    try{const result=await sb.auth.signInWithPassword({email:$('email').value.trim(),password:$('password').value});if(result.error)throw result.error;$('password').value='';await load(result.data.session);}
    catch(_){$('loginMessage').textContent='Accesso non riuscito. Verifica email e password.';}
    finally{$('loginButton').disabled=false;}
  });
  sb.auth.onAuthStateChange((event,session)=>{if(event==='SIGNED_OUT'||!session)reset();else if(event==='SIGNED_IN'&&session.user.id!==currentUser)setTimeout(()=>load(session),0);});
  sb.auth.getSession().then(result=>{if(result.error)throw result.error;return load(result.data.session);}).catch(()=>{reset();$('loginMessage').textContent='Sessione non disponibile. Accedi nuovamente.';});
})();

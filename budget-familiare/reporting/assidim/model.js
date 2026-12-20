(function(root){
  'use strict';
  const integer=(value,label)=>{if(!Number.isSafeInteger(value)||value<0||value>100000000000)throw new Error('Importo non valido: '+label);return value;};
  const label=(value,name)=>{if(typeof value!=='string'||!value.trim()||value.length>160)throw new Error('Etichetta non valida: '+name);return value;};
  function validate(input){
    if(!input||input.version!==1||!Array.isArray(input.claims)||!Array.isArray(input.caps)||!Array.isArray(input.otherCaps))throw new Error('Fotografia sanitaria non valida');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(input.asOf)||!Number.isFinite(Date.parse(input.asOf+'T00:00:00Z')))throw new Error('Data non valida');
    if(input.claims.length>5000||input.caps.length>100||input.otherCaps.length>100)throw new Error('Fotografia troppo grande');
    const ids=new Set();
    const claims=input.claims.map(row=>{
      if(!Number.isInteger(row.year)||row.year<2000||row.year>2100)throw new Error('Anno non valido');
      const id=label(row.id,'pratica');if(ids.has(id))throw new Error('Pratica duplicata');ids.add(id);
      const paid=integer(row.paid,'liquidato'),requested=integer(row.requested,'richiesto');
      if(!requested||paid>requested)throw new Error('Liquidato superiore al richiesto');
      return {year:row.year,id,person:label(row.person,'assistito'),type:label(row.type,'tipologia'),paid,requested};
    });
    const caps=input.caps.map(row=>({name:label(row.name,'massimale'),detail:label(row.detail,'dettaglio'),years:Object.fromEntries(Object.entries(row.years||{}).map(([year,v])=>{
      if(!/^20\d{2}$/.test(year))throw new Error('Anno massimale non valido');
      return [year,{used:integer(v.used,'consumato'),left:integer(v.left,'residuo')}];
    }))}));
    const otherCaps=input.otherCaps.map(row=>({name:label(row.name,'categoria'),years:Object.fromEntries(Object.entries(row.years||{}).map(([year,v])=>{
      if(!/^20\d{2}$/.test(year))throw new Error('Anno categoria non valido');return [year,v===null?null:integer(v,'residuo')];
    }))}));
    return {version:1,asOf:input.asOf,claims,caps,otherCaps};
  }
  function total(rows){return rows.reduce((s,r)=>({paid:s.paid+r.paid,requested:s.requested+r.requested,count:s.count+1}),{paid:0,requested:0,count:0});}
  function select(data,years,person){return data.claims.filter(r=>years.includes(r.year)&&(!person||r.person===person));}
  function group(rows,key){const out=new Map();for(const r of rows){const v=out.get(r[key])||{name:r[key],paid:0,requested:0,count:0};v.paid+=r.paid;v.requested+=r.requested;v.count++;out.set(r[key],v);}return Array.from(out.values()).sort((a,b)=>b.paid-a.paid||a.name.localeCompare(b.name,'it'));}
  function ratio(paid,requested){return requested>0?paid/requested*100:null;}
  function consumption(cap){return ratio(cap.used,cap.used+cap.left);}
  function years(data){return [...new Set([...data.claims.map(r=>r.year),...data.caps.flatMap(c=>Object.keys(c.years).map(Number))])].sort((a,b)=>b-a);}
  const api={validate,total,select,group,ratio,consumption,years};
  root.BudgetFamilyHealthClaims=api;
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
})(typeof window!=='undefined'?window:globalThis);

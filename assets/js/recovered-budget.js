/* Local-only planning arithmetic; blank values stay unknown. */
(function(root){
'use strict';
const finite=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const round=v=>Math.round((v+Number.EPSILON)*100)/100;
function calculateYearlyBudget(items,rows,fx,contingency){
 const factor=finite(contingency)&&contingency<=100?1+contingency/100:null;
 const all=[];
 for(let year=1;year<=4;year++)for(const item of items){
  const r=rows[`${year}:${item.id}`]||{};
  const shortage=finite(r.required)&&r.required===0?0:finite(r.required)&&finite(r.existing)?Math.max(0,r.required-r.existing):null;
  const unit=finite(r.price)&&r.currency==='AFN'?r.price:finite(r.price)&&r.currency==='USD'&&finite(fx)&&fx>0?r.price*fx:null;
  const cost=shortage===0?0:shortage!==null&&unit!==null&&Number.isFinite(shortage*unit)?round(shortage*unit):null;
  all.push({year,id:item.id,kind:item.kind,shortage,cost});
 }
 const aggregate=rs=>{const base=round(rs.reduce((s,r)=>s+(r.cost??0),0)),unknown=rs.filter(r=>r.cost===null).length,priced=factor===null?null:Math.round(Math.round(base*100)+Math.round(base*100)*contingency/100)/100;return {base,unknown,priced,complete:unknown===0?priced:null};};
 const annual=Array.from({length:4},(_,i)=>({year:i+1,...aggregate(all.filter(r=>r.year===i+1))}));
 const total={unknown:annual.reduce((s,r)=>s+r.unknown,0),priced:factor===null?null:round(annual.reduce((s,r)=>s+r.priced,0))};total.complete=total.unknown===0?total.priced:null;
 return {lines:all,annual,total,kinds:Object.fromEntries(['oneTime','recurring'].map(k=>[k,aggregate(all.filter(r=>r.kind===k))]))};
}
if(typeof module==='object'&&module.exports)module.exports={calculateYearlyBudget};
function activate(form){
 const data=JSON.parse(form.querySelector('[data-budget-data]').textContent),field=n=>form.elements.namedItem(n),unknown=form.dataset.unknownLabel,fmt=new Intl.NumberFormat(document.documentElement.lang,{maximumFractionDigits:2}),out=v=>v===null?unknown:fmt.format(v),state={A:{},B:{},C:{}};let scenario='A',year=1;
 function n(name){const f=field(name);return f&&f.value!==''&&f.validity.valid?Number(f.value):null;}
 function capture(){for(const item of data.items){const k=item.id;state[scenario][`${year}:${k}`]={required:n('required-'+k),existing:n('existing-'+k),price:n('price-'+k),currency:field('currency-'+k).value};}}
 function populate(){for(const item of data.items){const k=item.id,r=state[scenario][`${year}:${k}`]||{};for(const f of ['required','existing','price'])field(f+'-'+k).value=r[f]??'';field('currency-'+k).value=r.currency||'AFN';}}
 function update(){const result=calculateYearlyBudget(data.items,state[scenario],n('exchange'),n('contingency'));for(const r of result.lines.filter(r=>r.year===year)){form.querySelector(`[data-shortage="${r.id}"]`).value=out(r.shortage);form.querySelector(`[data-cost="${r.id}"]`).value=out(r.cost);}for(const [k,r] of [...result.annual.map(x=>[x.year,x]),['total',result.total]]){for(const f of ['priced','complete','unknown'])form.querySelector(`[data-${f}="${k}"]`).value=out(r[f]);}for(const [k,r] of Object.entries(result.kinds))form.querySelector(`[data-kind-total="${k}"]`).value=out(r.priced)+(r.unknown?' + '+unknown:'');form.querySelector('[data-budget-status]').textContent=result.total.complete===null?unknown:'';}
 form.addEventListener('input',e=>{if(e.target===field('scenario')||e.target===field('year'))return;capture();update();});
 form.addEventListener('change',e=>{if(e.target===field('scenario')||e.target===field('year')){capture();scenario=field('scenario').value;year=Number(field('year').value);populate();}else capture();update();});
 form.addEventListener('submit',e=>e.preventDefault());
 form.querySelector('[data-historical]').addEventListener('click',()=>{for(const key of Object.keys(state))state[key]={};for(const r of data.rows)state[r.scenario][`${r.year}:${r.item}`]={required:r.required,existing:r.assumedCovered,price:r.unit_expected,currency:r.currency||'AFN'};field('exchange').value=data.historicalExchange;field('contingency').value=data.contingency;populate();update();});
 form.addEventListener('reset',()=>{for(const key of Object.keys(state))state[key]={};setTimeout(()=>{scenario=field('scenario').value;year=Number(field('year').value);populate();update();},0);});populate();update();
}
if(typeof document!=='undefined')document.querySelectorAll('[data-recovered-budget]').forEach(activate);
})(typeof globalThis!=='undefined'?globalThis:this);

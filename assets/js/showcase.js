/* Presentation-first progressive enhancement; no backend. */
(()=>{"use strict";
 function initWeekPicker(scope,inline=false){
   const picker=scope.querySelector('[data-week-picker]');if(!picker||picker.dataset.ready)return;picker.dataset.ready='true';
   const items=[...scope.querySelectorAll('[data-week-item]')], buttons=[...picker.querySelectorAll('[data-week-select]')];
   const previous=[...scope.querySelectorAll('[data-week-move="-1"]')], next=[...scope.querySelectorAll('[data-week-move="1"]')], outputs=[...scope.querySelectorAll('[data-week-current]')], footer=scope.querySelector('[data-week-footer]'), search=scope.querySelector('[data-week-search]'), empty=scope.querySelector('[data-week-empty]');
   let current=0, paged=true;
   const shareWeek=item=>{if(!inline){history.replaceState(null,'','#'+item.id);document.querySelectorAll('[data-language]').forEach(link=>link.hash=item.id);}};
   const render=()=>{buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(paged&&current===i)));previous.forEach(b=>b.disabled=!paged||current===0);next.forEach(b=>b.disabled=!paged||current===items.length-1);outputs.forEach(o=>o.textContent=paged?`${current+1} / ${items.length}`:`${items.filter(item=>!item.hidden).length} / ${items.length}`);if(footer)footer.hidden=!paged;};
   function choose(index,write=true){if(index<0||index>=items.length)return;if(search.value){search.value='';search.dispatchEvent(new Event('input'));}paged=true;current=index;items.forEach((item,i)=>{item.hidden=i!==index;item.open=i===index;});empty.hidden=true;render();if(write)shareWeek(items[index]);}
   function showAll(open=false){paged=false;items.forEach(item=>{item.hidden=false;item.open=open;});empty.hidden=true;render();}
   buttons.forEach((b,i)=>b.addEventListener('click',()=>choose(i)));
   items.forEach(item=>item.querySelector(':scope > summary')?.addEventListener('click',()=>{if(!item.open&&!search.value)shareWeek(item);}));
   const step=(delta,button)=>{choose(current+delta);if(button.closest('[data-week-footer]')){items[current]?.scrollIntoView({block:'start',behavior:'instant'});buttons[current]?.focus({preventScroll:true});}};
   previous.forEach(button=>button.addEventListener('click',()=>step(-1,button)));next.forEach(button=>button.addEventListener('click',()=>step(1,button)));
   buttons.forEach((button,i)=>button.addEventListener('keydown',event=>{const rtl=document.documentElement.dir==='rtl';let target=i;if(event.key==='ArrowRight')target+=rtl?-1:1;else if(event.key==='ArrowLeft')target+=rtl?1:-1;else if(event.key==='Home')target=0;else if(event.key==='End')target=items.length-1;else return;event.preventDefault();target=Math.max(0,Math.min(items.length-1,target));choose(target);buttons[target].focus({preventScroll:true});}));
   picker.querySelector('[data-week-all]').addEventListener('click',()=>{if(search.value){search.value='';search.dispatchEvent(new Event('input'));}showAll(false);});
   scope.querySelector('[data-week-expand]').addEventListener('click',()=>{if(!search.value)showAll(true);else if(inline)items.filter(i=>!i.hidden).forEach(i=>i.open=true);});
   scope.querySelector('[data-week-collapse]').addEventListener('click',()=>{if(!search.value)showAll(false);else if(inline)items.filter(i=>!i.hidden).forEach(i=>i.open=false);});
   search.addEventListener('input',()=>{paged=false;const words=search.value.normalize('NFKC').toLocaleLowerCase().trim().split(/\s+/).filter(Boolean);items.forEach(item=>{item.hidden=!words.every(w=>item.textContent.normalize('NFKC').toLocaleLowerCase().includes(w));if(!item.hidden)item.open=words.length>0;});empty.hidden=items.some(i=>!i.hidden);render();});
   const readHash=()=>{const i=items.findIndex(item=>'#'+item.id===location.hash);if(i>=0)choose(i,false);};
   picker.hidden=false;scope.querySelector('[data-week-controls]').hidden=false;choose(0,false);if(!inline){readHash();window.addEventListener('hashchange',readHash);}
 }
 function start(){
  document.querySelectorAll('[data-hero-term],[data-elective-jump]').forEach(a=>a.addEventListener('click',e=>{
   if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;const tab=document.querySelector(`[data-term="${a.dataset.heroTerm||8}"]`);if(!tab)return;
   e.preventDefault();tab.click();if(a.hasAttribute('data-elective-jump')){const scope=tab.closest('[data-term-explorer]');scope.querySelectorAll('[data-term-filter],[data-term-category-filter],[data-term-kind-filter]').forEach(field=>{field.value='';field.dispatchEvent(new Event(field.matches('input')?'input':'change'));});document.getElementById('elective-options-8')?.scrollIntoView({block:'start'});}else{document.getElementById('semesters')?.scrollIntoView({block:'start'});}tab.focus({preventScroll:true});
  }));
  // Optional native full-screen focus for the curriculum, retaining all controls and weekly panels.
  document.querySelectorAll('[data-term-explorer]').forEach(explorer=>{
    const button=explorer.querySelector('[data-term-focus]'), status=explorer.querySelector('[data-term-focus-status]');
    if(!button||!document.fullscreenEnabled||typeof explorer.requestFullscreen!=='function')return;
    const label=button.querySelector('span');
    const sync=()=>{const active=document.fullscreenElement===explorer;button.setAttribute('aria-pressed',String(active));label.textContent=active?button.dataset.exit:button.dataset.enter;};
    button.hidden=false;
    button.addEventListener('click',async()=>{status.textContent='';try{if(document.fullscreenElement===explorer){await document.exitFullscreen();}else{await explorer.requestFullscreen();}}catch(error){status.textContent=status.dataset.denied;}sync();});
    document.addEventListener('fullscreenchange',sync);
  });
  document.querySelectorAll('[data-week-outline]').forEach(scope=>initWeekPicker(scope));
  // Native dialog: keep the semester table in place. If dialogs/fetch are unavailable,
  // the original href opens the real course page and its weekly plan.
  document.querySelectorAll('[data-inline-panel]').forEach(panel=>{
   if(typeof panel.showModal!=='function')return;
   const title=panel.querySelector('[data-inline-title]'), full=panel.querySelector('[data-inline-full]'), status=panel.querySelector('[data-inline-status]'), content=panel.querySelector('[data-inline-content]');let request=0,last=null,controller=null;
   const close=()=>{if(panel.open)panel.close();};
   panel.querySelector('[data-inline-close]').addEventListener('click',close);
   panel.addEventListener('close',()=>{request++;controller?.abort();content.replaceChildren();status.textContent='';last?.focus({preventScroll:true});});
   panel.closest('.term').querySelectorAll('[data-inline-week],.elective-option').forEach(link=>link.addEventListener('click',async e=>{
    if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;const url=new URL(link.href,location.href);if(url.origin!==location.origin||location.protocol==='file:')return;
    if(!url.hash)url.hash='weekly-plan';
    e.preventDefault();const ticket=++request;controller?.abort();controller=new AbortController();last=link;
    title.textContent=link.closest('tr')?.querySelector('.course-title-link')?.textContent||link.querySelector('strong')?.textContent||link.textContent;
    full.href=url.href;content.replaceChildren();status.textContent=status.dataset.loading;
    try{panel.showModal();}catch(error){location.href=url.href;return;}
    title.focus({preventScroll:true});panel.scrollTop=0;
    try{const response=await fetch(url.href,{signal:controller.signal});if(!response.ok)throw Error('HTTP '+response.status);const doc=new DOMParser().parseFromString(await response.text(),'text/html');const outline=doc.querySelector('[data-week-outline]');if(!outline||outline.querySelectorAll('[data-week-item]').length!==16)throw Error('Outline unavailable');if(ticket!==request||!panel.open)return;
      const prefix=panel.id+'-';outline.querySelectorAll('[id]').forEach(el=>el.id=prefix+el.id);outline.querySelectorAll('[aria-controls]').forEach(el=>el.setAttribute('aria-controls',prefix+el.getAttribute('aria-controls')));outline.querySelectorAll('a[href]').forEach(a=>a.href=new URL(a.getAttribute('href'),url).href);outline.querySelectorAll('script,iframe,object,embed').forEach(x=>x.remove());
      content.append(document.importNode(outline,true));initWeekPicker(content.querySelector('[data-week-outline]'),true);status.textContent='';
    }catch(err){if(ticket===request&&panel.open&&err.name!=='AbortError')status.textContent=status.dataset.error;}
   }));
  });
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start);else start();
})();

import {CATEGORIES,localDate,validDate,amountToPaise,loadExpenses,saveExpenses,monthEntries,total,categoryTotals,shiftMonth,removeExpense,restoreExpense,csv} from './logic.mjs';
const $ = id=>document.getElementById(id);
const money = amount => new Intl.NumberFormat('en-IN',{style:'currency',currency:'INR',minimumFractionDigits:2,maximumFractionDigits:2}).format(amount/100);
const prettyDate = value=>new Date(value+'T12:00:00').toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'});
let entries=[], month=localDate().slice(0,7), pending=null, timer, locked=false;
try { entries=loadExpenses(localStorage); } catch(e) { locked=true; $('storage-error').hidden=false; $('storage-error').textContent='Saved data could not be read. Changes are disabled to protect your data. Please keep this app installed and try reopening it. '+e.message; }
let theme;
try { theme=localStorage.getItem('kharcha.theme'); } catch {}
function setTheme(value){ document.documentElement.dataset.theme=value; $('theme').textContent=value==='dark'?'☀':'☾'; $('theme').setAttribute('aria-label',`Switch to ${value==='dark'?'light':'dark'} mode`); document.querySelector('meta[name="theme-color"]').content=value==='dark'?'#131e19':'#f6f7f2'; }
setTheme(theme || (matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'));
$('theme').onclick=()=>{const value=document.documentElement.dataset.theme==='dark'?'light':'dark';setTheme(value);try{localStorage.setItem('kharcha.theme',value);}catch{notify('Theme changed for this session.');}};
for(const c of CATEGORIES){const opt=document.createElement('option');opt.value=c.id;opt.textContent=c.name;$('category').append(opt);}
function notify(text,undo=false){clearTimeout(timer);$('snack-text').textContent=text;$('undo').hidden=!undo;$('snackbar').hidden=false;if(!undo)timer=setTimeout(()=>{$('snackbar').hidden=true;},5000);}
$('dismiss-snack').onclick=()=>{$('snackbar').hidden=true;};
function commit(next){if(locked)return false;try{saveExpenses(localStorage,next);entries=next;render();return true;}catch(e){notify('Could not save. Storage may be full. No changes were made.');return false;}}
function text(tag,content,cls){const node=document.createElement(tag);node.textContent=content;if(cls)node.className=cls;return node;}
function render(){
 const selected=monthEntries(entries,month), sum=total(selected), today=localDate();
 $('month').value=month;$('month-title').textContent=new Date(month+'-01T12:00:00').toLocaleDateString('en-IN',{month:'long',year:'numeric'});
 $('month-total').textContent=money(sum);$('month-count').textContent=selected.length?`${selected.length} expense${selected.length===1?'':'s'} recorded`:'A fresh start. Make it count.';
 $('today-total').textContent=money(total(entries.filter(e=>e.date===today)));$('today-date').textContent=prettyDate(today);$('list-count').textContent=selected.length;
 $('export').disabled=selected.length===0;$('add').disabled=locked;
 const list=$('expense-list');list.textContent='';
 if(!selected.length){const empty=text('div','','empty');empty.append(text('div','↗','empty-symbol'),text('h3','A fresh page for your spending'),text('p','Add your first expense. Find your everyday rhythm.'));const b=text('button','＋ Add your first expense','text-button');b.onclick=openForm;b.disabled=locked;empty.append(b);list.append(empty);}
 let previous='';
 for(const e of selected){
  const c=CATEGORIES.find(c=>c.id===e.category);
  if(previous!==e.date){list.append(text('p',e.date===today?'Today · '+prettyDate(e.date):prettyDate(e.date),'day-title'));previous=e.date;}
  const row=text('div','','expense-row'), icon=text('span',c.icon,'category-icon');icon.style.color=c.color;
  const info=text('div','','expense-info');info.append(text('strong',e.note||c.name),text('small',c.name));
  const del=text('button','×','delete');del.setAttribute('aria-label',`Delete ${e.note||c.name}, ${money(e.amount)}`);del.disabled=locked;
  del.onclick=()=>{if(commit(removeExpense(entries,e.id))){pending=e;notify('Expense deleted.',true);}};
  row.append(icon,info,text('span',money(e.amount),'expense-amount'),del);list.append(row);
 }
 renderChart(selected,sum);
}
function renderChart(selected,sum){
 const area=$('chart-area'),legend=$('legend');area.textContent='';legend.textContent='';
 document.querySelector('.breakdown').classList.toggle('no-data',!sum);
 if(!sum){const empty=text('div','','empty');empty.append(text('div','◌','empty-symbol'),text('h3','Your story starts here'),text('p','A breakdown will appear as you spend.'));area.append(empty);return;}
 const cats=categoryTotals(selected),wrap=text('div','','chart-wrap');
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 200 200');svg.setAttribute('role','img');svg.setAttribute('aria-label',cats.map(c=>`${c.name}: ${money(c.amount)}`).join(', '));
 let offset=0;const circumference=2*Math.PI*80;
 for(const c of cats){const circle=document.createElementNS(ns,'circle');for(const [k,v] of Object.entries({cx:100,cy:100,r:80,fill:'none',stroke:c.color,'stroke-width':19,'stroke-dasharray':`${(c.amount/sum)*circumference} ${circumference}`,'stroke-dashoffset':-offset}))circle.setAttribute(k,v);svg.append(circle);offset+=(c.amount/sum)*circumference;
 const row=text('div','','legend-row'),dot=text('span','','dot');dot.style.background=c.color;row.append(dot,text('span',c.name,'legend-name'),text('span',money(c.amount),'legend-value'),text('span',Math.round(c.amount/sum*100)+'%','legend-percent'));legend.append(row);}
 const center=text('div','','chart-center');center.append(text('strong',money(sum)),text('small',`${cats.length} categor${cats.length===1?'y':'ies'}`));wrap.append(svg,center);area.append(wrap);
}
function openForm(){if(locked)return;$('expense-form').reset();$('date').value=localDate();$('form-error').textContent='';$('expense-dialog').showModal();setTimeout(()=>$('amount').focus(),50);}
$('add').onclick=openForm;$('close-dialog').onclick=()=>$('expense-dialog').close();
$('expense-dialog').addEventListener('click',e=>{if(e.target===$('expense-dialog')){const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)e.target.close();}});
$('expense-form').onsubmit=e=>{e.preventDefault();try{
 const amount=amountToPaise($('amount').value),date=$('date').value;if(!validDate(date))throw new Error('Please choose a valid date.');
 const entry={id:globalThis.crypto?.randomUUID?.()||`${Date.now()}-${performance.now()}`,amount,category:$('category').value,note:$('note').value.trim(),date};
 if(commit([...entries,entry])){month=date.slice(0,7);render();$('expense-dialog').close();notify('Expense saved. A little more clarity.');}
 else $('form-error').textContent='Could not save this expense. Check available device storage and try again.';
 }catch(error){$('form-error').textContent=error.message;}};
$('undo').onclick=()=>{if(pending&&commit(restoreExpense(entries,pending))){pending=null;notify('Expense restored.');}};
$('prev').onclick=()=>{month=shiftMonth(month,-1);render();};$('next').onclick=()=>{month=shiftMonth(month,1);render();};$('current').onclick=()=>{month=localDate().slice(0,7);render();};$('month').onchange=()=>{const v=$('month').value;if(validDate(v+'-01')){month=v;render();}};
$('export').onclick=()=>{const selected=monthEntries(entries,month);if(!selected.length)return;const blob=new Blob([csv(selected)],{type:'text/csv;charset=utf-8'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=`Kharcha-${month}.csv`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);notify('CSV export opened. Choose a location if prompted.');};
document.addEventListener('visibilitychange',()=>{if(!document.hidden)render();});
window.addEventListener('storage',e=>{if(e.key==='kharcha.expenses.v1'){try{entries=loadExpenses(localStorage);render();}catch{notify('Could not refresh saved expenses. Reopen the app.');}}});
render();
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>{});

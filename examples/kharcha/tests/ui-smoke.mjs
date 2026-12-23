// Lightweight DOM integration checks. Not a replacement for device/visual testing.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
class Element {
 constructor(tag='div'){this.tag=tag;this.children=[];this.style={};this.dataset={};this.value='';this.textContent='';this.hidden=false;this.attributes={};this.classList={toggle(){}};}
 get textContent(){return this.text;}
 set textContent(value){this.text=String(value);this.children=[];}
 append(...nodes){this.children.push(...nodes);}
 replaceChildren(...nodes){this.children=[...nodes];}
 setAttribute(k,v){this.attributes[k]=v;}
 addEventListener(){}
 focus(){}
 showModal(){this.open=true;}
 close(){this.open=false;}
 reset(){for(const id of ['amount','note'])get(id).value='';get('category').value='food';}
 click(){this.onclick?.();}
 remove(){}
}
const elements=new Map();
const get=id=>{if(!elements.has(id))elements.set(id,new Element());return elements.get(id);};
globalThis.document={getElementById:get,documentElement:new Element('html'),querySelector:()=>new Element('meta'),createElement:tag=>new Element(tag),createElementNS:(ns,tag)=>new Element(tag),addEventListener(){},body:new Element('body')};
const store=new Map();globalThis.localStorage={getItem:k=>store.get(k)??null,setItem:(k,v)=>store.set(k,v)};
globalThis.matchMedia=()=>({matches:false});globalThis.window={addEventListener(){}};
const source=(await readFile(new URL('../app/app.js',import.meta.url),'utf8')).replace("'./logic.mjs'",JSON.stringify(new URL('../app/logic.mjs',import.meta.url).href));
await import('data:text/javascript;base64,'+Buffer.from(source).toString('base64'));
assert.equal(get('month-total').textContent,'₹0.00');assert.equal(get('export').disabled,true);
get('add').click();assert.equal(get('expense-dialog').open,true);
get('amount').value='12.345';get('expense-form').onsubmit({preventDefault(){}});assert.match(get('form-error').textContent,/2 decimal/);assert.equal(store.has('kharcha.expenses.v1'),false);
get('amount').value='250.50';get('note').value='<script>not executed</script>';get('expense-form').onsubmit({preventDefault(){}});
assert.equal(get('expense-dialog').open,false);assert.equal(get('month-total').textContent,'₹250.50');assert.equal(get('today-total').textContent,'₹250.50');assert.equal(JSON.parse(store.get('kharcha.expenses.v1')).length,1);assert.equal(get('export').disabled,false);
assert.equal(get('chart-area').children[0].children[0].attributes.role,'img');
const row=get('expense-list').children.find(n=>n.className==='expense-row');assert.equal(row.children[1].children[0].textContent,'<script>not executed</script>');
row.children.at(-1).click();assert.equal(get('month-total').textContent,'₹0.00');assert.equal(get('undo').hidden,false);
get('undo').click();assert.equal(get('month-total').textContent,'₹250.50');assert.equal(get('expense-list').children.filter(n=>n.className==='expense-row').length,1);assert.equal(JSON.parse(store.get('kharcha.expenses.v1')).length,1);
get('prev').click();assert.equal(get('month-total').textContent,'₹0.00');assert.equal(get('today-total').textContent,'₹250.50');get('next').click();assert.equal(get('month-total').textContent,'₹250.50');
get('theme').click();assert.equal(store.get('kharcha.theme'),'dark');assert.equal(document.documentElement.dataset.theme,'dark');
const saved=store.get('kharcha.expenses.v1');localStorage.setItem=()=>{throw new Error('quota');};get('add').click();get('amount').value='9';get('expense-form').onsubmit({preventDefault(){}});assert.equal(store.get('kharcha.expenses.v1'),saved);assert.equal(get('expense-dialog').open,true);assert.match(get('form-error').textContent,/Could not save/);
console.log('PASS: DOM integration — empty state, validation, add, persisted data, chart, safe note text, delete/undo, month switching, independent today total, dark mode and storage failure.');
process.exit(0);

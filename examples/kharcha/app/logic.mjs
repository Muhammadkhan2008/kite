export const CATEGORIES = [
  { id: 'food', name: 'Food & drinks', icon: '◒', color: '#588f61' },
  { id: 'transport', name: 'Transport', icon: '↗', color: '#679cc5' },
  { id: 'shopping', name: 'Shopping', icon: '▧', color: '#c69760' },
  { id: 'bills', name: 'Bills & rent', icon: '⌂', color: '#9e83ba' },
  { id: 'health', name: 'Health', icon: '+', color: '#d17c7c' },
  { id: 'fun', name: 'Entertainment', icon: '♪', color: '#6daea3' },
  { id: 'other', name: 'Other', icon: '⋯', color: '#939b83' }
];
export const STORAGE_KEY = 'kharcha.expenses.v1';
export function localDate(date = new Date()) {
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
}
export function validDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const d = new Date(value + 'T12:00:00');
  return !Number.isNaN(d.getTime()) && localDate(d) === value && value >= '1900-01-01' && value <= '9999-12-31';
}
export function amountToPaise(value) {
  const s = String(value).trim();
  if (!/^\d+(\.\d{1,2})?$/.test(s)) throw new Error('Enter a valid amount with up to 2 decimal places.');
  const [whole, fraction = ''] = s.split('.');
  const result = Number(whole) * 100 + Number(fraction.padEnd(2,'0'));
  if (!Number.isSafeInteger(result) || result <= 0 || result > 99999999900) throw new Error('Amount must be between ₹0.01 and ₹99,99,99,999.');
  return result;
}
export function validateExpense(e) {
  if (!e || typeof e.id !== 'string' || !e.id || !Number.isSafeInteger(e.amount) || e.amount <= 0 || e.amount > 99999999900 || !CATEGORIES.some(c=>c.id===e.category) || typeof e.note !== 'string' || e.note.length > 200 || !validDate(e.date)) throw new Error('Invalid expense data.');
  return {id:e.id, amount:e.amount, category:e.category, note:e.note, date:e.date};
}
export function loadExpenses(storage) {
  const raw = storage.getItem(STORAGE_KEY);
  if (raw === null) return [];
  const data = JSON.parse(raw);
  if (!Array.isArray(data)) throw new Error('Invalid saved data.');
  const result = data.map(validateExpense);
  if (new Set(result.map(e=>e.id)).size !== result.length) throw new Error('Duplicate saved entries.');
  return result;
}
export function saveExpenses(storage, entries) {
  storage.setItem(STORAGE_KEY, JSON.stringify(entries.map(validateExpense)));
}
export function monthEntries(entries, month) {
  return entries.filter(e=>e.date.slice(0,7)===month).sort((a,b)=>b.date.localeCompare(a.date)||b.id.localeCompare(a.id));
}
export function total(entries) { return entries.reduce((sum,e)=>sum+e.amount,0); }
export function categoryTotals(entries) {
  return CATEGORIES.map(c=>({...c, amount: total(entries.filter(e=>e.category===c.id))})).filter(c=>c.amount>0).sort((a,b)=>b.amount-a.amount);
}
export function shiftMonth(month, delta) {
  const [y,m] = month.split('-').map(Number);
  const date = new Date(2000,0,1); date.setFullYear(y,m-1+delta,1);
  if (date.getFullYear()<1900 || date.getFullYear()>9999) return month;
  return localDate(date).slice(0,7);
}
export function removeExpense(entries,id) { return entries.filter(e=>e.id!==id); }
export function restoreExpense(entries,entry) { return entries.some(e=>e.id===entry.id)?entries:[...entries,validateExpense(entry)]; }
export function csv(entries) {
  const cell = value => {
    let s = String(value);
    if (/^[\s]*[=+@\-]/.test(s) || /^[\t\r\n]/.test(s)) s = "'"+s;
    return '"'+s.replaceAll('"','""')+'"';
  };
  return '\ufeff' + [['Date','Amount (INR)','Category','Note'],...entries.map(e=>[e.date,(e.amount/100).toFixed(2),CATEGORIES.find(c=>c.id===e.category).name,e.note])].map(row=>row.map(cell).join(',')).join('\r\n')+'\r\n';
}

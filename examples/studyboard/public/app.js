'use strict';
const $ = selector => document.querySelector(selector);
const statuses = ['todo', 'doing', 'done'];
const names = { todo: 'To do', doing: 'Doing', done: 'Done' };
let tasks = [], editing = null, deleting = null, dragged = null, busy = false;
const dialog = $('#task-dialog');
const deleteDialog = $('#delete-dialog');
function announce(text) { $('#announcement').textContent = text; }
function error(message) { $('#error').textContent = message; $('#error').hidden = !message; }
async function api(url = '/api/tasks', options = {}) {
  const response = await fetch(url, { ...options, headers: { 'Content-Type': 'application/json' } });
  if (!response.ok) {
    const data = await response.json().catch(() => ({}));
    throw new Error(data.error || `Request failed (${response.status}).`);
  }
  return response.status === 204 ? null : response.json();
}
function localDate() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}
function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}
function action(text, label, handler, className = '') {
  const button = element('button', className, text);
  button.type = 'button'; button.title = label; button.setAttribute('aria-label', label);
  button.addEventListener('click', handler);
  return button;
}
function render() {
  const query = $('#search').value.trim().toLocaleLowerCase();
  const visible = tasks.filter(task => `${task.title} ${task.notes} ${task.due}`.toLocaleLowerCase().includes(query));
  const completed = tasks.filter(task => task.status === 'done').length;
  const percent = tasks.length ? Math.round(completed / tasks.length * 100) : 0;
  $('#total').textContent = `${tasks.length} task${tasks.length === 1 ? '' : 's'}`;
  $('#progress-title').textContent = tasks.length && completed === tasks.length ? 'Look at you. All caught up!' : 'Every little step counts';
  $('#progress-text').textContent = tasks.length ? `${completed} of ${tasks.length} tasks complete. ${completed === tasks.length ? 'Take a well-earned break.' : 'Keep showing up for yourself.'}` : 'Start with one small task. The rest will follow.';
  $('#progress-percent').textContent = `${percent}%`;
  $('#progress-fill').style.width = `${percent}%`;
  const today = localDate();
  for (const status of statuses) {
    const list = $(`#${status}-list`);
    list.replaceChildren();
    const group = visible.filter(task => task.status === status);
    $(`#${status}-count`).textContent = query ? `${group.length}/${tasks.filter(task => task.status === status).length}` : group.length;
    if (!group.length) list.append(element('p', 'empty', query ? 'No matching tasks here.' : 'A little space for what’s next.'));
    for (const task of group) {
      const card = element('article', `task-card${status === 'done' ? ' completed' : ''}`);
      card.draggable = true;
      card.dataset.id = task.id;
      card.setAttribute('aria-label', task.title);
      const top = element('div', 'card-top');
      top.append(element('h4', '', task.title), action('✎', `Edit ${task.title}`, () => openEditor(task), 'card-edit'));
      card.append(top);
      if (task.notes) card.append(element('p', 'card-notes', task.notes));
      const bottom = element('div', 'card-bottom');
      const overdue = task.due && task.due < today && status !== 'done';
      let dateLabel = status === 'done' ? '✓ Completed' : 'No due date';
      if (task.due) {
        const date = new Date(`${task.due}T12:00:00`);
        dateLabel = `${overdue ? 'Overdue · ' : '◷ '}${date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', ...(date.getFullYear() !== new Date().getFullYear() ? { year: 'numeric' } : {}) })}`;
      }
      const badge = element('span', `due-badge${overdue ? ' overdue' : ''}`, dateLabel);
      if (task.due) badge.title = `Due ${task.due}`;
      const controls = element('div', 'card-actions');
      const index = statuses.indexOf(status);
      if (index > 0) controls.append(action('←', `Move ${task.title} to ${names[statuses[index - 1]]}`, () => move(task, statuses[index - 1])));
      if (index < 2) controls.append(action('→', `Move ${task.title} to ${names[statuses[index + 1]]}`, () => move(task, statuses[index + 1])));
      controls.append(action('×', `Delete ${task.title}`, () => {
        deleting = task; $('#delete-description').textContent = task.title; deleteDialog.showModal(); $('#cancel-delete').focus();
      }, 'delete-button'));
      bottom.append(badge, controls); card.append(bottom);
      card.addEventListener('dragstart', event => {
        if (busy) { event.preventDefault(); return; }
        dragged = task.id; event.dataTransfer.setData('text/plain', task.id); event.dataTransfer.effectAllowed = 'move'; card.classList.add('dragging');
      });
      card.addEventListener('dragend', () => { dragged = null; card.classList.remove('dragging'); document.querySelectorAll('.drop-target').forEach(node => node.classList.remove('drop-target')); });
      list.append(card);
    }
  }
}
async function move(task, status) {
  if (busy || task.status === status) return;
  busy = true; error('');
  try {
    const updated = await api(`/api/tasks/${task.id}`, { method: 'PUT', body: JSON.stringify({ ...task, status }) });
    tasks = tasks.map(item => item.id === updated.id ? updated : item); render();
    announce(`Moved ${task.title} to ${names[status]}.`);
    const movedCard = document.querySelector(`[data-id="${task.id}"] .card-edit`);
    if (movedCard) movedCard.focus({ preventScroll: true });
  } catch (err) { error(`Could not move task: ${err.message}`); }
  finally { busy = false; }
}
function openEditor(task = null, status = 'todo') {
  editing = task;
  $('#task-form').reset();
  $('#title').value = task?.title || '';
  $('#notes').value = task?.notes || '';
  $('#due').value = task?.due || '';
  $('#status').value = task?.status || status;
  $('#dialog-title').textContent = task ? 'Edit study task' : 'New study task';
  $('#save-task').textContent = task ? 'Save changes' : 'Create task';
  $('#form-error').hidden = true;
  dialog.showModal(); $('#title').focus();
}
$('#add-task').addEventListener('click', () => openEditor());
document.querySelectorAll('[data-add]').forEach(button => button.addEventListener('click', () => openEditor(null, button.dataset.add)));
$('#close-dialog').addEventListener('click', () => dialog.close());
$('#cancel-dialog').addEventListener('click', () => dialog.close());
$('#cancel-delete').addEventListener('click', () => deleteDialog.close());
$('#search').addEventListener('input', render);
$('#task-form').addEventListener('submit', async event => {
  event.preventDefault();
  if (busy) return;
  if (!$('#title').value.trim()) { $('#title').setCustomValidity('Please enter a task title.'); $('#title').reportValidity(); return; }
  busy = true; $('#save-task').disabled = true; $('#form-error').hidden = true;
  const fields = { title: $('#title').value, notes: $('#notes').value, due: $('#due').value, status: $('#status').value };
  try {
    const saved = await api(editing ? `/api/tasks/${editing.id}` : '/api/tasks', { method: editing ? 'PUT' : 'POST', body: JSON.stringify(fields) });
    tasks = editing ? tasks.map(task => task.id === saved.id ? saved : task) : [...tasks, saved];
    error(''); render(); dialog.close(); announce('Task saved.');
  } catch (err) { $('#form-error').textContent = err.message; $('#form-error').hidden = false; }
  finally { busy = false; $('#save-task').disabled = false; }
});
$('#title').addEventListener('input', () => $('#title').setCustomValidity(''));
$('#confirm-delete').addEventListener('click', async () => {
  if (!deleting || busy) return;
  busy = true; $('#confirm-delete').disabled = true;
  try {
    await api(`/api/tasks/${deleting.id}`, { method: 'DELETE' });
    tasks = tasks.filter(task => task.id !== deleting.id); render(); deleteDialog.close(); error(''); announce('Task deleted.');
  } catch (err) { deleteDialog.close(); error(`Could not delete task: ${err.message}`); }
  finally { busy = false; $('#confirm-delete').disabled = false; }
});
document.querySelectorAll('.column').forEach(column => {
  column.addEventListener('dragover', event => { if (dragged) { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; column.classList.add('drop-target'); } });
  column.addEventListener('dragleave', event => { if (!column.contains(event.relatedTarget)) column.classList.remove('drop-target'); });
  column.addEventListener('drop', event => {
    event.preventDefault(); column.classList.remove('drop-target');
    const task = tasks.find(item => item.id === dragged && item.id === event.dataTransfer.getData('text/plain'));
    dragged = null; if (task) move(task, column.dataset.status);
  });
});
let theme;
try { theme = localStorage.getItem('studyboard-theme'); } catch {}
function setTheme(value) {
  document.documentElement.dataset.theme = value;
  $('#theme').textContent = value === 'dark' ? '☀' : '☾';
  $('#theme').setAttribute('aria-label', `Switch to ${value === 'dark' ? 'light' : 'dark'} theme`);
}
setTheme(theme || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
$('#theme').addEventListener('click', () => {
  const value = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  setTheme(value); try { localStorage.setItem('studyboard-theme', value); } catch {}
});
document.addEventListener('keydown', event => {
  if (event.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) && !dialog.open && !deleteDialog.open) { event.preventDefault(); $('#search').focus(); }
});
// Refresh overdue styling across midnight, using the user's local calendar date.
setInterval(() => { if (!dialog.open && !deleteDialog.open && !dragged) render(); }, 60000);
api().then(data => { tasks = data; render(); }).catch(err => { render(); error(`Could not load your tasks: ${err.message} Refresh the page to retry.`); });

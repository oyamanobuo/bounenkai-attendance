import liff from '@line/liff';
import './style.css';

const LIFF_ID = import.meta.env.VITE_LIFF_ID;
const API_URL = import.meta.env.VITE_API_URL;

const state = { token: null, rows: [], busy: false, filter: 'all' };
const root = document.querySelector('#root');

function esc(s='') {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function count(status) { return state.rows.filter(r => r.status === status).length; }
function summary() {
  const attending = state.rows.filter(r => r.status === 'attending').length;
  const absent = count('absent'), pending = state.rows.length - attending - absent;
  return {attending, absent, pending};
}
async function api(action, payload={}) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {'Content-Type':'application/json', 'Authorization': `Bearer ${state.token}`},
    body: JSON.stringify({action, ...payload})
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `通信エラー (${res.status})`);
  return data;
}
function render() {
  const s = summary();
  const filtered = state.rows.filter(r => state.filter === 'all' || r.status === state.filter);
  root.innerHTML = `
    <main class="wrap">
      <header>
        <div><p class="eyebrow">PRIVATE EVENT MANAGER</p><h1>忘年会 出欠管理</h1><p class="sub">幹事・主催者共有用</p></div>
        <button class="ghost" id="reload" ${state.busy?'disabled':''}>更新</button>
      </header>
      <section class="stats">
        <div class="stat green"><strong>${s.attending}</strong><span>参加</span></div>
        <div class="stat red"><strong>${s.absent}</strong><span>不参加</span></div>
        <div class="stat amber"><strong>${s.pending}</strong><span>保留・未回答</span></div>
      </section>
      <section class="panel">
        <div class="section-head"><h2>参加者一覧 <small>${state.rows.length}名</small></h2></div>
        <form id="add-form" class="add-form">
          <input id="new-name" maxlength="80" placeholder="参加者の名前を入力" required />
          <button class="primary" type="submit">追加</button>
        </form>
        <nav class="filters">
          ${[['all','すべて'],['attending','参加'],['absent','不参加'],['pending','保留'],['unanswered','未回答']].map(([v,l])=>`<button data-filter="${v}" class="${state.filter===v?'selected':''}">${l}</button>`).join('')}
        </nav>
        <div id="rows" class="rows">
          ${filtered.length ? filtered.map(rowHTML).join('') : '<p class="empty">該当する参加者はいません</p>'}
        </div>
      </section>
      <p class="foot">この画面は登録されたLINEアカウントのみ利用できます。</p>
      <div id="toast" role="status"></div>
    </main>`;
  document.querySelector('#reload').onclick = loadRows;
  document.querySelector('#add-form').onsubmit = addRow;
  document.querySelectorAll('[data-filter]').forEach(b => b.onclick = () => {state.filter=b.dataset.filter; render();});
  document.querySelectorAll('[data-status]').forEach(sel => sel.onchange = () => updateRow(sel.dataset.id, {status:sel.value}));
  document.querySelectorAll('[data-note]').forEach(inp => {
    inp.onchange = () => updateRow(inp.dataset.id, {note:inp.value});
  });
  document.querySelectorAll('[data-delete]').forEach(b => b.onclick = () => deleteRow(b.dataset.delete));
}
function rowHTML(r) {
  const labels = {attending:'参加', absent:'不参加', pending:'保留', unanswered:'未回答'};
  return `<article class="person">
    <div class="person-top">
      <div class="person-name">${esc(r.name)}</div>
      <button class="delete" data-delete="${r.id}" aria-label="${esc(r.name)}を削除">削除</button>
    </div>
    <div class="person-controls">
      <select data-status data-id="${r.id}" aria-label="出欠">
        ${Object.entries(labels).map(([v,l])=>`<option value="${v}" ${r.status===v?'selected':''}>${l}</option>`).join('')}
      </select>
      <input data-note data-id="${r.id}" value="${esc(r.note||'')}" maxlength="500" placeholder="備考（任意）" aria-label="備考"/>
    </div>
  </article>`;
}
function toast(message) {
  const el = document.querySelector('#toast');
  if (el) { el.textContent = message; el.classList.add('show'); setTimeout(()=>el.classList.remove('show'), 2400); }
}
async function loadRows() {
  try { state.busy=true; const d=await api('list'); state.rows=d.rows||[]; render(); }
  catch(e) { showError(e.message); }
  finally { state.busy=false; }
}
async function addRow(e) {
  e.preventDefault();
  const input=document.querySelector('#new-name'), name=input.value.trim();
  if (!name) return;
  try { await api('add',{name}); input.value=''; await loadRows(); toast('参加者を追加しました'); }
  catch(e) { toast(e.message); }
}
async function updateRow(id, changes) {
  try { await api('update',{id,...changes}); await loadRows(); toast('更新しました'); }
  catch(e) { toast(e.message); }
}
async function deleteRow(id) {
  const row=state.rows.find(r=>r.id===id);
  if (!confirm(`「${row?.name||'この参加者'}」を削除しますか？`)) return;
  try { await api('delete',{id}); await loadRows(); toast('削除しました'); }
  catch(e) { toast(e.message); }
}
function showError(message) {
  root.innerHTML = `<main class="wrap"><section class="panel error"><h1>利用できません</h1><p>${esc(message)}</p><p>設定が完了しているか、管理者に確認してください。</p></section></main>`;
}
async function start() {
  if (!LIFF_ID || !API_URL) return showError('初期設定がまだ完了していません。.envファイルを設定してください。');
  try {
    await liff.init({liffId:LIFF_ID});
    if (!liff.isLoggedIn()) { liff.login(); return; }
    state.token=liff.getIDToken();
    if (!state.token) throw new Error('LINEのIDトークンを取得できません。LIFFのopenid権限を確認してください。');
    await loadRows();
  } catch(e) { showError(e.message || 'LINE認証に失敗しました。'); }
}
start();

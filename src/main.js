import './style.css';

const API_URL = import.meta.env.VITE_API_URL;
const state = { rows: [], busy: false, filter: 'all', page: 'list', eventDate: '', eventPlace: '' };
const root = document.querySelector('#root');

function esc(s='') {
  return String(s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function count(status) { return state.rows.filter(r => r.status === status).length; }
function summary() {
  const attending = count('attending'), absent = count('absent');
  return {attending, absent, pending: state.rows.length - attending - absent};
}
async function api(action, payload={}) {
  const res = await fetch(API_URL, {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `通信エラー (${res.status})`);
  return data;
}
function header() {
  return `<header>
    <div><p class="eyebrow">EVENT MANAGER</p><h1>出欠管理</h1>
    <p class="sub">${state.eventDate ? esc(state.eventDate) : '開催日未設定'} ${state.eventPlace ? '・'+esc(state.eventPlace) : ''}</p></div>
    <button class="ghost" id="settings-open" aria-label="設定">⚙ 設定</button>
  </header>`;
}
function render() {
  if (state.page === 'settings') return renderSettings();
  const s=summary(), filtered=state.rows.filter(r=>state.filter==='all'||r.status===state.filter);
  root.innerHTML=`<main class="wrap">
    ${header()}
    <section class="stats">
      <div class="stat green"><strong>${s.attending}</strong><span>参加</span></div>
      <div class="stat red"><strong>${s.absent}</strong><span>不参加</span></div>
      <div class="stat amber"><strong>${s.pending}</strong><span>保留・未回答</span></div>
    </section>
    <section class="panel">
      <div class="section-head"><h2>参加者一覧 <small>${state.rows.length}名</small></h2><button class="ghost small" id="reload">更新</button></div>
      <form id="add-form" class="add-form"><input id="new-name" maxlength="80" placeholder="参加者の名前を入力" required/><button class="primary" type="submit">追加</button></form>
      <nav class="filters">${[['all','すべて'],['attending','参加'],['absent','不参加'],['pending','保留'],['unanswered','未回答']].map(([v,l])=>`<button data-filter="${v}" class="${state.filter===v?'selected':''}">${l}</button>`).join('')}</nav>
      <div id="rows" class="rows">${filtered.length?filtered.map(rowHTML).join(''):'<p class="empty">該当する参加者はいません</p>'}</div>
    </section><div id="toast" role="status"></div></main>`;
  document.querySelector('#settings-open').onclick=()=>{state.page='settings';render();};
  document.querySelector('#reload').onclick=loadRows;
  document.querySelector('#add-form').onsubmit=addRow;
  document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{state.filter=b.dataset.filter;render();});
  document.querySelectorAll('[data-status]').forEach(sel=>sel.onchange=()=>updateRow(sel.dataset.id,{status:sel.value}));
  document.querySelectorAll('[data-note]').forEach(inp=>inp.onchange=()=>updateRow(inp.dataset.id,{note:inp.value}));
  document.querySelectorAll('[data-delete]').forEach(b=>b.onclick=()=>deleteRow(b.dataset.delete));
}
function renderSettings() {
  root.innerHTML=`<main class="wrap">
    <header><div><p class="eyebrow">EVENT SETTINGS</p><h1>設定</h1><p class="sub">開催情報を登録します</p></div><button class="ghost" id="back">戻る</button></header>
    <section class="panel settings-panel">
      <form id="settings-form">
        <label for="event-date">開催日</label><input id="event-date" type="date" value="${esc(state.eventDate)}"/>
        <label for="event-place">場所</label><input id="event-place" type="text" maxlength="120" placeholder="例：池袋 ノット" value="${esc(state.eventPlace)}"/>
        <button class="primary save-settings" type="submit">保存</button>
      </form>
    </section><div id="toast" role="status"></div></main>`;
  document.querySelector('#back').onclick=()=>{state.page='list';render();};
  document.querySelector('#settings-form').onsubmit=saveSettings;
}
function rowHTML(r) {
  const labels={attending:'参加',absent:'不参加',pending:'保留',unanswered:'未回答'};
  return `<article class="person"><div class="person-name">${esc(r.name)}</div>
    <select data-status data-id="${r.id}" aria-label="出欠">${Object.entries(labels).map(([v,l])=>`<option value="${v}" ${r.status===v?'selected':''}>${l}</option>`).join('')}</select>
    <input class="note" data-note data-id="${r.id}" value="${esc(r.note||'')}" maxlength="500" placeholder="備考" aria-label="備考"/>
    <button class="delete" data-delete="${r.id}" aria-label="${esc(r.name)}を削除">削除</button></article>`;
}
function toast(message) {
  const el=document.querySelector('#toast');
  if(el){el.textContent=message;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),2400);}
}
async function loadRows() {
  try {state.busy=true;const d=await api('list');state.rows=d.rows||[];render();}
  catch(e){showError(e.message);}
  finally{state.busy=false;}
}
async function loadSettings() {
  try {const d=await api('getSettings');state.eventDate=d.eventDate||'';state.eventPlace=d.eventPlace||'';}
  catch(e){showError(e.message);}
}
async function saveSettings(e) {
  e.preventDefault();
  const eventDate=document.querySelector('#event-date').value;
  const eventPlace=document.querySelector('#event-place').value.trim();
  try {
    await api('updateSettings',{eventDate,eventPlace});
    state.eventDate=eventDate;state.eventPlace=eventPlace;state.page='list';render();toast('開催情報を保存しました');
  } catch(err){toast(err.message);}
}
async function addRow(e) {
  e.preventDefault();const input=document.querySelector('#new-name'),name=input.value.trim();if(!name)return;
  try{await api('add',{name});input.value='';await loadRows();toast('参加者を追加しました');}catch(err){toast(err.message);}
}
async function updateRow(id,changes) {
  try{await api('update',{id,...changes});await loadRows();toast('更新しました');}catch(err){toast(err.message);}
}
async function deleteRow(id) {
  const row=state.rows.find(r=>r.id===id);if(!confirm(`「${row?.name||'この参加者'}」を削除しますか？`))return;
  try{await api('delete',{id});await loadRows();toast('削除しました');}catch(err){toast(err.message);}
}
function showError(message) {
  root.innerHTML=`<main class="wrap"><section class="panel error"><h1>利用できません</h1><p>${esc(message)}</p></section></main>`;
}
async function start() {
  if(!API_URL)return showError('APIの接続先が設定されていません。');
  try{await loadSettings();const d=await api('list');state.rows=d.rows||[];render();}
  catch(e){showError(e.message);}
}
start();

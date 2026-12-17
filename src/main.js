import './style.css';
const API_URL=import.meta.env.VITE_API_URL;
const root=document.querySelector('#root');
const state={events:[],rows:[],event:null,page:'home',filter:'all'};
const eventId=()=>new URLSearchParams(location.search).get('event')||'';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function api(action,payload={}){const r=await fetch(API_URL,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...payload})});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error||'通信エラー');return d;}
function setEventUrl(id){const u=new URL(location.href);u.searchParams.set('event',id);history.pushState({},'',u);state.page='list';loadEvent();}
function homeUrl(){const u=new URL(location.href);u.searchParams.delete('event');history.pushState({},'',u);state.event=null;state.rows=[];state.page='home';renderHome();}
function renderHome(){
 state.page='home';
 root.innerHTML=`<main class="wrap"><header><div><p class="eyebrow">EVENT MANAGER</p><h1>出欠管理人さん太郎</h1></div></header>
 <section class="panel"><div class="section-head"><h2>日程一覧</h2><button class="primary" id="new-event">＋ 日程を作成</button></div>
 <div class="event-list">${state.events.length?state.events.map(e=>`<button class="event-card" data-event="${esc(e.id)}"><strong>${esc(e.date||'日付未設定')}</strong><span>${esc(e.place||'場所未設定')}</span><span class="event-arrow">›</span></button>`).join(''):'<p class="empty">日程はまだありません</p>'}</div></section></main>`;
 document.querySelector('#new-event').onclick=()=>renderCreate();
 document.querySelectorAll('[data-event]').forEach(b=>b.onclick=()=>setEventUrl(b.dataset.event));
}
function renderCreate(){
 state.page='create';
 root.innerHTML=`<main class="wrap"><header><div><p class="eyebrow">NEW EVENT</p><h1>日程を作成</h1><p class="sub">開催日と場所を登録します</p></div><button class="ghost" id="cancel">戻る</button></header>
 <section class="panel settings-panel"><form id="create-form"><label for="date">開催日</label><input id="date" type="date"/><label for="place">場所</label><input id="place" maxlength="120" placeholder="例：池袋 ノット"/><label for="fee">会費（円）</label><input id="fee" type="number" min="0" step="100" value="0" inputmode="numeric"/><button class="primary save-settings" type="submit">作成する</button></form></section></main>`;
 document.querySelector('#cancel').onclick=renderHome;
 document.querySelector('#create-form').onsubmit=async e=>{e.preventDefault();try{const d=await api('createEvent',{date:document.querySelector('#date').value,place:document.querySelector('#place').value.trim(),fee:Number(document.querySelector('#fee').value||0)});state.events.unshift(d.event);setEventUrl(d.event.id);}catch(err){alert(err.message);}};
}
function render(){
 const e=state.event,s={yes:state.rows.filter(r=>r.status==='attending').length,no:state.rows.filter(r=>r.status==='absent').length};
 const filtered=state.rows.filter(r=>state.filter==='all'||r.status===state.filter);const attending=state.rows.filter(r=>r.status==='attending');const paid=attending.filter(r=>r.paid).length;const unpaid=attending.length-paid;const fee=Number(e.fee)||0;
 root.innerHTML=`<main class="wrap"><header><div><p class="eyebrow">出欠管理人さん太郎</p><h1>${esc(e.date||'日程')}</h1><p class="sub">${esc(e.place||'場所未設定')}</p></div><div class="head-actions"><button class="ghost" id="home">日程一覧</button><button class="ghost" id="edit">⚙ 設定</button></div></header>
 <div class="share-row"><span>この日程の専用URL</span><button class="ghost small" id="copy-url">URLをコピー</button></div>
 <section class="stats"><div class="stat green"><strong>${s.yes}</strong><span>参加</span></div><div class="stat red"><strong>${s.no}</strong><span>不参加</span></div><div class="stat amber"><strong>${state.rows.length-s.yes-s.no}</strong><span>保留・未回答</span></div></section>
 <section class="fee-summary"><div class="fee-heading"><strong>会費の受領状況</strong><span>設定会費：${fee.toLocaleString('ja-JP')}円</span></div><div class="fee-numbers"><div><strong>${paid}名</strong><span>受領済み</span></div><div><strong>${unpaid}名</strong><span>未受領</span></div><div><strong>${(paid*fee).toLocaleString('ja-JP')}円</strong><span>受領済み金額</span></div><div><strong>${(unpaid*fee).toLocaleString('ja-JP')}円</strong><span>未受領金額</span></div></div><p class="fee-note">※参加の方を対象に集計しています。</p></section>
 <section class="panel"><div class="section-head"><h2>参加者一覧 <small>${state.rows.length}名</small></h2><button class="ghost small" id="reload">更新</button></div>
 <form id="add-form" class="add-form"><input id="new-name" maxlength="80" placeholder="参加者の名前を入力" required/><button class="primary" type="submit">追加</button></form>
 <nav class="filters">${[['all','すべて'],['attending','参加'],['absent','不参加'],['pending','保留'],['unanswered','未回答']].map(([v,l])=>`<button data-filter="${v}" class="${state.filter===v?'selected':''}">${l}</button>`).join('')}</nav>
 <div class="rows">${filtered.length?filtered.map(rowHTML).join(''):'<p class="empty">該当する参加者はいません</p>'}</div></section><div id="toast" role="status"></div></main>`;
 document.querySelector('#home').onclick=homeUrl;document.querySelector('#edit').onclick=renderEdit;document.querySelector('#reload').onclick=loadEvent;
 document.querySelector('#copy-url').onclick=()=>{navigator.clipboard.writeText(location.href).then(()=>toast('URLをコピーしました')).catch(()=>prompt('このURLをコピーしてください',location.href));};
 document.querySelector('#add-form').onsubmit=addRow;
 document.querySelectorAll('[data-filter]').forEach(b=>b.onclick=()=>{state.filter=b.dataset.filter;render();});
 document.querySelectorAll('[data-status]').forEach(x=>x.onchange=()=>updateRow(x.dataset.id,{status:x.value}));
 document.querySelectorAll('[data-paid]').forEach(x=>x.onchange=()=>updateRow(x.dataset.id,{paid:x.checked}));
 document.querySelectorAll('[data-note]').forEach(x=>x.onchange=()=>updateRow(x.dataset.id,{note:x.value}));
 document.querySelectorAll('[data-delete]').forEach(x=>x.onclick=()=>deleteRow(x.dataset.delete));
}
function rowHTML(r){const labels={attending:'参加',absent:'不参加',pending:'保留',unanswered:'未回答'};return `<article class="person status-${esc(r.status||'unanswered')}"><div class="person-name">${esc(r.name)}</div><select data-status data-id="${r.id}">${Object.entries(labels).map(([v,l])=>`<option value="${v}" ${r.status===v?'selected':''}>${l}</option>`).join('')}</select><input class="note" data-note data-id="${r.id}" value="${esc(r.note)}" maxlength="500" placeholder="備考"/><label class="paid-check"><input type="checkbox" data-paid data-id="${r.id}" ${r.paid?'checked':''}/>受領</label><button class="delete" data-delete="${r.id}">削除</button></article>`;}
function renderEdit(){root.innerHTML=`<main class="wrap"><header><div><p class="eyebrow">EVENT SETTINGS</p><h1>日程の設定</h1></div><button class="ghost" id="back">戻る</button></header><section class="panel settings-panel"><form id="edit-form"><label for="date">開催日</label><input id="date" type="date" value="${esc(state.event.date)}"/><label for="place">場所</label><input id="place" maxlength="120" value="${esc(state.event.place)}"/><label for="fee">会費（円）</label><input id="fee" type="number" min="0" step="100" value="${Number(state.event.fee)||0}" inputmode="numeric"/><button class="primary save-settings">保存</button></form></section></main>`;document.querySelector('#back').onclick=render;document.querySelector('#edit-form').onsubmit=async e=>{e.preventDefault();try{const date=document.querySelector('#date').value,place=document.querySelector('#place').value.trim(),fee=Number(document.querySelector('#fee').value||0);if(!Number.isFinite(fee)||fee<0||!Number.isInteger(fee))throw new Error('会費は0円以上の整数で入力してください');await api('updateEvent',{id:state.event.id,date,place,fee});state.event={...state.event,date,place,fee};const i=state.events.findIndex(x=>x.id===state.event.id);if(i>=0)state.events[i]=state.event;render();}catch(err){alert(err.message);}};}
function toast(m){const x=document.querySelector('#toast');if(x){x.textContent=m;x.classList.add('show');setTimeout(()=>x.classList.remove('show'),2200);}}
async function loadEvent(){try{const d=await api('getEventData',{id:eventId()});state.event=d.event;state.rows=d.rows||[];render();}catch(e){showError(e.message);}}
async function addRow(e){e.preventDefault();const x=document.querySelector('#new-name');try{await api('add',{eventId:eventId(),name:x.value.trim()});await loadEvent();toast('参加者を追加しました');}catch(err){toast(err.message);}}
async function updateRow(id,p){try{await api('update',{eventId:eventId(),id,...p});await loadEvent();toast('更新しました');}catch(e){toast(e.message);}}
async function deleteRow(id){const r=state.rows.find(x=>x.id===id);if(!confirm('「'+(r?.name||'参加者')+'」を削除しますか？'))return;try{await api('delete',{eventId:eventId(),id});await loadEvent();}catch(e){toast(e.message);}}
function showError(m){root.innerHTML=`<main class="wrap"><section class="panel error"><h1>エラー</h1><p>${esc(m)}</p><button class="ghost" id="home">日程一覧へ</button></section></main>`;document.querySelector('#home').onclick=homeUrl;}
async function start(){if(!API_URL)return showError('APIの接続先が設定されていません');try{if(eventId())await loadEvent();else{const d=await api('listEvents');state.events=d.events||[];renderHome();}}catch(e){showError(e.message);}}
window.addEventListener('popstate',()=>{if(eventId())loadEvent();else start();});
start();

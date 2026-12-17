const corsHeaders={"Access-Control-Allow-Origin":"https://oyamanobuo.github.io","Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type"};
function json(data,status=200){return new Response(JSON.stringify(data),{status,headers:{...corsHeaders,"Content-Type":"application/json"}});}
function b64url(input){const bytes=typeof input==="string"?new TextEncoder().encode(input):input;let b="";for(const x of bytes)b+=String.fromCharCode(x);return btoa(b).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");}
async function googleToken(env){let pem=String(env.GOOGLE_PRIVATE_KEY||"").trim();if(pem.startsWith("{"))pem=JSON.parse(pem).private_key||pem;if((pem.startsWith('"')&&pem.endsWith('"'))||(pem.startsWith("'")&&pem.endsWith("'")))pem=pem.slice(1,-1);pem=pem.replace(/\\r/g,"").replace(/\\n/g,"\n").replace(/\r/g,"");const body=pem.replace(/-----BEGIN (?:RSA )?PRIVATE KEY-----|-----END (?:RSA )?PRIVATE KEY-----|\s/g,"");if(!body||!/^[A-Za-z0-9+/]+={0,2}$/.test(body)||body.length%4)throw new Error("GOOGLE_PRIVATE_KEYの形式が不正です");const der=Uint8Array.from(atob(body),c=>c.charCodeAt(0));const key=await crypto.subtle.importKey("pkcs8",der,{name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"},false,["sign"]);const now=Math.floor(Date.now()/1000);const unsigned=b64url(JSON.stringify({alg:"RS256",typ:"JWT"}))+"."+b64url(JSON.stringify({iss:env.GOOGLE_SERVICE_ACCOUNT_EMAIL,scope:"https://www.googleapis.com/auth/spreadsheets",aud:"https://oauth2.googleapis.com/token",iat:now,exp:now+3600}));const sig=await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(unsigned));const res=await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion:unsigned+"."+b64url(new Uint8Array(sig))})});const d=await res.json();if(!res.ok)throw new Error(d.error_description||d.error||"Google認証エラー");return d.access_token;}
async function sheets(env,path,token,opt={}){const r=await fetch("https://sheets.googleapis.com/v4/spreadsheets/"+env.SPREADSHEET_ID+path,{...opt,headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",...(opt.headers||{})}});const d=await r.json().catch(()=>({}));if(!r.ok)throw new Error(d.error?.message||"Google Sheets APIエラー");return d;}
const range=(tab,r)=>"/values/"+encodeURIComponent("'"+tab+"'!"+r);
async function ensureTabs(env,token){
 const meta=await sheets(env,"?fields=sheets.properties",token);const have=(meta.sheets||[]).map(s=>s.properties.title);const req=[];
 if(!have.includes("日程"))req.push({addSheet:{properties:{title:"日程"}}});
 if(req.length)await sheets(env,":batchUpdate",token,{method:"POST",body:JSON.stringify({requests:req})});
 const ev=await sheets(env,range("日程","A1:D"),token);
 if(!ev.values||!ev.values.length)await sheets(env,range("日程","A1:D1")+"?valueInputOption=RAW",token,{method:"PUT",body:JSON.stringify({values:[["id","date","place","fee"]]})});
 else if(!ev.values[0][3])await sheets(env,range("日程","D1")+"?valueInputOption=RAW",token,{method:"PUT",body:JSON.stringify({values:[["fee"]]})});
 await sheets(env,range("参加者","H1:I1")+"?valueInputOption=RAW",token,{method:"PUT",body:JSON.stringify({values:[["paid","paid_at"]]})});
 // Migrate the existing single-event data into the first event, preserving its attendees and event details.
 const oldInfo=await sheets(env,range("参加者","G1:H1"),token);
 const oldDate=oldInfo.values?.[0]?.[0]||"",oldPlace=oldInfo.values?.[0]?.[1]||"";
 const people=await sheets(env,range("参加者","A:I"),token);
 const legacy=(people.values||[]).slice(1);
 const ids=await readEvents(env,token);
 if(ids.length===0&&(legacy.length>0||oldDate||oldPlace)){
  const id=crypto.randomUUID();
  await sheets(env,range("日程","A:C")+":append?valueInputOption=RAW&insertDataOption=INSERT_ROWS",token,{method:"POST",body:JSON.stringify({values:[[id,oldDate,oldPlace]]})});
  if(legacy.length)await sheets(env,range("参加者","G1:G"+(legacy.length+1))+"?valueInputOption=RAW",token,{method:"PUT",body:JSON.stringify({values:[["event_id"],...legacy.map(()=>[id])]})});
 }else if(ids.length&&legacy.some(row=>!row[6])){
  const id=ids[0].id;
  await sheets(env,range("参加者","G1:G"+(legacy.length+1))+"?valueInputOption=RAW",token,{method:"PUT",body:JSON.stringify({values:[["event_id"],...legacy.map(row=>[row[6]||id])]})});
 }else{
  await sheets(env,range("参加者","G1")+"?valueInputOption=RAW",token,{method:"PUT",body:JSON.stringify({values:[["event_id"]]})});
 }
}
async function readEvents(env,token){const d=await sheets(env,range("日程","A1:D"),token);return(d.values||[]).slice(1).filter(r=>r[0]).map(r=>({id:r[0],date:r[1]||"",place:r[2]||"",fee:Number(r[3]||0)}));}
async function participantRows(env,token){const d=await sheets(env,range("参加者","A:G"),token);return(d.values||[]).slice(1).map((r,i)=>({id:r[0]||"",name:r[1]||"",status:r[2]||"unanswered",note:r[3]||"",created_at:r[4]||"",updated_at:r[5]||"",eventId:r[6]||"",paid:String(r[7]||"").toUpperCase()==="TRUE",paid_at:r[8]||"",rowNumber:i+2}));}
export default {async fetch(request,env){
 if(request.method==="OPTIONS")return new Response(null,{headers:corsHeaders});if(request.method!=="POST")return json({error:"Method not allowed"},405);
 try{
 const input=await request.json(),token=await googleToken(env);
 let events=await readEvents(env,token);
 if(input.action==="listEvents")return json({events});
 if(input.action==="getEventData"){
  const event=events.find(e=>e.id===input.id);if(!event)return json({error:"日程が見つかりません"},404);
  const rows=await participantRows(env,token);
  return json({event,rows:rows.filter(r=>r.eventId===input.id).map(({rowNumber,eventId,...r})=>r)});
 }
 if(input.action==="createEvent"){
  const id=crypto.randomUUID(),date=String(input.date||""),place=String(input.place||"").trim(),fee=Number(input.fee||0);if(place.length>120)return json({error:"場所は120文字以内です"},400);if(!Number.isInteger(fee)||fee<0)return json({error:"会費は0円以上の整数で入力してください"},400);
  await sheets(env,range("日程","A:D")+":append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS",token,{method:"POST",body:JSON.stringify({values:[[id,date,place,fee]]})});
  return json({event:{id,date,place,fee}});
 }
 if(input.action==="getEvent"||input.action==="updateEvent"){
  const event=events.find(e=>e.id===input.id);if(!event)return json({error:"日程が見つかりません"},404);
  if(input.action==="getEvent")return json({event});
  const d=String(input.date||""),p=String(input.place||"").trim(),fee=Number(input.fee||0);if(p.length>120)return json({error:"場所は120文字以内です"},400);if(!Number.isInteger(fee)||fee<0)return json({error:"会費は0円以上の整数で入力してください"},400);
  const idx=events.findIndex(e=>e.id===input.id)+2;await sheets(env,range("日程","B"+idx+":D"+idx)+"?valueInputOption=USER_ENTERED",token,{method:"PUT",body:JSON.stringify({values:[[d,p,fee]]})});return json({ok:true});
 }
 const eventId=String(input.eventId||"");if(!events.some(e=>e.id===eventId))return json({error:"日程が見つかりません"},404);
 const rows=await participantRows(env,token),selected=rows.filter(r=>r.eventId===eventId);
 if(input.action==="list")return json({rows:selected.map(({rowNumber,eventId,...r})=>r)});
 if(input.action==="add"){
  const name=String(input.name||"").trim();if(!name||name.length>80)return json({error:"名前は1〜80文字で入力してください"},400);
  const now=new Date().toISOString(),row={id:crypto.randomUUID(),name,status:"unanswered",note:"",created_at:now,updated_at:now};
  await sheets(env,range("参加者","A:G")+":append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS",token,{method:"POST",body:JSON.stringify({values:[[row.id,name,row.status,"",now,now,eventId,false,""]]})});return json({row});
 }
 if(["update","delete"].includes(input.action)){
  const row=selected.find(r=>r.id===input.id);if(!row)return json({error:"参加者が見つかりません"},404);
  if(input.action==="delete"){const m=await sheets(env,"?fields=sheets.properties",token),sh=m.sheets?.find(s=>s.properties.title==="参加者");await sheets(env,":batchUpdate",token,{method:"POST",body:JSON.stringify({requests:[{deleteDimension:{range:{sheetId:sh.properties.sheetId,dimension:"ROWS",startIndex:row.rowNumber-1,endIndex:row.rowNumber}}}]})});return json({ok:true});}
  const status=input.status===undefined?row.status:String(input.status),note=input.note===undefined?row.note:String(input.note),paid=input.paid===undefined?row.paid:Boolean(input.paid);if(!["attending","absent","pending","unanswered"].includes(status))return json({error:"出欠の値が不正です"},400);if(note.length>500)return json({error:"備考は500文字以内です"},400);
  const now=new Date().toISOString(),paidAt=input.paid===undefined?row.paid_at:(paid?(row.paid?row.paid_at:now):"");await sheets(env,range("参加者","C"+row.rowNumber+":I"+row.rowNumber)+"?valueInputOption=USER_ENTERED",token,{method:"PUT",body:JSON.stringify({values:[[status,note,row.created_at,now,eventId,paid,paidAt]]})});return json({ok:true});
 }
 return json({error:"不明な操作です"},400);
 }catch(e){return json({error:e.message||"サーバーエラー"},500);}
}};

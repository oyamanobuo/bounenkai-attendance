const corsHeaders = {
  "Access-Control-Allow-Origin": "https://oyamanobuo.github.io",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
};

function json(data, status=200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });
}
function b64url(input) {
  const bytes = typeof input === "string" ? new TextEncoder().encode(input) : input;
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,"");
}
async function googleToken(env) {
  let keyPem = String(env.GOOGLE_PRIVATE_KEY || "").trim();
  // Accept either a PEM value or a downloaded Google service-account JSON value.
  if (keyPem.startsWith("{")) {
    try { keyPem = JSON.parse(keyPem).private_key || keyPem; }
    catch { throw new Error("GOOGLE_PRIVATE_KEYのJSON形式を読み取れません"); }
  }
  // Remove optional wrapping quotes and normalize escaped/newline characters.
  if ((keyPem.startsWith('"') && keyPem.endsWith('"')) || (keyPem.startsWith("'") && keyPem.endsWith("'"))) {
    keyPem = keyPem.slice(1, -1);
  }
  keyPem = keyPem.replace(/\\r/g, "").replace(/\\n/g, "\n").replace(/\r/g, "");
  const body = keyPem.replace(/-----BEGIN (?:RSA )?PRIVATE KEY-----|-----END (?:RSA )?PRIVATE KEY-----|\s/g, "");
  if (!body || !/^[A-Za-z0-9+/]+={0,2}$/.test(body) || body.length % 4 !== 0) {
    throw new Error("GOOGLE_PRIVATE_KEYの形式が不正です。Googleサービスアカウントのprivate_key（-----BEGIN PRIVATE KEY-----からENDまで）を登録してください");
  }
  let der;
  try { der = Uint8Array.from(atob(body), c => c.charCodeAt(0)); }
  catch { throw new Error("GOOGLE_PRIVATE_KEYをBase64として読み取れません。CloudflareのSecret値を確認してください"); }
  const key = await crypto.subtle.importKey("pkcs8", der, {name:"RSASSA-PKCS1-v1_5",hash:"SHA-256"}, false, ["sign"]);
  const now = Math.floor(Date.now()/1000);
  const unsigned = b64url(JSON.stringify({alg:"RS256",typ:"JWT"}))+"."+b64url(JSON.stringify({
    iss:env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    scope:"https://www.googleapis.com/auth/spreadsheets",
    aud:"https://oauth2.googleapis.com/token",
    iat:now, exp:now+3600
  }));
  const signature = await crypto.subtle.sign("RSASSA-PKCS1-v1_5",key,new TextEncoder().encode(unsigned));
  const assertion = unsigned+"."+b64url(new Uint8Array(signature));
  const res = await fetch("https://oauth2.googleapis.com/token",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({grant_type:"urn:ietf:params:oauth:grant-type:jwt-bearer",assertion})});
  const data = await res.json();
  if (!res.ok) throw new Error(data.error_description || data.error || "Google認証エラー");
  return data.access_token;
}
async function sheets(env, path, token, options={}) {
  const res = await fetch("https://sheets.googleapis.com/v4/spreadsheets/"+env.SPREADSHEET_ID+path,{
    ...options, headers:{Authorization:"Bearer "+token,"Content-Type":"application/json",...(options.headers||{})}
  });
  const data = await res.json().catch(()=>({}));
  if (!res.ok) throw new Error(data.error?.message || "Google Sheets APIエラー");
  return data;
}
async function verifyLine(idToken, env) {
  const res = await fetch("https://api.line.me/oauth2/v2.1/verify",{method:"POST",headers:{"Content-Type":"application/x-www-form-urlencoded"},body:new URLSearchParams({id_token:idToken,client_id:env.LINE_CHANNEL_ID})});
  const data = await res.json();
  if (!res.ok || !data.sub) throw new Error("LINE認証に失敗しました");
  return data.sub;
}
export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null,{headers:corsHeaders});
    if (request.method !== "POST") return json({error:"Method not allowed"},405);
    try {
      const auth = request.headers.get("Authorization") || "";
      const idToken = auth.startsWith("Bearer ") ? auth.slice(7) : "";
      if (!idToken) return json({error:"LINE認証が必要です"},401);
      const lineUserId = await verifyLine(idToken,env);
      const admins = (env.ADMIN_LINE_USER_IDS || "").split(",").map(s=>s.trim()).filter(Boolean);
      const isAdmin = admins.includes(lineUserId);
      const input = await request.json();
      if (["update","delete"].includes(input.action) && !isAdmin) return json({error:"変更・削除は幹事のみ可能です"},403);
      const token = await googleToken(env);
      const range = "'参加者'!A:F";
      const result = await sheets(env,"/values/"+encodeURIComponent(range),token);
      const values = result.values || [];
      const rows = values.slice(1).map((r,i)=>({id:r[0]||"",name:r[1]||"",status:r[2]||"unanswered",note:r[3]||"",created_at:r[4]||"",updated_at:r[5]||"",rowNumber:i+2}));
      if (input.action === "list") return json({rows:rows.map(({rowNumber,...r})=>r)});
      if (input.action === "add") {
        const name = String(input.name||"").trim();
        if (!name || name.length>80) return json({error:"名前は1〜80文字で入力してください"},400);
        const now = new Date().toISOString();
        const row = {id:crypto.randomUUID(),name,status:"unanswered",note:"",created_at:now,updated_at:now};
        await sheets(env,"/values/"+encodeURIComponent("'参加者'!A:F")+":append?valueInputOption=USER_ENTERED&insertDataOption=INSERT_ROWS",token,{method:"POST",body:JSON.stringify({values:[[row.id,row.name,row.status,row.note,row.created_at,row.updated_at]]})});
        return json({row});
      }
      if (["update","delete"].includes(input.action)) {
        const row = rows.find(r=>r.id===input.id);
        if (!row) return json({error:"対象の参加者が見つかりません"},404);
        if (input.action==="delete") {
          const meta=await sheets(env,"?fields=sheets.properties",token);
          const sheet=meta.sheets?.find(s=>s.properties.title==="参加者");
          if (!sheet) throw new Error("参加者シートが見つかりません");
          await sheets(env,":batchUpdate",token,{method:"POST",body:JSON.stringify({requests:[{deleteDimension:{range:{sheetId:sheet.properties.sheetId,dimension:"ROWS",startIndex:row.rowNumber-1,endIndex:row.rowNumber}}}]})});
          return json({ok:true});
        }
        const status = input.status===undefined ? row.status : String(input.status);
        const note = input.note===undefined ? row.note : String(input.note);
        if (!["attending","absent","pending","unanswered"].includes(status)) return json({error:"出欠の値が不正です"},400);
        if (note.length>500) return json({error:"備考は500文字以内です"},400);
        const updated = new Date().toISOString();
        await sheets(env,"/values/"+encodeURIComponent("'参加者'!C"+row.rowNumber+":F"+row.rowNumber)+"?valueInputOption=USER_ENTERED",token,{method:"PUT",body:JSON.stringify({values:[[status,note,row.created_at,updated]]})});
        return json({ok:true});
      }
      return json({error:"不明な操作です"},400);
    } catch(e) { return json({error:e.message||"サーバーエラー"},500); }
  }
};
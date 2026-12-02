import { serve } from "https://deno.land/std@0.224.0/http/server.ts";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

function response(data: unknown, status=200) {
  return new Response(JSON.stringify(data), {status, headers:{...cors,"Content-Type":"application/json"}});
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", {headers:cors});
  if (req.method !== "POST") return response({error:"Method not allowed"},405);

  try {
    const auth = req.headers.get("Authorization") || "";
    const idToken = auth.replace(/^Bearer\s+/i,"");
    if (!idToken) return response({error:"LINE認証が必要です"},401);

    const lineChannelId = Deno.env.get("LINE_CHANNEL_ID")!;
    const verifyBody = new URLSearchParams({id_token:idToken, client_id:lineChannelId});
    const verifyRes = await fetch("https://api.line.me/oauth2/v2.1/verify", {
      method:"POST",
      headers:{"Content-Type":"application/x-www-form-urlencoded"},
      body:verifyBody
    });
    if (!verifyRes.ok) return response({error:"LINE認証を確認できませんでした。再度ログインしてください"},401);
    const profile = await verifyRes.json();
    const allowed = (Deno.env.get("ADMIN_LINE_USER_IDS") || "").split(",").map(x=>x.trim()).filter(Boolean);
    if (!allowed.includes(profile.sub)) return response({error:`このLINEアカウントには編集権限がありません。管理者登録用LINEユーザーID: ${profile.sub}`},403);

    const body = await req.json();
    const url = Deno.env.get("SUPABASE_URL")!;
    const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const headers = {apikey:key, Authorization:`Bearer ${key}`, "Content-Type":"application/json", Prefer:"return=representation"};
    const base = `${url}/rest/v1/attendees`;

    if (body.action === "list") {
      const r = await fetch(`${base}?select=id,name,status,note,created_at,updated_at&order=created_at.asc`,{headers});
      return response({rows:await r.json()},r.status);
    }
    if (body.action === "add") {
      const name = String(body.name||"").trim();
      if (!name || name.length>80) return response({error:"名前は1〜80文字で入力してください"},400);
      const r = await fetch(base,{method:"POST",headers,body:JSON.stringify({name})});
      return response({row:(await r.json())?.[0]},r.status);
    }
    if (body.action === "update") {
      const id = String(body.id||"");
      const patch: Record<string,string> = {updated_at:new Date().toISOString()};
      if (typeof body.status === "string" && ["attending","absent","pending","unanswered"].includes(body.status)) patch.status=body.status;
      if (typeof body.note === "string" && body.note.length<=500) patch.note=body.note;
      if (Object.keys(patch).length===1) return response({error:"変更内容がありません"},400);
      const r = await fetch(`${base}?id=eq.${encodeURIComponent(id)}`,{method:"PATCH",headers,body:JSON.stringify(patch)});
      return response({row:(await r.json())?.[0]},r.status);
    }
    if (body.action === "delete") {
      const id = String(body.id||"");
      const r = await fetch(`${base}?id=eq.${encodeURIComponent(id)}`,{method:"DELETE",headers});
      return response({ok:r.ok},r.status);
    }
    return response({error:"不明な操作です"},400);
  } catch (e) {
    return response({error:e instanceof Error ? e.message : "サーバーエラー"},500);
  }
});

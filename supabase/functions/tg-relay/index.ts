// Relays a Telegram message from the dashboard (hosted inside Iraq, where Telegram is blocked).
// JWT verification stays ON: only a caller holding the project's service-role key can use it.
Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("POST only", { status: 405 });
  try {
    const { token, chat_id, text } = await req.json();
    if (!token || !chat_id || !text) return new Response("missing fields", { status: 400 });
    const r = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ chat_id, text, disable_web_page_preview: true }),
    });
    return new Response(await r.text(), { status: r.status, headers: { "content-type": "application/json" } });
  } catch (e) {
    return new Response(String(e), { status: 500 });
  }
});

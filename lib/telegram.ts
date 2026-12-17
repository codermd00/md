/** إشعار Telegram — التوكن ومعرّف الدردشة من متغيرات البيئة فقط. لا يفشل أبداً (يعيد false).
 *  الإرسال يمر عبر دالة Supabase (tg-relay) لأن تلغرام محجوب داخل العراق؛ وإن فشلت تُجرَّب الواجهة مباشرة. */
async function post(url: string, body: any, headers: Record<string, string> = {}): Promise<boolean> {
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 10000);
  try {
    const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: ctl.signal });
    return res.ok;
  } catch { return false; } finally { clearTimeout(t); }
}

export async function sendTelegram(text: string): Promise<boolean> {
  const token = process.env.TELEGRAM_BOT_TOKEN, chat = process.env.TELEGRAM_CHAT_ID;
  if (!token || !chat) return false;
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (base && key && await post(`${base}/functions/v1/tg-relay`, { token, chat_id: chat, text }, { authorization: `Bearer ${key}`, apikey: key })) return true;
  return post(`https://api.telegram.org/bot${token}/sendMessage`, { chat_id: chat, text, disable_web_page_preview: true });
}

export async function notifyEnabled(db: any, key: "notify_new_post" | "notify_run_done" | "notify_error"): Promise<boolean> {
  const { data } = await db.from("settings").select("value").eq("key", key).maybeSingle();
  return data ? data.value !== false : true;
}

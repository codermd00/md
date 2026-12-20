// OpenRouter, one paid model (needs credit on the OpenRouter account).
// Change the model with the AI_MODEL env variable (any OpenRouter model id).
const DEFAULT_MODEL = "anthropic/claude-sonnet-4.5";
const TIMEOUT_MS = 60000;

export async function askAI(system: string, user: string): Promise<{ ok: boolean; text: string; model?: string }> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return { ok: false, text: "OPENROUTER_API_KEY is not set" };
  const model = (process.env.AI_MODEL || "").trim() || DEFAULT_MODEL;
  try {
    const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "x-title": "Ads Dashboard" },
      body: JSON.stringify({ model, max_tokens: 2500, temperature: 0.3, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const j: any = await res.json().catch(() => ({}));
    const text = j?.choices?.[0]?.message?.content;
    if (res.ok && typeof text === "string" && text.trim()) return { ok: true, text: text.trim(), model };
    return { ok: false, text: `${model}: ${j?.error?.message || (res.ok ? "empty answer" : res.status)}`.slice(0, 300) };
  } catch (e: any) {
    return { ok: false, text: `${model}: ${e?.message || "request failed"}`.slice(0, 300) };
  }
}

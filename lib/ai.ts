// OpenRouter, free models only: the live list of every free model is fetched and cached, then each one is tried in order until one answers.
const FALLBACK_MODELS = [
  "meta-llama/llama-3.3-70b-instruct:free",
  "google/gemini-2.0-flash-exp:free",
  "deepseek/deepseek-chat-v3-0324:free",
  "mistralai/mistral-small-3.2-24b-instruct:free",
];
const BATCH = 3;      // models tried at the same time
const BATCHES = 3;    // up to 9 models in total
const TIMEOUT_MS = 25000;
const PREFER = /(llama-3\.3|llama-4|gemini|deepseek-chat|deepseek-v3|qwen.*(72|235|32)b|mistral|gpt-oss|glm|gemma-3)/i;
const SLOW = /(r1\b|thinking|reason|think|nemotron|ultra|550b|405b)/i;
let cache: { at: number; ids: string[] } | null = null;

async function freeModels(key: string): Promise<string[]> {
  if (cache && Date.now() - cache.at < 6 * 3600 * 1000) return cache.ids;
  try {
    const res = await fetch("https://openrouter.ai/api/v1/models", { headers: { authorization: `Bearer ${key}` }, signal: AbortSignal.timeout(15000) });
    const j: any = await res.json();
    const all = ((j?.data || []) as any[])
      .filter((m) => Number(m?.pricing?.prompt) === 0 && Number(m?.pricing?.completion) === 0 && Number(m?.context_length) >= 16000
        && /text/.test(String(m?.architecture?.modality || "text")) && !/(vision|image|embed|audio|guard|moderation|safeguard)/i.test(String(m?.id)))
      .sort((a, b) => Number(b.context_length) - Number(a.context_length))
      .map((m) => String(m.id));
    // known good chat models first, slow "thinking" models last
    const ids = [...all.filter((x) => PREFER.test(x) && !SLOW.test(x)), ...all.filter((x) => !PREFER.test(x) && !SLOW.test(x)), ...all.filter((x) => SLOW.test(x))];
    if (ids.length) { cache = { at: Date.now(), ids }; return ids; }
  } catch { /* use fallback list */ }
  return FALLBACK_MODELS;
}

export async function aiModels(key: string): Promise<string[]> {
  const env = (process.env.AI_MODELS || "").split(",").map((s) => s.trim()).filter(Boolean);
  return env.length ? env : (await freeModels(key)).slice(0, BATCH * BATCHES);
}

async function callModel(key: string, model: string, system: string, user: string): Promise<{ text: string; model: string }> {
  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}`, "content-type": "application/json", "x-title": "Ads Dashboard" },
    body: JSON.stringify({ model, max_tokens: 2500, temperature: 0.3, messages: [{ role: "system", content: system }, { role: "user", content: user }] }),
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  const j: any = await res.json().catch(() => ({}));
  const text = j?.choices?.[0]?.message?.content;
  if (res.ok && typeof text === "string" && text.trim()) return { text: text.trim(), model };
  throw new Error(`${model}: ${j?.error?.message || (res.ok ? "empty answer" : res.status)}`);
}

export async function askAI(system: string, user: string): Promise<{ ok: boolean; text: string; model?: string }> {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) return { ok: false, text: "OPENROUTER_API_KEY is not set" };
  const models = await aiModels(key);
  let last = "";
  // a few models at the same time: the first one that answers wins
  for (let i = 0; i < models.length; i += BATCH) {
    try {
      const r = await Promise.any(models.slice(i, i + BATCH).map((m) => callModel(key, m, system, user).catch((e: any) => { last = e?.message || "failed"; throw e; })));
      return { ok: true, text: r.text, model: r.model };
    } catch { /* next batch */ }
  }
  return { ok: false, text: "All models failed — " + last.slice(0, 200) };
}

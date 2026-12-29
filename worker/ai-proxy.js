/* Proxy per l'assistente Claude (Cloudflare Workers, piano gratuito).
   Tiene la chiave API sul server: nel sito non deve mai comparire.
   Variabili da impostare nel Worker:
     ANTHROPIC_API_KEY  (segreto)   la tua chiave API Anthropic
     ALLOWED_ORIGIN                 l'indirizzo del sito, es. https://tuaorganizzazione.github.io
     MODEL (facoltativa)            modello da usare, es. claude-sonnet-5-5                    */
export default {
  async fetch(req, env) {
    const origin = req.headers.get("Origin") || "";
    const allowed = (env.ALLOWED_ORIGIN || "").split(",").map(s => s.trim());
    const cors = {
      "Access-Control-Allow-Origin": allowed.includes(origin) ? origin : allowed[0],
      "Access-Control-Allow-Headers": "Content-Type",
      "Access-Control-Allow-Methods": "POST, OPTIONS"
    };
    if (req.method === "OPTIONS") return new Response(null, { headers: cors });
    if (req.method !== "POST" || !allowed.includes(origin)) return new Response("Forbidden", { status: 403, headers: cors });
    const body = await req.json();
    if (env.MODEL) body.model = env.MODEL;
    body.max_tokens = Math.min(body.max_tokens || 2000, 4000);
    const r = await fetch("https://api.anthropic.com/v1/messages", {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
      body: JSON.stringify(body)
    });
    return new Response(r.body, { status: r.status, headers: { ...cors, "content-type": "application/json" } });
  }
};

// Cloudflare Pages Function: POST /api/chat -> llm7.io
// Set LLM7_TOKEN (free token from https://token.llm7.io) in the Pages project settings,
// as an environment variable or secret. Without it, the call uses the anonymous tier.

const LLM7 = 'https://api.llm7.io/v1/chat/completions';
const MODELS = ['default', 'fast'];
const MAX_BODY = 60000;

const json = (obj, status, extra) => new Response(JSON.stringify(obj), {
    status,
    headers: Object.assign({ 'Content-Type': 'application/json' }, extra || {})
});

export async function onRequestPost({ request, env }) {
    const text = await request.text();
    if (text.length > MAX_BODY) return json({ error: 'too large' }, 413);
    let body;
    try { body = JSON.parse(text); } catch (e) { return json({ error: 'bad json' }, 400); }
    if (!Array.isArray(body.messages)) return json({ error: 'no messages' }, 400);

    const out = {
        model: MODELS.includes(body.model) ? body.model : 'default',
        temperature: typeof body.temperature === 'number' ? body.temperature : 0.8,
        messages: body.messages.slice(-20).map(m => ({ role: String(m.role), content: String(m.content) }))
    };

    const res = await fetch(LLM7, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + (env.LLM7_TOKEN || 'unused') },
        body: JSON.stringify(out)
    });
    const extra = {};
    const ra = res.headers.get('Retry-After');
    if (ra) extra['Retry-After'] = ra;
    return new Response(await res.text(), {
        status: res.status,
        headers: Object.assign({ 'Content-Type': 'application/json' }, extra)
    });
}

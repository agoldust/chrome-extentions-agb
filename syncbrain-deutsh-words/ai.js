// Shared by the service worker (importScripts) and the options page (script tag).
// One call for any provider: "openai" = OpenAI-compatible /chat/completions (Grok, OpenAI, OpenRouter, Ollama, ...),
// "anthropic" = Anthropic /v1/messages.
async function aiChat(p, system, user, opts = {}) {
  const base = (p.baseUrl || '').replace(/\/+$/, '');
  const signal = AbortSignal.timeout(opts.timeout || 45000);
  const name = p.name || 'AI';
  if (p.type === 'anthropic') {
    const res = await fetch(base + '/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': p.key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify({
        model: p.model,
        max_tokens: opts.maxTokens || 1000,
        system,
        messages: [{ role: 'user', content: user }],
      }),
      signal,
    });
    if (!res.ok) throw new Error(name + ' HTTP ' + res.status + ' ' + (await res.text()).slice(0, 140));
    const d = await res.json();
    return (d.content || []).map((c) => c.text || '').join('');
  }
  const res = await fetch(base + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + p.key },
    body: JSON.stringify({
      model: p.model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
    signal,
  });
  if (!res.ok) throw new Error(name + ' HTTP ' + res.status + ' ' + (await res.text()).slice(0, 140));
  const d = await res.json();
  return d.choices?.[0]?.message?.content || '';
}

globalThis.aiChat = aiChat;
if (typeof module !== 'undefined') module.exports = { aiChat };

// Petits utilitaires pour l'API Discord (REST) depuis un Cloudflare Worker.

export const apiBase = (env) => env.DISCORD_API || 'https://discord.com/api/v10';

export class Budget {
  // Le plan gratuit de Cloudflare autorise 50 sous-requêtes par appel : on garde une marge.
  constructor(max = 45) { this.left = max; }
  take() { if (this.left <= 0) throw new BudgetError(); this.left--; }
}
export class BudgetError extends Error { constructor() { super('budget'); this.name = 'BudgetError'; } }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export async function api(env, budget, method, path, body, opts = {}) {
  const headers = { Authorization: `Bot ${env.DISCORD_TOKEN}`, 'User-Agent': 'DiscordBot (https://neovvdev.github.io, 1.0)' };
  if (opts.reason) headers['X-Audit-Log-Reason'] = encodeURIComponent(opts.reason);
  let payload;
  if (opts.form) payload = opts.form;
  else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
  for (let attempt = 0; attempt < 4; attempt++) {
    budget?.take();
    const res = await fetch(apiBase(env) + path, { method, headers, body: payload });
    if (res.status === 429) {
      let wait = 1;
      try { wait = (await res.json()).retry_after || 1; } catch {}
      await sleep(Math.min(wait, 8) * 1000 + 150);
      continue;
    }
    if (res.status === 204) return null;
    const text = await res.text();
    let data = null; try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    if (!res.ok) {
      if (opts.allow && opts.allow.includes(res.status)) return null;
      const err = new Error(`Discord ${method} ${path} → ${res.status} ${typeof data === 'string' ? data : JSON.stringify(data)}`);
      err.status = res.status; err.data = data;
      throw err;
    }
    return data;
  }
  throw new Error(`Discord ${method} ${path} → trop de requêtes`);
}

// Modifie la réponse d'origine d'une interaction (pas besoin du token du bot)
export async function editOriginal(env, appId, token, data, budget) {
  budget?.take();
  const res = await fetch(`${apiBase(env)}/webhooks/${appId}/${token}/messages/@original`, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
  if (!res.ok) console.log('editOriginal', res.status, await res.text());
}

export async function followup(env, appId, token, data, budget) {
  budget?.take();
  await fetch(`${apiBase(env)}/webhooks/${appId}/${token}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
  });
}

const hex = (s) => new Uint8Array(s.match(/.{1,2}/g).map((b) => parseInt(b, 16)));

export async function verifySignature(request, publicKey) {
  const sig = request.headers.get('X-Signature-Ed25519');
  const ts = request.headers.get('X-Signature-Timestamp');
  const body = await request.text();
  if (!sig || !ts || !publicKey) return { ok: false, body };
  try {
    const key = await crypto.subtle.importKey('raw', hex(publicKey), { name: 'Ed25519' }, false, ['verify']);
    const ok = await crypto.subtle.verify('Ed25519', key, hex(sig), new TextEncoder().encode(ts + body));
    return { ok, body };
  } catch (e) {
    return { ok: false, body };
  }
}

// Normalise un nom de salon comme le fait Discord, pour les comparaisons
export const norm = (s) => String(s || '').toLowerCase().replace(/\s+/g, '-');

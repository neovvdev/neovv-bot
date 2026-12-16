// Offre de la semaine : services gratuits contre des invitations.
// - Chaque arrivée est attribuée à l'invitation utilisée (comparaison du nombre d'utilisations).
// - Une invitation compte si le compte invité a au moins OFFER.minAccountDays jours,
//   s'il n'avait jamais été compté avant, et tant qu'il reste sur le serveur.
import { api } from './discord.js';
import { OFFER } from './texts.js';

const DAY = 864e5;
const created = (id) => Number((BigInt(id) >> 22n) + 1420070400000n);
export const offerOpen = (t = Date.now()) => t >= Date.parse(OFFER.start) && t < Date.parse(OFFER.end);
export const offerOver = (t = Date.now()) => t >= Date.parse(OFFER.end);

const recKey = (gid, uid) => `inv:${gid}:${uid}`;
export async function getRecord(env, gid, uid) {
  const raw = await env.NEOVV_KV.get(recKey(gid, uid));
  return raw ? JSON.parse(raw) : { members: {}, spent: 0, bonus: 0, claims: [] };
}
const saveRecord = (env, gid, uid, rec) => env.NEOVV_KV.put(recKey(gid, uid), JSON.stringify(rec));

export function totals(rec) {
  const list = Object.values(rec.members || {});
  const valid = list.filter((m) => m.ok && !m.left).length + (rec.bonus || 0);
  return {
    valid, spent: rec.spent || 0, available: Math.max(0, valid - (rec.spent || 0)),
    left: list.filter((m) => m.ok && m.left).length,
    refused: list.filter((m) => !m.ok).length,
  };
}

// Photo des invitations du serveur (code → utilisations), gardée par la connexion Gateway
export async function snapshot(env, b, gid) {
  const list = await api(env, b, 'GET', `/guilds/${gid}/invites`);
  return Object.fromEntries(list.map((i) => [i.code, { uses: i.uses || 0, inviter: i.inviter?.id || null }]));
}

// Arrivée d'un membre : retrouve l'invitation utilisée et la compte pour son propriétaire
export async function onJoin(env, b, store, gid, user) {
  const before = await store.get(`invsnap:${gid}`);
  const now = await snapshot(env, b, gid);
  await store.put(`invsnap:${gid}`, now);
  if (!before) return null;
  const used = Object.entries(now).filter(([code, x]) => x.uses > (before[code]?.uses ?? 0));
  if (used.length !== 1) return null; // ambigu (plusieurs arrivées en même temps) : on ne devine pas
  const [code, inv] = used[0];
  const owner = (await env.NEOVV_KV.get(`invcode:${code}`)) || inv.inviter;
  if (!owner || owner === user.id || owner === env.DISCORD_APP_ID) return null;

  const seenKey = `invby:${gid}:${user.id}`;
  const already = await env.NEOVV_KV.get(seenKey);
  const rec = await getRecord(env, gid, owner);
  const m = rec.members[user.id];
  if (m) { m.left = 0; }                       // il revient : on le recompte s'il comptait déjà
  else if (!already) {
    const age = (Date.now() - created(user.id)) / DAY;
    const why = !offerOpen() ? 'hors période' : age < OFFER.minAccountDays ? 'compte trop récent' : '';
    rec.members[user.id] = { at: Date.now(), ok: why ? 0 : 1, left: 0, ...(why ? { why } : {}) };
    await env.NEOVV_KV.put(seenKey, owner);
  } else return { owner, counted: false };
  await saveRecord(env, gid, owner, rec);
  return { owner, counted: !!rec.members[user.id].ok };
}

// Départ d'un membre : son invitation ne compte plus
export async function onLeave(env, gid, user) {
  const owner = await env.NEOVV_KV.get(`invby:${gid}:${user.id}`);
  if (!owner) return null;
  const rec = await getRecord(env, gid, owner);
  if (!rec.members[user.id] || rec.members[user.id].left) return null;
  rec.members[user.id].left = 1;
  await saveRecord(env, gid, owner, rec);
  return owner;
}

// Lien d'invitation personnel (créé par le bot, attribué à la personne)
export async function personalLink(env, b, gid, channelId, uid) {
  const key = `invlink:${gid}:${uid}`;
  const code = await env.NEOVV_KV.get(key);
  if (code) {
    const ok = await api(env, b, 'GET', `/invites/${code}`, undefined, { allow: [404] });
    if (ok) return code;
  }
  const inv = await api(env, b, 'POST', `/channels/${channelId}/invites`, { max_age: 0, max_uses: 0, unique: true }, { reason: `Lien d'invitation de ${uid}` });
  await env.NEOVV_KV.put(key, inv.code);
  await env.NEOVV_KV.put(`invcode:${inv.code}`, uid);
  return inv.code;
}

// Réserve les invitations pour un service ; renvoie le service ou une erreur lisible
export async function spend(env, gid, uid, serviceId) {
  const s = OFFER.services.find((x) => x.id === serviceId);
  if (!s) throw new Error('Service inconnu.');
  const rec = await getRecord(env, gid, uid);
  const t = totals(rec);
  const cost = s.cost || 0;
  if (t.available < cost) throw new Error(`Il te faut ${cost} invitations pour ${s.label}, tu en as ${t.available}.`);
  rec.spent = (rec.spent || 0) + cost;
  rec.claims = [...(rec.claims || []), { id: s.id, cost, at: Date.now() }];
  await saveRecord(env, gid, uid, rec);
  return { service: s, before: t.available, after: t.available - cost };
}

export async function refund(env, gid, uid, cost) {
  const rec = await getRecord(env, gid, uid);
  rec.spent = Math.max(0, (rec.spent || 0) - cost);
  await saveRecord(env, gid, uid, rec);
}

export async function adjust(env, gid, uid, delta) {
  const rec = await getRecord(env, gid, uid);
  rec.bonus = (rec.bonus || 0) + delta;
  await saveRecord(env, gid, uid, rec);
  return totals(rec);
}

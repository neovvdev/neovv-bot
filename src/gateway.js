// Connexion permanente à Discord (Gateway) dans un Durable Object Cloudflare.
// Elle sert à détecter les arrivées et les départs de membres (et l'invitation utilisée).
import { api, Budget } from './discord.js';
import { welcomeMessage, goodbyeMessage } from './texts.js';
import { onJoin, onLeave, snapshot, refreshBoard, trackLine } from './invites.js';

const GATEWAY_URL = 'https://gateway.discord.gg/?v=10&encoding=json';
const INTENTS = (1 << 0) | (1 << 1); // GUILDS + GUILD_MEMBERS (intent privilégié à activer dans le portail)
const TICK = 60_000;

export class Gateway {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.ws = null;
    this.seq = null;
    this.hb = null;
    this.lastAck = 0;
    this.ready = false;
    this.lastClose = null;
    this.log = [];
  }

  note(x) { this.log.push(`${new Date().toISOString().slice(11, 19)} ${x}`); this.log = this.log.slice(-12); }

  // Appelé par le Worker (cron ou /gateway) : vérifie la connexion
  async fetch() {
    await this.ensure();
    await this.arm(TICK);
    return Response.json({ connected: !!this.ws, ready: this.ready, lastClose: this.lastClose, log: this.log, pending: ((await this.state.storage.get('queue')) || []).length });
  }

  // Réveil périodique : traite les arrivées/départs en attente et garde la connexion
  async alarm() {
    const gid = await this.state.storage.get('snapNeeded');
    if (gid) {
      try { await this.state.storage.put(`invsnap:${gid}`, await snapshot(this.env, new Budget(2), gid)); } catch (e) { console.log('snapshot', e.message); }
      await this.state.storage.delete('snapNeeded');
    }
    await this.flush();
    await this.ensure();
    await this.arm(TICK);
  }

  async arm(ms) {
    const at = Date.now() + ms;
    const cur = await this.state.storage.getAlarm();
    if (!cur || cur > at) await this.state.storage.setAlarm(at);
  }

  async ensure() {
    if (this.ws && Date.now() - this.lastAck < 3 * 45_000) return;
    this.close();
    const res = await fetch(GATEWAY_URL, { headers: { Upgrade: 'websocket' } });
    const ws = res.webSocket;
    if (!ws) throw new Error(`Gateway : pas de WebSocket (${res.status})`);
    ws.accept();
    this.ws = ws;
    this.lastAck = Date.now();
    ws.addEventListener('message', (e) => this.onMessage(e.data).catch((err) => this.note(`erreur ${err.message}`)));
    this.note(`ouverture (${res.status})`);
    ws.addEventListener('close', (e) => {
      this.lastClose = `${e.code} ${e.reason || ''}`.trim();
      this.note(`fermée ${this.lastClose}`);
      console.log('gateway close', this.lastClose);
      if (this.ws === ws) this.close();
    });
    ws.addEventListener('error', () => { if (this.ws === ws) this.close(); });
  }

  close() {
    clearInterval(this.hb);
    this.hb = null;
    this.ready = false;
    try { this.ws?.close(1000, 'reconnect'); } catch {}
    this.ws = null;
  }

  send(op, d) { try { this.ws?.send(JSON.stringify({ op, d })); } catch {} }

  async onMessage(raw) {
    const m = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw));
    this.note(`op ${m.op}${m.t ? ' ' + m.t : ''}`);
    if (m.s != null) this.seq = m.s;
    switch (m.op) {
      case 10: { // Hello
        const every = m.d.heartbeat_interval;
        clearInterval(this.hb);
        this.hb = setInterval(() => this.send(1, this.seq), every);
        this.send(2, { token: this.env.DISCORD_TOKEN, intents: INTENTS, properties: { os: 'cloudflare', browser: 'neovv', device: 'neovv' } });
        break;
      }
      case 11: this.lastAck = Date.now(); break; // Heartbeat ACK
      case 1: this.send(1, this.seq); break; // Discord demande un heartbeat
      case 7: case 9: this.close(); await this.ensure(); break; // Reconnexion demandée / session invalide
      case 0: // Événement
        if (m.t === 'READY') { this.ready = true; this.lastAck = Date.now(); }
        if (m.t === 'GUILD_CREATE' && m.d?.id) { // photo des invitations au démarrage (pour savoir qui a invité qui)
          await this.state.storage.put('snapNeeded', m.d.id);
          await this.state.storage.setAlarm(Date.now() + 1000);
        }
        if (m.t === 'GUILD_MEMBER_ADD' || m.t === 'GUILD_MEMBER_REMOVE') {
          if (m.d.user?.bot) break;
          const queue = (await this.state.storage.get('queue')) || [];
          queue.push({ t: m.t, guild: m.d.guild_id, user: m.d.user, at: Date.now() });
          await this.state.storage.put('queue', queue.slice(-50));
          await this.state.storage.setAlarm(Date.now() + 500); // traité tout de suite par alarm()
        }
        break;
    }
  }

  // Poste les messages de bienvenue et d'au revoir en attente
  async flush() {
    const queue = (await this.state.storage.get('queue')) || [];
    if (!queue.length) return;
    await this.state.storage.put('queue', queue.slice(8)); // le reste au prochain réveil
    if (queue.length > 8) await this.state.storage.setAlarm(Date.now() + 1000);
    const b = new Budget(42);
    const touched = new Set();
    for (const ev of queue.slice(0, 8)) {
      try { if (await announce(this.env, b, ev, this.state.storage)) touched.add(ev.guild); } catch (e) { console.log('announce', e.message); }
    }
    for (const gid of touched) {
      try { await refreshBoard(this.env, b, gid); } catch (e) { console.log('board', e.message); }
    }
  }
}

export async function announce(env, b, ev, store) {
  const raw = env.NEOVV_KV ? await env.NEOVV_KV.get(`cfg:${ev.guild}`) : null;
  if (!raw) return;
  const cfg = JSON.parse(raw);
  const join = ev.t === 'GUILD_MEMBER_ADD';
  let inviter = null, res = null;
  try {
    if (join && store) res = await onJoin(env, b, store, ev.guild, ev.user);
    if (!join) res = await onLeave(env, ev.guild, ev.user);
    inviter = join ? res?.owner || null : null;
    // suivi staff : qui a fait venir qui
    if (cfg.ch.suivi_inv && (join || res)) {
      await api(env, b, 'POST', `/channels/${cfg.ch.suivi_inv}/messages`, { content: trackLine(join, ev.user, res), allowed_mentions: { parse: [] } });
    }
  } catch (e) { console.log('invites', e.message); }
  const tracked = !!(res?.owner);
  const channel = join ? cfg.ch.bienvenue : cfg.ch.au_revoir;
  if (!channel) return tracked;
  let count = null;
  try { count = (await api(env, b, 'GET', `/guilds/${ev.guild}?with_counts=true`)).approximate_member_count; } catch {}
  const payload = join ? welcomeMessage(ev.user, count, cfg.ch, inviter) : goodbyeMessage(ev.user, count);
  await api(env, b, 'POST', `/channels/${channel}/messages`, payload);
  return tracked;
}

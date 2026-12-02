// GET /api/calendar — every activity at the club in one list, for the What's On page.
// Merges the feeds in data/sources.json with the regular sessions in data/regular.json
// and the socials and club events in data/events.json.
// Each feed is kept for 15 minutes; if one is unreachable the rest still show, and the
// response says which feed failed. Holds no personal data: it only reads public calendars.
import { eventsFromICS, eventsFromRegular, eventsFromList, sortEvents, londonParts, addDays } from '../../assets/calendar-core.js';

const FEED_TTL = 15 * 60;          // seconds a feed is kept
const TIMEOUT = 8000;              // ms to wait for one feed

async function readJSON(env, request, path) {
  const r = await env.ASSETS.fetch(new URL(path, request.url));
  if (!r.ok) throw new Error(path + ' ' + r.status);
  return r.json();
}

async function fetchFeed(src, ctx) {
  const cache = caches.default;
  const key = new Request('https://cache.mellor/feed?u=' + encodeURIComponent(src.url));
  const hit = await cache.match(key);
  if (hit) return hit.text();
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), TIMEOUT);
  try {
    const r = await fetch(src.url, { signal: ctl.signal, headers: { 'User-Agent': 'MellorSportsClub-calendar/1 (+club website)' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const text = await r.text();
    if (!/BEGIN:VCALENDAR/.test(text)) throw new Error('not a calendar');
    ctx.waitUntil(cache.put(key, new Response(text, { headers: { 'Cache-Control': `max-age=${FEED_TTL}` } })));
    return text;
  } finally { clearTimeout(t); }
}

export async function onRequestGet(context) {
  const { request, env } = context;
  const q = new URL(request.url).searchParams;
  const days = Math.min(Math.max(parseInt(q.get('days') || '120', 10) || 120, 7), 370);
  const today = londonParts().date;
  const from = addDays(today, -1);
  const to = addDays(today, days);

  const [{ sources }, { sessions }, listed] = await Promise.all([
    readJSON(env, request, '/data/sources.json'),
    readJSON(env, request, '/data/regular.json'),
    readJSON(env, request, '/data/events.json').catch(() => ({ events: [] })),
  ]);

  const live = (sources || []).filter((s) => s.enabled && s.url);
  const results = await Promise.all(live.map(async (s) => {
    try {
      const ev = eventsFromICS(await fetchFeed(s, context), s, from, to);
      return { status: { id: s.id, name: s.name, ok: true, count: ev.length }, ev };
    } catch (e) {
      return { status: { id: s.id, name: s.name, ok: false, error: String(e.message || e) }, ev: [] };
    }
  }));

  const regular = eventsFromRegular(sessions, from, to);
  const socials = eventsFromList(listed.events, from, to);
  const events = sortEvents([...results.flatMap((r) => r.ev), ...regular, ...socials]);

  return new Response(JSON.stringify({
    generated: new Date().toISOString(), from, to,
    sources: [...results.map((r) => r.status), { id: 'regular', name: 'Regular sessions', ok: true, count: regular.length }, { id: 'events', name: 'Club events', ok: true, count: socials.length }],
    events,
  }), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

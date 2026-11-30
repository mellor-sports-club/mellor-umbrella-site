// The /api/calendar function, run in Node with Cloudflare's pieces stood in.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { onRequestGet } from '../functions/api/calendar.js';

const root = new URL('../', import.meta.url);
const store = new Map();
globalThis.caches = { default: {
  match: async (req) => (store.has(req.url) ? new Response(store.get(req.url)) : undefined),
  put: async (req, res) => { store.set(req.url, await res.text()); },
} };

function soon(days) { const d = new Date(Date.now() + days * 86400000); return d.toISOString().slice(0, 10).replace(/-/g, ''); }
const FEED = ['BEGIN:VCALENDAR', 'VERSION:2.0',
  'BEGIN:VEVENT', 'UID:m1@mellorlacrosse', `DTSTART;TZID=Europe/London:${soon(3)}T140000`, 'SUMMARY:Men 1st v Spencer (H)', 'LOCATION:Mellor Sports Club, 215 Longhurst Lane', 'END:VEVENT',
  'END:VCALENDAR'].join('\r\n');

let fetched = [];
globalThis.fetch = async (url) => {
  fetched.push(String(url));
  if (String(url).endsWith('/men.ics')) return new Response(FEED);
  if (String(url).endsWith('/lad.ics')) return new Response('nope', { status: 502 });
  return new Response('BEGIN:VCALENDAR\r\nEND:VCALENDAR');
};

const env = { ASSETS: { fetch: async (u) => new Response(await readFile(new URL('.' + new URL(u).pathname, root))) } };
const ctx = (url) => ({ request: new Request(url), env, waitUntil: (p) => p });

test('merges feeds and regular sessions, reports a feed that is down', async () => {
  const res = await onRequestGet(ctx('https://club.example/api/calendar?days=30'));
  assert.equal(res.headers.get('Content-Type'), 'application/json; charset=utf-8');
  const body = await res.json();
  const men = body.events.find((e) => e.title === 'Men 1st v Spencer (H)');
  assert.ok(men, 'lacrosse fixture present');
  assert.deepEqual([men.sport, men.kind, men.place, men.start], ['lacrosse', 'match', 'home', '14:00']);
  assert.ok(body.events.some((e) => e.source === 'regular' && e.sport === 'tennis'), 'regular sessions present');
  const lad = body.sources.find((s) => s.id === 'lax-lad');
  assert.equal(lad.ok, false, 'the failing feed is reported, not fatal');
  assert.ok(!body.sources.some((s) => s.id === 'club' || s.id === 'bookings'), 'disabled feeds are not fetched');
  const dates = body.events.map((e) => e.date);
  assert.deepEqual(dates, [...dates].sort(), 'events are in date order');
});

test('a feed is kept, not fetched again, within its 15 minutes', async () => {
  fetched = [];
  await onRequestGet(ctx('https://club.example/api/calendar'));
  assert.ok(!fetched.some((u) => u.endsWith('/men.ics')), 'men.ics served from the cache');
  assert.ok(fetched.some((u) => u.endsWith('/lad.ics')), 'a failed feed is tried again');
});

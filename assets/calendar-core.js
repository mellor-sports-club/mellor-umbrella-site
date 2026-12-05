// Calendar core for the Mellor Sports Club site. Used by the server (functions/api/calendar.js)
// and by the browser (assets/whats-on.js), so it has no dependencies and touches no DOM.
//
// Every event comes out in one shape:
//   { id, title, date: 'YYYY-MM-DD', start: 'HH:MM'|null, end: 'HH:MM'|null,
//     sport, kind, place, junior, where, note, url, source }
// Socials and club events from data/events.json also carry price and example.
// Times are wall-clock times at the club (Europe/London). An event with start === null is all day.

export const SPORTS = {
  lacrosse:  'Lacrosse',
  cricket:   'Cricket',
  tennis:    'Tennis',
  badminton: 'Badminton',
  club:      'Clubhouse & club',
};
export const KINDS = {
  match:   'Matches',
  session: 'Training & sessions',
  event:   'Social & events',
  booking: 'Clubhouse bookings',
};
export const PLACES = { home: 'At Mellor', away: 'Away' };

const DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
const DAY_NAMES = { mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6, sun: 0 };

// ── plain dates, no time zones: 'YYYY-MM-DD' ↔ a UTC midnight we only use for counting days
const toDay = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10));
const fromDay = (t) => new Date(t).toISOString().slice(0, 10);
export const addDays = (s, n) => fromDay(toDay(s) + n * 86400000);
const weekday = (s) => new Date(toDay(s)).getUTCDay();
const daysBetween = (a, b) => Math.round((toDay(b) - toDay(a)) / 86400000);

// the date and time at the club right now, or for any instant
export function londonParts(date = new Date()) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, time: `${p.hour}:${p.minute}` };
}

// ── iCalendar (RFC 5545), the subset club calendars use: Google Calendar, Hallmaster, the lacrosse feeds
function unfold(text) {
  return String(text || '').replace(/\r\n/g, '\n').replace(/\n[ \t]/g, '').split('\n');
}
const unescapeText = (s) => s.replace(/\\n/gi, '\n').replace(/\\([,;\\])/g, '$1');

function parseLine(line) {
  const colon = line.search(/:(?=(?:[^"]*"[^"]*")*[^"]*$)/);
  if (colon < 0) return null;
  const [name, ...params] = line.slice(0, colon).split(';');
  const p = {};
  for (const kv of params) { const i = kv.indexOf('='); if (i > 0) p[kv.slice(0, i).toUpperCase()] = kv.slice(i + 1).replace(/^"|"$/g, ''); }
  return { name: name.toUpperCase(), params: p, value: line.slice(colon + 1) };
}

// a DTSTART-like value as club wall-clock time
function parseWhen(value, params) {
  const v = value.trim();
  if (params.VALUE === 'DATE' || /^\d{8}$/.test(v)) {
    return { date: `${v.slice(0, 4)}-${v.slice(4, 6)}-${v.slice(6, 8)}`, time: null };
  }
  const m = v.match(/^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/);
  if (!m) return null;
  if (m[7] === 'Z') return londonParts(new Date(Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6])));
  // floating, or TZID — club calendars are all in the UK, so treat the wall-clock time as London time
  return { date: `${m[1]}-${m[2]}-${m[3]}`, time: `${m[4]}:${m[5]}` };
}

export function parseICS(text) {
  const out = [];
  let ev = null;
  let inner = 0;   // depth inside a component nested in the event, such as a reminder (VALARM)
  for (const raw of unfold(text)) {
    if (raw === 'BEGIN:VEVENT') { ev = { exdates: new Set() }; inner = 0; continue; }
    if (raw === 'END:VEVENT') { if (ev && ev.start) out.push(ev); ev = null; continue; }
    if (!ev) continue;
    // a reminder has its own DESCRIPTION ("... tomorrow at 7:00PM"), which must not replace the event's
    if (raw.startsWith('BEGIN:')) { inner++; continue; }
    if (raw.startsWith('END:')) { inner = Math.max(0, inner - 1); continue; }
    if (inner) continue;
    const l = parseLine(raw); if (!l) continue;
    switch (l.name) {
      case 'UID': ev.uid = l.value; break;
      case 'SUMMARY': ev.summary = unescapeText(l.value); break;
      case 'DESCRIPTION': ev.description = unescapeText(l.value); break;
      case 'LOCATION': ev.location = unescapeText(l.value); break;
      case 'URL': ev.url = l.value; break;
      case 'STATUS': ev.status = l.value.toUpperCase(); break;
      case 'CATEGORIES': ev.categories = unescapeText(l.value).split(',').map((s) => s.trim().toLowerCase()); break;
      case 'DTSTART': ev.start = parseWhen(l.value, l.params); break;
      case 'DTEND': ev.end = parseWhen(l.value, l.params); break;
      case 'RRULE': ev.rrule = Object.fromEntries(l.value.split(';').map((kv) => kv.split('=')).map(([k, v]) => [k.toUpperCase(), v])); break;
      case 'EXDATE': for (const v of l.value.split(',')) { const w = parseWhen(v, l.params); if (w) ev.exdates.add(w.date); } break;
      case 'RECURRENCE-ID': ev.recurrenceId = parseWhen(l.value, l.params); break;
    }
  }
  return out;
}

// the dates a repeating event falls on, within [from, to]
function occurrences(ev, from, to) {
  const first = ev.start.date;
  const r = ev.rrule;
  if (!r) return first >= from && first <= to ? [first] : [];
  const freq = (r.FREQ || '').toUpperCase();
  const interval = Math.max(1, parseInt(r.INTERVAL || '1', 10));
  const count = r.COUNT ? parseInt(r.COUNT, 10) : Infinity;
  const until = r.UNTIL ? (parseWhen(r.UNTIL, {}) || {}).date : null;
  const byday = r.BYDAY ? r.BYDAY.split(',').map((d) => DAYS.indexOf(d.slice(-2).toUpperCase())).filter((d) => d >= 0) : null;
  const dates = [];
  let n = 0;
  const last = until && until < to ? until : to;
  // walk day by day from the first date: simple, and a club calendar never spans more than a few years
  for (let d = first, i = 0; d <= last && n < count && i < 2000; d = addDays(d, 1), i++) {
    const gap = daysBetween(first, d);
    let hit = false;
    if (freq === 'DAILY') hit = gap % interval === 0;
    else if (freq === 'WEEKLY') {
      const week = Math.floor((gap + weekday(first)) / 7) - Math.floor(weekday(first) / 7);
      hit = (byday ? byday.includes(weekday(d)) : weekday(d) === weekday(first)) && week % interval === 0;
    } else if (freq === 'MONTHLY') {
      const months = (+d.slice(0, 4) - +first.slice(0, 4)) * 12 + (+d.slice(5, 7) - +first.slice(5, 7));
      hit = d.slice(8) === first.slice(8) && months % interval === 0;
    } else if (freq === 'YEARLY') hit = d.slice(5) === first.slice(5);
    else hit = d === first;
    if (!hit) continue;
    n++;
    if (d >= from && !ev.exdates.has(d)) dates.push(d);
  }
  return dates;
}

// ── turning a calendar entry into a club event
function guessKind(title, source) {
  if (source.kind) return source.kind;
  // a feed can say how to read its own titles, e.g. tennis "Ladies 1 - Macclesfield 2" is a match
  if (source.matchIf && new RegExp(source.matchIf, 'i').test(title)) return 'match';
  if (source.eventIf && new RegExp(source.eventIf, 'i').test(title)) return 'event';
  if (source.sessionIf && new RegExp(source.sessionIf, 'i').test(title)) return 'session';
  const t = title.toLowerCase();
  if (/\bv\.? |\bvs\.? |\bfixture|\bleague\b|\bcup\b/.test(t)) return 'match';
  if (/training|coaching|session|club night|nets|practice|social tennis|junior/.test(t)) return 'session';
  return 'event';
}
function guessSport(title, categories, source) {
  if (source.sport) return source.sport;
  const words = [...(categories || []), title.toLowerCase()].join(' ');
  for (const s of Object.keys(SPORTS)) if (s !== 'club' && words.includes(s)) return s;
  return 'club';
}
function guessPlace(title, location) {
  if (/\(a\)\s*$|\baway\b/i.test(title)) return 'away';
  if (/\(h\)\s*$|\bhome\b/i.test(title)) return 'home';
  if (location && !/mellor|longhurst|sk6 5pn/i.test(location)) return 'away';
  return 'home';
}
const isJunior = (title, categories) => /\bjunior|\bu\s?\d{1,2}\b|under[- ]\d|\bboys\b|\bgirls\b/i.test(title) || (categories || []).includes('junior');

// a "[Tennis] Social tennis" title tag, used in the club's own Google Calendar, picks the sport and is removed
function stripTag(summary) {
  const m = String(summary || '').match(/^\s*\[([^\]]+)\]\s*(.*)$/);
  return m ? { tag: m[1].toLowerCase(), title: m[2] } : { tag: null, title: String(summary || '').trim() };
}

// map links and stray whitespace add nothing on the calendar; an address over several lines becomes one line
const cleanWhere = (loc) => String(loc || '').replace(/\s*https?:\/\/\S+/g, '')
  .split(/\s*\n\s*/).filter(Boolean).join(', ').replace(/\s+/g, ' ').replace(/,(\s*,)+/g, ',').trim();

export function eventsFromICS(text, source, from, to) {
  const all = parseICS(text);
  // edited single instances of a repeating event replace the date they were moved from
  const moved = new Map();
  for (const e of all) if (e.recurrenceId && e.uid) moved.set(e.uid + '|' + e.recurrenceId.date, e);
  const out = [];
  for (const e of all) {
    if (e.recurrenceId) continue;
    for (const date of occurrences(e, from, to)) {
      const inst = moved.get((e.uid || '') + '|' + date) || e;
      if (inst.status === 'CANCELLED' && !source.showCancelled) continue;
      const day = inst === e ? date : inst.start.date;
      if (day < from || day > to) continue;
      const { tag, title: tagged } = stripTag(inst.summary);
      if (source.include && !new RegExp(source.include, 'i').test(tagged)) continue;   // e.g. a whole league's feed: keep Mellor's matches
      if (source.exclude && new RegExp(source.exclude, 'i').test(tagged)) continue;    // e.g. committee meetings in a section's calendar
      const tbc = !inst.start.time && /\s*[-–]\s*time (tbc|to be confirmed)\s*$/i.test(tagged);
      const untimed = tbc ? tagged.replace(/\s*[-–]\s*time (tbc|to be confirmed)\s*$/i, '') : tagged;
      // e.g. the badminton club's feed names its teams by league ("Stockport A"); say they're Mellor's
      const raw = source.rename ? untimed.replace(new RegExp(source.rename.pattern, 'g'), source.rename.to) : untimed;
      const cats = [...(inst.categories || []), ...(tag ? [tag] : [])];
      const title = source.redact ? source.redact : raw || 'Event';
      out.push({
        id: `${source.id}:${e.uid || raw}:${day}`,
        title: (inst.status === 'CANCELLED' ? 'Cancelled: ' : '') + title,
        date: day,
        start: inst.start.time,
        end: inst.end && inst.end.time && inst.end.date === inst.start.date ? inst.end.time : null,
        sport: guessSport(raw, cats, source),
        kind: guessKind(raw, source),
        place: source.place || guessPlace(raw, inst.location),
        junior: source.junior === true || isJunior(raw, cats),
        where: source.redact ? (source.where || '') : cleanWhere(inst.location) || source.where || '',
        note: source.redact ? '' : (inst.description || '').split('\n')[0].slice(0, 200) || source.note || '',
        url: source.redact ? (source.link || '') : (inst.url || source.link || ''),   // never the feed address itself
        when: tbc ? 'Time TBC' : (!inst.start.time && source.when ? source.when : ''),
        regular: source.regular === true || !!(e.rrule && /^(WEEKLY|DAILY)$/i.test(e.rrule.FREQ || '') && (+e.rrule.INTERVAL || 1) === 1),   // fortnightly is not 'every week'
        source: source.id,
      });
    }
  }
  return out;
}

// socials and club events the committee lists in data/events.json (quiz nights, parties, live music...)
export function eventsFromList(list, from, to) {
  return (list || []).filter((e) => e && e.title && e.date && e.date >= from && e.date <= to).map((e) => ({
    id: `events:${e.id || e.title}:${e.date}`,
    title: e.title, date: e.date, start: e.start || null, end: e.end || null,
    sport: e.sport || 'club', kind: 'event', place: 'home', junior: !!e.junior,
    where: e.where || '', note: e.blurb || '', url: e.tickets || e.url || '',
    when: e.when || '', price: e.price || '', example: !!e.example,
    regular: false, source: 'events',
  }));
}
// a social or club event, as opposed to a match or a training session
export const isSocial = (ev) => !ev.regular && ev.kind === 'event';

// the club's regular weekly sessions (data/regular.json)
export function eventsFromRegular(list, from, to) {
  const out = [];
  for (const r of list || []) {
    const dow = DAY_NAMES[String(r.day || '').slice(0, 3).toLowerCase()];
    if (dow === undefined) continue;
    const firstFrom = r.from && r.from > from ? r.from : from;
    const lastTo = r.until && r.until < to ? r.until : to;
    let d = firstFrom;
    while (weekday(d) !== dow) d = addDays(d, 1);
    for (; d <= lastTo; d = addDays(d, 7)) {
      if ((r.except || []).includes(d)) continue;
      out.push({
        id: `regular:${r.id}:${d}`,
        title: r.title, date: d, start: r.start || null, end: r.end || null,
        sport: r.sport || 'club', kind: r.kind || 'session', place: 'home',
        junior: !!r.junior, where: r.where || '', note: r.note || '', url: r.url || '',
        when: r.when || '', source: 'regular', regular: true,
      });
    }
  }
  return out;
}

export function sortEvents(list) {
  return list.sort((a, b) => (a.date + (a.start || '00:00')).localeCompare(b.date + (b.start || '00:00')) || a.title.localeCompare(b.title));
}

// the filters the What's On page offers; every field is optional
export function matches(ev, f) {
  if (f.sport && f.sport.length && !f.sport.includes(ev.sport)) return false;
  if (f.kind && f.kind.length && !f.kind.includes(ev.kind)) return false;
  if (f.place && ev.place !== f.place) return false;
  if (f.junior && !ev.junior) return false;
  if (f.q) {
    const hay = `${ev.title} ${ev.where} ${ev.note} ${SPORTS[ev.sport] || ''}`.toLowerCase();
    if (!f.q.toLowerCase().split(/\s+/).filter(Boolean).every((w) => hay.includes(w))) return false;
  }
  return true;
}

// The weekly timetable: each regular session once, Monday to Sunday.
export function weeklyTimetable(events) {
  const seen = new Map();
  for (const e of events) {
    if (!e.regular) continue;
    const dow = (new Date(e.date + 'T12:00:00Z').getUTCDay() + 6) % 7;     // Monday = 0
    const key = `${dow}|${e.start || e.when}|${e.title}|${e.sport}`;
    if (!seen.has(key)) seen.set(key, { ...e, dow });
  }
  const days = [[], [], [], [], [], [], []];
  for (const e of seen.values()) days[e.dow].push(e);
  for (const d of days) d.sort((a, b) => (a.start || (a.when === 'Morning' ? '09:00' : a.when === 'Afternoon' ? '13:00' : '18:00')).localeCompare(b.start || (b.when === 'Morning' ? '09:00' : b.when === 'Afternoon' ? '13:00' : '18:00')));
  return days;
}

// Shared by every page: menu, club details from data/config.json, and the calendar loader.
import { eventsFromRegular, eventsFromList, sortEvents, londonParts, addDays, SPORTS, PLACES, weeklyTimetable } from './calendar-core.js';

export const $ = (s, el = document) => el.querySelector(s);
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const safeUrl = (u) => (/^https?:\/\//i.test(u || '') ? u : '');

let configP;
export const config = () => (configP ||= fetch('/data/config.json').then((r) => r.json()));

// phones: the bottom tab bar (as on the lacrosse site); "More" opens the full menu as a sheet
const more = $('.tb-more');
if (more) {
  const nav = $('#nav');
  const close = () => { nav.classList.remove('open'); more.setAttribute('aria-expanded', 'false'); };
  more.addEventListener('click', () => { const open = nav.classList.toggle('open'); more.setAttribute('aria-expanded', String(open)); });
  nav.addEventListener('click', (e) => { if (e.target.closest('a')) close(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
  // mark the current tab
  const here = location.pathname.replace(/\.html$/, '') || '/';
  document.querySelectorAll('.tabbar a[data-t]').forEach((a) => {
    const t = a.dataset.t.replace(/\.html$/, '');
    if (t === here || (t === '/#sports' && document.body.className.startsWith('s-'))) a.setAttribute('aria-current', 'page');
  });
}

// the whole club calendar: the server's merged feed, or (if that is unreachable) the regular sessions only
export async function loadCalendar(days = 120) {
  try {
    const r = await fetch('/api/calendar?days=' + days, { headers: { Accept: 'application/json' } });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    const data = await r.json();
    if (!Array.isArray(data.events)) throw new Error('bad response');
    return { ...data, live: true };
  } catch (e) {
    const today = londonParts().date;
    const { sessions } = await fetch('/data/regular.json').then((r) => r.json());
    const listed = await fetch('/data/events.json').then((r) => r.json()).catch(() => ({ events: [] }));
    const from = addDays(today, -1), to = addDays(today, days);
    const events = sortEvents([...eventsFromRegular(sessions, from, to), ...eventsFromList(listed.events, from, to)]);
    return { live: false, error: String(e.message || e), events, sources: [] };
  }
}

// ── formatting
const fmtDay = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const asUTC = (d) => new Date(d + 'T12:00:00Z');
export function dayLabel(date) {
  const today = londonParts().date;
  if (date === today) return 'Today';
  if (date === addDays(today, 1)) return 'Tomorrow';
  return fmtDay.format(asUTC(date));
}
export const longDay = (date) => fmtDay.format(asUTC(date));
export function clock(t) {
  if (!t) return '';
  let [h, m] = t.split(':').map(Number); const ap = h >= 12 ? 'pm' : 'am'; h = h % 12 || 12;
  return m ? `${h}.${String(m).padStart(2, '0')}${ap}` : `${h}${ap}`;
}

// Feed notes repeat the source on every row and often repeat the title; keep only what adds something.
export function tidyNote(ev) {
  let n = (ev.note || '').replace(/\s*From England Lacrosse Fixtures[^.]*\.?/i, '').replace(/\s*\(League Republic\)\.?/i, '').trim().replace(/\.$/, '');
  if (n && ev.title.toLowerCase().includes(n.toLowerCase())) n = '';
  return n;
}
// At the club itself, the full address adds nothing: say "At Mellor" and keep any pitch.
export function tidyWhere(ev) {
  const w = ev.where || '';
  if (/^Mellor Sports Club/i.test(w)) { const pitch = w.match(/\(([^)]+)\)\s*$/); return { home: true, text: pitch ? pitch[1] : '' }; }
  return { home: false, text: w };
}

export function eventHTML(ev) {
  const where = tidyWhere(ev);
  const note = tidyNote(ev);
  const time = ev.start
    ? `${clock(ev.start)}${ev.end ? `<small>to ${clock(ev.end)}</small>` : ''}`
    : `${esc(ev.when || 'All day')}${ev.when && ev.source === 'regular' ? '<small>time to confirm</small>' : ''}`;
  const title = safeUrl(ev.url) ? `<a href="${esc(ev.url)}" rel="noopener">${esc(ev.title)}</a>` : esc(ev.title);
  return `<li class="ev">
    <div class="time">${time}</div>
    <div>
      <div class="what">${title}</div>
      <div class="meta">
        <span class="tag c-${esc(ev.sport)}">${esc(SPORTS[ev.sport] || 'Club')}</span>
        ${ev.place === 'away' ? `<span class="pill">${PLACES.away}</span>` : (where.home && !ev.regular ? `<span class="pill home">${PLACES.home}</span>` : '')}
        ${ev.junior ? '<span class="pill">Juniors</span>' : ''}
        ${ev.price ? `<span class="pill">${esc(ev.price)}</span>` : ''}
        ${ev.example ? '<span class="pill example">Example</span>' : ''}
        ${where.text ? `<span>${esc(where.text)}</span>` : ''}
      </div>
      ${note ? `<div class="note">${esc(note)}</div>` : ''}
    </div>
  </li>`;
}

export function agendaHTML(events) {
  let out = ''; let last = '';
  for (const ev of events) {
    if (ev.date !== last) { out += `<li class="day">${esc(dayLabel(ev.date))}${dayLabel(ev.date) !== longDay(ev.date) ? `<small>${esc(longDay(ev.date))}</small>` : ''}</li>`; last = ev.date; }
    out += eventHTML(ev);
  }
  return out;
}

// days left until a closing date (inclusive of the closing day)
export function daysLeft(closes) {
  const today = londonParts().date;
  return Math.round((Date.parse(closes + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000);
}

// consultation status, wherever a [data-consult] element appears
config().then((c) => {
  const k = c.consultation; if (!k) return;
  const left = daysLeft(k.closes);
  document.querySelectorAll('[data-consult-link]').forEach((a) => { a.href = k.url; });
  document.querySelectorAll('[data-consult-status]').forEach((el) => {
    el.textContent = left > 1 ? `Open until ${k.closesText}: ${left} days left.`
      : left === 1 ? `Closes tomorrow, ${k.closesText}.`
      : left === 0 ? 'Closes today.'
      : `The consultation closed on ${k.closesText}. Thank you to everyone who took part.`;
  });
  document.querySelectorAll('[data-consult-open]').forEach((el) => { el.hidden = left < 0; });
  document.querySelectorAll('[data-consult-closed]').forEach((el) => { el.hidden = left >= 0; });
}).catch(() => {});

// club contact details in the footer
config().then((c) => {
  document.querySelectorAll('[data-club-email]').forEach((a) => { a.href = 'mailto:' + c.club.email; a.textContent = c.club.email; });
  document.querySelectorAll('[data-club-phone]').forEach((a) => { a.href = 'tel:' + c.club.phone.replace(/\s/g, ''); a.textContent = c.club.phone; });
  document.querySelectorAll('[data-section-links]').forEach((ul) => {
    ul.innerHTML = c.sections.map((s) => `<li><a href="/${esc(s.id)}.html">${esc(s.name)}</a></li>`).join('');
  });
}).catch(() => {});

// "Every week at Mellor": the regular sessions as a Monday-to-Sunday timetable
const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
export function timetableHTML(events, sports = []) {
  const days = weeklyTimetable(events.filter((e) => !sports.length || sports.includes(e.sport)));
  const todayIdx = (new Date(londonParts().date + 'T12:00:00Z').getUTCDay() + 6) % 7;
  return `<div class="tt">${days.map((list, i) => `
    <div class="tt-day${i === todayIdx ? ' today' : ''}">
      <h3>${WEEKDAYS[i]}${i === todayIdx ? ' <small>today</small>' : ''}</h3>
      ${list.length ? `<ul>${list.map((e) => `<li class="c-${esc(e.sport)}">
          <span class="tt-time">${e.start ? clock(e.start) : esc(e.when || 'All day')}</span>
          <span class="tt-what">${esc(e.title)}</span>
          <span class="tag c-${esc(e.sport)}">${esc(SPORTS[e.sport] || 'Club')}</span></li>`).join('')}</ul>` : '<p class="small">Nothing regular</p>'}
    </div>`).join('')}</div>`;
}

// ── socials and club events (the Events page and the home page's "Coming up" panel)
const fmtMon = new Intl.DateTimeFormat('en-GB', { month: 'short', timeZone: 'UTC' });
const fmtWd = new Intl.DateTimeFormat('en-GB', { weekday: 'short', timeZone: 'UTC' });
export function socialHTML(ev, { full = false, href = '' } = {}) {
  const d = asUTC(ev.date);
  const time = ev.start ? clock(ev.start) + (ev.end ? '&ndash;' + clock(ev.end) : '') : esc(ev.when || '');
  const link = safeUrl(ev.url);
  const tag = href ? 'a' : 'article';
  return `<${tag} class="social${full ? ' full' : ''}"${href ? ` href="${esc(href)}"` : ` id="${esc(ev.id.replace(/[^\w-]/g, '-'))}"`}>
    <div class="cal-leaf" aria-hidden="true"><span>${esc(fmtWd.format(d))}</span><strong>${d.getUTCDate()}</strong><span>${esc(fmtMon.format(d))}</span></div>
    <div class="social-body">
      <h3>${link && full ? `<a href="${esc(link)}" rel="noopener">${esc(ev.title)}</a>` : esc(ev.title)}</h3>
      <p class="social-meta"><span class="sr-only">${esc(longDay(ev.date))}, </span>${time}${ev.price ? ' &middot; ' + esc(ev.price) : ''}${ev.sport && ev.sport !== 'club' ? ` &middot; <span class="tag c-${esc(ev.sport)}">${esc(SPORTS[ev.sport] || '')}</span>` : ''}${ev.example ? ' <span class="pill example">Example</span>' : ''}</p>
      ${full && ev.note ? `<p class="social-blurb">${esc(ev.note)}</p>` : ''}
      ${full && ev.where && !tidyWhere(ev).home ? `<p class="small">${esc(ev.where)}</p>` : ''}
      ${full && link ? `<a class="btn small-btn" href="${esc(link)}" rel="noopener">Tickets and details</a>` : ''}
    </div>
  </${tag}>`;
}

// note bar: hide for the rest of the visit
(() => {
  const d = document.getElementById('demo'); if (!d) return;
  try { if (sessionStorage.getItem('demoOff')) d.classList.add('off'); } catch (e) {}
  const x = d.querySelector('.demo-x');
  if (x) x.addEventListener('click', () => { d.classList.add('off'); try { sessionStorage.setItem('demoOff', '1'); } catch (e) {} });
})();

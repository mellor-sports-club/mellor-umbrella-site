// "The month ahead": a four-week calendar starting this week, with optional sport filters.
// Tap or click a day to see what's on. Used on the home page, the sport pages and What's On.
import { SPORTS, londonParts, addDays } from './calendar-core.js';
import { esc, agendaHTML, longDay, clock } from './site.js';

const WEEKS = 4;
const fmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const short = (d) => fmt.format(new Date(d + 'T12:00:00Z'));
const dayName = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function monthAhead(host, events, opts = {}) {
  const el = document.createElement('div');   // own container, so its listeners never pile up on the host
  el.className = 'ma';
  host.replaceChildren(el);
  const fixed = opts.sports || [];               // a sport page fixes its sport; no chips then
  const chips = !fixed.length && opts.chips !== false;
  const state = { sports: [], day: '' };
  const limit = opts.limit || 0;                 // on the home and sport pages, keep the day list short
  const moreBase = opts.moreHref || '/whats-on.html?view=list';
  const today = londonParts().date;
  const start = addDays(today, -((new Date(today + 'T12:00:00Z').getUTCDay() + 6) % 7));   // Monday this week
  const end = addDays(start, WEEKS * 7 - 1);
  const inRange = events.filter((e) => e.date >= start && e.date <= end);

  const pick = () => inRange.filter((e) => {
    const s = fixed.length ? fixed : state.sports;
    return !s.length || s.includes(e.sport);
  });
  // the grid shows what changes week to week; regular weekly sessions live in the timetable
  const special = (list) => list.filter((e) => !e.regular);

  function render() {
    const all = pick();
    const list = special(all);
    const byDay = new Map(), regByDay = new Map();
    for (const e of list) { if (!byDay.has(e.date)) byDay.set(e.date, []); byDay.get(e.date).push(e); }
    for (const e of all.filter((x) => x.regular)) { if (!regByDay.has(e.date)) regByDay.set(e.date, []); regByDay.get(e.date).push(e); }
    if (!state.day) {                            // open on today, or the next day with something on
      state.day = [...byDay.keys()].filter((d) => d >= today).sort()[0] || today;
    }
    let cells = dayName.map((d) => `<div class="dow" aria-hidden="true">${d}</div>`).join('');
    for (let i = 0; i < WEEKS * 7; i++) {
      const d = addDays(start, i);
      const evs = byDay.get(d) || [];
      const past = d < today;
      const dots = evs.slice(0, 3).map((e) => `<span class="dot c-${esc(e.sport)}">${esc(e.title)}</span>`).join('');
      const more = evs.length > 3 ? `<span class="more-n">+${evs.length - 3} more</span>` : '';
      const label = `${longDay(d)}: ${evs.length ? evs.length + (evs.length === 1 ? ' event' : ' events') : 'no events'}${(regByDay.get(d) || []).length ? ', plus weekly sessions' : ''}`;
      cells += `<button type="button" class="cell${past ? ' past' : ''}${d === today ? ' today' : ''}${d === state.day ? ' sel' : ''}" data-day="${d}" aria-label="${esc(label)}" aria-pressed="${d === state.day}">
        <span class="n">${+d.slice(8)}${d.slice(8) === '01' || i === 0 ? ' <small>' + esc(short(d).split(' ')[1]) + '</small>' : ''}</span>${dots}${more}</button>`;
    }
    const sel = byDay.get(state.day) || [];
    const s = fixed.length ? fixed : state.sports;
    const moreHref = moreBase + (s.length === 1 ? '&sport=' + encodeURIComponent(s[0]) : '');
    const selReg = regByDay.get(state.day) || [];
    el.innerHTML = `
      ${chips ? `<div class="chips ma-chips" role="group" aria-label="Show sports">${Object.entries(SPORTS).map(([v, l]) =>
        `<label class="chip c-${v}"><input type="checkbox" value="${v}" ${state.sports.includes(v) ? 'checked' : ''}><span>${esc(l)}</span></label>`).join('')}</div>` : ''}
      <p class="ma-range">${esc(short(start))} to ${esc(short(end))} &middot; ${list.filter((e) => e.date >= today).length} matches and events &middot; weekly sessions are in the timetable</p>
      <div class="month ma-grid">${cells}</div>
      <div class="ma-day" aria-live="polite">
        <h3>${esc(longDay(state.day))}</h3>
        ${sel.length ? `<ul class="agenda">${agendaHTML(limit ? sel.slice(0, limit) : sel).replace(/<li class="day">[\s\S]*?<\/li>/, '')}</ul>` : '<p class="small">No matches or events this day.</p>'}
        ${limit && sel.length > limit ? `<p class="ma-more"><a href="${esc(moreHref)}">${sel.length - limit} more on ${esc(longDay(state.day))} &rarr;</a></p>` : ''}
        ${selReg.length ? `<p class="ma-also">Every week: ${selReg.map((e) => `<span class="tag c-${esc(e.sport)}">${esc(e.title)}${e.start ? ' ' + esc(clock(e.start)) : e.when ? ' (' + esc(e.when.toLowerCase()) + ')' : ''}</span>`).join(' ')}</p>` : ''}
      </div>`;
  }

  el.addEventListener('click', (e) => {
    const b = e.target.closest('button[data-day]'); if (!b) return;
    e.stopPropagation();                       // the redraw below detaches the target; the host page must not see this click
    state.day = b.dataset.day; render();
    const btn = el.querySelector(`button[data-day="${state.day}"]`); if (btn) btn.focus();
    if (matchMedia('(max-width: 640px)').matches) el.querySelector('.ma-day').scrollIntoView({ block: 'nearest' });
  });
  el.addEventListener('change', (e) => {
    if (!e.target.closest('.ma-chips')) return;
    e.stopPropagation();
    state.sports = [...el.querySelectorAll('.ma-chips input:checked')].map((i) => i.value);
    state.day = ''; render();
  });
  render();
}

// The What's On page: filters, list and month views. Filter state lives in the address,
// so a section can link straight to its own view, e.g. /whats-on.html?sport=tennis
import { SPORTS, KINDS, matches, londonParts, addDays } from './calendar-core.js';
import { $, esc, loadCalendar, agendaHTML, eventHTML, longDay, timetableHTML } from './site.js';
import { monthAhead } from './month-ahead.js';

const PAGE = 60;
const state = { sport: [], kind: [], place: '', junior: false, q: '', view: 'ahead', month: '', day: '', shown: PAGE };
let data = { events: [], sources: [], live: false };

// ── address ↔ state
function readURL() {
  const p = new URLSearchParams(location.search);
  const list = (k, allowed) => (p.get(k) || '').split(',').filter((v) => v in allowed);
  state.sport = list('sport', SPORTS);
  state.kind = list('kind', KINDS);
  state.place = ['home', 'away'].includes(p.get('place')) ? p.get('place') : '';
  state.junior = p.get('junior') === '1';
  state.q = (p.get('q') || '').slice(0, 60);
  state.view = ['list', 'month', 'week'].includes(p.get('view')) ? p.get('view') : 'ahead';
  state.month = /^\d{4}-\d{2}$/.test(p.get('m') || '') ? p.get('m') : '';
}
function writeURL() {
  const p = new URLSearchParams();
  if (state.sport.length) p.set('sport', state.sport.join(','));
  if (state.kind.length) p.set('kind', state.kind.join(','));
  if (state.place) p.set('place', state.place);
  if (state.junior) p.set('junior', '1');
  if (state.q) p.set('q', state.q);
  if (state.view === 'list' || state.view === 'week') p.set('view', state.view);
  if (state.view === 'month') { p.set('view', 'month'); if (state.month) p.set('m', state.month); }
  const qs = p.toString();
  history.replaceState(null, '', location.pathname + (qs ? '?' + qs : ''));
}

// ── filter controls
function chips(el, name, labels, selected) {
  el.innerHTML = Object.entries(labels).map(([v, label]) => `
    <label class="chip c-${name === 'sport' ? v : 'club'}"><input type="checkbox" name="${name}" value="${v}" ${selected.includes(v) ? 'checked' : ''}><span>${esc(label)}</span></label>`).join('');
}
function syncControls() {
  chips($('#f-sport'), 'sport', SPORTS, state.sport);
  chips($('#f-kind'), 'kind', KINDS, state.kind);
  document.querySelectorAll('input[name=place]').forEach((r) => { r.checked = r.value === state.place; });
  $('#f-junior').checked = state.junior;
  $('#f-q').value = state.q;
  document.querySelectorAll('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
}
$('#filters').addEventListener('change', (e) => {
  const t = e.target;
  if (t.name === 'sport' || t.name === 'kind') state[t.name] = [...document.querySelectorAll(`input[name=${t.name}]:checked`)].map((i) => i.value);
  if (t.name === 'place') state.place = t.value;
  if (t.id === 'f-junior') state.junior = t.checked;
  state.shown = PAGE; state.day = '';
  render();
});
let typing;
$('#f-q').addEventListener('input', (e) => { clearTimeout(typing); typing = setTimeout(() => { state.q = e.target.value.trim(); state.shown = PAGE; render(); }, 200); });
$('#clear').addEventListener('click', () => {
  Object.assign(state, { sport: [], kind: [], place: '', junior: false, q: '', shown: PAGE, day: '' });
  syncControls(); render();
});
document.querySelectorAll('[data-view]').forEach((b) => b.addEventListener('click', () => {
  state.view = b.dataset.view; state.day = '';
  document.querySelectorAll('[data-view]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
  render();
}));

// ── views
function filtered() { return data.events.filter((e) => matches(e, state)); }

function renderList(list) {
  const today = londonParts().date;
  const upcoming = list.filter((e) => e.date >= today);
  $('#count').textContent = upcoming.length === 1 ? '1 thing on' : `${upcoming.length} things on`;
  if (!upcoming.length) return `<div class="empty">Nothing matches those filters yet. <button class="link-btn" type="button" data-clear>Clear the filters</button></div>`;
  const page = upcoming.slice(0, state.shown);
  return `<ul class="agenda">${agendaHTML(page)}</ul>` +
    (upcoming.length > page.length ? `<p style="margin-top:18px"><button class="btn ghost" type="button" data-more>Show more (${upcoming.length - page.length} to go)</button></p>` : '');
}

const MONTHS = new Intl.DateTimeFormat('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
function renderMonth(list) {
  const today = londonParts().date;
  const m = state.month || today.slice(0, 7);
  const first = m + '-01';
  const lead = (new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7;   // weeks start on Monday
  const start = addDays(first, -lead);
  const byDay = new Map();
  for (const e of list) { if (!byDay.has(e.date)) byDay.set(e.date, []); byDay.get(e.date).push(e); }
  const inMonth = list.filter((e) => e.date.startsWith(m)).length;
  $('#count').textContent = inMonth === 1 ? '1 thing this month' : `${inMonth} things this month`;
  let cells = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => `<div class="dow" aria-hidden="true">${d}</div>`).join('');
  for (let i = 0; i < 42; i++) {
    const d = addDays(start, i);
    if (i >= 35 && !d.startsWith(m)) break;
    const evs = byDay.get(d) || [];
    const dots = evs.slice(0, 3).map((e) => `<span class="dot c-${esc(e.sport)}" title="${esc(e.title)}">${esc(e.title)}</span>`).join('');
    const more = evs.length ? `<button class="more" type="button" data-day="${d}" aria-label="${esc(longDay(d))}: ${evs.length} on">${evs.length > 3 ? '+' + (evs.length - 3) + ' more' : 'Details'}</button>` : '';
    cells += `<div class="cell${d.startsWith(m) ? '' : ' out'}${d === today ? ' today' : ''}"><div class="n">${+d.slice(8)}</div>${dots}${more}</div>`;
  }
  const dayList = state.day ? (byDay.get(state.day) || []) : [];
  return `<div class="month-head">
      <button type="button" data-step="-1" aria-label="Previous month">&lsaquo;</button>
      <h2>${MONTHS.format(new Date(first + 'T12:00:00Z'))}</h2>
      <button type="button" data-step="1" aria-label="Next month">&rsaquo;</button>
    </div>
    <div class="month">${cells}</div>
    ${state.day ? `<h3 style="margin-top:24px">${esc(longDay(state.day))}</h3><ul class="agenda">${dayList.map(eventHTML).join('') || '<li class="small">Nothing on.</li>'}</ul>` : ''}`;
}

function renderStatus() {
  const lax = (data.sources || []).filter((s) => s.id.startsWith('lax-'));
  const bits = [];
  if (!data.live) bits.push('Fixtures can&rsquo;t be reached just now, so only the regular weekly sessions are showing. Try again later.');
  else {
    if (lax.length) {
      const bad = lax.filter((s) => !s.ok);
      bits.push(`Lacrosse fixtures from England Lacrosse Fixtures &amp; Results${bad.length ? ` (${bad.length} team${bad.length > 1 ? 's' : ''} not reachable just now)` : ''}.`);
    }
    const bad = (data.sources || []).find((s) => s.id === 'bad-stockport');
    if (bad && bad.ok) bits.push('Badminton league matches from the Stockport &amp; District Badminton League; it publishes dates but not start times.');
    for (const s of (data.sources || []).filter((s) => !s.id.startsWith('lax-') && s.id !== 'regular' && !s.ok)) bits.push(`${esc(s.name)} isn&rsquo;t reachable just now.`);
    if (data.generated) bits.push(`Updated ${new Date(data.generated).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/London' })}.`);
  }
  bits.push('Cricket fixtures (from April), tennis and clubhouse events, and bookings join the calendar as the club connects them. Where a session shows &ldquo;time to confirm&rdquo;, the section hasn&rsquo;t published a time yet.');
  $('#status').innerHTML = bits.join(' ');
}

function activeCount() {
  return state.sport.length + state.kind.length + (state.place ? 1 : 0) + (state.junior ? 1 : 0) + (state.q ? 1 : 0);
}
function render() {
  writeURL();
  const n = activeCount();
  $('#f-active').textContent = n ? `(${n} on)` : '';
  const list = filtered();
  if (state.view === 'ahead') {
    const today = londonParts().date;
    $('#count').textContent = '';
    monthAhead($('#out'), list, { chips: false });
    const n = list.filter((e) => !e.regular && e.date >= today && e.date <= addDays(today, 28)).length;
    $('#count').textContent = n === 1 ? '1 match or event in the next four weeks' : `${n} matches and events in the next four weeks`;
  } else if (state.view === 'week') {
    $('#out').innerHTML = timetableHTML(list);
    $('#count').textContent = 'Regular weekly sessions';
  } else $('#out').innerHTML = state.view === 'month' ? renderMonth(list) : renderList(list);
  renderStatus();
}

$('#out').addEventListener('click', (e) => {
  if (e.target.closest('.ma')) return;   // the month-ahead calendar handles its own clicks
  const t = e.target.closest('button'); if (!t) return;
  if (t.hasAttribute('data-more')) { state.shown += PAGE; render(); }
  if (t.hasAttribute('data-clear')) $('#clear').click();
  if (t.dataset.day) { state.day = state.day === t.dataset.day ? '' : t.dataset.day; render(); }
  if (t.dataset.step) {
    const [y, mo] = (state.month || londonParts().date.slice(0, 7)).split('-').map(Number);
    const d = new Date(Date.UTC(y, mo - 1 + Number(t.dataset.step), 1));
    state.month = d.toISOString().slice(0, 7); state.day = '';
    render();
  }
});

readURL();
syncControls();
// on a phone the filters start folded away, so the calendar is the first thing you see
if (matchMedia('(max-width: 900px)').matches) $('#filters-box').open = false;
loadCalendar(370).then((d) => { data = d; render(); });

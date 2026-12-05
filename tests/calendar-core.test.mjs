// node --test tests/   (Node 20+, no packages needed)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseICS, eventsFromICS, eventsFromRegular, eventsFromList, isSocial, sortEvents, matches } from '../assets/calendar-core.js';

const ics = (...events) => ['BEGIN:VCALENDAR', 'VERSION:2.0', ...events.flat(), 'END:VCALENDAR'].join('\r\n');
const ev = (lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'];

test('London wall-clock times, UTC times and all-day events', () => {
  const text = ics(
    ev(['UID:a', 'DTSTART;TZID=Europe/London:20261205T100000', 'DTEND;TZID=Europe/London:20261205T113000', 'SUMMARY:Boys U12 v Timperley (H)']),
    ev(['UID:b', 'DTSTART:20260705T130000Z', 'SUMMARY:Summer fixture']),   // 1pm UTC = 2pm BST
    ev(['UID:c', 'DTSTART;VALUE=DATE:20261212', 'SUMMARY:Christmas fair']),
  );
  const out = sortEvents(eventsFromICS(text, { id: 's' }, '2026-01-01', '2026-12-31'));
  assert.deepEqual(out.map((e) => [e.date, e.start, e.end]), [['2026-07-05', '14:00', null], ['2026-12-05', '10:00', '11:30'], ['2026-12-12', null, null]]);
});

test('long lines folded over several lines are joined, escapes undone', () => {
  const [e] = parseICS(ics(ev(['UID:x', 'DTSTART:20261201T190000', 'SUMMARY:Quiz night\\, teams', '  of six', 'LOCATION:Clubhouse\\; bar'])));
  assert.equal(e.summary, 'Quiz night, teams of six');
  assert.equal(e.location, 'Clubhouse; bar');
});

test('weekly repeat with BYDAY, a skipped date and a moved one', () => {
  const text = ics(
    ev(['UID:r', 'DTSTART;TZID=Europe/London:20261201T190000', 'RRULE:FREQ=WEEKLY;BYDAY=TU,TH;COUNT=6', 'EXDATE;TZID=Europe/London:20261208T190000', 'SUMMARY:[Badminton] Club night']),
    ev(['UID:r', 'RECURRENCE-ID;TZID=Europe/London:20261210T190000', 'DTSTART;TZID=Europe/London:20261211T200000', 'SUMMARY:[Badminton] Club night (moved)']),
  );
  const out = sortEvents(eventsFromICS(text, { id: 'club' }, '2026-11-01', '2027-01-31'));
  assert.deepEqual(out.map((e) => e.date + ' ' + e.start), ['2026-12-01 19:00', '2026-12-03 19:00', '2026-12-11 20:00', '2026-12-15 19:00', '2026-12-17 19:00']);
  assert.ok(out.every((e) => e.sport === 'badminton'), 'the [Badminton] tag files the event');
  assert.ok(out.every((e) => !e.title.startsWith('[')), 'the tag is removed from the title');
});

test('weekly repeat every other week, ended by UNTIL', () => {
  const text = ics(ev(['UID:f', 'DTSTART;TZID=Europe/London:20260904T183000', 'RRULE:FREQ=WEEKLY;INTERVAL=2;UNTIL=20261031T235959Z', 'SUMMARY:Fortnightly social']));
  const out = eventsFromICS(text, { id: 'club' }, '2026-09-01', '2026-12-31');
  assert.deepEqual(out.map((e) => e.date), ['2026-09-04', '2026-09-18', '2026-10-02', '2026-10-16', '2026-10-30']);
});

test('cancelled events are dropped; only the date window is returned', () => {
  const text = ics(
    ev(['UID:1', 'DTSTART:20261205T100000', 'STATUS:CANCELLED', 'SUMMARY:Off']),
    ev(['UID:2', 'DTSTART:20270105T100000', 'SUMMARY:Too late']),
    ev(['UID:3', 'DTSTART:20261206T100000', 'SUMMARY:On']),
  );
  assert.deepEqual(eventsFromICS(text, { id: 's' }, '2026-12-01', '2026-12-31').map((e) => e.title), ['On']);
});

test('a redacted feed never shows a hirer\'s name, notes or address', () => {
  const text = ics(ev(['UID:h', 'DTSTART:20261219T180000', 'DTEND:20261219T235900', 'SUMMARY:Smith 50th birthday', 'DESCRIPTION:Call Jane on 07700 900000', 'LOCATION:12 Private Road']));
  const [e] = eventsFromICS(text, { id: 'bookings', redact: 'Function room booked', where: 'Clubhouse function room', sport: 'club', kind: 'booking', place: 'home' }, '2026-12-01', '2026-12-31');
  assert.equal(e.title, 'Function room booked');
  assert.equal(e.where, 'Clubhouse function room');
  assert.equal(e.note, '');
  assert.ok(!JSON.stringify(e).includes('Smith') && !JSON.stringify(e).includes('07700') && !JSON.stringify(e).includes('Private'));
});

test('"time TBC" in a title becomes the time, not part of the title', () => {
  const [e] = eventsFromICS(ics(ev(['UID:t', 'DTSTART;VALUE=DATE:20261205', 'SUMMARY:Boys U16 v Timperley U16 (A) - time TBC'])), { id: 's' }, '2026-12-01', '2026-12-31');
  assert.equal(e.title, 'Boys U16 v Timperley U16 (A)');
  assert.equal(e.when, 'Time TBC');
});

test('lacrosse feed: home and away, juniors, and the sport/kind the source sets', () => {
  const text = ics(
    ev(['UID:m1', 'DTSTART;TZID=Europe/London:20261205T100000', 'SUMMARY:Boys U12 v Timperley (H)', 'LOCATION:Mellor Sports Club, 215 Longhurst Lane']),
    ev(['UID:m2', 'DTSTART;TZID=Europe/London:20261212T100000', 'SUMMARY:Boys U12 v Heaton Mersey (A)', 'LOCATION:Didsbury']),
  );
  const out = eventsFromICS(text, { id: 'lax-bu12', sport: 'lacrosse', kind: 'match', junior: true }, '2026-12-01', '2026-12-31');
  assert.deepEqual(out.map((e) => [e.place, e.sport, e.kind, e.junior]), [['home', 'lacrosse', 'match', true], ['away', 'lacrosse', 'match', true]]);
});

test('regular sessions: weekly, seasonal limits and dates off; no guessed times', () => {
  const list = [
    { id: 'sat', day: 'Sat', start: '14:00', title: 'Social tennis', sport: 'tennis' },
    { id: 'mon', day: 'Mon', start: '', when: 'Evening', title: 'Club night', sport: 'badminton', from: '2026-12-07', except: ['2026-12-28'] },
  ];
  const out = sortEvents(eventsFromRegular(list, '2026-12-01', '2026-12-31'));
  assert.deepEqual(out.filter((e) => e.sport === 'tennis').map((e) => e.date), ['2026-12-05', '2026-12-12', '2026-12-19', '2026-12-26']);
  const mon = out.filter((e) => e.sport === 'badminton');
  assert.deepEqual(mon.map((e) => e.date), ['2026-12-07', '2026-12-14', '2026-12-21']);
  assert.ok(mon.every((e) => e.start === null && e.when === 'Evening'));
});

test('filters: sport, kind, place, juniors and search combine', () => {
  const e = { title: 'Boys U12 v Timperley (H)', sport: 'lacrosse', kind: 'match', place: 'home', junior: true, where: 'Mellor', note: '' };
  assert.ok(matches(e, {}));
  assert.ok(matches(e, { sport: ['lacrosse', 'tennis'], kind: ['match'], place: 'home', junior: true, q: 'timperley u12' }));
  assert.ok(!matches(e, { sport: ['tennis'] }));
  assert.ok(!matches(e, { place: 'away' }));
  assert.ok(!matches(e, { q: 'cricket' }));
  assert.ok(!matches({ ...e, junior: false }, { junior: true }));
});

import { weeklyTimetable } from '../assets/calendar-core.js';
test('weekly repeats are regular sessions; one-offs are not; the timetable lists each session once', () => {
  const text = ics(
    ev(['UID:w', 'DTSTART;TZID=Europe/London:20261201T190000', 'RRULE:FREQ=WEEKLY', 'SUMMARY:[Badminton] Club night']),
    ev(['UID:o', 'DTSTART;TZID=Europe/London:20261205T200000', 'SUMMARY:Quiz night']),
  );
  const out = eventsFromICS(text, { id: 'club' }, '2026-12-01', '2026-12-31');
  assert.ok(out.filter((e) => e.title === 'Club night').every((e) => e.regular));
  assert.ok(out.filter((e) => e.title === 'Quiz night').every((e) => !e.regular));
  const reg = eventsFromRegular([{ id: 's', day: 'Sat', start: '14:00', title: 'Social tennis', sport: 'tennis' }], '2026-12-01', '2026-12-31');
  const week = weeklyTimetable([...out, ...reg]);
  assert.deepEqual(week.map((d) => d.map((e) => e.title)), [[], ['Club night'], [], [], [], ['Social tennis'], []]);
});

test('a whole-league feed keeps only Mellor matches, labels the time and tidies the venue', () => {
  const ics = [
    'BEGIN:VCALENDAR', 'VERSION:2.0',
    'BEGIN:VEVENT', 'UID:1', 'SUMMARY:Mellor A vs Aerospace A', 'DTSTART;VALUE=DATE:20261210', 'DTEND;VALUE=DATE:20261211',
    'LOCATION:Mellor Sports Club\\, 215 Longhust Lane\\, Mellor SK6 5PN https://go', ' o.gl/maps/kC6bEqsZ4542', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:2', 'SUMMARY:Manor A vs Shell C', 'DTSTART;VALUE=DATE:20261210', 'DTEND;VALUE=DATE:20261211', 'END:VEVENT',
    'BEGIN:VEVENT', 'UID:3', 'SUMMARY:Disley A vs Mellor B', 'DTSTART;VALUE=DATE:20261211', 'DTEND;VALUE=DATE:20261212',
    'LOCATION:Disley Amalgamated Sports Club\\, Disley SK12 2DD https://goo.gl/maps/x', 'END:VEVENT',
    'END:VCALENDAR'].join('\r\n');
  const src = { id: 'bad', sport: 'badminton', kind: 'match', include: '\\bMellor [A-Z]\\b', when: 'Evening', note: 'Stockport league', link: 'https://example.org/results', url: 'https://example.org/feed.ics' };
  const evs = eventsFromICS(ics, src, '2026-12-01', '2026-12-31');
  assert.equal(evs.length, 2);
  assert.equal(evs[0].when, 'Evening');
  assert.equal(evs[0].place, 'home');
  assert.equal(evs[0].where, 'Mellor Sports Club, 215 Longhust Lane, Mellor SK6 5PN');
  assert.equal(evs[1].place, 'away');
  assert.equal(evs[1].where, 'Disley Amalgamated Sports Club, Disley SK12 2DD');
  assert.equal(evs[1].note, 'Stockport league');
  assert.equal(evs[1].url, 'https://example.org/results');
});

test('club events from data/events.json are socials, in range only, with price and example flag', () => {
  const list = [
    { id: 'quiz', title: 'Quiz night', date: '2026-12-11', start: '19:30', blurb: 'Teams of six.', price: '£2', tickets: 'https://example.org/t', example: true },
    { id: 'old', title: 'Old party', date: '2026-11-01' },
    { title: 'No date' },
  ];
  const evs = eventsFromList(list, '2026-12-01', '2026-12-31');
  assert.equal(evs.length, 1);
  assert.deepEqual([evs[0].sport, evs[0].kind, evs[0].price, evs[0].example, evs[0].url, evs[0].note], ['club', 'event', '£2', true, 'https://example.org/t', 'Teams of six.']);
  assert.ok(isSocial(evs[0]));
  assert.ok(!isSocial({ kind: 'match', regular: false }));
  assert.ok(!isSocial({ kind: 'event', regular: true }));
});

test('the badminton club feed: reminders ignored, teams renamed, venues on one line, home venue filled in', () => {
  const alarm = (text) => ['BEGIN:VALARM', 'TRIGGER:-P1D', 'ACTION:DISPLAY', `DESCRIPTION:${text}`, 'END:VALARM'];
  const text = ics(
    ev(['UID:h', 'DTSTART:20261210T190000', 'DTEND:20261210T230000', 'SUMMARY:Stockport A v Alderley Park C', 'DESCRIPTION:', 'LOCATION:',
      'URL:https://www.google.co.uk/maps/dir/?api=1&destination=53.393212,-2.037815', ...alarm('Stockport A v Alderley Park C tomorrow at 7:00PM')]),
    ev(['UID:a', 'DTSTART:20261215T200000', 'DTEND:20261215T230000', 'SUMMARY:Medlock A v Tameside B', 'DESCRIPTION:Starts on 2 court(s)',
      'LOCATION:Everybody Sport and Recreation Centre \\nAlderley Park \\nMacclesfield \\nSK10 4TG', ...alarm('Medlock A v Tameside B tomorrow at 8:00PM')]),
  );
  const src = { id: 'badminton', sport: 'badminton', kind: 'match', where: 'Mellor Sports Club', link: 'https://example.org/',
    rename: { pattern: '\\b(Stockport|Tameside) ([A-Z])\\b', to: 'Mellor $2 ($1)' } };
  const [home, away] = sortEvents(eventsFromICS(text, src, '2026-12-01', '2026-12-31'));
  assert.deepEqual([home.title, home.start, home.end, home.place, home.where, home.note], ['Mellor A (Stockport) v Alderley Park C', '19:00', '23:00', 'home', 'Mellor Sports Club', '']);
  assert.deepEqual([away.title, away.place, away.where, away.note], ['Medlock A v Mellor B (Tameside)', 'away', 'Everybody Sport and Recreation Centre, Alderley Park, Macclesfield, SK10 4TG', 'Starts on 2 court(s)']);
});

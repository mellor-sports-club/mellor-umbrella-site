# Mellor Sports Club website

The club's front door: one place linking the four sports, one calendar of everything happening at the ground, the clubhouse and booking, and Mellor 2035 (the consultation and the strategy that follows).

**Status: draft.** Not yet agreed by the club committee. The site carries a banner saying so, and `_headers` keeps it out of search engines until launch.

## What's here

| Page | What it does |
|---|---|
| `index.html` | Home: the four sports, what's coming up this week, Mellor 2035, the clubhouse |
| `whats-on.html` | The club calendar: filter by sport, type, at Mellor or away, juniors, and search; list or month view. Filters are kept in the address, so `whats-on.html?sport=tennis` is the tennis calendar |
| `clubhouse.html` | Facilities and booking. Shows an online booking calendar once the club has a booking account; until then, when the clubhouse is busy and an enquiry link |
| `mellor-2035.html` | The consultation and the strategy steps that follow it |

No logins, no forms that store anything, no cookies, no tracking. Nothing here holds personal data, and nothing should.

## Changing what the site says

Most changes are a small edit to one file in `data/`. No coding needed.

- **`data/config.json`**: the club's contact details, each section's description and link, the consultation's address and closing date, and the booking settings.
- **`data/regular.json`**: regular weekly sessions. Only put in a time a section has published. If a time isn't published, leave `start` empty and put `"when": "Evening"` (or similar); the calendar then shows "time to confirm".
- **`data/sources.json`**: the calendar feeds merged into What's On.

## The calendar

`functions/api/calendar.js` runs on Cloudflare. It reads every feed in `data/sources.json`, adds the regular sessions, and returns one list. Each feed is kept for 15 minutes. If a feed is down, the rest still show, and the page says which one is missing.

Feeds today:
- **Lacrosse:** 13 team feeds from the lacrosse site, built from England Lacrosse Fixtures & Results.
- **Club calendar:** switched off until the club creates a shared Google Calendar. Then paste its public iCal address into `data/sources.json` and set `"enabled": true`. Volunteers add events there; start a title with `[Cricket]`, `[Tennis]`, `[Badminton]`, `[Lacrosse]` or `[Junior]` to file it under that sport.
- **Clubhouse bookings:** switched off until the booking system is set up. Every title from this feed is replaced with "Function room booked", so no hirer's name is ever shown.
- **Cricket:** not yet. Play-Cricket's API needs a club officer to sign an agreement with the ECB for a key. Until then, cricket goes in the club calendar.

## Turning on online booking

When the club has a booking account (for example Hallmaster, which embeds in any website):
1. Put the booking calendar's embed address in `data/config.json` → `booking.embedUrl`, and its public page in `booking.bookUrl`.
2. If it publishes a calendar feed, add it to the `bookings` entry in `data/sources.json` and set `"enabled": true`.

## Running it locally

```
npx wrangler pages dev .     # the site and the calendar function, at http://localhost:8788
npm test                     # calendar tests (Node 20+, no packages needed)
```

## Hosting

Cloudflare Pages, from this repository's `main` branch. No build step: the output directory is the repository root. Fonts are Barlow and Barlow Condensed (SIL Open Font License, `assets/fonts/OFL.txt`), served from the site itself.

See `CONTRIBUTING.md` for how to make a change.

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
| `lacrosse.html`, `cricket.html`, `tennis.html`, `badminton.html` | A page for each sport in the club's own look: who plays, when, how to join, and that sport's upcoming dates. Buttons hand off to each section's own system (ClubSpark, Play-Cricket, the lacrosse site) only to join, renew or book |
| `embed/whats-on.html` | A small What's On panel other sites can embed (see below) |

No logins, no forms that store anything, no cookies, no tracking. Nothing here holds personal data, and nothing should.

## Changing what the site says

Most changes are a small edit to one file in `data/`. No coding needed.

- **`data/config.json`**: the club's contact details, each section's description and link, the consultation's address and closing date, and the booking settings.
- **`data/regular.json`**: regular weekly sessions. Only put in a time a section has published. If a time isn't published, leave `start` empty and put `"when": "Evening"` (or similar); the calendar then shows "time to confirm".
- **`data/sources.json`**: the calendar feeds merged into What's On.

## The calendar

`functions/api/calendar.js` runs on Cloudflare. It reads every feed in `data/sources.json`, adds the regular sessions, and returns one list. Each feed is kept for 15 minutes. If a feed is down, the rest still show, and the page says which one is missing.

How each part of the club feeds the calendar:

| Source | How it gets in | Status |
|---|---|---|
| **Lacrosse** | 13 team calendar feeds from the lacrosse site (England Lacrosse Fixtures & Results) | Live |
| **Tennis** | A ClubSpark calendar link if ClubSpark offers one; otherwise the club calendar with `[Tennis]` | Waiting on the tennis section |
| **Cricket** | Play-Cricket's fixtures API, which needs a club officer to sign the ECB's agreement for a key; until then the club calendar with `[Cricket]` | Waiting on the cricket section |
| **Badminton** | Mellor Badminton Club's all-fixtures calendar, `mellorbadminton.org.uk/ics/MellorFixtures.ics`: both leagues, with start times | Live |
| **The club** | The club's shared Google Calendar, kept by committee members and volunteers: club events, socials, working parties, and anything a section can't publish | Waiting for the club to create it |
| **Clubhouse bookings** | The booking system's calendar feed, with every title replaced by "Function room booked" so no hirer is named | Waiting for a booking system |
| **Regular sessions** | `data/regular.json`, for sessions no feed covers yet | Live |

**Weekly sessions and one-off events are shown separately.** Anything that repeats weekly (a club night, social tennis) appears once in the "Every week at Mellor" timetable. Everything else (matches, events, socials, bookings) appears in "The month ahead", so the things that change stand out. Tapping a day shows both.

## Showing What's On on a section's site

Any section's website can show the club calendar with one line. Change `sport=` to the section (`lacrosse`, `cricket`, `tennis`, `badminton`), or leave it out to show everything at the club:

```html
<iframe src="https://SITE-ADDRESS/embed/whats-on.html?sport=tennis&limit=6"
        title="What's on at Mellor Sports Club" style="width:100%;height:520px;border:0"></iframe>
```

Replace `SITE-ADDRESS` with the club site's address once it is live. Links in the panel open the club site. Where a platform doesn't allow embedded content, link to `https://SITE-ADDRESS/whats-on.html?sport=tennis` instead.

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

## Logos

`assets/logos/` holds the club and section logos, copied from the club's own websites (mellorsportsclub.com, December 2026), trimmed and resized. Each section can replace its file with a better original at any time; keep the same file name. The badminton logo, `badminton.svg`, is the badminton club's vector redraw of its logo (December 2026), from the badminton club's new website.

## Where the calendar comes from (December 2026)

| Section | Source | Status |
| --- | --- | --- |
| Lacrosse | Team calendars on the Mellor Lacrosse website (from England Lacrosse Fixtures & Results) | Connected |
| Badminton | Mellor Badminton Club's all-fixtures calendar, covering its Stockport & District and Tameside league teams | Connected, with start times. The club keeps the address working for members who subscribe to it. The feed calls the teams "Stockport A", "Tameside B" and so on; the calendar shows them as "Mellor A (Stockport)" |
| Cricket | Play-Cricket | Not connected: no calendar link; the fixtures API needs an ECB key requested by a club officer. No fixtures until April |
| Tennis | ClubSpark; socials on Ticket Tailor | Not connected: neither publishes a calendar link. Ticket Tailor lists no events at present |
| Club | The club's own Google Calendar | Waiting for the committee to set one up |

## Events and socials

`data/events.json` lists the club's socials (quiz nights, parties, live music). They show on the Events page, in the "Coming up at the club" panel beside the home page headline (the next three), and on the club calendar under "Social & events". Events put in the club's shared Google Calendar appear the same way. The entries there now are examples, marked as such on the page; replace them with real ones.

## Tennis and ClubSpark

The tennis page shows the club's own booking guide and membership options; every booking and payment happens on ClubSpark, the LTA's system. `data/tennis.json` holds the ClubSpark links, each membership's price and its own ClubSpark join link, the date the prices were checked, and (once the tennis section confirms them) the welfare officer and safeguarding policy link. ClubSpark pages cannot be framed inside another site, so the page links out. ClubSpark's booking widget can be added to `tennis.html` once the tennis section creates it; the content security policy in `_headers` then needs ClubSpark's script address.

## Look and feel

The site shares its look with the Mellor Lacrosse site so the two read as one club: black header with a coloured rule, a deep-colour hero band, condensed headings, club pages in the logo's navy and gold, and each sport page in its own colour (lacrosse in the lacrosse site's maroon and red). Colours live at the top of `assets/site.css`.

### Tennis page content

Everything on the tennis page except bookings and payments now comes from `data/tennis.json`: weekly social tennis, coaching, teams, the tennis year, the defibrillator and the club's policies. ClubSpark is only linked for booking courts, joining or renewing, and booking coaching. Tennis dates come straight from the tennis section's public Google Calendar (`data/sources.json`), filtered to tennis club entries; committee meetings are left out.

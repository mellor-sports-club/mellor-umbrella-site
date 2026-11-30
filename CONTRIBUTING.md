# Making a change

1. **Branch.** Never work on `main`; it's protected. Create a branch named for the change, e.g. `badminton-session-times`.
2. **Change and check.** Open the pages locally (see README). If you touched `assets/calendar-core.js` or `functions/`, run `npm test`.
3. **Pull request.** Say what changed and why, and check the preview. You can merge your own pull request; ask for a second pair of eyes on anything big or anything the club would notice. Merging to `main` publishes the site, so a merge is a release.

## Ground rules

- **No personal data.** No member lists, no phone numbers or emails other than the club's published ones, no hirers' names, no children's names or photos. The calendar shows fixtures and sessions, not who plays in them.
- **Say only what is true now.** Don't describe something as available until it is. Don't publish a session time the section hasn't published. Don't show prices the club hasn't agreed.
- **Photos need permission.** Only add a photograph if the club owns it or has permission to use it, and nobody can be identified without consent.
- **No secrets in the repository.** It's public. Keys and passwords go in Cloudflare's settings, never in a file.
- **Club-wide decisions go to the committee.** Changes to what the club says about itself, its prices or its policies need the committee's agreement before they're merged.

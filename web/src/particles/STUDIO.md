# Studio (`?debug`)

The **Studio** (a tab on the right edge that opens a docked sheet) is how the owner reviews the story. Every URL param the site reads is
an entry in `debug-registry.ts`, and every entry is one of two kinds:

- **Live** (`live: true`): the change applies at once, with no reload. It is mirrored into the URL
  with `history.replaceState`, so a reload or a shared link keeps it. Live is the default.
- **Boot-only** (`bootOnly: "<reason>"`): read once at load. The reason must say why a live
  control can't do it (GPU allocation, DOM regrouped before the director reads it, another page).
  These rows sit in the collapsed "URL params" subsection and reload as before.

## Adding a control

1. Add its key to `LIVE_KEYS` in `studio.ts`. `npm run check` then fails until the director's
   `studio` object implements it (`get`, `set`, and optional `again`, `options`, `note`, `off`).
2. Read its boot value from `boot` (the query at load) in `director.ts`. Keep it in a variable
   that `set` changes; never re-read `location.search` later.
3. Add the registry entry with `live: true`, a section and a description. Add `again` for an
   action such as Fire or Replay. The menu builds the row from the entry; it needs no edit.
4. Choose boot-only only when live would mean a rebuild the page can't do in place. Write the
   reason in `bootOnly`.

`tests/unit/debug-registry.test.ts` enforces this. A param read in `src` but missing from the
registry fails it, and so does an entry with neither kind. It also fails when the live entries
don't match `LIVE_KEYS` one to one. `tests/e2e/studio.spec.ts` proves live controls never navigate.

# Family Hub

A self-hosted family calendar and home app for one household. Wall touchscreen plus iPhones.
`PLAN.md` holds the architecture, schema, routes, sync design and phase checklist.

## Commands

    pnpm install
    pnpm check                        # lint, type check, tests. Run before every commit.
    pnpm dev                          # server with reload, reads .env
    pnpm build
    npx playwright test --trace off       # end-to-end flows, rule checks, screenshots
    pnpm format
    pnpm --filter @hub/server db:generate    # after editing src/db/schema.ts
    node design/build.mjs             # DEPS points at a folder with the font and icon packages

## Layout

- `apps/server` Fastify, Drizzle, SQLite. `apps/web` React client.
- `packages/shared` Zod schemas and pure logic used by both.
- `kiosk/` board scripts. Board differences stay in `kiosk/boards/`. No board-specific code in the app.

## Working rules

- Build one phase at a time. At the end: `pnpm check`, run the app, screenshot at 1920x1080, 1366x768 and 390x844, review against the design rules, commit, summarize, wait for the go-ahead.
- Read current official docs before writing CalDAV, Weather Underground or Ollama code.
- Never fake an integration. Without credentials, use fixtures and label demo data in the UI.
- No features outside the brief. Put ideas in `IDEAS.md`.
- No real family names, photos or secrets in the repo.
- Never ask for secrets in chat.

## Code conventions

- TypeScript strict. Validate all input with Zod. Shared shapes live in `packages/shared`.
- Every `/api` route declares `config: { access: 'open' | 'device' | 'parent' }`. Add parent routes to the list in `apps/server/test/access.test.ts`.
- Writes need the `x-family-hub: 1` header.
- After a write, call `live.publish(topic)`.
- IDs are UUIDs. Instants are UTC ISO strings. All-day values are `YYYY-MM-DD` with an exclusive end.
- Secrets go through `secretStore`. Never log them or send them to the browser.
- iCloud is read only. Never send a write to CalDAV.
- Points are an append-only ledger.

## Design rules

Direction A, the light wall planner. Tokens live in `packages/shared/tokens.css`. Use them, never raw values.

- Touch targets 56px on the wall, 44px on phones, 8px apart.
- No hover-only actions, right click or tiny close icons. Every gesture has a visible button.
- Wall text 18px minimum, event titles 20px or larger. Time and date readable across a room.
- WCAG AA contrast. Never color alone for a person: add an initial or photo.
- Wall text entry uses the built-in keyboard. Offer pickers and recent items first.
- Feedback within 100ms. Undo instead of confirm, except permanent deletes.
- Animate only transform and opacity, under 200ms. Respect reduced motion.
- Design empty, loading, offline and error states. Test long titles, 12 events in a day, five people.
- Never: purple or blue gradients, glass, glows, blobs, grids of identical rounded cards, colored left borders, emoji as icons, default component styling, Inter by default, greetings or filler, unasked stat tiles, pill badges everywhere, shadows everywhere.
- One icon set: Lucide. Fonts ship inside the image.

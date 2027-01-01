# Family Hub: plan

Status: phase 2 is built. The iCloud check against a real account is open. See section 12.

## 1. Your answers

**HTTPS: Tailscale.** You run Tailscale and Twingate on Unraid. The app uses `tailscale serve`, which issues a certificate for your `ts.net` name. I know of no matching feature in Twingate. Confirm both points in phase 1.

- Turn on MagicDNS and HTTPS certificates in the Tailscale admin console.
- Phones keep Tailscale connected, at home and away, to use the `https://` address.
- The certificate puts your machine and tailnet names in public certificate logs.
- If the Unraid web page already uses port 443 on Tailscale, serve the app on 8443.
- The wall uses your LAN address with the Chromium trusted-origin flag, so it keeps working if Tailscale stops.

**Hardware: you have the Orange Pi and touchscreen.** Touch did not respond in your first test. The cause is unknown. It is the first item of the board test.

## 2. Risks found before coding

| Risk | Detail | Plan |
|---|---|---|
| Orange Pi GPU | The H6 has a Mali-T720. [Mesa lists it](https://docs.mesa3d.org/drivers/panfrost.html) at OpenGL ES 2.0. I have not confirmed whether current Chromium accelerates on that. | Board test comes first in phase 1. Keep the Raspberry Pi path ready. |
| Touchscreen | Touch did not respond on the Orange Pi. Possible causes: USB cable, OS image, kernel driver. | Collect `lsusb` and input device output before writing the kiosk script. |
| Orange Pi HDMI bug | [armbian/build#12014](https://github.com/armbian/build/issues/12014): kernel 6.18.68 shows a solid colour. Closed 2026-12-23 by PR 12044. 6.12.58 shows a picture, but the reporter says NetworkManager hangs on it. | Pin the first image that contains the fix, then test it. Fallback is the register write from the issue. |
| Shared Albums | [Apple](https://support.apple.com/en-us/108314): iOS 27 albums offer "Anyone with the Link". I found no Apple API, and nothing showing the old web endpoints serve these albums. With iOS 27.3 or later, [Apple checks link-shared content and drops end-to-end encryption](https://support.apple.com/en-us/149168) for it. | Run the feasibility script with your link before writing the source. The Shortcut upload gets built either way. |
| Model VRAM | `qwen3.5:9b` downloads at about 6.6 GB. With vision and 8K context on an 8 GB card, part of it might run on CPU. Other apps share Ollama. | Check `ollama ps` in phase 5. Compare the three models with the test set. |
| HEIC | The prebuilt `sharp` image library does not decode iPhone HEIC. | Install `libheif` tools in the Docker image and convert first. Test with real iPhone files. |
| ICS subscription | A subscription stored in iCloud is fetched by Apple's servers, which cannot reach a home network. | Document adding it on the iPhone itself ("On My iPhone"). Verify on your phone in phase 2. |
| Build environment | My cloud session cannot reach your server, GPU, Pi, Apple account, mailbox or weather station. | Build against recorded fixtures and label demo data. You run the live checks. |

### Official docs

Read so far:
- **Ollama** ([context length](https://docs.ollama.com/context-length.md), [structured outputs](https://docs.ollama.com/capabilities/structured-outputs.md), [thinking](https://docs.ollama.com/capabilities/thinking.md), [FAQ](https://docs.ollama.com/faq.md)):
  - Under 24 GB VRAM the default context is 4K. The app sends `options.num_ctx: 8192` on every call.
  - `format` takes a JSON schema. The docs advise putting the schema in the prompt too.
  - Thinking controls differ by model. The app reads `/api/show`, then sends `think: false`.
  - `keep_alive` per request overrides the server setting.
  - `ollama ps` shows the GPU and CPU split under `PROCESSOR`.
- **Apple app-specific passwords** ([102654](https://support.apple.com/en-us/102654)): needs two-factor authentication, up to 25 per account.

Still to confirm:
- **Weather Underground**: the [official PWS index](https://docs.google.com/document/d/1eKCnKXI9xnoMGRRzOL1xPCBihNV2rOet08qpE_gArAY/mobilebasic) lists the current conditions and 5-day forecast APIs. Their paths and call limits sit behind `twcapi.co` links, which my session blocks. Confirm in phase 4.
- **Armbian images**: `armbian.com` is blocked. Confirm the pinned image in phase 1.
- **CalDAV**: I found no Apple guide for iCloud CalDAV. Behavior follows RFC 4791 and RFC 6578, checked against your account.

## 3. Architecture

```
iPhones ── HTTPS ──┐
                   ├── Fastify ── SQLite (WAL) ── /data
Wall (Chromium) ───┘      │
   REST + SSE             ├── jobs: CalDAV, ICS, photos, weather, IMAP, extraction, backup
                          └── outbound: Apple, mail server, api.weather.com, Ollama, your URLs
```

One container, one process, one volume.

```
apps/server      Fastify, routes, jobs, integrations
apps/web         React + Vite (wall and phone layouts)
packages/shared  Zod schemas, types, pure logic (recurrence, points, units, idle states)
kiosk/           install.sh, boards/orangepi3lts.sh, boards/raspberrypi.sh
docs/            setup guides
fixtures/        recorded and made-up integration data
e2e/             Playwright
```

Libraries (versions pinned in phase 1): Node 22 LTS, pnpm, Fastify, better-sqlite3, Drizzle, Zod, React, TanStack Query, `tsdav` (CalDAV), `ical.js` (parsing and recurrence), `sharp` plus `libheif`, `imapflow`, `mailparser`, Vitest, Playwright.

Each integration sits behind an interface with a fixture version:
`CalendarSource` (iCloud, ICS URL, hub), `PhotoSource` (folder, upload, shared album), `WeatherProvider`, `MailSource`, `Extractor`.

### Data volume

```
/data/hub.db
/data/photos/{originals,display,thumbs}
/data/mail/            raw messages and attachments
/data/backups/         14 daily copies
```

## 4. Database schema

SQLite. IDs are text UUIDs. Instants are UTC ISO strings. All-day values are `YYYY-MM-DD` strings with an exclusive end, so they never shift by a day. Every table has `created_at` and `updated_at`.

**Household and access**
- `members`: name, color, initial, photo_path, role (parent, kid), sort, archived
- `settings`: key, value_json (time zone, UI scale, idle delays, night hours, food rules, model, keep_alive)
- `secrets`: key, ciphertext, iv, tag (AES-256-GCM)
- `devices`: name, kind (wall, phone), token_hash, last_seen, revoked_at
- `pairing_codes`: code_hash, expires_at, used_at
- `parent_auth`: member_id, pin_hash (scrypt), failed_count, locked_until
- `parent_sessions`: token_hash, device_id, member_id, expires_at
- `feed_tokens`: kind (ics, photo_upload), token_hash, revoked_at

**Calendar**
- `calendar_accounts`: kind (icloud, ics), label, username, secret_key, status, last_ok_at, last_error
- `calendars`: account_id, url, name, ctag, shown, member_id (null means everyone)
- `calendar_objects`: calendar_id, href, etag, ics
- `hub_events`: input_json (what the form saved), time_zone, member_id, exdates_json (removed dates), sequence, source (manual, email), deleted_at
- `occurrences`: calendar_id or hub_event_id, uid, recurrence_id, title, start, end, all_day, location, notes (rebuilt cache, 6 months back to 18 months ahead)

**Tasks, chores, rewards**
- `tasks`: title, member_id, due_date, rrule, notes, done_at, parent_task_id
- `chores`: title, icon, photo_path, points, schedule_kind (daily, weekly, days, rotating), days_mask, start_date, needs_approval, active
- `chore_assignees`: chore_id, member_id, rotation_order
- `chore_completions`: chore_id, member_id, due_date, status (pending, approved, rejected, undone), points_at_time. Unique on (chore_id, member_id, due_date) while not undone or rejected.
- `behavior_logs`: member_id, points, reason, logged_by
- `grade_rules`: grade, points
- `grade_entries`: member_id, subject, grade, points
- `rewards`: title, icon, cost, active
- `reward_requests`: reward_id, member_id, status, cost_at_time
- `reward_goals`: member_id, reward_id
- `point_ledger`: member_id, amount, kind, source_type, source_id, reverses_id, note. No updates or deletes. Unique on (source_type, source_id, kind). Unique on reverses_id.

**Shopping, pantry, meals**
- `shopping_lists`, `store_sections` (name, sort)
- `shopping_items`: list_id, name, name_key, quantity, unit, section_id, checked_at, deleted_at
- `item_history`: name_key, name, section_id, unit, use_count
- `applied_ops`: op_id, device_id (makes offline replay safe)
- `pantry_items`: name, name_key, location, mode (count, level), quantity, unit, level (have, low, out), expires_on
- `recipes`: title, source_url, servings, steps_json, photo_path, tags_json
- `recipe_ingredients`: recipe_id, quantity, unit, name, name_key, note, sort
- `meal_slots`: date, slot (breakfast, lunch, dinner), kind (recipe, leftovers, eating_out, text), recipe_id, servings

**Weather, photos, email, operations**
- `weather_cache`: kind (station, forecast), payload_json, fetched_at, observed_at
- `photo_sources`: kind (folder, upload, shared_album), label, secret_key, status, last_ok_at
- `photos`: source_id, source_ref, content_hash, width, height, orientation, taken_at, bg_color, favorite, hidden, removed_at
- `albums`, `album_photos`
- `mail_messages`: message_id, content_hash, from_addr, subject, sent_at, status (queued, extracted, manual, quarantined, done), raw_path. Unique on message_id and on content_hash.
- `mail_allowlist`: address
- `review_items`: message_id, type, title, start, end, all_day, location, member_id, notes, items_to_bring, source_quote, flags_json, status, created_ref
- `jobs`: kind, payload_json, status, attempts, run_after, last_error
- `status_checks`: name, last_ok_at, last_error_at, detail
- `audit_log`: actor, action, target (approvals and point changes)

## 5. Routes

All under `/api`. Access levels: **D** paired device, **P** paired device plus PIN session, **T** secret token in URL or header.

| Area | Routes | Access |
|---|---|---|
| Setup | `GET /setup/status`, `POST /setup` | open until setup finishes |
| Pairing | `POST /pair` (open, rate limited), `POST /pair/codes`, `GET,DELETE /devices` | P |
| PIN | `POST /auth/pin`, `POST /auth/lock` | D |
| Live | `GET /events` (SSE), `GET /health`, `GET /version` | D, open, open |
| Members | `GET /members` D, `POST,PATCH,DELETE /members` P | |
| Settings | `GET /settings/public` D, `GET,PATCH /settings` P | |
| Status | `GET /status` | P |
| Calendar | `GET /calendar?from&to` D, `POST,PUT,DELETE /hub-events` and `/restore` D, `POST /calendar/refresh` D, `/calendar-accounts`, `/calendars` P | |
| Feed | `GET /feed/:token.ics` T, `POST,DELETE /feed-tokens` P | |
| Tasks | `GET,POST,PATCH,DELETE /tasks`, `POST /tasks/:id/done`, `/undo` | D |
| Chores | `GET /chores/today`, `POST /completions`, `/completions/:id/undo` D. Chore edits, approve, reject P | |
| Rewards | `GET /rewards`, `GET /points/:memberId`, `POST /reward-requests`, `PUT /goals` D. Rewards, behavior, grades, corrections, approvals P | |
| Shopping | `/shopping/lists`, `/items`, `/suggestions`, `POST /shopping/ops` (offline batch) | D |
| Pantry | `/pantry`, `/pantry/:id/adjust`, `/pantry/:id/to-list`, `/pantry/use-soon` | D |
| Recipes | `/recipes`, `POST /recipes/import`, `GET /recipes/matches` | D |
| Meals | `/meals?week`, `PUT /meals/:date/:slot`, `POST /meals/shopping-preview`, `/shopping-apply` | D |
| Weather | `GET /weather` | D |
| Photos | `GET /photos/playlist`, `GET /photos/:id/:size` D. `POST /photos/upload` D or T. Favorite, hide, albums D. Sources P | |
| Email | `/review`, `/review/:id/{approve,edit,reject}`, `/messages/:id`, `/mail-allowlist`, `/mail-settings` P. `GET /review/count` D | |

Permanent deletes need P. A test walks the route table and fails if a route has no declared access level.

## 6. Sync design

**CalDAV (read only)**
1. Discover principal, then calendar home, then calendars.
2. Every 5 minutes with jitter, read each shown calendar's CTag. Unchanged means skip.
3. Changed: list hrefs and ETags, fetch only new or changed objects, remove objects missing from a complete listing.
4. Parse, then rebuild occurrences for affected UIDs in one transaction. Also rebuild nightly to move the window.
5. A failed or partial response changes nothing. A 401 marks the account "password stopped working", pauses it and shows a notice.
6. The CalDAV client allows only `PROPFIND`, `REPORT` and `GET`. A test enforces this.

**ICS URLs**: fetch with `If-None-Match` and `If-Modified-Since`, through the same request guard as recipe imports.

**Family Hub feed**: built from `hub_events`, with stable UIDs and `VTIMEZONE`. The token is 32 random bytes, stored hashed, revocable.

**Live updates**: after each write the server sends `{topic, rev}` over SSE. Clients refetch that topic. On reconnect they refetch everything.

**Offline**: the service worker caches the app and last responses. Shopping changes go to an IndexedDB outbox with an `op_id`. Operations set a state ("checked") and never toggle. The server ignores repeated IDs. The wall uses the same cache, so it needs HTTPS or a Chromium flag that trusts your server's address.

**Photos**: folder sources get a periodic scan, because Unraid shares do not send reliable file events. Shared albums sync every 30 minutes. Photos get removed only after a complete, non-empty, readable listing. An empty result keeps the cache and flags the status page.

**Weather**: station every 5 minutes, forecast every 60. About 312 calls a day against your stated limit of 1,500.

**Email and extraction**: one queue, one job at a time, with `num_ctx` 8192. Ollama offline leaves jobs queued with backoff. Bad output gets one retry, then manual review. The model gets no tools. Its output only creates `review_items`.

## 7. Security

- Device token in an `HttpOnly` cookie. Pairing codes expire in 10 minutes and work once.
- PIN hashed with scrypt. 5 wrong tries lock it, with growing delays. PIN session ends after 5 idle minutes on the wall and 30 on a phone.
- Secrets encrypted with `APP_ENCRYPTION_KEY`. Keep a copy of that key outside the backups, or restored passwords stay unreadable.
- URL fetches: http and https only, resolve and block private addresses, check every redirect, cap size and time. Your Ollama and mail hosts are settings and skip this block.
- Shared album fetches: Apple hosts only, link never logged.
- Strict Content Security Policy. All fonts and icons ship inside the image.

## 8. Calendar and points rules

- Recurrence expands on the server in the event's own time zone, then displays in America/Chicago.
- Balance equals the sum of ledger entries. Undo writes one reversal. A second undo does nothing.
- Chore instances come from the schedule for a given date. Missed days create no rows, so nothing piles up.
- Reward approval checks the balance and writes the deduction in one transaction.
- Unit merging converts within volume, weight or count. It never converts between them.

## 9. Design process

In phase 1 you get two HTML pages at 1920x1080 with the same realistic data (5 people, long titles, a 12-event day). You pick one. Its tokens go in `packages/shared/tokens.css`. `CLAUDE.md` records the design rules and the "do not use" list.

## 10. Kiosk

Wayland with a minimal compositor first, X11 as the fallback. The board test decides which one handles screen power and touch wake. A systemd service restarts Chromium. The app polls `/version` and reloads on change. An in-app keyboard handles text entry. Kernel packages get held with `apt-mark hold`.

## 11. Testing

Every test in your "Required tests" list gets a named test file in the phase that builds the feature. Each phase ends with lint, type check, Vitest, Playwright, and screenshots at 1920x1080, 1366x768 and 390x844.

## 12. Phase checklist

**1. Foundation**
- [x] Repo, lint, strict TypeScript, tests, CI
- [x] `CLAUDE.md`, `IDEAS.md`, `.env.example`
- [ ] Docker image (amd64 built and tested, arm64 not built yet), compose, health check, PUID/PGID
- [x] Database and migrations, secret encryption
- [x] Family setup, pairing, PIN, access tests
- [x] SSE live updates (server)
- [x] Two design directions (in `design/`). You picked A.
- [x] App shell, UI scale, on-screen keyboard
- [x] Kiosk script, board test page, checklist, `HARDWARE.md` (Orange Pi accepted at 1280x720, slowest swipe 29 of 30 fps, your decision)
- [ ] 48-hour photo loop (runs alongside other work)

**2. Calendar**
- [ ] CalDAV accounts and discovery, ICS URLs (built and tested against a made-up server, real iCloud account not yet tried)
- [x] Recurrence, all-day and daylight saving tests
- [x] Today, Week, Month, Agenda, person filter, swipe
- [x] Hub events, ICS feed, stale and error states (`docs/calendar.md`, iPhone subscription steps not yet verified)

**3. Tasks, chores, rewards**
- [ ] Tasks on calendar days
- [ ] Kid chore columns, approval, history
- [ ] Ledger, grades, behavior, rewards, goals
- [ ] Double tap, undo and two-device tests

**4. Weather, photo frame, kiosk** (you mount after this)
- [ ] Station and forecast
- [ ] Shared album feasibility test with your link, **report to you**
- [ ] Folder, upload, album sources, Shortcut guide
- [ ] Idle states, night hours, first tap wakes only
- [ ] Kiosk hardening, screen schedule, status page started
- [ ] Nightly backup and restore command (moved up from phase 8, since you start relying on the wall here)

**5. Email intake**
- [ ] IMAP, allowlist, quarantine, parsers
- [ ] Extraction, date checks, review inbox (phone first)
- [ ] 15+ test emails, scoring script, model recommendation

**6. Shopping and pantry**
- [ ] Lists, suggestions, merging, offline outbox
- [ ] Pantry, use soon, levels, to-list

**7. Recipes and meals**
- [ ] Entry, URL import, cooking view
- [ ] Week planner, shopping preview, "What can we make?"

**8. Hardening**
- [ ] Offline and reconnect tests, restore drill
- [ ] Pi performance pass, 7-day run
- [ ] README and guides

## 13. What you supply, and when

| Value | Needed by | Where |
|---|---|---|
| `APP_ENCRYPTION_KEY`, `PUID`, `PGID`, `TZ` | Phase 1 | `.env` |
| Apple ID and app-specific password per account | Phase 2 | app setup |
| School and sports ICS links | Phase 2 | app setup |
| City coordinates, station ID, API key | Phase 4 | app setup |
| `PHOTO_DIR` | Phase 4 | `.env` |
| Shared album link | Phase 4 | app settings |
| `OLLAMA_BASE_URL` | Phase 5 | `.env` |
| IMAP host, user, password, allowed senders | Phase 5 | app setup |

## 14. Defaults

- Week starts Sunday. 12-hour clock. Fahrenheit.
- Parents have one PIN each.
- Grade points: A 20, B 10, C 0. You edit these.
- No point deductions.
- You build the image on your server with `docker compose build`. No registry.
- Your server port is 8080, changeable in `.env`.

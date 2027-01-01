import { index, integer, primaryKey, sqliteTable, text } from 'drizzle-orm/sqlite-core';

const id = () => text('id').primaryKey();
const stamps = {
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
};

export const members = sqliteTable('members', {
  id: id(),
  name: text('name').notNull(),
  color: text('color').notNull(),
  initial: text('initial').notNull(),
  role: text('role', { enum: ['parent', 'kid'] }).notNull(),
  sort: integer('sort').notNull().default(0),
  photoPath: text('photo_path'),
  archived: integer('archived', { mode: 'boolean' }).notNull().default(false),
  ...stamps,
});

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  valueJson: text('value_json').notNull(),
  ...stamps,
});

export const secrets = sqliteTable('secrets', {
  key: text('key').primaryKey(),
  ciphertext: text('ciphertext').notNull(),
  iv: text('iv').notNull(),
  tag: text('tag').notNull(),
  ...stamps,
});

export const devices = sqliteTable('devices', {
  id: id(),
  name: text('name').notNull(),
  kind: text('kind', { enum: ['wall', 'phone'] }).notNull(),
  tokenHash: text('token_hash').notNull().unique(),
  lastSeen: text('last_seen'),
  revokedAt: text('revoked_at'),
  ...stamps,
});

export const pairingCodes = sqliteTable('pairing_codes', {
  codeHash: text('code_hash').primaryKey(),
  kind: text('kind', { enum: ['wall', 'phone'] }).notNull(),
  expiresAt: text('expires_at').notNull(),
  usedAt: text('used_at'),
  ...stamps,
});

export const parentAuth = sqliteTable('parent_auth', {
  memberId: text('member_id')
    .primaryKey()
    .references(() => members.id, { onDelete: 'cascade' }),
  pinHash: text('pin_hash').notNull(),
  failedCount: integer('failed_count').notNull().default(0),
  lockedUntil: text('locked_until'),
  ...stamps,
});

export const parentSessions = sqliteTable('parent_sessions', {
  tokenHash: text('token_hash').primaryKey(),
  deviceId: text('device_id')
    .notNull()
    .references(() => devices.id, { onDelete: 'cascade' }),
  memberId: text('member_id')
    .notNull()
    .references(() => members.id, { onDelete: 'cascade' }),
  expiresAt: text('expires_at').notNull(),
  ...stamps,
});

export const auditLog = sqliteTable('audit_log', {
  id: id(),
  actor: text('actor').notNull(),
  action: text('action').notNull(),
  target: text('target'),
  ...stamps,
});

export const calendarAccounts = sqliteTable('calendar_accounts', {
  id: id(),
  kind: text('kind', { enum: ['icloud', 'ics'] }).notNull(),
  label: text('label').notNull(),
  username: text('username'),
  status: text('status', { enum: ['ok', 'error', 'auth_failed'] })
    .notNull()
    .default('ok'),
  lastOkAt: text('last_ok_at'),
  lastError: text('last_error'),
  ...stamps,
});

export const calendars = sqliteTable('calendars', {
  id: id(),
  accountId: text('account_id')
    .notNull()
    .references(() => calendarAccounts.id, { onDelete: 'cascade' }),
  /** CalDAV collection address. Empty for ICS links, whose address is a secret. */
  url: text('url').notNull(),
  name: text('name').notNull(),
  /** CalDAV CTag, or the ETag and Last-Modified of an ICS link. */
  ctag: text('ctag'),
  shown: integer('shown', { mode: 'boolean' }).notNull().default(false),
  memberId: text('member_id').references(() => members.id, { onDelete: 'set null' }),
  ...stamps,
});

export const calendarObjects = sqliteTable(
  'calendar_objects',
  {
    calendarId: text('calendar_id')
      .notNull()
      .references(() => calendars.id, { onDelete: 'cascade' }),
    href: text('href').notNull(),
    etag: text('etag').notNull(),
    ics: text('ics').notNull(),
    ...stamps,
  },
  (t) => [primaryKey({ columns: [t.calendarId, t.href] })],
);

export const hubEvents = sqliteTable('hub_events', {
  id: id(),
  /** The validated input as JSON. Times are wall clock in `timeZone`. */
  inputJson: text('input_json').notNull(),
  timeZone: text('time_zone').notNull(),
  memberId: text('member_id').references(() => members.id, { onDelete: 'set null' }),
  /** Wall clock starts of removed occurrences. */
  exdatesJson: text('exdates_json').notNull().default('[]'),
  sequence: integer('sequence').notNull().default(0),
  source: text('source', { enum: ['manual', 'email'] })
    .notNull()
    .default('manual'),
  deletedAt: text('deleted_at'),
  ...stamps,
});

/** Expanded occurrences. A cache, rebuilt from calendar_objects and hub_events. */
export const occurrences = sqliteTable(
  'occurrences',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    calendarId: text('calendar_id').references(() => calendars.id, { onDelete: 'cascade' }),
    hubEventId: text('hub_event_id').references(() => hubEvents.id, { onDelete: 'cascade' }),
    uid: text('uid').notNull(),
    recurrenceId: text('recurrence_id').notNull(),
    title: text('title').notNull(),
    start: text('start').notNull(),
    end: text('end').notNull(),
    allDay: integer('all_day', { mode: 'boolean' }).notNull(),
    location: text('location').notNull(),
    notes: text('notes').notNull(),
  },
  (t) => [
    index('occurrences_start').on(t.allDay, t.start),
    index('occurrences_calendar').on(t.calendarId),
    index('occurrences_hub').on(t.hubEventId),
  ],
);

export const feedTokens = sqliteTable('feed_tokens', {
  id: id(),
  tokenHash: text('token_hash').notNull().unique(),
  revokedAt: text('revoked_at'),
  ...stamps,
});

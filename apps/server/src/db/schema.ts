import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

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

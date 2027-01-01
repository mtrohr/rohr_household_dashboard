import { z } from 'zod';

/** Person colors. Each reads at WCAG AA against white and the paper background. */
export const MEMBER_COLORS = [
  '#8a3b12',
  '#1f5f4a',
  '#1d4e89',
  '#8c2f4b',
  '#6b5200',
  '#3d3a34',
  '#0f5c6b',
  '#8f1d14',
] as const;

export const roleSchema = z.enum(['parent', 'kid']);
export const deviceKindSchema = z.enum(['wall', 'phone']);
export type Role = z.infer<typeof roleSchema>;
export type DeviceKind = z.infer<typeof deviceKindSchema>;

export const pinSchema = z.string().regex(/^\d{4,8}$/, 'A PIN is 4 to 8 digits');

export const memberInputSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: z.enum(MEMBER_COLORS),
  initial: z.string().trim().min(1).max(2),
  role: roleSchema,
  sort: z.number().int().min(0).max(100).default(0),
});
export type MemberInput = z.infer<typeof memberInputSchema>;

export const memberSchema = memberInputSchema.extend({ id: z.uuid(), hasPhoto: z.boolean() });
export type Member = z.infer<typeof memberSchema>;

export const settingsSchema = z.object({
  timeZone: z
    .string()
    .refine((tz) => Intl.supportedValuesOf('timeZone').includes(tz), 'Unknown time zone')
    .default('America/Chicago'),
  uiScale: z.number().min(0.6).max(1.6).default(1),
  homeIdleSeconds: z.number().int().min(30).max(3600).default(180),
});
export type Settings = z.infer<typeof settingsSchema>;

export const setupSchema = z.object({
  members: z
    .array(memberInputSchema.extend({ pin: pinSchema.optional() }))
    .min(1)
    .max(12)
    .refine((list) => list.some((m) => m.role === 'parent'), 'Add at least one parent')
    .refine((list) => list.every((m) => m.role !== 'parent' || m.pin), 'Each parent needs a PIN')
    .refine((list) => list.every((m) => m.role === 'parent' || !m.pin), 'Only parents have a PIN'),
  timeZone: z.string().optional(),
  device: z.object({ name: z.string().trim().min(1).max(40), kind: deviceKindSchema }),
});

export const pairSchema = z.object({
  code: z.string().regex(/^\d{6}$/),
  name: z.string().trim().min(1).max(40),
});
export const pairingCodeRequestSchema = z.object({ kind: deviceKindSchema });
export const pinLoginSchema = z.object({ memberId: z.uuid(), pin: pinSchema });

export const liveEventSchema = z.object({
  topic: z.enum(['members', 'settings', 'devices', 'calendar']),
  rev: z.number().int(),
});
export type LiveEvent = z.infer<typeof liveEventSchema>;
export type Topic = LiveEvent['topic'];
export * from './calendar';
export * from './dates';
export * from './time';
export * from './typing';

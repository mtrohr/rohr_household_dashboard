import type { Member, Settings } from '@hub/shared';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    readonly lockedUntil?: string,
  ) {
    super(code);
  }
}

export async function api<T = unknown>(path: string, method = 'GET', body?: unknown): Promise<T> {
  const isFile = body instanceof Blob;
  const response = await fetch(`/api${path}`, {
    method,
    headers: {
      'x-family-hub': '1',
      ...(body === undefined ? {} : { 'content-type': isFile ? body.type : 'application/json' }),
    },
    ...(body === undefined ? {} : { body: isFile ? body : JSON.stringify(body) }),
  });
  const data: unknown = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = data as { error?: string; lockedUntil?: string };
    throw new ApiError(response.status, error.error ?? 'server_error', error.lockedUntil);
  }
  return data as T;
}

export interface SetupStatus {
  needsSetup: boolean;
  paired: boolean;
}
export interface Session {
  parentId: string | null;
  deviceKind: 'wall' | 'phone';
}
export interface Device {
  id: string;
  name: string;
  kind: 'wall' | 'phone';
  current: boolean;
}
export type Parent = Pick<Member, 'id' | 'name'>;

export const queries = {
  status: { queryKey: ['status'], queryFn: () => api<SetupStatus>('/setup/status') },
  session: { queryKey: ['session'], queryFn: () => api<Session>('/auth/session') },
  members: { queryKey: ['members'], queryFn: () => api<Member[]>('/members') },
  settings: { queryKey: ['settings'], queryFn: () => api<Settings>('/settings/public') },
  parents: { queryKey: ['members', 'parents'], queryFn: () => api<Parent[]>('/auth/parents') },
  devices: { queryKey: ['devices'], queryFn: () => api<Device[]>('/devices') },
};

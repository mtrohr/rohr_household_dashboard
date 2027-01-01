import type { QueryClient } from '@tanstack/react-query';

/** Keeps the last good household data, so a reload during an outage still shows it. */
const KEY = 'hub-cache-v1';
const SAVED = ['status', 'session', 'members', 'settings'];

export function restoreCache(client: QueryClient) {
  try {
    const entries = JSON.parse(localStorage.getItem(KEY) ?? '[]') as [unknown[], unknown][];
    for (const [key, data] of entries) client.setQueryData(key, data, { updatedAt: 0 });
  } catch {
    localStorage.removeItem(KEY);
  }
  client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated') return;
    const entries = client
      .getQueryCache()
      .findAll()
      .filter((q) => SAVED.includes(String(q.queryKey[0])) && q.state.data !== undefined);
    // Keep the few calendar ranges seen last, so the cache stays small.
    const recent = client
      .getQueryCache()
      .findAll({ queryKey: ['calendar'] })
      .filter((q) => q.state.data !== undefined)
      .sort((a, b) => b.state.dataUpdatedAt - a.state.dataUpdatedAt)
      .slice(0, 3);
    try {
      localStorage.setItem(KEY, JSON.stringify([...entries, ...recent].map((q) => [q.queryKey, q.state.data])));
    } catch {
      // Storage is full or blocked. The screen still works from the server.
    }
  });
}

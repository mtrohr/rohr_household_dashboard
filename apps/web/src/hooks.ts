import type { LiveEvent } from '@hub/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { api } from './api';

/** Refetches what changed on the server. After a dropped connection, refetches everything. */
export function useLiveUpdates(enabled: boolean) {
  const client = useQueryClient();
  const [online, setOnline] = useState(true);
  useEffect(() => {
    if (!enabled) return;
    let source: EventSource;
    let retry: number | undefined;
    let dropped = false;
    const connect = () => {
      source = new EventSource('/api/events');
      source.onopen = () => {
        setOnline(true);
        if (dropped) void client.invalidateQueries();
        dropped = false;
      };
      source.onmessage = (message: MessageEvent<string>) => {
        const { topic } = JSON.parse(message.data) as LiveEvent;
        void client.invalidateQueries({ queryKey: [topic] });
      };
      source.onerror = () => {
        setOnline(false);
        dropped = true;
        // The browser gives up after an HTTP error, so reconnect by hand.
        if (source.readyState === EventSource.CLOSED) {
          void client.invalidateQueries({ queryKey: ['status'] });
          retry = window.setTimeout(connect, 3000);
        }
      };
    };
    connect();
    return () => {
      window.clearTimeout(retry);
      source.close();
    };
  }, [client, enabled]);
  return online;
}

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

/** Calls `onIdle` after `seconds` without a touch or key. */
export function useIdle(seconds: number, onIdle: () => void) {
  useEffect(() => {
    let timer = window.setTimeout(onIdle, seconds * 1000);
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(onIdle, seconds * 1000);
    };
    const events = ['pointerdown', 'keydown', 'input'] as const;
    for (const e of events) window.addEventListener(e, reset, true);
    return () => {
      window.clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, reset, true);
    };
  }, [seconds, onIdle]);
}

/** Reloads the screen after a new app version ships. */
export function useVersionReload() {
  useEffect(() => {
    let first: string | undefined;
    const check = async () => {
      try {
        const { version } = await api<{ version: string }>('/version');
        first ??= version;
        if (version !== first) location.reload();
      } catch {
        // Server is restarting. Try again next time.
      }
    };
    void check();
    const timer = window.setInterval(() => void check(), 60_000);
    return () => window.clearInterval(timer);
  }, []);
}

/** The kiosk opens the app with ?wall=1. Setup and pairing screens need to know before a device exists. */
export function isKiosk(): boolean {
  if (new URLSearchParams(location.search).has('wall')) localStorage.setItem('hub-wall', '1');
  return localStorage.getItem('hub-wall') === '1';
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (changed) => {
      const media = matchMedia(query);
      media.addEventListener('change', changed);
      return () => media.removeEventListener('change', changed);
    },
    () => matchMedia(query).matches,
  );
}

/** Follows the same width where the styles switch to the phone layout. */
export const useIsPhone = () => useMedia('(max-width: 700px)');

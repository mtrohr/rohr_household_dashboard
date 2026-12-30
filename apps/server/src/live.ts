import type { LiveEvent, Topic } from '@hub/shared';

type Listener = (event: LiveEvent) => void;

/** Tells connected screens which topic changed. Screens refetch that topic. */
export class LiveHub {
  private rev = 0;
  private readonly listeners = new Map<Listener, { deviceId: string; close: () => void }>();

  publish(topic: Topic) {
    const event = { topic, rev: ++this.rev };
    for (const listener of this.listeners.keys()) listener(event);
  }

  subscribe(deviceId: string, listener: Listener, close: () => void): () => void {
    this.listeners.set(listener, { deviceId, close });
    return () => this.listeners.delete(listener);
  }

  disconnect(deviceId?: string) {
    for (const [listener, info] of this.listeners) {
      if (deviceId && info.deviceId !== deviceId) continue;
      this.listeners.delete(listener);
      info.close();
    }
  }
}

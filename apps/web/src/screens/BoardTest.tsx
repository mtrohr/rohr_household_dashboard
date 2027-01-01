/**
 * Board test: proves a kiosk board can run the app. Needs no server data.
 * Pass marks: swipes at 30 fps or better, taps answered within 100 ms, a 48-hour photo loop with no freeze or growth.
 */
import './BoardTest.css';
import { memo, type RefObject, useEffect, useRef, useState } from 'react';

const SLOW_MS = 1000 / 30;
const PEOPLE = ['#8a3b12', '#1f5f4a', '#1d4e89', '#8c2f4b', '#6b5200'];
const TITLES = [
  'Piano lesson',
  'Dentist',
  'Basketball practice',
  'Orthodontist follow-up for the lower retainer',
  'Scouts',
];
const PHOTO_SECONDS = 5;
const HOUR = 3_600_000;

/** 60 events a week, spread unevenly so one day is crowded. */
const weekEvents = (week: number) =>
  Array.from({ length: 60 }, (_, i) => ({
    day: i < 12 ? 2 : (i + week) % 7,
    person: (i + week) % PEOPLE.length,
    title: `${(i % 12) + 1}:${i % 2 ? '30' : '00'} ${TITLES[(i + week) % TITLES.length]}`,
  }));

const TestWeek = memo(function TestWeek({ week }: { week: number }) {
  const events = weekEvents(Math.abs(week));
  return (
    <div className="test-week">
      {Array.from({ length: 7 }, (_, day) => (
        <div key={day}>
          <h2>
            {day + 1} <small>week {week}</small>
          </h2>
          {events
            .filter((e) => e.day === day)
            .map((e, i) => (
              <p key={i}>
                <span className="mark" style={{ background: PEOPLE[e.person] }}>
                  {e.person + 1}
                </span>
                {e.title}
              </p>
            ))}
        </div>
      ))}
    </div>
  );
});

/** Noisy full-size JPEGs, so decoding costs what a real photo costs. */
async function makePhotos(): Promise<string[]> {
  const canvas = document.createElement('canvas');
  canvas.width = 1920;
  canvas.height = 1080;
  const ctx = canvas.getContext('2d')!;
  const urls: string[] = [];
  for (let n = 0; n < 8; n++) {
    ctx.fillStyle = `hsl(${n * 45} 35% 35%)`;
    ctx.fillRect(0, 0, 1920, 1080);
    for (let i = 0; i < 6000; i++) {
      ctx.fillStyle = `hsl(${(n * 45 + i) % 360} 50% ${20 + (i % 60)}% / 50%)`;
      ctx.fillRect((i * 193) % 1920, (i * 101) % 1080, 24, 24);
    }
    ctx.fillStyle = '#fff';
    ctx.font = '160px serif';
    ctx.fillText(`Test photo ${n + 1}`, 560, 580);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!), 'image/jpeg', 0.9));
    urls.push(URL.createObjectURL(blob));
  }
  return urls;
}

interface Stats {
  fps: number;
  swipeFps: number[];
  slow: number;
  taps: number[];
  started: number;
  photos: number;
  longestGapMs: number;
}

const median = (list: number[]) => [...list].sort((a, b) => a - b)[Math.floor(list.length / 2)];

function Meters({ stats }: { stats: RefObject<Stats> }) {
  const [, redraw] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => redraw((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  const s = stats.current;
  const heap = (performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize;
  return (
    <dl>
      <dt>Frames/s</dt>
      <dd>{s.fps}</dd>
      <dt>Swipe, slowest / typical</dt>
      <dd>
        {s.swipeFps.length
          ? `${Math.min(...s.swipeFps)} / ${median(s.swipeFps)} fps of ${s.swipeFps.length}`
          : 'swipe the week'}
      </dd>
      <dt>Slow frames</dt>
      <dd>{s.slow}</dd>
      <dt>Tap, last / worst</dt>
      <dd>{s.taps.length ? `${s.taps.at(-1)} / ${Math.max(...s.taps)} ms` : 'tap'}</dd>
      <dt>Running</dt>
      <dd>{((Date.now() - s.started) / HOUR).toFixed(2)} h</dd>
      <dt>Photos, longest gap</dt>
      <dd>
        {s.photos}, {(s.longestGapMs / 1000).toFixed(1)} s
      </dd>
      <dt>Script memory</dt>
      <dd>{heap ? `${Math.round(heap / 1e6)} MB` : 'not reported'}</dd>
    </dl>
  );
}

export default function BoardTest() {
  const [mode, setMode] = useState<'week' | 'list' | 'photos'>('week');
  const [week, setWeek] = useState(0);
  const [photos, setPhotos] = useState<string[]>([]);
  const [shown, setShown] = useState(0);
  const stats = useRef<Stats>({
    fps: 0,
    swipeFps: [],
    slow: 0,
    taps: [],
    started: Date.now(),
    photos: 0,
    longestGapMs: 0,
  });
  const track = useRef<HTMLDivElement>(null);
  const swipe = useRef<{ x: number; frames: number; at: number }>(null);

  /** Moves the week under the finger without asking React to render. */
  const move = (dx: number) => {
    if (track.current) track.current.style.transform = `translate3d(calc(-100% + ${dx}px), 0, 0)`;
  };

  // Frame meter.
  useEffect(() => {
    let frame = 0;
    let last = performance.now();
    let windowStart = last;
    let count = 0;
    const tick = (now: number) => {
      if (now - last > SLOW_MS + 1) stats.current.slow++;
      last = now;
      count++;
      if (swipe.current) swipe.current.frames++;
      if (now - windowStart >= 1000) {
        stats.current.fps = Math.round((count * 1000) / (now - windowStart));
        windowStart = now;
        count = 0;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  // Tap response: from the touch to the first painted frame after it.
  useEffect(() => {
    const tap = (e: PointerEvent) =>
      requestAnimationFrame(() =>
        requestAnimationFrame(() => {
          stats.current.taps.push(Math.round(performance.now() - e.timeStamp));
        }),
      );
    window.addEventListener('pointerdown', tap);
    return () => window.removeEventListener('pointerdown', tap);
  }, []);

  useEffect(() => {
    if (mode !== 'photos') return;
    if (!photos.length) {
      void makePhotos().then(setPhotos);
      return;
    }
    let last = Date.now();
    const timer = setInterval(() => {
      const now = Date.now();
      stats.current.longestGapMs = Math.max(stats.current.longestGapMs, now - last);
      last = now;
      stats.current.photos++;
      setShown((s) => s + 1);
    }, PHOTO_SECONDS * 1000);
    return () => clearInterval(timer);
  }, [mode, photos]);

  /** A cancelled touch has no position, so it never changes the week. */
  const endSwipe = (x: number | null) => {
    const start = swipe.current;
    swipe.current = null;
    move(0);
    if (!start || x === null) return;
    const seconds = (performance.now() - start.at) / 1000;
    if (seconds > 0.15) stats.current.swipeFps.push(Math.round(start.frames / seconds));
    if (Math.abs(x - start.x) > 80) setWeek((w) => w + (x < start.x ? 1 : -1));
  };

  return (
    <div className="board-test">
      <div className="hud">
        {(['week', 'list', 'photos'] as const).map((m) => (
          <button type="button" key={m} aria-pressed={mode === m} onClick={() => setMode(m)}>
            {m === 'week' ? 'Week' : m === 'list' ? 'List' : 'Photo loop'}
          </button>
        ))}
        <Meters stats={stats} />
      </div>

      {mode === 'week' && (
        <div
          className="stage swipe"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            swipe.current = { x: e.clientX, frames: 0, at: performance.now() };
          }}
          onPointerMove={(e) => swipe.current && move(e.clientX - swipe.current.x)}
          onPointerUp={(e) => endSwipe(e.clientX)}
          onPointerCancel={() => endSwipe(null)}
        >
          <div className="track" ref={track}>
            {[week - 1, week, week + 1].map((w) => (
              <TestWeek key={w} week={w} />
            ))}
          </div>
        </div>
      )}
      {mode === 'list' && (
        <ul className="stage scroll">
          {Array.from({ length: 500 }, (_, i) => (
            <li key={i}>
              <span className="mark" style={{ background: PEOPLE[i % PEOPLE.length] }}>
                {(i % 5) + 1}
              </span>
              List item {i + 1}: {TITLES[i % TITLES.length]}
            </li>
          ))}
        </ul>
      )}
      {mode === 'photos' && (
        <div className="stage photos">
          {photos.length === 0 && <p>Making test photos…</p>}
          {photos.map((url, i) => (
            <img key={url} src={url} alt="" style={{ opacity: i === shown % photos.length ? 1 : 0 }} />
          ))}
        </div>
      )}
    </div>
  );
}

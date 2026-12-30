import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const kiosk = fileURLToPath(new URL('../../../kiosk', import.meta.url));
const detect = (model: string) =>
  execFileSync('sh', ['-c', `. "${kiosk}/detect-board.sh"; detect_board "$1" || echo unknown`, 'sh', model])
    .toString()
    .trim();

describe('kiosk scripts', () => {
  it('pick the board file from the device-tree model', () => {
    expect(detect('OrangePi 3 LTS')).toBe('orangepi3lts');
    expect(detect('Raspberry Pi 4 Model B Rev 1.4')).toBe('raspberrypi');
    expect(detect('Some other board')).toBe('unknown');
  });

  it('summarize a board test recording', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hub-monitor-'));
    const file = join(dir, 'log.csv');
    writeFileSync(file, '1000,900,55,100,400\n4600,310,71,100,420\n8200,800,60,222,300\n');
    const report = execFileSync('sh', [`${kiosk}/monitor.sh`, 'report', file]).toString();
    rmSync(dir, { recursive: true, force: true });
    expect(report).toContain('Hours recorded: 2.0');
    expect(report).toContain('Lowest free memory: 310 MB');
    expect(report).toContain('Highest temperature: 71 C');
    expect(report).toContain('Chromium restarts: 1');
  });
});

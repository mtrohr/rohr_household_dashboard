# Hardware results

Status: started. GPU driver panfrost loads, 1971 MB memory. Steps are in `docs/board-test.md`.

| Item                          | Pass mark                         | Orange Pi 3 LTS                                                                                                                                                | Raspberry Pi (fallback) |
| ----------------------------- | --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| OS image and kernel           | pinned                            | Armbian 26.11.13 trixie, kernel 7.3.11-current-sunxi64. Not pinned yet.                                                                                        |                         |
| Display                       | 1920x1080                         | 1920x1080, picture confirmed                                                                                                                                   |                         |
| Touch                         | works, correct position           | real touch events after `kiosk/touch-driver.sh` built hid-multitouch on kernel 7.3.11.                                                                         |                         |
| Network                       | stable                            |                                                                                                                                                                |                         |
| Compositing and rasterization | hardware accelerated              | software only in all five settings of `kiosk/gpu-probe.py`, including Mesa `gl3` (chip stays at OpenGL ES 2.0). Fail.                                          |                         |
| Slowest week swipe            | 30 fps or better                  | at 1280x720 output: slowest 34 fps, typical 47, of 25 swipes. Pass. At 1920x1080: 15, 16 and 18. Layout was 1280 wide in this run; rerun with the 1920 layout. |                         |
| Worst tap response            | 100 ms or less                    | at 1280x720: 115 ms worst, 47 ms last. Fail, needs a rerun. At 1920x1080: 36 ms.                                                                               |                         |
| Lowest free memory            | 300 MB or more                    |                                                                                                                                                                |                         |
| 48-hour photo loop            | no freeze, crash or memory growth |                                                                                                                                                                |                         |
| Temperature under load        | recorded                          |                                                                                                                                                                |                         |

## Known gaps

- The kiosk restarts Chromium when it exits. A crashed tab inside a running Chromium ("Aw, Snap") does not restart it yet. Planned for phase 4.
- Screen schedule and touch to wake are phase 4.

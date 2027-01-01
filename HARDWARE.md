# Hardware results

Status: Orange Pi 3 LTS accepted at 1280x720 on January 1, 2027, with the slowest swipe at 29 fps against a mark of 30. The household owner made that call. The 48-hour loop is still open. GPU driver panfrost loads, 1971 MB memory. Steps are in `docs/board-test.md`.

| Item                          | Pass mark                         | Orange Pi 3 LTS                                                                                                                     | Raspberry Pi (fallback) |
| ----------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| OS image and kernel           | pinned                            | Armbian 26.11.13 trixie, kernel 7.3.11-current-sunxi64. Not pinned yet.                                                             |                         |
| Display                       | 1920x1080                         | 1920x1080, picture confirmed                                                                                                        |                         |
| Touch                         | works, correct position           | real touch events after `kiosk/touch-driver.sh` built hid-multitouch on kernel 7.3.11.                                              |                         |
| Network                       | stable                            |                                                                                                                                     |                         |
| Compositing and rasterization | hardware accelerated              | software only in all five settings of `kiosk/gpu-probe.py`, including Mesa `gl3` (chip stays at OpenGL ES 2.0). Fail.               |                         |
| Slowest week swipe            | 30 fps or better                  | full screen at 1280x720 with the 1920 layout: slowest 29 fps, typical 33, of 21 swipes. Fail by 1 fps. At 1920x1080: 15, 16 and 18. |                         |
| Worst tap response            | 100 ms or less                    | full screen at 1280x720: 32 ms. Pass. At 1920x1080: 36 ms.                                                                          |                         |
| Lowest free memory            | 300 MB or more                    |                                                                                                                                     |                         |
| 48-hour photo loop            | no freeze, crash or memory growth |                                                                                                                                     |                         |
| Temperature under load        | recorded                          |                                                                                                                                     |                         |

## Known gaps

- The kiosk restarts Chromium when it exits. A crashed tab inside a running Chromium ("Aw, Snap") does not restart it yet. Planned for phase 4.
- Screen schedule and touch to wake are phase 4.

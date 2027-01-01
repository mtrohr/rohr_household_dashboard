# Hardware results

Status: started. GPU driver panfrost loads, 1971 MB memory. Steps are in `docs/board-test.md`.

| Item                          | Pass mark                         | Orange Pi 3 LTS                                                                                                                 | Raspberry Pi (fallback) |
| ----------------------------- | --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| OS image and kernel           | pinned                            | Armbian 26.11.13 trixie, kernel 7.3.11-current-sunxi64. Not pinned yet.                                                         |                         |
| Display                       | 1920x1080                         | 1920x1080, picture confirmed                                                                                                    |                         |
| Touch                         | works, correct position           | mouse mode. Kernel 7.3.11-current-sunxi64 has no hid-multitouch. `kiosk/touch-driver.sh` builds it. Not confirmed on the board. |                         |
| Network                       | stable                            |                                                                                                                                 |                         |
| Compositing and rasterization | hardware accelerated              |                                                                                                                                 |                         |
| Slowest week swipe            | 30 fps or better                  | run 2: slowest 16 fps, typical 25, of 34 swipes. Fail. Run 1: 15 fps.                                                           |                         |
| Worst tap response            | 100 ms or less                    | run 2: 81 ms. Pass. Run 1: 124 ms.                                                                                              |                         |
| Lowest free memory            | 300 MB or more                    |                                                                                                                                 |                         |
| 48-hour photo loop            | no freeze, crash or memory growth |                                                                                                                                 |                         |
| Temperature under load        | recorded                          |                                                                                                                                 |                         |

## Known gaps

- The kiosk restarts Chromium when it exits. A crashed tab inside a running Chromium ("Aw, Snap") does not restart it yet. Planned for phase 4.
- Screen schedule and touch to wake are phase 4.

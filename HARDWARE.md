# Hardware results

Status: not run yet. Steps are in `docs/board-test.md`.

| Item                          | Pass mark                         | Orange Pi 3 LTS                                                                  | Raspberry Pi (fallback) |
| ----------------------------- | --------------------------------- | -------------------------------------------------------------------------------- | ----------------------- |
| OS image and kernel           | pinned                            |                                                                                  |                         |
| Display                       | 1920x1080                         |                                                                                  |                         |
| Touch                         | works, correct position           | responds after a cable swap (the first cable was bad). Position not checked yet. |                         |
| Network                       | stable                            |                                                                                  |                         |
| Compositing and rasterization | hardware accelerated              |                                                                                  |                         |
| Slowest week swipe            | 30 fps or better                  |                                                                                  |                         |
| Worst tap response            | 100 ms or less                    |                                                                                  |                         |
| Lowest free memory            | 300 MB or more                    |                                                                                  |                         |
| 48-hour photo loop            | no freeze, crash or memory growth |                                                                                  |                         |
| Temperature under load        | recorded                          |                                                                                  |                         |

## Known gaps

- The kiosk restarts Chromium when it exits. A crashed tab inside a running Chromium ("Aw, Snap") does not restart it yet. Planned for phase 4.
- Screen schedule and touch to wake are phase 4.

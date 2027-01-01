# Hardware results

Status: started. GPU driver panfrost loads, 1971 MB memory. Steps are in `docs/board-test.md`.

| Item                          | Pass mark                         | Orange Pi 3 LTS                                                          | Raspberry Pi (fallback) |
| ----------------------------- | --------------------------------- | ------------------------------------------------------------------------ | ----------------------- |
| OS image and kernel           | pinned                            | Armbian 26.11.13 trixie, kernel 7.3.11-current-sunxi64. Not pinned yet.  |                         |
| Display                       | 1920x1080                         | 1920x1080 reported on HDMI. Picture not confirmed yet.                   |                         |
| Touch                         | works, correct position           | worked after a cable swap. Not listed in the 2027-01-01 diagnose output. |                         |
| Network                       | stable                            |                                                                          |                         |
| Compositing and rasterization | hardware accelerated              |                                                                          |                         |
| Slowest week swipe            | 30 fps or better                  |                                                                          |                         |
| Worst tap response            | 100 ms or less                    |                                                                          |                         |
| Lowest free memory            | 300 MB or more                    |                                                                          |                         |
| 48-hour photo loop            | no freeze, crash or memory growth |                                                                          |                         |
| Temperature under load        | recorded                          |                                                                          |                         |

## Known gaps

- The kiosk restarts Chromium when it exits. A crashed tab inside a running Chromium ("Aw, Snap") does not restart it yet. Planned for phase 4.
- Screen schedule and touch to wake are phase 4.

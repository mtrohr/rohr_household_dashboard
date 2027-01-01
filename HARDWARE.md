# Hardware results

Status: started. GPU driver panfrost loads, 1971 MB memory. Steps are in `docs/board-test.md`.

| Item                          | Pass mark                         | Orange Pi 3 LTS                                                                                                                                                                                                         | Raspberry Pi (fallback) |
| ----------------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------- |
| OS image and kernel           | pinned                            | Armbian 26.11.13 trixie, kernel 7.3.11-current-sunxi64. Not pinned yet.                                                                                                                                                 |                         |
| Display                       | 1920x1080                         | 1920x1080, picture confirmed                                                                                                                                                                                            |                         |
| Touch                         | works, correct position           | real touch events after `kiosk/touch-driver.sh` built hid-multitouch on kernel 7.3.11.                                                                                                                                  |                         |
| Network                       | stable                            |                                                                                                                                                                                                                         |                         |
| Compositing and rasterization | hardware accelerated              | software only in all five settings of `kiosk/gpu-probe.py`, including Mesa `gl3` (chip stays at OpenGL ES 2.0). Fail.                                                                                                   |                         |
| Slowest week swipe            | 30 fps or better                  | at 1280x720 output: slowest 43 fps, typical 49, of 29 swipes. Pass, with a 1280-wide layout and a 1280x720 picture in the top left corner of the panel, so not a valid full-screen result. At 1920x1080: 15, 16 and 18. |                         |
| Worst tap response            | 100 ms or less                    | at 1280x720: 97 ms worst, 26 ms last. Pass. An earlier run had 115 ms. At 1920x1080: 36 ms.                                                                                                                             |                         |
| Lowest free memory            | 300 MB or more                    |                                                                                                                                                                                                                         |                         |
| 48-hour photo loop            | no freeze, crash or memory growth |                                                                                                                                                                                                                         |                         |
| Temperature under load        | recorded                          |                                                                                                                                                                                                                         |                         |

## Known gaps

- The kiosk restarts Chromium when it exits. A crashed tab inside a running Chromium ("Aw, Snap") does not restart it yet. Planned for phase 4.
- Screen schedule and touch to wake are phase 4.

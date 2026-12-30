# Board test

This proves the Orange Pi before more screens get built. Run the steps in order and send back what each asks for.

## 1. Collect board and touch details (do this first)

1. Connect the screen's HDMI cable and its USB touch cable to the Orange Pi. HDMI does not carry touch. Use a USB data cable.
2. Copy the `kiosk` folder to the Orange Pi. From your computer, in the project folder:

        scp -r kiosk YOUR-USER@PI-ADDRESS:

3. On the Orange Pi:

        sudo sh kiosk/diagnose.sh > hub-diagnose.txt

4. Send me `hub-diagnose.txt`.

## 2. Use the right OS

Use an Armbian Debian image (minimal or server, no desktop) for the Orange Pi 3 LTS.

- Kernel 6.18.68 shows a solid color on HDMI ([armbian/build#12014](https://github.com/armbian/build/issues/12014)). The fix merged on December 23, 2026. Use an image built after that date.
- The exact image to pin is not chosen yet. It depends on your diagnose file.
- Use Ethernet for the test.

## 3. Start the server on Unraid

1. Download the branch as a ZIP from GitHub and unpack it to `/mnt/user/appdata/family-hub`.
2. In that folder:

        cp .env.example .env

3. Put a key in `.env` after `APP_ENCRYPTION_KEY=`. This prints one:

        openssl rand -base64 32

4. Start it. This needs the Compose Manager plugin or `docker compose` on the host.

        docker compose up -d --build

5. Open `http://SERVER-IP:8080` on your computer. You should see the setup screen.

## 4. Install the kiosk in test mode

    sudo ./kiosk/install.sh http://SERVER-IP:8080 --start-path /board-test

The screen should show the test page within a minute. Check:

- [ ] The picture fills the screen at 1920x1080. Confirm with `cat /sys/class/drm/*/modes | head -1`.
- [ ] Touch works, and a tap lands where your finger is.
- [ ] The network stays up.

## 5. GPU check

    sudo sed -i 's|^START_PATH=.*|START_PATH=|; s|^HUB_URL=.*|HUB_URL=chrome://gpu|' /etc/family-hub-kiosk.conf
    sudo systemctl restart family-hub-kiosk

Take a photo of the "Graphics Feature Status" list. "Compositing" and "Rasterization" must say "Hardware accelerated". Then run step 4 again.

## 6. Speed and touch

- [ ] Week: swipe left and right 20 times. "Slowest swipe" must be 30 fps or better.
- [ ] Tap the screen 20 times. The worst tap must be 100 ms or less.
- [ ] List: scroll it with your finger. Note any stutter.

Take a photo of the numbers at the top.

## 7. 48-hour photo loop

1. Tap "Photo loop".
2. Start the recorder:

        sudo systemd-run --unit=hub-monitor /usr/local/bin/family-hub-monitor record /var/log/family-hub-monitor.csv

3. Leave it for 48 hours. Then:

        sudo /usr/local/bin/family-hub-monitor report /var/log/family-hub-monitor.csv

Send me the report and a photo of the numbers on screen. Pass marks: at least 300 MB free, no restart, "longest gap" near 5 seconds, and Chromium memory not climbing.

## If it fails

Send me what failed. I get two sessions of fixes (kernel, Chromium flags, X11, 1280x720). After those, we run the same test on your Raspberry Pi. The pass marks stay as they are unless you change them.

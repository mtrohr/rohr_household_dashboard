# Deploy on Unraid

Needs the Compose Manager plugin. Data lives in `/mnt/user/appdata/family-hub/data`.

## 1. Download and build (Unraid web terminal)

    mkdir -p /mnt/user/appdata/family-hub/src
    curl -fL https://github.com/mtrohr/rohr_household_dashboard/archive/refs/heads/claude/vigilant-carson-auinoc.tar.gz | tar xz --strip-components=1 -C /mnt/user/appdata/family-hub/src
    docker build --build-arg APP_VERSION=$(date +%Y%m%d%H%M) -t family-hub:local /mnt/user/appdata/family-hub/src

## 2. Make a key

    openssl rand -base64 32

Save it in your password manager. Saved passwords stay unreadable without it.

## 3. Add the stack

1. Docker tab, Compose section, Add New Stack, name it `family-hub`.
2. Edit the stack's compose file. Paste `docker/unraid-compose.yml`.
3. Edit the stack's ENV file:

        APP_ENCRYPTION_KEY=your-key
        HUB_PORT=8080

4. Compose Up. Turn on Autostart.

## 4. Set up

Open `http://UNRAID-IP:8080` on a computer. Add your family and choose "Phone or computer".

## 5. Phones over Tailscale

Turn on MagicDNS and HTTPS Certificates in the Tailscale admin console. Then:

    tailscale serve --bg --https=8443 8080

On the iPhone, with Tailscale connected:

1. Open `https://UNRAID-NAME.TAILNET.ts.net:8443` in Safari.
2. Share, Add to Home Screen. Open the app from the new icon. Pair there, because the icon does not share Safari's sign-in.
3. Get the code on your computer: Settings, Pair a phone.

## Update

    rm -rf /mnt/user/appdata/family-hub/src

Repeat step 1, then Compose Up.

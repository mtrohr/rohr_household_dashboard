# Calendars

## Connect an iCloud calendar

1. On your Apple account, turn on two-factor authentication if it is off.
2. Open account.apple.com, then Sign-In and Security, then App-Specific Passwords. Create one named "Family Hub".
3. On the hub, open Settings, enter your PIN, and tap Connect iCloud. Type your Apple Account email and the app-specific password.
4. Tap Hidden next to each calendar you want to see. Then choose who it belongs to.

Repeat for each Apple account. The hub reads your calendars. It never writes to them.

The hub checks for changes about every 5 minutes. The refresh button next to the people filters checks right away.

Changing your Apple Account password revokes every app-specific password. The calendar then shows a notice. Create a new one and enter it with New password in Settings.

## Add a calendar link

School and sports sites often offer an ICS or webcal link. In Settings, tap Add a calendar link, name it and paste the link. The hub refuses links to addresses inside your home network.

## See Family Hub events on your iPhone

Events you add on the hub live in the Family Hub calendar. Your phone reads it through a secret address.

1. On your phone, open the hub at its Tailscale `https://` address. The secret address uses whatever address you open the hub with.
2. In Settings, tap Make an address and copy it.
3. In the iPhone Calendar app, open Calendars, tap Add Calendar, then Add Subscription Calendar. Paste the address.
4. If the phone asks for an account, choose On My iPhone. Apple's servers cannot reach your home network, so an iCloud subscription does not update.

Steps 3 and 4 are not yet verified on a real phone. Menu names differ between iOS versions. The phone decides how often it refreshes, and it needs Tailscale connected.

Anyone with the address reads these events. Turn the address off or make a new one in Settings.

## Limits

- Changing a repeating event changes the whole series. Removing works for one date or for all dates.
- The hub keeps events from 6 months back to 18 months ahead.
- A calendar change of "this and all future events" made by an unusual calendar app (`RANGE=THISANDFUTURE`) applies to one date only.

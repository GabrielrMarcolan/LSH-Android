# LSH Android — status

The one place that says where the phone project stands. Updated as work lands.
Player-facing page: [README.md](README.md). Build and checklists: [README-DEV.md](README-DEV.md).
Design: `ProjectConsole/docs/superpowers/specs/2026-12-03-android-app-design.md`. Plans: `ProjectConsole/docs/superpowers/plans/`.

## Stages

| # | Stage | State | Phone app | PC (ProjectConsole) |
|---|---|---|---|---|
| 1 | Foundation: join by QR, login, background connection, test notification | done, tested by the GM 2026-12-04 (join + test notification OK) | 0.1.1 | 11.0.20-dev |
| 2 | Chat & notifications | built and reviewed, waiting for the GM's phone test | 0.2.0 | 11.0.20-dev |
| 3 | Ficha (sheet, rolls, perks) | built and reviewed, waiting for the GM's phone test | 0.3.0 | 11.0.20-dev |
| 4 | Arsenal & resources, research | tested by the GM 2026-12-04 ("seems about right") | 0.4.0 | 11.0.20-dev |
| 4.1 | Polish 1 (GM feedback): read only when seen, saved accounts, icons, LSH app icon | built and reviewed, waiting for the GM's phone test | 0.4.1 | 11.0.20-dev |
| 5 | Operations map & squads | built and reviewed (squads in 0.5.1/0.6.0), waiting for the GM's phone test | 0.6.0 | 11.0.20-dev |
| 6 | Tactical battle, player side | built and reviewed (final review + fix wave 2026-12-11), waiting for the GM's phone test | 0.6.0 | 11.0.20-dev |
| 7a | Documents | built and reviewed (final review + fix wave 2026-12-11), waiting for the GM's phone test | 0.7.0 | 11.0.20-dev |
| 7b | GM area (users, sessions, settings, battle GM tools, editors, approvals, map GM tools) | planned | | |

Nothing is released to the live game. Each stage goes live only when the GM says so.

## Stage 1 test (GM, 2026-12-04)

- Join by QR: worked after 0.1.1 (0.1.0 said every invite was "damaged": the zlib library was imported wrong for the phone build).
- PHONES... > APPLY: the firewall step failed on `::1/128` and was reported as "the administrator prompt was refused". Fixed.
- Test notification: arrived.
- Not run yet: checklist steps 5–10 (closed-app notification, Tailscale off, revoke, phone reboot, PC reboot, sign out/in).

## Bugs found and fixed

| When | Where | Bug | Fix |
|---|---|---|---|
| 12-04 | PC/phone | a chat left open (PC window unfocused, phone locked) counted as read, so the message didn't notify (GM report) | read only when seen, on both |
| 12-04 | PC | the "mark read when you come back" could be dropped while LSH was busy | queued + re-checked after each poll |
| 12-03 | phone | every invite "damaged or incomplete" (pako default import is undefined in the Metro build) | 0.1.1 `1695dbd` |
| 12-03 | PC | PHONES firewall rule rejected `::1/128`, shown as "prompt refused" | `a57c2dc` |
| 12-04 | PC | phone service let D&D games through (the spec says phones only play Motus Ultimatum for now) | `f8abc35` |
| 12-04 | PC | firewall failure text always blamed the administrator prompt | `f8abc35` |
| 12-04 | PC | a full traceback in service.log every 30 s while the Tailscale adapter is missing | `f8abc35` (one warning line) |
| 12-04 | PC | START WITH WINDOWS had no explanation | `f8abc35` (tooltip) |
| 12-04 | PC | chat upload limit (40 MiB) was below 4 files of 8 MB in base64 | limit computed from the logic limits |
| 12-04 | phone | an old chat page load finishing after a reset could clobber the new load guard | guard fix + test |
| 12-04 | phone | chat keyboard hid the input on Android (edge-to-edge); double back after LEAVE/DELETE | keyboard padding; back guard |
| 12-04 | phone | message times and conversation order wrong for PCs with a non-UTC offset (Brazil, Florida) | times and sort use the parsed instant |
| 12-04 | phone | picking a big file read it all before the size check (memory); pending attachments unbounded | size check first; bounded list; big photos re-encoded |
| 12-04 | phone | tapping a notification stacked chats (BACK popped both) and ignored which game it came from | notifications carry the game id; one chat open at a time; chat reopens on focus |
| 12-04 | PC/phone | a sheet decision sent two notifications (the logic's FICHAS row plus a sheet_request one) | sheet_request carries no notify; the FICHAS row opens the ficha |
| 12-04 | phone | a deleted or gone sheet stayed open and kept refreshing into errors | a 403/400 on the open sheet's fetch closes it and goes back |
| 12-04 | phone | an old error stayed on the sheet screen after later actions worked | error cleared on success; RETRY on a failed open |
| 12-04 | phone | the edit form kept old values when the sheet changed elsewhere and silently reverted it | form reloads when there are no unsaved edits |
| 12-04 | phone | tapping a FICHA notification with the app closed (or in another game) didn't open that game's FICHA tab | ficha links resume like chat links |
| 12-04 | phone | an "update LSH on this phone" message showed when the PC was the older side | neutral "different versions" message |
| 12-04 | PC | the phone change token threw on PostgreSQL rows (a row is not a plain tuple), so on the live database it never changed | single SELECT read by alias |
| 12-04 | PC | the change token missed arsenal edits and same-length research choice changes, so the phone did not refresh | hashes of arsenal items and research choices |
| 12-04 | phone | the store's queued-taps counter went negative after a reset and refreshing stopped | counter fix + test |
| 12-04 | phone | a load error from one area (arsenal/inventory/research) was cleared by another | errors kept per area |
| 12-04 | phone | action feedback (bought, equipped...) drew off-screen | pinned toast that fades after a few seconds |
| 12-04 | phone | inactive arsenal items looked active (the flag arrives as 0/1) | flag read as a number |
| 12-04 | phone | arsenal connection errors showed in green like successes | error styling |
| 12-04 | PC/phone | the cart showed no line totals or NOT ENOUGH (the PC computes them) | moved into the logic, the phone shows them |
| 12-11 | PC | tests and sandboxed services could delete the GM's real "LSH phones" Windows startup entry | `LSH_NO_AUTOSTART` guard, set by every test run |
| 12-11 | PC | the "react now" notification named a hidden attacker | shows "?" |
| 12-11 | PC | a player could type their own strike-back (CONTRA) damage from the phone | the phone route drops it |
| 12-11 | PC/phone | players had no way to roll initiative on the phone | ROLL INITIATIVE (1d20), as on the PC |
| 12-11 | phone | errors in the reaction and perk windows were hidden behind them | shown inside the window |
| 12-11 | phone | a mis-tap out of turn sent a move request to the GM | asks first |
| 12-11 | PC/phone | a player could tell a hidden document from a missing one by editing or deleting it from the phone | one answer: "Document not found or access denied." (also the PC console DELETE) |
| 12-11 | PC | restore answered non-admins differently for ids not in the trash | same answer; restore needs an admin |
| 12-11 | phone | editing a document failed: the background connection sent no body for edits (PUT) | PUT sends its body |
| 12-11 | phone | picking two templates quickly could fill the form of the first under the second's name | form follows the last pick |
| 12-11 | phone | documents showed user numbers instead of names | names shown |

## Before testing stages 2–7a

1. On the PC (dev build): CHOOSE DATABASE > a dev **Motus** game > HOST ON THIS PC (phones refuse D&D games).
2. PHONES... > allow > APPLY, then scan the QR with the phone.
3. The dev phone service runs the stage 7a code (API level 7; it refuses D&D games, as it should). A phone and a PC service on different levels say the versions differ.
4. Install `teste/LSH-Android-0.7.0.apk` over the old one (it includes stages 2–7a and polish 1) and follow the checklists in README-DEV. Close and reopen the dev LSH on the PC so it runs the newest code.

## Known, not fixed yet

- The PC GUI looks the same for the dev and the published build (only the title says DEV).
- Uninstalling LSH leaves the phone firewall rule.
- A firewall rule removed outside LSH is not re-added until the reach settings change.
- The background service retries every 30 s forever when the network is refused (HTTP 403).
- The Nox-style crash screen is not wired (a crash file is still written).
- Stage 1 checklist steps 5–10 were never run (closed-app notification, Tailscale off, revoke, reboots, sign out/in); stage 2's checklist covers some of them again.
- Chat, found by reviews and left for later (none blocks the stage 2 test):
  - switching games while profile pictures load can show a wrong picture until the app restarts;
  - a database error on the PC shows "Something went wrong on the PC." instead of "game offline";
  - if the same person writes in two chats within one second, both notifications may open the newer chat;
  - a very large send (4 × 8 MB) that times out on the phone may have been saved on the PC: retrying sends it twice;
  - on PostgreSQL, two messages committed in the same instant can skip one live notification (the chat itself still shows it);
  - notifications are not marked read when the chat is read (same as the PC).
- Ficha, found by reviews and left for later (none blocks the stage 3 test):
  - if a ficha is deleted or refused while its EDIT screen is open, the phone goes back to the list but may not say why;
  - "Could not load the fichas." can briefly show on an open sheet when the list fails at the same moment;
  - item equipping (INVENTÁRIO), LINK DISCORD OWNERS and attack details are PC-only for now (later stages);
  - Discord gets a phone roll only while the GM's LSH is open (same as PC player rolls).
- Arsenal and research, found by reviews and left for later (none blocks the stage 4 test):
  - the economy history line format is new (the PC has no such view);
  - a ficha newly linked to you appears in the storage and donate pickers only after reopening the screen;
  - the same toast message shown twice in a row can vanish early;
  - a newer phone against an older PC service leaves the storage picker loading forever (ship them together);
  - GM tools (item editors, give/remove, economy adjust, research grant/revoke) stay PC-only until stage 7.
- Battle, found by reviews and left for later (none blocks the stage 6 test):
  - GM battle tools (create/start/end, tiles, pins, fog, NPC attacks, resolving requests, conditions) stay PC-only until stage 7;
  - the reaction prompt has no countdown (the PC sends no deadline);
  - the USAR PERK target list shows every visible pin; the PC refuses a target that doesn't fit;
  - a few buttons are shown or hidden by simple checks on the phone (the PC still decides);
  - on the PC, the reaction prompt can name an attacker standing in fog (older PC behaviour; the phone notification doesn't).
- Documents, found by reviews and left for later (none blocks the stage 7a test):
  - the document type filter chips are a fixed list;
  - the "Created at" field shows the raw stored time;
  - a template's name can't be changed while editing it (the PC lets you save it under a new name, creating a copy);
  - a numeric title longer than 18 digits can't be opened by number;
  - IMPORT LEGACY stays PC-only; the GM area (stage 7b) is still PC-only.

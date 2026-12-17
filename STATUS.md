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
| 7b-1 | GM area: users, phone sessions, economy, arsenal catalog, item types, give/remove, research GM | built and reviewed 2026-12-11 (final review + fix wave), waiting for the GM's phone test | 0.8.0 | 11.0.20-dev |
| 7b-2 | GM area: battle GM tools (sessions, board, pins, NPC attacks, requests, terrain and condition types, battle background) | built and reviewed 2026-12-14 (final review + fix wave), waiting for the GM's phone test | 0.9.0 | 11.0.20-dev |
| 7b-3 | GM area: map & campaign (plots, operations, missions, settings, NPC points, mission bank, enemy register, audit log) | built and reviewed 2026-12-14 (final review + fix wave), waiting for the GM's phone test | 0.10.0 | 11.0.20-dev |
| 7c | Bug sweep and last tools (attack shape editor, Discord webhooks, LINK DISCORD, ADD NPC, template save-as, live campaign screens) | built and reviewed 2026-12-15 (final review + fix wave) | 0.11.0 | 11.0.20-dev |
| 7d | In-app auto-update (download + Android's install prompt), last bug batch, first stable release | built and reviewed 2026-12-15 (final review + fix wave); released as the first stable: PC 11.1.0 + phone 0.12.0; then a review fix release PC 11.1.1 + phone 0.12.1 | 0.12.1 | 11.1.1 |
| P2 | Polish 2, "make it pretty": the GM's look B (clean modern), shared components, readable board text, theme picker (the PC's 7 palettes, applied on reopen) | built and reviewed 2026-12-17 (final review + fix wave), test build only (no release), waiting for the GM's phone test | 0.13.0 | 11.1.1 (no PC change) |

2026-12-15: the GM asked for a stable release. PC 11.1.0 and phone 0.12.0 are the first stable builds with phones (GitHub Releases, `--latest`): published PCs update themselves on start (Yes/No), and phones from 0.12.0 on update themselves (UPDATE + Android's install prompt). Players install 0.12.0 once by hand. Test builds stay prereleases.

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
| 12-11 | PC | creating a user with an empty password from the phone gave a server error | refused with a clear message |
| 12-11 | phone | a manager editing an account lost the screen when the admin-only phones list reloaded | the reload is for admins only |
| 12-11 | phone | the "account no longer available" message vanished when the screen went back | message kept on the list |
| 12-11 | phone | the item type editor let the GM type raw JSON and free text for the slot | kinds and slots are chips from the server; attack, bonus and use details are shown read-only |
| 12-11 | PC | renaming an item type from the phone could erase its bonuses or attack | an edit without details keeps the stored ones |
| 12-11 | phone | a failed save, delete, adjust or grant (no connection, timeout) showed nothing | the error is shown |
| 12-11 | phone | an item or item type deleted on the PC while its edit screen was open stayed on the form | goes back to the list with the message |
| 12-11 | phone | giving or removing an item left its message to pop up on the next GM screen | message shown only on the ficha |
| 12-14 | phone | RENAME/RESIZE and DELETE of a battle session went to the wrong address and always failed | the phone uses the PC's address; test fixed |
| 12-14 | PC/phone | follow or carry with two pins moved the wrong pin (the PC overwrote the mover with the open pin) | the PC keeps the pin named in the menu entry |
| 12-14 | phone | the GM board did not refresh live (the new store was not wired into the live updates and the sign-out reset) | wired in |
| 12-14 | PC/phone | an attack edited on the phone while the PC changed it could overwrite another attack | the attack is found by place and name inside the save; if it changed, "That attack changed on the PC. Reopen the pin." |
| 12-14 | PC | a pending request with no total (not rolled yet) broke the requests panel and the whole GM board read | a missing total counts as 0 |
| 12-14 | phone | the attack form could save against the wrong attack after a board refresh | the form keeps the attack it opened with |
| 12-14 | phone | RENAME/RESIZE was disabled when the session opened from a notification | the board answer carries the session form |
| 12-14 | PC | the mission bank list crashed on SQLite games | fixed in the bank list query |
| 12-14 | PC | editing a bank mission on the PC did not preselect its enemies | enemies preselected by name |
| 12-14 | PC/phone | a plot rename from the phone could undo a PC edit made at the same moment | undo and restore compare the stored plot under the lock |
| 12-14 | PC/phone | a GM conquest from the phone was not announced on Discord unless a toggle was ticked (the PC always posts) | a conquest always posts, no toggle |
| 12-14 | phone | UNDO after a GM action (conquer, complete mission) put the owner back but left the BP spent | actions are not on the undo stack, as on the PC |
| 12-14 | PC/phone | the GM could not pick an NPC to act while attending the operation | the NPC choice is always offered to the GM |
| 12-14 | phone | START OPERATION could start with another leader after the form refreshed (the leader was kept by list position) | the leader is kept by kind and id; member ticks are not reset |
| 12-14 | phone | MISSION BANK and ENEMY REGISTER delete asked with different words than the PC | the PC's texts |
| 12-14 | phone | an empty campaign setting was saved as 0, and VIEW ACTIVE PLACEMENTS asked an extra question | an empty field is refused; the extra question is gone |
| 12-15 | phone | the phone service retried every 30 s forever when the network was refused (HTTP 403) | waits 30, 60, 120, then 300 s, and starts over after a good connection |
| 12-15 | phone | a crash left only a file; nothing told the player | on the next start: "LSH closed unexpectedly last time." with the text, COPY and CONTINUE |
| 12-15 | phone | switching games while profile pictures load could show a wrong picture | pictures are cleared on every game switch and sign-out |
| 12-15 | PC/phone | a database error on the PC showed "Something went wrong on the PC." | "The game is offline right now." |
| 12-15 | PC/phone | a chat send that timed out and was retried could be stored twice | each send carries a key; the PC stores a repeat once (10 minutes) |
| 12-15 | PC | on PostgreSQL, a message or notification committed just after a later one could skip its live notification | the PC remembers the last ids and still announces a late lower one once; the phone merges it |
| 12-15 | PC | the "reason" or name empty on a GM form said "must be text" | the PC's own wording |
| 12-15 | PC | a firewall rule removed outside LSH was not noticed | PHONES... says so, and APPLY adds it again |
| 12-15 | PC | the PC said "MISSION WEBHOOK IS NOT CONFIGURED" after any failed briefing post | that text only when no webhook is set; a failed post says "BRIEFING POST FAILED" with the reason |
| 12-15 | PC/phone | the phone could ask for up to 500 audit lines where the PC shows 100 | capped at 100 |
| 12-15 | phone | the same toast message twice in a row could vanish early | every new message restarts the timer |
| 12-15 | phone | tapping a battle-request notification did not open the REQUESTS tab | it opens REQUESTS |
| 12-15 | phone | a door tap with a pin selected moved the pin | it toggles the door |
| 12-15 | phone | paint and fog taps shared one busy flag, so overlapping taps were dropped | one flag each |
| 12-15 | phone | a failed refresh after the board had loaded showed nothing | "Could not refresh the battle." on top, until the next good refresh |
| 12-15 | phone | two players could download the battle background twice, and a failed read was silent | one read at a time per session; a failure shows an error |
| 12-15 | phone | the pin menu and attack list were read again on every board change (repeated error toasts) | read again only when that pin changes |
| 12-15 | phone | campaign settings fields reset while you typed after a re-read | only fields you did not touch reset |
| 12-15 | phone | after a refused bank EDIT the form stayed open on the old mission | the form closes if the mission is gone, otherwise shows the error inside |
| 12-15 | phone | the colour note on a plot not owned by LSH pointed to a palette that was not there | the palette tools show under the note |
| 12-15 | phone | a refused save on a user closed the edit screen as if the account were gone | the screen stays open with the message; a manager demoted on the PC leaves USERS |
| 12-15 | phone | the phones list showed raw timestamps | local date and time |
| 12-15 | phone | a ficha deleted or refused while its screen was open went back with no message, and "Could not load the fichas." flashed on an open sheet | "That ficha is no longer available."; the flash is gone |
| 12-15 | phone | ECONOMY, ARSENAL CATALOG, ITEM TYPES and the campaign screens refreshed only when opened | they refresh live while open (the audit log too) |
| 12-15 | PC/phone | a ficha die edited on the phone could lose its attack shape, and a shape was not cleaned like the PC's | the phone always sends the shape; the PC cleans it like the PC editor |
| 12-15 | phone | the pin menu could stay stale when a pin's carry or follow state changed | the menu is read again when any pin's state changes |
| 12-15 | PC | a database failure that arrived as a plain connection error was shown as a game error (and the opposite) | only errors raised in the database layer count as "game offline" |
| 12-15 | phone | LINK DISCORD and DISCORD WEBHOOKS kept stale state after a failed save, unlink or code | the screen reads the state again and keeps the error |
| 12-15 | PC | webhooks were kept per the PC's selected game, so two GM games shared them | each game keeps its own webhooks |
| 12-15 | phone | updating meant opening a browser link and installing by hand | the app downloads the update and opens Android's install prompt (0.12.0 on) |
| 12-15 | phone | a ficha newly linked to you appeared in the storage and donate pickers only after reopening the screen | refreshed live |
| 12-15 | phone | documents showed the raw stored "Created at" time; saving an edit could rewrite it | local date and time; an untouched field is kept |
| 12-15 | phone | the audit log's empty text and the suggested price line differed from the PC | the PC's texts |
| 12-15 | phone | LINK DISCORD: coming back to the tab showed the old code with no check running | the check restarts |
| 12-15 | phone | the NPC attack screen showed the ATTACK label twice | once |
| 12-15 | phone | a battle background read asked for during another read was dropped | queued |
| 12-15 | PC | PHONES... froze up to 8 s while it checked the firewall rule; "BRIEFING POST FAILED: unknown error" | checked in the background; no "unknown error" |
| 12-15 | PC | stopping the phone service took 1–2 minutes while a phone was connected, so an LSH update could hit "file in use" or leave no phone service | the service closes the phone connections at once (11.1.1); the setup also waits for an 11.1.0 service to stop, and skips that for older versions |
| 12-15 | phone | after an in-app update, closed-app notifications stopped until LSH was opened again | the background connection restarts after an update (0.12.1) |
| 12-15 | phone | a phone newer than the GM's LSH stopped trying for good; it came back only when the app was reopened | it retries every 10 minutes; publish the PC release first |

## Before testing stages 2–7d and polish 2

1. On the PC (dev build): CHOOSE DATABASE > a dev **Motus** game > HOST ON THIS PC (phones refuse D&D games).
2. PHONES... > allow > APPLY, then scan the QR with the phone.
3. The dev phone service runs the stage 7d code (PC 11.1.1-dev, API level 11; it refuses D&D games, as it should). A phone and a PC service on different levels say the versions differ.
4. Install `teste/LSH-Android-0.13.0.apk` over the old one (it includes stages 2–7d and polishes 1–2; from 0.12.0 on the app updates itself, but 0.13.0 is a test build, so install it by hand) and follow the checklists in README-DEV. Close and reopen the dev LSH on the PC so it runs the newest code.

## Known, not fixed yet

- The PC GUI looks the same for the dev and the published build (only the title says DEV).
- Uninstalling LSH leaves the phone firewall rule.
- Stage 1 checklist steps 5–10 were never run (closed-app notification, Tailscale off, revoke, reboots, sign out/in); stage 2's checklist covers some of them again.
- PC-only by design: TEST TOOLS, IMPORT LEGACY, SAVE MAP SNAPSHOT, the D&D panel, and the reaction countdown (the PC sends no deadline).
- Chat, found by reviews and left for later:
  - notifications are not marked read when the chat is read (same as the PC).
- Ficha, found by reviews and left for later:
  - LINK DISCORD OWNERS (the GM tool that sets other users' Discord ids) is PC-only for now (players link their own account with LINK DISCORD);
  - Discord gets a phone roll only while the GM's LSH is open (same as PC player rolls).
- Arsenal and research, found by reviews and left for later:
  - the economy history line format is new (the PC has no such view);
  - a newer phone against an older PC service leaves the storage picker loading forever (ship them together).
- Battle, found by reviews and left for later:
  - the USAR PERK target list shows every visible pin; the PC refuses a target that doesn't fit;
  - a few buttons are shown or hidden by simple checks on the phone (the PC still decides);
  - on the PC, the reaction prompt can name an attacker standing in fog (older PC behaviour; the phone notification doesn't).
- Documents, found by reviews and left for later:
  - the document type filter chips are a fixed list;
  - a numeric title longer than 18 digits can't be opened by number.
- GM area (7b-1), found by reviews and left for later:
  - a deactivated account stays editable (as on the PC), and a second DEACTIVATE just says "Account deactivated.";
  - if MAIS > GM failed to load, an open account's phones list is not reloaded when someone revokes a phone on the PC;
  - a research node that grants a power accepts any 1-30 character power on the PC side (older PC rule); the phone only sends the offered ones;
  - the open user being made unavailable is only noticed on the next save or open.
- GM battle (7b-2), found by reviews and left for later:
  - if the PC changes an attack while its edit form is open, the form is replaced by the "changed on the PC" message and your unsaved edits are lost (nothing wrong is sent);
  - the phone holds a few PC rules for enabling buttons and fields (which buttons per phase, the NENHUM and CONTRA picker keys); the PC still refuses what is not allowed;
  - terrain colours are a fixed list of 12 on the phone (the PC allows any colour);
  - a save of a pin with two reads is not one single step, so a partial save is possible if the PC changes the pin in between;
  - changing a terrain or condition type reads the stored one just before saving, so an edit made on the PC in the same instant can be mixed;
  - an admin phone can name a pin from another session in a drop or stop-follow action (the follow and carry rules still refuse it);
  - answering a request with a picker reads the request just before the answer, so the picker can be stale for one tap;
  - with the sessions list open, every session's battle change also re-reads the open board (cheap);
  - TERRAIN TYPES and CONDITION TYPES saves, and fire on a pin without an index, have only server-side tests (no screen tests);
  - Discord posting of battle events by GM actions stays PC-only.
- GM map & campaign (7b-3), found by reviews and left for later:
  - drawing is by tapping vertices (no dragging); EDIT BOUNDARY starts from an empty shape, so fixing one corner means redrawing the boundary; the colour is a palette plus #RRGGBB, not the PC's free colour dialog;
  - neighbour edits and deletes cannot be undone (as on the PC), and GM actions are not undoable;
  - the draw and edit-boundary screens have no render tests and have not run on a device yet;
  - the settings form loads its allowed keys with a small database read on the service;
  - saving a plot's colour reads and then writes in two steps, and the undo snapshot is read in a separate step (the restore itself still checks under the lock);
  - the palette and NPC points have no uniform "gone" text, a mission or enemy deleted at the same moment gets the logic's text; deleting an enemy checks it exists in a separate step;
  - an action other than a conquest ignores the Discord option, as on the PC;
  - an audit refusal on load has no test.
- Bug sweep (7c), found by reviews and left for later (none blocks the stage 7c test):
  - the attack shape form cannot hide fields the PC hides by value (PIERCES only when COLLISION is ATRAVESSA, LEAVES only when LASTS > 0): the phone shows a few more fields than the PC;
  - two ficha dice whose names become the same after cleaning share one attack shape; a die sent without a shape would lose it (the phone always sends one);
  - a chat retry key is not tied to the conversation, and a failed send pruned in the same instant could in theory store twice; the composer's retry key has no screen test;
  - battle-event Discord posts are made by the GM's PC app with the PC's selected game settings, not the phone's game; webhook settings saved before 11.0.10 apply only to the game on the LIVE_HOST;
  - the attack shape form can set state after the screen closed, and its cache lives outside the sign-out reset (keyed by login);
  - the attack form's choice fields have no helper text (the PC combos had none either);
  - every error or notice in any store restarts every shown toast once more; a few unused leftovers (a paint flag, an unused `single` label);
  - there are no screen tests for the crash screen, the bank error and the USERS back, and the live-refresh test covers ECONOMY only; the campaign live-frame test does not check the player case or the socket;
  - the PC reads a 200-id window of notes every poll (bounded) and all campaign rows each tick;

- Auto-update (7d), found by reviews and left for later:
  - the downloaded file check races in theory with a second download (each session has its own file);
  - the stable build was not smoke-started on this PC (running a stable LSH here would sign in to the live game); the full suite passed on the stable channel.
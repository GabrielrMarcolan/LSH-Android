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

## Before testing stages 2–7b-3

1. On the PC (dev build): CHOOSE DATABASE > a dev **Motus** game > HOST ON THIS PC (phones refuse D&D games).
2. PHONES... > allow > APPLY, then scan the QR with the phone.
3. The dev phone service runs the stage 7b-3 code (API level 10; it refuses D&D games, as it should). A phone and a PC service on different levels say the versions differ.
4. Install `teste/LSH-Android-0.10.0.apk` over the old one (it includes stages 2–7b-3 and polish 1) and follow the checklists in README-DEV. Close and reopen the dev LSH on the PC so it runs the newest code.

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
  - GM tools for the arsenal, give/remove, economy adjust and research grant/revoke are now on the phone (stage 7b-1, MAIS > GM).
- Battle, found by reviews and left for later (none blocks the stage 6 test):
  - the GM battle tools are now on the phone (stage 7b-2, MAIS > GM > BATTLE), except editing the shape of an attack, which stays on the PC;
  - the reaction prompt has no countdown (the PC sends no deadline);
  - the USAR PERK target list shows every visible pin; the PC refuses a target that doesn't fit;
  - a few buttons are shown or hidden by simple checks on the phone (the PC still decides);
  - on the PC, the reaction prompt can name an attacker standing in fog (older PC behaviour; the phone notification doesn't).
- Documents, found by reviews and left for later (none blocks the stage 7a test):
  - the document type filter chips are a fixed list;
  - the "Created at" field shows the raw stored time;
  - a template's name can't be changed while editing it (the PC lets you save it under a new name, creating a copy);
  - a numeric title longer than 18 digits can't be opened by number;
  - IMPORT LEGACY stays PC-only.
- GM area (7b-1), found by reviews and left for later (none blocks the stage 7b-1 test):
  - an empty REASON or an empty name shows "must be text" instead of the PC's wording;
  - a refused save or deactivate on a user (last administrator, your own account, a manager editing an admin) closes the edit screen as if the account were gone; the text is right and nothing changed;
  - a deactivated account stays editable (as on the PC), and a second DEACTIVATE just says "Account deactivated.";
  - ECONOMY, ARSENAL CATALOG and ITEM TYPES refresh only when you open them, not live when the PC or a player changes something;
  - if MAIS > GM failed to load, an open account's phones list is not reloaded when someone revokes a phone on the PC;
  - a manager demoted on the PC keeps seeing the old USERS list until they leave the screen;
  - a research node that grants a power accepts any 1-30 character power on the PC side (older PC rule); the phone only sends the offered ones;
  - the phones list shows raw timestamps, and the suggested price line lacks the PC's "(permanent)" wording;
  - the open user being made unavailable is only noticed on the next save or open;
  - DISCORD WEBHOOKS, TEST TOOLS and LINK DISCORD OWNERS stay PC-only; the map, campaign tools and audit log are on the phone since 7b-3.
- GM battle (7b-2), found by reviews and left for later (none blocks the stage 7b-2 test):
  - a door tap with a pin selected moves the pin instead of toggling the door;
  - paint and fog taps share one busy flag, so overlapping taps can be dropped;
  - a failed refresh after the board has loaded shows nothing;
  - two players opening the background at once can download it twice, and a failed background read is silent;
  - the pin menu and attack list are read again on every board change, so a busy battle can show repeated error toasts;
  - the REQUESTS tab does not open by itself when you tap a notification (it opens the PIN tab; the REQUESTS chip shows the count);
  - if the PC changes an attack while its edit form is open, the form is replaced by the "changed on the PC" message and your unsaved edits are lost (nothing wrong is sent);
  - the phone holds a few PC rules for enabling buttons and fields (which buttons per phase, the NENHUM and CONTRA picker keys); the PC still refuses what is not allowed;
  - terrain colours are a fixed list of 12 on the phone (the PC allows any colour);
  - a save of a pin with two reads is not one single step, so a partial save is possible if the PC changes the pin in between;
  - changing a terrain or condition type reads the stored one just before saving, so an edit made on the PC in the same instant can be mixed;
  - an admin phone can name a pin from another session in a drop or stop-follow action (the follow and carry rules still refuse it);
  - answering a request with a picker reads the request just before the answer, so the picker can be stale for one tap;
  - with the sessions list open, every session's battle change also re-reads the open board (cheap);
  - TERRAIN TYPES and CONDITION TYPES saves, and fire on a pin without an index, have only server-side tests (no screen tests);
  - editing the shape of an attack, Discord posting of GM actions and the D&D panel stay PC-only; battle from a mission comes with the 7b-3 map actions.
- GM map & campaign (7b-3), found by reviews and left for later (none blocks the stage 7b-3 test):
  - drawing is by tapping vertices (no dragging); EDIT BOUNDARY starts from an empty shape, so fixing one corner means redrawing the boundary; the colour is a palette plus #RRGGBB, not the PC's free colour dialog;
  - neighbour edits and deletes cannot be undone (as on the PC), and GM actions are not undoable;
  - the draw and edit-boundary screens have no render tests and have not run on a device yet;
  - a colour change on a plot not owned by LSH shows the PC's note "You can still manage the palette below." with nothing below it;
  - an empty audit log says "No audit entries." where the PC says "No audit records found.", and the phone can ask for up to 500 lines where the PC shows 100;
  - NPC POINTS edits existing NPCs only (the PC can also add one);
  - the settings form loads its allowed keys with a small database read on the service;
  - saving a plot's colour reads and then writes in two steps, and the undo snapshot is read in a separate step (the restore itself still checks under the lock);
  - the PC says "MISSION WEBHOOK IS NOT CONFIGURED" after any failed briefing post (older PC text; the real error shows first);
  - the palette and NPC points have no uniform "gone" text, a mission or enemy deleted at the same moment gets the logic's text; deleting an enemy checks it exists in a separate step;
  - an action other than a conquest ignores the Discord option, as on the PC;
  - a re-read can reset campaign settings fields while you type; after a refused bank EDIT the form stays open on the old mission;
  - the audit lines are not re-read on a resync, and an audit refusal on load has no test;
  - the settings, bank and enemy lists refresh when you open them, not live;
  - DISCORD WEBHOOKS, TEST tools and the map snapshot stay PC-only.

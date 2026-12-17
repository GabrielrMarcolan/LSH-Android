# LSH Android — README-DEV

Build, test and architecture notes. The player-facing page is [README.md](README.md); where the project stands: [STATUS.md](STATUS.md).

Phone companion app for the LSH tabletop campaign console (Expo / React Native). The phone never holds a PostgreSQL login: it joins a game hosted by the GM's PC through an invite QR code (no secret in it), logs in with a normal LSH user, and talks to the PC's phone API over Tailscale. Stage 1 gives the app skeleton: saved games, joining by QR, five tabs, in-app and background notifications sent from the PC, and session revoke.

## Install

1. Copy `dist/LSH-Android-0.11.0.apk` (or the committed test copy, `teste/LSH-Android-0.11.0.apk`) to the phone (USB, Drive, etc.) and tap it.
2. Allow installing from that source when Android asks.
3. Stage 1 APKs are debug-signed. Release signing (`keys/`, a release keystore) is created with the first release, and only then can updates install over the old app while keeping data.

## Joining a game

1. PC (dev build): CHOOSE DATABASE > pick the game > PHONES... > allow > APPLY. A QR code shows.
2. Phone (Tailscale on): JOIN A GAME > SCAN QR > log in with an LSH user.

## Development

```bash
npm install
npm test
npm run typecheck
```

## Building the APK on Windows

Adapted from Nox. This PC needs workarounds for Windows paths and 8 GB RAM:

1. No spaces in the build path: build from a mirror at `C:\nb\lsh-android`, with the SDK at `C:\Android\Sdk`.
2. The ninja shipped with SDK CMake 3.22.1 ignores long paths; it was replaced with ninja 1.12.1 (see Nox).
3. One Gradle worker, in-process Kotlin.

Steps (edit sources only in `android-app`; the mirror is scratch):

```bat
rem Absolute /XD paths: a bare "android" would also skip modules\lsh-link\android (the Kotlin sources).
set SRC=%USERPROFILE%\Desktop\lsh\android-app
robocopy "%SRC%" C:\nb\lsh-android /E /XD "%SRC%\node_modules" "%SRC%\android" "%SRC%\.expo" "%SRC%\dist" "%SRC%\modules\lsh-link\android\build"
cd C:\nb\lsh-android
npm install
npx expo prebuild -p android --clean
echo sdk.dir=C:/Android/Sdk> android\local.properties
cd android
gradlew.bat assembleRelease --no-daemon --max-workers=1 -Dorg.gradle.jvmargs=-Xmx1536m -Pkotlin.compiler.execution.strategy=in-process -Porg.gradle.parallel=false -PreactNativeArchitectures=arm64-v8a
```

Use `/E`, not `/MIR`: `/MIR` would delete the generated `android/` folder. Output: `android/app/build/outputs/apk/release/app-release.apk`; copy it to `dist\LSH-Android-X.Y.Z.apk` (`dist/` is git-ignored). A Kotlin compile alone takes several minutes.

## Releasing

- **Stable** (every phone updates by itself): build the APK (above) so `teste\LSH-Android-X.Y.Z.apk` exists, X.Y.Z being `expo.version` in `app.json`; optionally write `release-notes.txt` here (short, in Portuguese, for players); commit AND push to GitHub first (the script tags the remote `main` with `--target main`); run `tools\publish-release.bat`. It checks the version format, that the APK's own package is `com.lsh.databank` and versionName equals X.Y.Z (aapt2 from the Android SDK build-tools), and that the tag does not exist yet, asks Y/N, then runs `gh release create vX.Y.Z --latest` on `GabrielrMarcolan/LSH-Android` with the APK as `LSH-Android-X.Y.Z.apk`. The app reads releases/latest, so only a `--latest` release is ever offered. Set `LSH_RELEASE_DRY_RUN=1` to print the `gh` command and create nothing.
- **Order**: if the phone release needs a newer LSH on the GM's PC (a higher API level), publish the PC release first; a phone that updates before the PC retries every 10 minutes (HTTP 426) and recovers by itself once the PC is updated.
- **Test build**: never through the script. `gh release create vX.Y.Z-test1 teste\LSH-Android-X.Y.Z.apk --repo GabrielrMarcolan/LSH-Android --prerelease`; no update check sees a prerelease.

## Stage 1 checklist

Run on the phone with Tailscale on, against a **dev** hosted game, never the live one. Fill in the Result column.

| # | Step | Result |
|---|------|--------|
| 1 | Install the APK; open it; SAVED GAMES is empty. | |
| 2 | On the PC (dev build): CHOOSE DATABASE > dev game > PHONES... > allow > APPLY > QR shows. | |
| 3 | Phone: JOIN A GAME > SCAN QR > login with a dev user > five tabs show. | |
| 4 | PC: the session appears in PHONES...; SEND TEST NOTIFICATION > in-app banner on the phone. | |
| 5 | Phone: MAIS > BACKGROUND NOTIFICATIONS on > close the app (swipe away) > PC: SEND TEST NOTIFICATION > Android notification arrives; tapping it opens LSH. | |
| 6 | Phone Tailscale off > tap the game (or RETRY) / reopen > the "Can't reach the GM's PC..." message. | |
| 7 | PC: REVOKE the phone's session > the phone goes back to login. | |
| 8 | Reboot the phone > without opening LSH, PC: SEND TEST NOTIFICATION > notification arrives. | |
| 9 | Reboot the GM's PC with a phone in background mode > after LSH starts, SEND TEST NOTIFICATION still arrives on the phone. | |
| 10 | Phone: MAIS > SIGN OUT, then sign in again > no old notification banner reappears. | |

Test the PC side with the packaged dev build (installer) too, not only from source, including that uninstalling LSH stops the phone service.

## Stage 2 checklist

Run on the phone (0.2.0, Tailscale on) against a **dev Motus** game hosted on the PC (phones refuse D&D games), never the live one. Install over 0.1.1 (same signature, keeps the saved games). Fill in the Result column.

| # | Step | Result |
|---|------|--------|
| 1 | DM from the PC > the phone shows a banner in the app. | |
| 2 | Same with the app closed > Android notification arrives > tapping it opens that DM. | |
| 3 | Phone sends a message > it appears on the PC within 2 s. | |
| 4 | Phone creates a group > the PC sees it. | |
| 5 | Phone sends a photo > the PC shows a thumbnail and the photo opens. | |
| 6 | PC sends a file > it opens on the phone. | |
| 7 | Reactions both ways (phone to PC, PC to phone). | |
| 8 | Typing indicator shows both ways. | |
| 9 | Phone leaves a group > it disappears from the phone's list. | |
| 10 | PC user shows the online dot on the phone; the phone user shows online on the PC. | |
| 11 | Notifications list opens > MARK ALL READ clears it. | |
| 12 | Phone Tailscale off, then on > the chat catches up with no duplicate messages. | |

## Stage 3 checklist

Run on the phone (0.3.0, Tailscale on) against a **dev Motus** game hosted on the PC, never the live one. Install over 0.2.0 (same signature, keeps the saved games). Fill in the Result column.

| # | Step | Result |
|---|------|--------|
| 1 | Open my ficha from the phone: the sheet shows the same data as the PC. | |
| 2 | Tap +/- on VIDA and FV: the PC shows the new values. | |
| 3 | ROLL an attribute: the result shows on the phone and in Discord. The roll reaches Discord only while the GM's LSH is open and signed in as GM, as with PC player rolls (events older than 15 minutes are dropped). | |
| 4 | Edit the sheet as a player: it becomes a request, not a direct change. | |
| 5 | The GM accepts the request on the PC: the phone updates and a notification arrives. | |
| 6 | Send a NEW FICHA request: the GM sees it on the PC. | |
| 7 | Mark a ficha as PRINCIPAL (star): it becomes the main one on the PC too. | |
| 8 | PIN PICTURE: the picture shows on the PC's battle map. | |
| 9 | WHY THESE NUMBERS matches the PC's breakdown. | |

## Stage 4 checklist

Run on the phone (0.4.0, Tailscale on) against a **dev Motus** game hosted on the PC, never the live one. Install over 0.3.0 (same signature, keeps the saved games). The PC must run the 11.0.20-dev code with phone API level 4 (a 0.4.0 phone against an older PC service says the versions differ). Fill in the Result column.

| # | Step | Result |
|---|------|--------|
| 1 | The arsenal balances (resources, credits) match the PC's RESOURCES page. | |
| 2 | Add an item to the cart, then remove it: line totals, the cart total and NOT ENOUGH match the PC. | |
| 3 | BUY into the star (main) ficha: the item shows in the ficha's inventory and the balances drop, on the PC too. | |
| 4 | BUY over budget is refused with the PC's message. | |
| 5 | Inventory: EQUIP, USE, DONATE, STORE and TAKE (storage) each work, and the PC shows the change. | |
| 6 | Research: open a tree, START a node (with a choice when it asks for one): balances and the node state match the PC. | |
| 7 | A change made on the PC (arsenal, inventory, research) shows on the phone within 2 s, and the other way round. | |

## Polish 1 checklist (0.4.1)

Install 0.4.1 over 0.4.0 (same signature). The PC side needs ProjectConsole at `32652c1` or later (dev). Fill in the Result column.

| # | Step | Result |
|---|------|--------|
| 1 | The app icon on the home screen is the LSH logo (not Nox's). | |
| 2 | The bottom tabs show icons (chat, ficha, map, battle, more); the active one is green. | |
| 3 | ARSENAL, cart, INVENTÁRIO and STORAGE rows show item icons in coloured tiles. | |
| 4 | Phone: open a chat, lock the phone; PC: send a message to it > an Android notification arrives; PC shows it unread for the phone user; unlock and look at the chat > it becomes read. | |
| 5 | PC: open a chat in MESSENGER, click another window; phone: send a message > PC toast + taskbar flash, the chat stays unread; click back into LSH > it becomes read. | |
| 6 | Phone: sign in with a second account in the same game (ADD ANOTHER ACCOUNT) > MAIS > SWITCH ACCOUNT > tap the first account > no password asked; chats and fichas are that account's. | |
| 7 | PC: PHONES... > REVOKE one account's session > on the phone, tapping that account asks for its password; the other account still opens without one. | |
| 8 | Long-press an account in the picker > FORGET > it disappears; signing in again works. | |

## Stage 5 checklist (0.5.0, map)

Against a dev **Motus** game hosted on the PC, with a map image and some plots, an active operation, and the phone user as an attendee. Fill in the Result column.

| # | Step | Result |
|---|------|--------|
| 1 | MAPA shows the map image and the territories in the same places as on the PC; pinch and drag move it; +/− and the centre button work. | |
| 2 | A plot the player hasn't revealed shows nothing more than on the player's PC view. | |
| 3 | Tap a plot > its panel shows owner/intel/mission as on the PC; tap empty map > the selection clears. | |
| 4 | The action list shows the same costs as the PC (change CONQUER's cost in the GM's Settings > both update). | |
| 5 | MANUAL RECON / CONQUER / DEFEND (asks if it succeeded) / EXTRACT from the phone > BP and the map change on the PC within 2 s; a conquest is posted to Discord once. | |
| 6 | Not an attendee > REQUEST TO JOIN; the GM accepts on the PC > the phone updates. LEAVE works. | |
| 7 | ACTION LOG matches the PC's. | |
| 8 | Change the map image on the PC > the phone shows the new one; reopening the app doesn't download it again. | |

## Stage 5 squads + Stage 6 checklist (0.6.0, squads and battle)

Against a dev **Motus** game hosted on the PC (ProjectConsole 11.0.20-dev, phone API level 6), with an active operation, the phone user's ficha in it, and a battle the GM starts on the PC. Install 0.6.0 over 0.5.x (same signature). Fill in the Result column.

| # | Step | Result |
|---|------|--------|
| 1 | MAIS > ESQUADRÕES shows the operation's squads as on the PC; a change on the PC shows on the phone within 2 s. | |
| 2 | GM starts a battle on the PC > the phone gets "BATTLE STARTED"; tapping it opens BATALHA. | |
| 3 | BATALHA shows the board as the player's PC view: tiles, walls, doors, water, cover, fog, pins with pictures; no enemy HP numbers, no hidden pins. Pinch, drag, +/− work; a tap hits the right cell. | |
| 4 | Turn order strip matches the PC; the active pin is highlighted. | |
| 5 | When the turn passes to the phone's pin with the app closed > Android notification "Sua vez: <pin>"; tapping it opens BATALHA. | |
| 6 | ROLL INITIATIVE (when the PC asks for it) > the roll shows on the PC. | |
| 7 | MOVE > the highlighted cells match the PC's for the same pin > tap one > the pin moves on the PC. Out of turn > asks first, then the GM gets a request. | |
| 8 | ATTACK > pick an attack > aim > the preview cells/targets match the PC's > CONFIRM > the result and the log match the PC. | |
| 9 | GM attacks the phone's pin > "Reaja: ..." notification (a hidden attacker shows as "?") > the reaction window offers ESQUIVA / BLOQUEIO / CONTRA-ATAQUE as on the PC > the answer applies on the PC. | |
| 10 | DASH, AURA, REFORÇO, USAR PERK, ROLL and saves work and show on the PC; a refused action shows the PC's message. | |
| 11 | GM ends the battle (or deletes the phone's pin) while BATALHA is open > the screen says so and shows "no battle", no crash. | |

## Stage 7a checklist (0.7.0, documents)

Against a dev **Motus** game hosted on the PC (ProjectConsole 11.0.20-dev, phone API level 7), with documents of several clearances and divisions, one admin user and one player of low clearance. Install 0.7.0 over 0.6.0 (same signature). Fill in the Result column.

| # | Step | Result |
|---|------|--------|
| 1 | MAIS > DOCUMENTOS opens the list; it shows the same documents the PC shows for that user. | |
| 2 | Search by title and by text; filter by type: the list narrows and comes back when cleared. | |
| 3 | Open one document: title, type, clearance, division and body match the PC. | |
| 4 | NEW DOCUMENT of each typed form (GENERAL / PERSONNEL / EXPERIMENT / MISSION / REPORT) with the PC's extra fields > it shows on the PC. | |
| 5 | FROM TEMPLATE: pick a template, fill its fields > saved. Leave a required field empty > the PC's message shows and nothing is saved. Pick two templates quickly: each form keeps its own template's fields. | |
| 6 | EDIT a document on the phone (title, clearance up to your own, created at, body) > the PC shows the change. | |
| 7 | EDIT on the phone while the PC saves the same document > saving on the phone gives the PC's notice, and the PC's version is in VERSION HISTORY. | |
| 8 | DELETE a document > it leaves the list. As admin: TRASH shows it > RESTORE brings it back. A non-admin has no TRASH, and a restore for a non-admin is refused. | |
| 9 | As admin: VERSION HISTORY of an edited document lists the old versions. | |
| 10 | As a low-clearance player: a document of higher clearance or another division is not in the list, and opening, editing or deleting it by any route says "Document not found or access denied." (same text as for a missing one). | |
| 11 | TEMPLATES shows for clearance 4+ and admins only: NEW, EDIT and DELETE work, and the PC's checks (every field) refuse bad input. | |
| 12 | Keep DOCUMENTOS open: the PC (or another phone) creates, edits or deletes a document > the list updates within a few seconds. | |

## Stage 7b-1 checklist (0.8.0, GM area: people, economy, catalogs)

Against a dev **Motus** game hosted on the PC (ProjectConsole 11.0.20-dev, phone API level 8, versionCode 10), with one admin, one clearance-4 manager (AGENT accounts below it), one plain agent, an arsenal with a few items, an item type with a bonus, a ficha, and a research tree. Install 0.8.0 over 0.7.0 (same signature). A 0.8.0 phone against an older PC service says the versions differ. Fill in the Result column.

| # | Step | Result |
|---|------|--------|
| 1 | MAIS > GM shows for the admin and for the clearance-4 manager, not for the agent. The manager sees USERS only; the admin sees USERS, ECONOMY, ARSENAL CATALOG, ITEM TYPES and the rest. | |
| 2 | Create a user (name, rank, clearance, grade, password) > it shows in the PC's ADMINISTRATION. A blank password and a password that is too short are refused with the PC's text and nothing is created. | |
| 3 | Edit that user (rank, clearance, grade, a new password) > the PC shows it. As the manager, giving clearance or grade above their own, or editing an admin, is refused with the PC's message and nothing changes. | |
| 4 | Deactivate a user who is signed in on another phone > that phone is signed out at once (its next request is refused; the live socket closes at the next session recheck). | |
| 5 | The user's phones list shows its sessions; REVOKE one > that phone goes back to login. An already revoked or other-game session answers "That phone session is no longer available." | |
| 6 | ECONOMY: balances match the PC's RESOURCES page. ADJUST (signed amount + reason) > the PC shows the new balance and the history line. A refusal (zero amount, no reason, out of range) shows the PC's message and changes nothing. | |
| 7 | ARSENAL CATALOG: NEW item, EDIT and DELETE work and the PC shows them. The ACCESS RULES (tier > credit grade) and the grade x tier limits save. The suggested price shown is the PC's. | |
| 8 | ITEM TYPES: the kind and slot chips are the server's (slot only for EQUIPAMENTO); NEW hides the kinds that need an attack or effect (ARMA, CONSUMÍVEL); the spec shows read-only with "Attack, bonus and use details are edited on the PC."; renaming an existing type keeps its bonus and attack (check on the PC). | |
| 9 | On a player's ficha (admin): GIVE an item and REMOVE one from the inventory > the PC shows the change. | |
| 10 | RESEARCH GM: GRANT a node that asks for a choice (the phone asks first, options from the server), REVOKE a node, EDIT a node > the PC shows each. | |
| 11 | While an edit screen is open on the phone, the PC deletes that arsenal item or item type (or the account becomes unavailable) > SAVE goes back to the list with the PC's message, no crash. | |
| 12 | Airplane mode (or Tailscale off) during a SAVE, ADJUST or DELETE > an error shows ("Could not reach the PC." or the PC's text); turn it back on and retry once, the change is not applied twice. | |

## Stage 7b-2 checklist (0.9.0, GM battle on the phone)

Against a dev **Motus** game hosted on the PC (ProjectConsole 11.0.20-dev, phone API level 9, versionCode 11), with one admin, one plain player with a ficha, a second phone (or the PC) for the player view, and a few NPC pins. Install 0.9.0 over 0.8.0 (same signature). A 0.9.0 phone against an older PC service says the versions differ. MAIS > GM > BATTLE. Fill in the Result column.

| # | Step | Result |
|---|------|--------|
| 1 | SESSIONS: NEW SESSION (title, columns, rows; the PC's limits apply) > it shows on the PC. RENAME and RESIZE > the PC shows it. DELETE (asks first) > it leaves the list and the PC. Opening a session from the notification still lets you RENAME/RESIZE. | |
| 2 | START BATTLE, NEXT TURN, ROLL MISSING (initiative), END BATTLE (asks first): each button works only in the phase the PC allows, and the PC shows the same state. | |
| 3 | PAINT: pick brushes (terrain and the GM's terrains) and tap cells > the PC board shows them. | |
| 4 | FOG: turn it on and off, REVEAL/COVER all, REVEAL/COVER cells > the PC and the player's phone follow. | |
| 5 | DOOR: place a door (size and orientation), tap it to open and close > the PC shows it. | |
| 6 | BACKGROUND: PICK IMAGE (a big photo works), opacity - and +, REMOVE > the PC shows it. | |
| 7 | + ADD PIN: NPC (kind, copies, numbering) and a pin linked to a ficha (HP and owner come from the ficha) > the PC shows them. | |
| 8 | EDIT a pin (name, kind, HP, move speed, hidden) > only the fields you changed are saved. A pin with a ficha does not send HP. | |
| 9 | Quick HP and FV +/-1 on a pin > the PC shows it. | |
| 10 | CONDITIONS: ADD CONDITION (choice, rounds, origin none / a pin / text), ROLL SAVE, REMOVE, then SAVE > the PC shows the same list. | |
| 11 | HIDE and REVEAL a pin > the player's phone loses and gets the pin. | |
| 12 | FOLLOW / CARRY WITH another pin: pick pin A selected, B in the chip row > "A follows B" and "A carries B" act on A (not on B). Then A: stop following and A: put down work on A. | |
| 13 | MOVE a pin (select it, tap a cell) > the PC shows it. A door tap with a pin selected moves the pin. | |
| 14 | DELETE a pin (asks first) > it leaves the map; any open panel or form for it closes. | |
| 15 | NPC ATTACKS on a pin without a ficha: NEW ATTACK, EDIT, DUPLICATE (long press), DELETE > the PC shows each. The shape is not editable ("Edit the shape on the PC."). | |
| 16 | Edit an attack on the phone while the PC changes the same attack > the phone says "That attack changed on the PC. Reopen the pin." and nothing is overwritten. | |
| 17 | AIM: tap an attack, tap a cell > HITS shows the targets (a single-target attack: check the target is the pin you tapped); CONFIRM > FIRE; the PC shows the result. | |
| 18 | ROLLS for a pin with a ficha: ROLL attributes, ROLL D20 and ATTACK (aim) > the roll goes to Discord as on the PC. | |
| 19 | REQUESTS & REACTIONS: a player asks for an action. ACCEPT with an amount, DENY, then several requests: ACCEPT ALL and DENY ALL (a request already answered is skipped). | |
| 20 | REACTION PICKER: a player is attacked by an NPC (or an ally) > pick the option, dice, strike-back amount and perks ticks as on the PC. | |
| 21 | A request with no total yet (not rolled) does not break the requests panel. | |
| 22 | TERRAIN TYPES: NEW, EDIT (name, colour swatches), DELETE > the PC brush list shows them. CONDITION TYPES: NEW, EDIT, DELETE > the condition choices change. | |
| 23 | A new request or reaction sends the admin a notification (in Portuguese); tapping it opens the session on the PIN tab (REQUESTS shows the count). | |
| 24 | A player's BATALHA tab shows the battle background (under the tiles, same opacity). A player and a clearance-4 manager have no BATTLE entry; their routes answer 403. | |
| 25 | While the phone has a session open, the PC changes pins, tiles and requests > the phone board refreshes live; open session deleted on the PC > the phone goes back and says why. | |

## Stage 7b-3 checklist (0.10.0, GM map, operations, campaign and audit log on the phone)

Against a dev **Motus** game hosted on the PC (ProjectConsole 11.0.20-dev, phone API level 10, versionCode 12), with one admin, a clearance-3 user, a clearance-2 user, one plain player in the operation, and a second phone (or the PC) for the player view. Install 0.10.0 over 0.9.0 (same signature). A 0.10.0 phone against an older PC service says the versions differ. Map: MAPA tab as admin. Operations, campaign: MAIS > GM. Audit log: MAIS. Phone routes added: `gm/map*`, `gm/operation*`, `gm/campaign/*`, `GET audit` (palette delete is `DELETE gm/map/colors/{id}`, not `{color}` as the plan said). Fill in the Result column.

| # | Step | Result |
|---|------|--------|
| 1 | MAPA as admin: GM VIEW shows every plot with the real owners and unrevealed plots. VIEW AS PLAYER shows what the PC's player view shows (first attendee by name). A plain player sees the normal map. | |
| 2 | Tap a plot: the sheet lists the PC's entries. SET OWNER to LSH > the phone asks "Post the capture to Discord?" > the PC shows the owner, and Discord gets the post only if you said yes. Setting the same owner again does not post twice. | |
| 3 | RENAME, COLOUR (palette chips, `#RRGGBB`, ADD TO PALETTE, remove a swatch): the PC shows them. A colour on a plot not owned by LSH is refused with the PC's note. | |
| 4 | NEIGHBOURS: tick and untick other plots > the PC shows the manual neighbours. | |
| 5 | DELETE a plot (asks first) > it leaves the map and the PC. Another phone with that plot open goes back and says why. | |
| 6 | BATTLE MAP on a plot with a mission > a battle session appears in MAIS > GM > BATTLE. Plots without a mission have no entry. | |
| 7 | GM ACTIONS (conquer, defend, extract, manual recon) as yourself and as an NPC (the NPC chips show even while you attend the operation). A conquest of LSH is announced on Discord without a toggle. | |
| 8 | COMPLETE MISSION on a mission plot with a new territory name (the button stays disabled with an empty name; the PC would keep the current name). The PC shows the result. | |
| 9 | DRAW: tap 3 or more vertices on the map, UNDO POINT, CLEAR, SAVE > a new plot with the next free name. Fewer than 3 points cannot be saved. | |
| 10 | EDIT BOUNDARY on a plot (starts empty; redraw it all) > the PC shows the new shape. A bad shape shows the server's text. | |
| 11 | UNDO after a rename, a colour, an owner change and a boundary edit puts each back. UNDO after a GM action (conquer, complete mission) has nothing to undo (BP stays spent, as on the PC). Neighbours and delete are not undoable. | |
| 12 | While the phone has an edit open, change the same plot on the PC > the phone's UNDO does not overwrite the PC's newer change. | |
| 13 | MAP IMAGE: pick a big photo (re-encoded under the limit) > the PC and the players' map show it. | |
| 14 | FIND: type part of a plot name > the list narrows; tap a result to open it. | |
| 15 | OPERATIONS: with a blocker (an operation already active) START OPERATION shows the PC's blocker text first and cannot start. Without one, fill the form (leader, members, settings), START > the PC shows it and the briefing reaches Discord. A failed briefing says so but the operation stays started. Refresh the form (a user is activated on the PC) before tapping START > the leader that starts is the one shown. | |
| 16 | CLOSE OPERATION (asks "Close the operation?") > the PC shows it closed. JOIN REQUESTS: a player asks, APPROVE and REJECT > the player's phone and the PC follow. | |
| 17 | CAMPAIGN: change settings, SAVE (only changed ones are sent; an empty field is refused with "<label> must be a whole number."). NPC POINTS: SET a balance. GOVERNMENT INTERVENTION asks first. VIEW ACTIVE PLACEMENTS answers at once ("No active placements." when empty). | |
| 18 | MISSION BANK: NEW (BASICS, DETAILS, ENEMIES & REWARDS), EDIT (enemies preselected), DELETE ("Remove this mission from the bank?") > the PC bank agrees. | |
| 19 | ENEMY REGISTER: NEW, EDIT, DELETE ("Delete this registry entry?") > the PC register agrees. | |
| 20 | AUDIT LOG in MAIS: as admin it shows the log, newest first (empty: "No audit entries."). As the clearance-3 user it shows the same, with the PC's masking. As the clearance-2 user the entry is hidden. | |
| 21 | A plain player and a clearance-4 manager: every `gm/map*`, `gm/operation*` and `gm/campaign/*` route answers 403, and the entries are not shown. | |
| 22 | Airplane mode during a SAVE or SET OWNER > an error shows; retry once when back, nothing is applied or posted twice. | |

## Stage 7c checklist (0.11.0, bug sweep and the last PC-only tools)

Against a dev **Motus** game hosted on the PC (ProjectConsole 11.0.20-dev, phone API level 11, versionCode 13), with one admin, one plain player with a ficha, a second phone (or the PC) for the player view, and a second dev GM game for step 17. Install 0.11.0 over 0.10.0 (same signature). A 0.11.0 phone against an older PC service says the versions differ. Phone routes added: `gm/discord`, `me/discord*`, `attack-form`; `client_id` on chat sends; live event `campaign`. Fill in the Result column.

| # | Step | Result |
|---|------|--------|
| 1 | Crash screen: after a crash (or with a crash file in place) the next start shows "LSH closed unexpectedly last time." with the text. COPY puts the text in the clipboard (shows COPIED); CONTINUE clears it and it does not come back. | |
| 2 | 403 back-off: block the phone on the PC (network refused, HTTP 403) > the background service waits longer between tries (30 s, 60 s, 2 min, then 5 min), and connects again once allowed. | |
| 3 | Two chats notify while the app is closed > tapping each notification opens its own chat, not the newer one. | |
| 4 | The same error twice in a row (for example a failed action with the PC off) > the toast shows again and its timer restarts the second time. | |
| 5 | GM BATTLE: select a pin, then tap a door > the door toggles, the pin does not move. | |
| 6 | Paint and fog taps in quick succession are all applied (none dropped). | |
| 7 | A player asks for something in battle > the GM's notification opens the session on the REQUESTS tab, also from a closed app. | |
| 8 | CAMPAIGN settings: type in a field, change a different setting on the PC > your typed text stays; the other field updates. | |
| 9 | MISSION BANK: change the mission on the PC, then EDIT and SAVE on the phone > the error shows inside the form (or the form closes if the mission is gone). | |
| 10 | Live refresh: with CAMPAIGN, ECONOMY, ARSENAL CATALOG and ITEM TYPES open, change the same data on the PC > each screen updates without reopening. | |
| 11 | Attack shape editor: on an NPC attack (GM BATTLE > pin > attack) and on a ficha die. ON/OFF, TYPE chips fill the preset, steppers and chips follow the PC's AttackDialog, ALL OPTIONS. SAVE > the PC shows the same shape. Rename the die > the shape is kept; OFF > the die has no attack. | |
| 12 | MAIS > GM > DISCORD WEBHOOKS: each channel shows SET or NOT SET and never the URL. Type a URL, SAVE; CLEAR clears only that channel; SAVE AND SEND TEST shows the PC's result text. A failed save keeps the error and re-reads the state. A non-admin has no entry. | |
| 13 | LINK DISCORD (FICHA tab, any player): GET CODE > type `!vincular <code>` on Discord > the status flips to linked within a few seconds; UNLINK > unlinked (the PC agrees). A second code cancels the first. | |
| 14 | CAMPAIGN > ADD NPC: a name and a balance > the NPC appears in NPC POINTS and on the PC. | |
| 15 | Documents: edit a template and change its name, SAVE > a new template under the new name, the old one stays, with the note "Saving under a new name creates a copy.". | |
| 16 | Send a chat message with the PC slow or the phone offline, let it time out, retry > it is stored once. | |
| 17 | Two GM games hosted on the PC: set different webhooks in each (DISCORD WEBHOOKS) > each game keeps its own, and a capture or briefing posts to its own. | |

## Polish 2 checklist (0.13.0, new look and themes)

Test build only (`teste/LSH-Android-0.13.0.apk`, install by hand; no GitHub release). Visual only: nothing the phone sends or computes changed, API stays 11, no PC change. The look is the GM's pick "B, clean modern" (mockup: `dist/polish2-mockup.html`, option 1). Emulators can't run the app on the dev PC, so this list is what to look at on a real phone. Do steps 1–4 once with the normal font and once with Android's largest font size.

| # | What to look at | OK? |
|---|---|---|
| 1 | Every tab and pushed screen: big title, "‹ Back" below the status bar (not under it), rounded cards, pill buttons, nothing cut off at the right edge. | |
| 2 | Chat: open a conversation; the composer's "+" and "Send" show whole words. | |
| 3 | Arsenal with an item in the cart: the − / + buttons. FICHA > EDIT > a custom die: the qualitativo/quantitativo pills. | |
| 4 | FICHA tab as a player: the two top buttons (casing reads well), a downed character row is red with a dot; the ficha's VIDA / FORÇA DE VONTADE bars with − / +. | |
| 5 | Battle, REACT prompt with counter dice: the picked die is clearly marked. USAR PERK: the picked perk and target are marked. MOVE / ATTACK show as active. | |
| 6 | Battle board, two adjacent pins with conditions, one waiting to roll initiative: names and condition tags have a dark backing, the yellow d20 badge stays readable, the backings don't hide the neighbour's HP bar too much. Zoomed in and zoomed out. Is the label size right? | |
| 7 | Battle "me" box: VIDA and FV meters (VIDA turns yellow/red when low), the turn strip shows HP without cutting it. Map: territory names and plates have a dark backing over the map image. | |
| 8 | Documents > NEW FROM TEMPLATE: the tapped template is marked. As GM, MAIS > GM > ENEMY REGISTER: the picked enemy is marked. | |
| 9 | MAIS > THEME: tap Monochrome > "Close and reopen LSH to apply."; reopen > the whole app is grey/white, primary buttons readable. Same with Amber Terminal. Tap the current theme again > no note. Back to Classic Green. | |
| 10 | Toasts (a refused action, a saved change) and the in-app banner (a chat message from another screen): rounded, coloured left edge, tap to dismiss. | |
| 11 | Loading, empty and error screens (e.g. Tailscale off, then RETRY): same look everywhere. | |
| 12 | Crash text, the LINK DISCORD code and the battle log stay in a fixed-width font. | |

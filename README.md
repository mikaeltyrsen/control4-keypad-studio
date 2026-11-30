# Control4 Keypad Studio

A first local implementation based on `reference/prototype.html`, packaged as a Home Assistant app with Ingress. Plain JavaScript, Node 22.15+ (Node 24 recommended), no npm runtime dependencies or build step.

## Status

Implemented: neutral light interface with searchable dropdowns; ivory beveled keypad overview with day/night preview; drag-and-drop single/double/triple-height caps; bottom split down/up pair; two to seven independent inputs; saved button tray; independent single/double/triple/hold/hold-release/tap-release actions; entity discovery and selection; custom service/data; step dimming and volume controls; independent side/text preview colors and brightness; explicit LED-slot calibration and timed identification; live event learning; automatic drafts with browser recovery/import/export; generation and API saving of one normal automation per keypad; backup before updates; read-back and stale-edit protection.

**The local preview is not connected to Home Assistant.** Home Assistant MCP was used for read-only research, including the real event entity, event history, device registry, installed blueprint and its existing automation. That MCP connection is not an app credential. No existing blueprint or automation was modified. The app's live API path and generated automation still need installation and hardware acceptance testing.

## Does Studio need to stay running?

No. Studio discovers devices, edits settings, learns input events and saves a native Home Assistant automation. Once saved and enabled, Home Assistant runs the actions and LED feedback without Studio. Keep Home Assistant, MQTT, Zigbee2MQTT and the Control4 extension running. Restart Studio when you want to edit or verify the keypad.

## Build the physical layout

Every dropdown has a filter at the top. Type to narrow the options, use arrow keys and Enter to choose, or Escape to cancel.

Drag single, double or triple-height buttons onto the plate. Use the grips to reorder them. While dragging, the plate shows the proposed arrangement in gray, with a full-size **Drop here** placeholder. Hover over the upper or lower half of a button to insert before or after it. Release to commit, or press Escape to cancel. The bottom down/up pair contains two independently configurable inputs with no lighting. Select either half to set its actions and targets; volume and dimming actions work with single presses or repeated hold reports.

To make room for a larger cap, move another cap to the tray, then change the selected button's size. Tray pieces retain their labels, actions, colors and brightness but do not participate in the generated automation. **Delete button** in the editor or **Delete** in the tray removes a piece and its settings entirely; **Delete pair** removes both split inputs. Hardware calibration is retained. Deletions autosave to the draft; use **Apply automation** after completing the layout to update Home Assistant. Physical input and output-slot mappings belong to the keypad, not the tray pieces. Restore them by dragging or clicking **Place**. Arrow controls provide a keyboard alternative to dragging. Moving Relax to a mapped destination makes that destination trigger Relax after you apply the automation. Local drafts can be incomplete; automation generation requires a full plate and verified mappings.

The **Day / Night** switch changes the simulated ambient lighting around the keypad so you can judge the label and indicator colors. It does not change saved colors or brightness, schedule day/night behavior, or send anything to the device. The editor remains in light mode.

Older drafts migrate automatically: their fitted input and LED mappings become keypad hardware calibration at their current positions. Parked pieces retain behavior without carrying stale wiring into a different position. Export settings to back up both the fitted layout and tray.

![Keypad layout editor](docs/preview.jpg)

## Keypad hardware setup

Open **Keypad setup** (also available beside the layout). **Identify fitted inputs** walks through the current physical positions in order, skipping ones already mapped. Press the highlighted position once; calibration uses raw `button_id`, independently of designed labels. Select a position to remap it or assign/test its side and text output slots. Clear an incorrect input mapping before reassigning its wire to another fitted position. Split down/up inputs have no lighting.

The hardware map is saved per keypad, separately from button labels, actions, colors and brightness. It survives moves, tray operations, cleared layouts and app restarts. **All sizes and positions** exposes the 17 possible footprints across the 37 supported layouts. Each footprint remembers its calibration, so returning to it requires no new learning.

Changing to a previously unmapped size/position requires identifying that footprint before applying. The device cannot report its fitted keycaps; six observed presses do not establish every alternative cap's input and LED geometry. The source comments describe a double cap using its top slot, but do not provide a verified routing table for all cap sizes and independent side/text outputs. Studio deliberately does not extrapolate unknown mappings. Match the real keycaps to the size/position being calibrated. Live wire evidence is kept outside editable/importable drafts in Studio's data directory.

![Keypad hardware setup](docs/setup-preview.jpg)

## Automatic draft saving

Every edit is immediately checkpointed in this browser, then saved to Studio after a short pause (about 400 ms). Selecting a keypad opens its latest draft, and reopening Studio remembers the last keypad. **All changes saved** means the app has confirmed the write to its persistent data directory. Layout, tray, labels, actions, mappings and feedback settings are included. Unfinished custom JSON is also kept in the draft, but cannot be applied to HA.

If a request fails, Studio keeps the browser recovery copy and retries. Reopening restores pending edits; a revision check prevents overwriting a different version saved by another editor. Conflicts offer **Keep these edits** or **Use saved version**, preserving a browser recovery copy before either choice. If browser storage is unavailable, Studio shows a save failure and warns before leaving with pending writes.

Draft autosave does not update the running Home Assistant automation. After updating Studio to 0.5.1, reapply each keypad automation to activate automatic tap timing. Use **Apply automation** after checking the configuration. If a local draft is missing, Studio can recover active settings from its existing HA automation; tray contents only live in the full draft/export. Server drafts persist in `/data` in the HA app, or `.data/` locally. Browser recovery belongs to this browser and app installation; export settings for a portable backup. UI-only selection and Day/Night preview are not part of the automation.

## Preview locally

```sh
git clone https://github.com/mikaeltyrsen/control4-keypad-studio.git
cd control4-keypad-studio
npm start
```

Open http://localhost:8099. Without credentials this is explicitly an offline preview. Controls edit real local draft data, but live discovery, learning, LED identification and HA saving are unavailable. Edits automatically save to a separate draft per keypad. Data is written to `.data/` (gitignored).

To connect locally, provide `HA_URL` and `HA_TOKEN` through your local process environment. `HA_TOKEN` must be a Home Assistant long-lived token for an administrator; do not commit it or send it in chat. A local `.env` is ignored by git and can be loaded with `node --env-file=.env keypad_studio/server.mjs`. Use:

```dotenv
HA_URL=http://homeassistant.local:8123
HA_TOKEN=YOUR_LOCAL_TOKEN
```

Tokens remain on the server; they are never included in browser responses or persisted with drafts. The local server binds to loopback and rejects other Host headers. In app mode it accepts only the Supervisor Ingress proxy. It is not intended as a publicly exposed web service.

## Install in Home Assistant OS / Supervised

Add `https://github.com/mikaeltyrsen/control4-keypad-studio` in **Settings → Apps → App store → ⋮ → Repositories**, then find and install **Control4 Keypad Studio**. Follow steps 3–8 below to start and configure it.

For a local installation without adding the repository:

1. Copy the **entire `keypad_studio/` directory** to `/addons/control4_keypad_studio/` on the HA host. Include `Dockerfile`, `config.yaml`, `server.mjs`, `lib/` and `public/`.
2. In **Settings → Apps → App store**, use the menu to check for updates. Find **Control4 Keypad Studio** under Local apps and install it.
3. Start the app, then select **Open Web UI**. Optionally enable Show in sidebar.
4. The app uses `SUPERVISOR_TOKEN` with `homeassistant_api: true`. You do not enter a token in the UI. The Docker image currently targets amd64 and aarch64.
5. Select your keypad, open **Keypad setup**, and click **Identify fitted inputs** (including each half of a split pair). Press each highlighted physical position once. Watch the raw `button_id`, not the extension's displayed button number.
6. In Keypad setup, calibrate any LED outputs: choose a numeric slot, click **Identify slot · 3 seconds**, observe which physical output flashes, then check **I observed this output**. The identify request restores the extension's prior LED state; a request accepted by HA does not prove radio delivery. Leave unproven channels unassigned. Use Overview to design labels, actions and feedback colors/brightness.
7. Generate and review the configuration. **Apply automation** creates or updates `c4ks_<IEEE>` through HA's automation configuration API, reads it back, then enables its resolved automation entity and verifies it is `on`. It does not trigger button actions as a test. Updates back up the previous configuration in `/data/`. If saving succeeds but enabling cannot be confirmed, Studio retains the saved version and reports the enable problem.
8. The existing blueprint/automation remains untouched. If the old automation is also enabled, both may respond to a press; disable the old one when ready to switch. Test each gesture and output. Generated configuration omits `initial_state`, so HA remembers your later on/off choice across restarts. Applying from Studio explicitly enables it again.

This is an app, not a HACS custom integration. Home Assistant Container installations can run the Node service alongside HA with `HA_URL`/`HA_TOKEN`; Ingress is specific to Supervisor installations.

## Repository deployment

Public repository: [mikaeltyrsen/control4-keypad-studio](https://github.com/mikaeltyrsen/control4-keypad-studio). The root `repository.yaml` makes this a Home Assistant app repository; the build context is self-contained inside `keypad_studio/`. Local app installation is also supported.

## Hardware findings and limits

See [docs/mapping.md](docs/mapping.md) for evidence and the exact event/LED contracts.

- Discovery supports Zigbee2MQTT C4-KC120277 keypads and C4-KD120 keypad dimmers, including their event entities before the first press. Update to 0.5.2 and click **Refresh devices** for newly paired KD120s. Other dimmer models are not included. The extension labels KD120 support untested; Studio still requires physical calibration and hardware acceptance testing.
- KD120 uses the extension's KC keypad input/LED implementation with a separate local dimmer. Studio does not change its `button_position_N_behaviour` settings; a factory-configured button may also toggle the wired load. Configure that behavior separately in Zigbee2MQTT if needed.
- The source's default `pairs` numbering merges raw wires 0/1, 2/3 and 4/5. Actual HA history confirms the first two pairs. Studio matches `button_id` rather than the ambiguous `button` string and does not change Zigbee2MQTT options.
- The source provides 12 individually addressable LED slots and a separate **shared** backlight. It does not prove that each physical key has independent side and text slots. Per-key text control is therefore conditional on observed hardware capability. Unassigned channels are never sent to hardware.
- Layouts fill six height units using single, double or triple-height caps, with an optional split down/up pair in the bottom unit. This covers all 37 manufacturer layouts and two to seven inputs. Down is on the left, up on the right. Geometry selects a stored physical mapping; unknown footprints remain unverified. Wire IDs 0–6 are accepted because the source supports seven board positions.
- Tap timing is automatic per button: with no configured double/triple action, Single runs on `remote_button_short_release`, immediately when the tap is released. The extension publishes this before `tap_known`; using the raw release avoids its shared-name counter. Buttons with double/triple actions use native final counts (~1.6–1.7 seconds). Later fast/known/native confirmations never repeat an immediate single. Hold and hold release stay separate. An explicit Tap release action still runs too if you configure one. Quadruple taps have no configured action in this version.
- Hold actions run per hardware hold report. Brighten/dim uses a bounded `brightness_step_pct`, with no software loop that could keep ramping after a lost release. Smooth timed ramps, alternating dim direction, day/night behavior, multi-action sequence editing and shared-backlight editing are not implemented.
- Each LED channel can watch one entity's exact `on` state or use a fixed color. Off/unknown/unavailable use its OFF color. Scene matching, aggregate target feedback and a separate fault color are not implemented.
- Arbitrary Home Assistant service data is supported as JSON; HA validates services when the automation runs. Basic target and brightness errors are caught before generation.
- The automation is fully editable in HA. Studio stores its settings in `variables.c4ks_config`. When a local draft is missing, Studio recovers those active settings automatically. Regeneration replaces generated actions; a changed config hash blocks accidental overwrites of edits made directly in HA. Backups are local JSON snapshots; restore through HA's automation editor/API, never `.storage`.

## Verification

```sh
npm test
```

55 tests cover automatic tap timing, duplicate suppression, mixed immediate/counted buttons, hold separation, keypad hardware migration, destination wire/LED routing, retained footprint calibration, persisted live evidence, automatic enable verification and failure handling, draft recovery, failed saves, edits during in-flight saves, stale-write rejection, split-pair lighting exclusion, all 37 layouts, stable identities through reorder/resize/tray operations, legacy draft migration, independent split-pair volume actions, the actual paired-name/raw-ID collision, all 36 key/gesture branches, numeric LED addressing, missing mappings, duplicate assignments, invalid dim targets, bounded hold behavior, device discovery, save/read-back, backups, and stale edits. Browser checks cover searchable dropdown filtering, keyboard selection/Escape/Tab, empty results, dynamic editor controls, mobile popup placement, day/night preview, palette dragging, reordering, tray restoration, independent split-input editing, label color, draft persistence, and offline apply gating, including editing, immediately reloading, navigating away, and returning without a Save click. Live HA automation execution and Docker/Supervisor installation have not yet been verified.

The API design follows the official [Ingress guide](https://contributors.home-assistant.io/apps/guides/ingress/), [Supervisor/Core communication guide](https://contributors.home-assistant.io/apps/guides/communication/), and [Home Assistant automation configuration endpoint](https://github.com/home-assistant/core/blob/dev/homeassistant/components/config/automation.py).

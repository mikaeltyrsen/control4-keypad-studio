# Control4 Keypad Studio

A first local implementation based on `reference/prototype.html`, packaged as a Home Assistant app with Ingress. Plain JavaScript, Node 22.15+ (Node 24 recommended), no npm runtime dependencies or build step.

## Status

Implemented: neutral light interface with searchable dropdowns; ivory beveled keypad overview with day/night preview; drag-and-drop single/double/triple-height caps; bottom split down/up pair; two to seven independent inputs; saved button tray; independent single/double/triple/hold/hold-release/tap-release actions; entity discovery and selection; custom service/data; step dimming and volume controls; independent side/text preview colors and brightness; explicit LED-slot calibration and timed identification; live event learning; automatic drafts with browser recovery/import/export; generation and API saving of one normal automation per keypad; backup before updates; read-back and stale-edit protection.

**The local preview is not connected to Home Assistant.** Home Assistant MCP was used for read-only research, including the real event entity, event history, device registry, installed blueprint and its existing automation. That MCP connection is not an app credential. No existing blueprint or automation was modified. The app's live API path and generated automation still need installation and hardware acceptance testing.

## Does Studio need to stay running?

No. Studio discovers devices, edits settings, learns input events and saves a native Home Assistant automation. Once saved and enabled, Home Assistant runs the actions and LED feedback without Studio. Keep Home Assistant, MQTT, Zigbee2MQTT and the Control4 extension running. Restart Studio when you want to edit or verify the keypad.

## Build the physical layout

Every dropdown has a filter at the top. Type to narrow the options, use arrow keys and Enter to choose, or Escape to cancel.

Drag single, double or triple-height buttons onto the plate. Use the grips to reorder them. The bottom down/up pair contains two independently configurable inputs with no lighting. Select either half to set its actions and targets; volume and dimming actions work with single presses or repeated hold reports.

To make room for a larger cap, move another cap to the tray, then change the selected button's size. Tray pieces retain their labels, actions, wire IDs and LED settings but do not participate in the generated automation. Restore them by dragging or clicking **Place**. Arrow controls provide a keyboard alternative to dragging. Relearn events whenever you rearrange the actual hardware. Local drafts can be incomplete; automation generation requires a full plate and verified mappings.

The **Day / Night** switch changes the simulated ambient lighting around the keypad so you can judge the label and indicator colors. It does not change saved colors or brightness, schedule day/night behavior, or send anything to the device. The editor remains in light mode.

Older six-button drafts migrate automatically. Export settings to back up both the fitted layout and tray.

![Keypad layout editor](docs/preview.jpg)

## Automatic draft saving

Every edit is immediately checkpointed in this browser, then saved to Studio after a short pause (about 400 ms). Selecting a keypad opens its latest draft, and reopening Studio remembers the last keypad. **All changes saved** means the app has confirmed the write to its persistent data directory. Layout, tray, labels, actions, mappings and feedback settings are included. Unfinished custom JSON is also kept in the draft, but cannot be applied to HA.

If a request fails, Studio keeps the browser recovery copy and retries. Reopening restores pending edits; a revision check prevents overwriting a different version saved by another editor. Conflicts offer **Keep these edits** or **Use saved version**, preserving a browser recovery copy before either choice. If browser storage is unavailable, Studio shows a save failure and warns before leaving with pending writes.

Draft autosave does not update the running Home Assistant automation. Use **Apply automation** after checking the configuration. If a local draft is missing, Studio can recover active settings from its existing HA automation; tray contents only live in the full draft/export. Server drafts persist in `/data` in the HA app, or `.data/` locally. Browser recovery belongs to this browser and app installation; export settings for a portable backup. UI-only selection and Day/Night preview are not part of the automation.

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
5. Select your keypad, open Events & mapping, and learn every fitted physical input (including each half of a split pair). Press each selected physical key once. Watch the raw `button_id`, not the extension's displayed button number.
6. Configure actions and feedback. For an LED channel, choose a numeric slot, click **Identify slot · 3 seconds**, observe which physical output flashes, then check **I observed this output**. The identify request restores the extension's prior LED state; a request accepted by HA does not prove radio delivery. Leave unproven channels unassigned.
7. Generate and review the configuration. **Apply automation** creates `c4ks_<IEEE>` through HA's automation configuration API and reads it back. Later saves update that same ID and back up the previous configuration in `/data/`.
8. The new automation is created **disabled** via `initial_state: false`. The existing blueprint/automation is untouched. After checking your desired actions, turn off the old keypad automation yourself, remove `initial_state: false` from the new automation in HA's YAML editor (so future restarts restore its enabled state), and enable the new automation. Test each gesture and output. Studio regeneration currently restores `initial_state: false`, so repeat this activation step after each automation application.

This is an app, not a HACS custom integration. Home Assistant Container installations can run the Node service alongside HA with `HA_URL`/`HA_TOKEN`; Ingress is specific to Supervisor installations.

## Repository deployment

Public repository: [mikaeltyrsen/control4-keypad-studio](https://github.com/mikaeltyrsen/control4-keypad-studio). The root `repository.yaml` makes this a Home Assistant app repository; the build context is self-contained inside `keypad_studio/`. Local app installation is also supported.

## Hardware findings and limits

See [docs/mapping.md](docs/mapping.md) for evidence and the exact event/LED contracts.

- The source's default `pairs` numbering merges raw wires 0/1, 2/3 and 4/5. Actual HA history confirms the first two pairs. Studio matches `button_id` rather than the ambiguous `button` string and does not change Zigbee2MQTT options.
- The source provides 12 individually addressable LED slots and a separate **shared** backlight. It does not prove that each physical key has independent side and text slots. Per-key text control is therefore conditional on observed hardware capability. Unassigned channels are never sent to hardware.
- Layouts fill six height units using single, double or triple-height caps, with an optional split down/up pair in the bottom unit. This covers all 37 manufacturer layouts and two to seven inputs. Down is on the left, up on the right. Geometry never assigns wire IDs: learn every fitted input. Wire IDs 0–6 are accepted because the source supports seven board positions.
- Native final single/double/triple counts are used (~1.6–1.7 seconds). Fast and known-tap messages are deliberately excluded to avoid duplicate actions and the extension's shared-name tap counter. Quadruple taps have no configured action in this version.
- Hold actions run per hardware hold report. Brighten/dim uses a bounded `brightness_step_pct`, with no software loop that could keep ramping after a lost release. Smooth timed ramps, alternating dim direction, day/night behavior, multi-action sequence editing and shared-backlight editing are not implemented.
- Each LED channel can watch one entity's exact `on` state or use a fixed color. Off/unknown/unavailable use its OFF color. Scene matching, aggregate target feedback and a separate fault color are not implemented.
- Arbitrary Home Assistant service data is supported as JSON; HA validates services when the automation runs. Basic target and brightness errors are caught before generation.
- The automation is fully editable in HA. Studio stores its settings in `variables.c4ks_config`. When a local draft is missing, Studio recovers those active settings automatically. Regeneration replaces generated actions; a changed config hash blocks accidental overwrites of edits made directly in HA. Backups are local JSON snapshots; restore through HA's automation editor/API, never `.storage`.

## Verification

```sh
npm test
```

41 tests cover draft recovery, failed saves, edits during in-flight saves, stale-write rejection, split-pair lighting exclusion, all 37 layouts, stable identities through reorder/resize/tray operations, legacy draft migration, independent split-pair volume actions, the actual paired-name/raw-ID collision, all 36 key/gesture branches, numeric LED addressing, missing mappings, duplicate assignments, invalid dim targets, bounded hold behavior, device discovery, save/read-back, backups, and stale edits. Browser checks cover searchable dropdown filtering, keyboard selection/Escape/Tab, empty results, dynamic editor controls, mobile popup placement, day/night preview, palette dragging, reordering, tray restoration, independent split-input editing, label color, draft persistence, and offline apply gating, including editing, immediately reloading, navigating away, and returning without a Save click. Live HA automation execution and Docker/Supervisor installation have not yet been verified.

The API design follows the official [Ingress guide](https://contributors.home-assistant.io/apps/guides/ingress/), [Supervisor/Core communication guide](https://contributors.home-assistant.io/apps/guides/communication/), and [Home Assistant automation configuration endpoint](https://github.com/home-assistant/core/blob/dev/homeassistant/components/config/automation.py).

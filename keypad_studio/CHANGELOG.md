# 0.5.5

- Preview the entire proposed keypad arrangement while dragging, with muted button labels and a full-size gray landing placeholder.
- Preview palette additions, tray restores and moves to the tray using the same layout rules as the drop. Invalid placements never change the layout; Escape or releasing outside cancels.
- Use the upper/lower half of a button to place before/after it, keeping drop targets stable during preview.

# 0.5.4

- Delete buttons directly from the editor or tray, including both inputs of a split pair. Deletion removes the piece and its behavior settings while retaining keypad hardware calibration.
- Keep the selected button stable when deleting a different tray item. Changes autosave; Apply automation updates Home Assistant as before.

# 0.5.3

- Fix adding buttons over LAN HTTP connections where the browser does not expose `crypto.randomUUID`. Generate compatible UUIDs using `crypto.getRandomValues` instead.
- Preserve existing button identities and settings; no draft migration is needed.

# 0.5.2

- Discover C4-KD120 keypad dimmers alongside C4-KC120277 keypads, display the actual model and accept their fitted-input events.
- Discover newly paired Control4 event entities from their registry unique ID even before the first press. Physical input/LED calibration is still required.
- Remove the HA API connected badge while retaining offline/disconnection notices.

# 0.5.1

- Single actions run immediately on short tap release when that button has no double/triple action. Hold and hold release remain separate.
- Automatically use the native final count only for buttons with a configured double/triple action. Ignore later confirmations for immediate singles, matching by raw wire throughout.
- Preserve explicitly configured tap-release actions when they share the immediate single event.
- Show the button's automatic tap timing in the editor. Reapply the automation to activate the new behavior.

# 0.5.0

- Separate persistent keypad hardware calibration from designed button settings. Reordering uses the destination input and LED slots; labels, actions, colors and brightness move with the button.
- Add keypad-wide setup with guided identification of fitted inputs, a physical-position diagram, and remembered calibration for all supported sizes/positions. Never infer an unseen footprint from a different keycap size.
- Move input learning and output-slot calibration out of the button editor. Migrate older fitted mappings without losing behavior. Keep live input evidence across app restarts.
- Apply saves and enables the generated automation, resolves its entity by configuration ID and verifies its enabled state. Report partial success if saving succeeds but enabling cannot be confirmed. Existing automations remain unchanged.
- Put Button label above Button size, remove the editor's event badge and helper subtitle, and replace the sidebar/breadcrumb with the existing tabs.

# 0.4.0

- Automatically save edits per keypad and restore the latest draft on reopening. No manual draft Load/Save controls.
- Immediate browser recovery copies protect edits when leaving before a background save finishes. Show save progress and retry failed saves.
- Serialize draft writes and reject stale revisions; preserve unfinished custom JSON and protect edits made while applying an automation.
- Recover Studio settings from an existing HA automation if its local draft is missing.
- Larger editor typography.
- Split down/up inputs have no lighting controls, preview illumination or generated LED commands.

# 0.3.2

- Remove manual target Entity ID entry; add targets through the searchable Home Assistant entity picker.
- Discover entities across all domains so existing entities remain selectable for custom actions.

# 0.3.1

- Neutral grayscale surfaces with a subtle blue accent, replacing the green tint.
- Remove the layout preset picker, header taglines, keypad selector icon and redundant helper sentence.
- Preserve configured button label and indicator colors in both preview modes.

# 0.3.0

- Light theme with soft surfaces and fewer borders throughout the editor.
- Searchable custom dropdowns with a filter at the top, padded chevrons, keyboard navigation and responsive placement.
- Day/night keypad preview changes ambient appearance without changing saved settings or sending device commands.
- Simplified Keypad heading and button palette; the split-pair palette icon shows one down arrow.

# 0.2.1

- Remove the connected-status banner; retain the connection badge and offline/disconnected notices.

# 0.2.0

- Ivory wallplate and beveled button faces with centered colored labels and separate side indicators. Removed numbered corner labels.
- Drag single, double and triple-height caps onto the plate; reorder with grips or keyboard controls.
- Bottom split down/up pair with independent actions and lighting for each half.
- All 37 physical layouts, including two triple-height buttons and seven-input layouts.
- Reusable button tray preserves settings through layout changes; older drafts migrate automatically.
- Volume up/down actions and automation generation for the fitted two to seven inputs.

# 0.1.0

- Initial local editor and Home Assistant app packaging, device discovery, event learning, explicit LED calibration, and native automation generation/save API.

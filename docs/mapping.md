# Mapping research — 2026-11-28

## Evidence inspected before implementation

- User prototype: `control4-keypad-studio.html`, preserved as `reference/prototype.html`. Its save/event controls and LED labels were placeholders, not hardware evidence.
- Uploaded source: `control4-z2m-main/`, especially `src/core/constants.ts`, `src/devices/keypad.ts`, `src/devices/dmx.ts`, `src/devices/base.ts`, `src/core/animation.ts`, `src/z2m/extension.ts` and ADR 0005.
- Research device: C4-KC120277, firmware 4.4.16. Device identifiers are omitted from this public document.
- Actual event entity: `event.mosquitto_broker_control4_events`. Its name is misleading, but registry membership and its IEEE identify the correct keypad. Studio discovers by these properties rather than guessing an entity ID from the device name.
- Installed blueprint `c4_device.yaml`, named **Control4 Device (buttons + LEDs + day/night) - Zigbee2MQTT**, and its substituted standalone config.
- The existing blueprint automation has inputs for all six buttons, but interprets logical button names. Its configuration hash was checked before and after development and remained unchanged. It was read, never modified.

## Physical inputs

### KD120 discovery (2026-11-29)

Read-only HA registry inspection confirmed a paired C4-KD120 with an enabled MQTT event entity whose state was still `unknown`. Its event unique ID follows `<ieee>_control4_event`; discovery must not depend on IEEE/model attributes that arrive only with the first event. Both supported keypad models now use this registry match within the owning device.

The uploaded `src/devices/kd120.ts` defines `Kd120 extends Kc120277`, reusing fitted-input wires 0–6 and the keypad LED implementation. Wires 7/8 are auxiliary inputs and remain excluded from Studio's plate. KD120 adds local load dimming and `button_position_N_behaviour`; its default behavior is toggle. Studio does not write those settings. The extension marks this model untested, so shared implementation is evidence for the protocol, not proof of physical LED assignments or completed hardware acceptance. KD277/KD240 variants remain outside Studio's supported model list.

`DmxDevice.fire()` preserves the incoming wire as `action_button_id`. `sendEvent()` strips the `action_` prefix, producing `button_id` in the event. The extension publishes that payload to `control4/<ieee>/event`; its MQTT event entity exposes the same attributes.

`kcButtonNumber()` uses these numbering options:

| Option | Logical button number |
| --- | --- |
| `pairs` (default) | `(wire >> 1) + 1` |
| `slots` | `wire + 1` |
| `fitted` | Index of wire in configured fitted layout + 1 |

The history sample (200 recent events) contained wires 0, 1, 2, 3 and 4. Wires 0/1 both emitted `button_1`; wires 2/3 both emitted `button_2`; wire 4 emitted `button_3`. This proves the naming collision in this installation. It does **not** identify their physical positions on the front plate or prove the sixth key's wire ID. Live learning is required for every fitted input.

## Keycap geometry

The official [Keypad Buttons Installation Guide, revision F](https://www.control4.com/docs/product/keypad-buttons/dealer-installation-guide/english/latest/keypad-buttons-installation-guide-rev-f.pdf) documents single, double and triple-height caps. The split pair installs only at the bottom: down on the left and up on the right. A double-height cap is one input, not two press gestures. The two-button layout uses two triple-height caps, not a full-height rocker.

The [Wireless Configurable Keypad data sheet](https://www.control4.com/docs/product/wireless-configurable-keypad/data-sheet/english/latest/wireless-configurable-keypad-data-sheet-rev-a.pdf) specifies 37 configurations with two to seven buttons. The model reproduces these as 24 compositions of six height units plus 13 compositions of five units above a bottom split pair. The uploaded extension's capability-map research also describes this geometry. Photos guide appearance only; they do not establish event or LED wiring.

## Gestures

| Wire namespace | Payload gesture | Event type | Studio behavior |
| --- | --- | --- | --- |
| `c4.dmx.bp` | `press` | `initial_switch_press` | Learn physical key |
| `c4.dmx.sc` | `release` | `remote_button_short_release` | Tap release action |
| `c4.dmx.cc … 01` | `single` | `remote_button_short_press` | Single action |
| `c4.dmx.cc … 02` | `double` | `remote_button_double_press` | Double action |
| `c4.dmx.cc … 03` | `triple` | `remote_button_triple_press` | Triple action |
| `c4.dmx.hc` | `hold` | `remote_button_long_press` | Action/brightness step per report |
| `c4.dmx.he` | `hold_release` | `remote_button_long_release` | Hold release action |

The extension also emits `tap_known` and `fast_*`. Its fast-tap state is keyed by `ieee:button`, so paired logical names can share a counter. Studio filters by raw wire. Since 0.5.1 it uses short release for immediate singles and native final counts only on buttons with double/triple actions. No duplicate bus-event or state-topic subscription is added to the automation. It uses `event.received` on the discovered event entity; `trigger.to_state.attributes` contains `button_id` and `event_type`.

## LED outputs

`KC_LED_SLOTS = 12`. `led_N_*` settings address zero-based slot `N-1`. `Animator.resolveButtons()` interprets **numeric** `buttons: [1, 2, …, 12]` as 1-based output-slot numbers. String names such as `button_1` resolve through `kcWireOf()` and depend on numbering mode; Studio does not use them for LEDs.

Example per-slot output:

```json
{"led_status":{"buttons":[4],"color":"#65a9ff","brightness":50}}
```

Publish to `control4/<ieee>/set`, never retained. Separate payloads allow different colors and brightness per output. `buttons: []` means all outputs in the extension, so Studio omits unassigned channels and never sends an empty slot list.

The uploaded code associates a fitted button's default LED with its raw wire slot. It does **not** define a complete six-key × (side/text) map. The source separately implements `backlight_color` and `backlight_brightness` as keypad-wide `c4.dmx.blc` controls. A source comment says those shared commands were tested on another keypad; that is not proof of per-key text hardware on this keypad.

The UI therefore starts every side/text slot unassigned. A three-second `led_effect` identification request can test one chosen slot, with `restore: true`. The user must observe and confirm each assignment. Duplicate slot ownership is rejected. If all text illumination is shared, per-key text cannot honestly be promised by this app or fixed solely in its UI.

The user confirmed that the split down/up pair has no lighting. Studio omits its lighting controls and preview illumination, and ignores any old side/text assignments on those two inputs when generating the automation.

## Preserved behavior

No source extension was replaced; no Zigbee2MQTT configuration, blueprint, existing automation, device name, or LED setting was changed during development. The new app does not copy ambiguous old button sections into physical keys. New automations have a stable `c4ks_<IEEE>` ID and start disabled for review.

## Persistent hardware map (Studio 0.5)

Schema v3 separates `hardware.positions` from `buttons`. Position keys encode the cap's row and height (`r1h1`, `r1h2`, etc.) or bottom split side (`r6down`, `r6up`). Each calibration contains the observed raw wire and explicit side/text output slots with verification flags. Buttons hold labels, gesture actions and feedback appearance only. The compiler joins behavior to the current destination footprint.

All 17 possible footprints are reusable across the 37 valid layouts. Exact size/position calibration survives tray changes, reordering and resizing back to an earlier footprint. An unknown footprint remains unverified. `constants.ts` comments describe a double-height cap using its top slot, but the uploaded code has no complete, validated size-to-input-and-two-LED routing table. This implementation does not infer triple-height, split or LED routing from that comment. Calibration in the UI must match the fitted physical caps.

Legacy v1/v2 fitted mappings are moved to their current footprints. Parked wiring is discarded because its original physical location is no longer established; parked behavior is retained. Import resets verification flags. Live wire observations accepted during setup are persisted separately from drafts, so an app restart does not require repeating previously completed identification before the first apply.

Applying an automation now enables its entity via `automation.turn_on` after config read-back, locating it by its configuration ID rather than an alias-derived entity name. A bounded state check confirms `on`; partial success is reported if enable cannot be verified. Generated config omits `initial_state` so subsequent manual on/off choices are restored normally. The existing blueprint remains unchanged.

## Automatic tap timing (Studio 0.5.1)

For each fitted button, any non-`none` Double or Triple action selects native final-count events for Single/Double/Triple. Otherwise Single uses `remote_button_short_release` (`c4.dmx.sc`). This event is published immediately before `tap_known` in `C4Device.emitAction`, without waiting for the extension or hardware tap-count windows. A hold uses `c4.dmx.hc` and ends with `c4.dmx.he`, so Hold/Hold release do not require delaying a short tap.

The generated automation subscribes to the event types needed by its configured actions. Every branch matches both raw wire and its chosen event type. Immediate singles never also match `tap_known`, `fast_short_press` or native `short_press`, including when another button requires those native counts. Repeated short taps on a button without double/triple actions run its single action once per tap.

If Single and an explicit Tap release action share short release, they are emitted in one branch (Single, then Tap release), because Home Assistant's `choose` executes only its first matching branch. No synthetic counts, timing loops, or dependencies on Studio staying running are introduced. Reapply existing automations to use the changed compiler.

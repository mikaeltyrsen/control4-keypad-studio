# Control4 Keypad Studio

Start the app and select **Open Web UI**. Home Assistant supplies the connection automatically through Ingress.

1. Select your C4-KC120277 keypad.
2. Open **Events & mapping**, select each physical key and learn its next press.
3. Configure each gesture and its targets in the overview.
4. Assign LED slots only after using the timed identification control and observing the hardware. Leave unconfirmed side/text channels unassigned.
5. Review and save the generated automation. It starts disabled. Review the existing keypad automation before enabling the new one; Studio does not change existing blueprints.

This is an initial implementation. Independent text illumination is not confirmed on every keypad, and live hardware acceptance testing is still required.

See the [README](https://github.com/mikaeltyrsen/control4-keypad-studio#readme) for activation steps, local preview instructions and limitations, and the [mapping research](https://github.com/mikaeltyrsen/control4-keypad-studio/blob/main/docs/mapping.md) for the event and LED contracts.

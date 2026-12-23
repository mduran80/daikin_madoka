# Daikin Madoka — Home Assistant integration

[![Release](https://img.shields.io/github/v/release/dasimon135/daikin_madoka)](https://github.com/dasimon135/daikin_madoka/releases)
[![CI](https://github.com/dasimon135/daikin_madoka/actions/workflows/ci.yml/badge.svg)](https://github.com/dasimon135/daikin_madoka/actions/workflows/ci.yml)
[![Validate](https://github.com/dasimon135/daikin_madoka/actions/workflows/validate.yml/badge.svg)](https://github.com/dasimon135/daikin_madoka/actions/workflows/validate.yml)
[![HACS Default](https://img.shields.io/badge/HACS-Default-41BDF5.svg)](https://github.com/hacs/integration)
[![License](https://img.shields.io/github/license/dasimon135/daikin_madoka)](LICENSE)

Control a Daikin **BRC1H "Madoka"** wall thermostat from Home Assistant, over
Bluetooth. Temperature, mode, fan speed and filter alerts become ordinary Home
Assistant entities. No cloud account, no Daikin app, nothing leaves your home.

![A Daikin BRC1H Madoka thermostat mounted on a wall](images/madoka.png)

---

## Will this work for me?

**Your thermostat.** The European BRC1H is the one that has been tested, on
several units. Other variants are unconfirmed, and two are known or reported not
to be controllable over Bluetooth: the BRC1H71 (North America) and the BRC1HHDAK
(Altherma 3). See
[Only the European BRC1H is validated](#only-the-european-brc1h-is-validated).
Daikin VAM ventilation units work too; that part was contributed and tested by
someone who owns one.

**Bluetooth range.** Something has to be within Bluetooth range of the
thermostat — either the machine running Home Assistant, or an ESP32 board
sitting in the same room and acting as a Bluetooth proxy.

**The step people get stuck on.** The BRC1H ignores any Bluetooth link that has
not been *paired* — silently, with no error. If you go through an ESP32 proxy,
the ready-made "Bluetooth Proxy" firmware **cannot do that pairing**: you have
to add a few lines to its configuration and reflash it. It takes five minutes
and [the lines are given below](#requirements), but it is not optional.

**What it will not do.** The thermostat is read by polling, about once a minute,
so a change made on the wall panel takes a moment to show up in Home Assistant.
And some settings are locked by the indoor unit itself — no app, official or
otherwise, can change those. Both are explained under
[Known limitations](#known-limitations).

---

## Two ways to do it

**Most people want Option 1**: a normal Home Assistant integration, installed
from HACS, that reaches the thermostat through whatever Bluetooth you already
have. Discovery, options and diagnostics all live inside Home Assistant.

**Option 2 is a dedicated bridge**: an ESP32 running ESPHome that owns the
thermostat and hands it to Home Assistant. Pick it if you would rather give this
device its own board, or if you already run everything through ESPHome.

| | Option 1 — HA integration | Option 2 — ESPHome |
|---|---|---|
| Extra hardware | none, if Home Assistant is already in range | an ESP32 board |
| Installed from | HACS | the ESPHome dashboard |
| HA in a container or VM | fine through a proxy; a local adapter needs D-Bus set up | fine either way |

Both are equally capable — this is a matter of where you want the device to live.

---

## Option 1 — Home Assistant integration

The integration reaches the thermostat over Bluetooth, through a local adapter
or an ESPHome Bluetooth proxy, using the
[pymadoka](https://github.com/dasimon135/pymadoka) library.

### Installation

**From HACS (recommended).** This integration is in the default HACS store, so
there is no custom repository to add. This button opens it straight in your own
Home Assistant:

[![Open the Daikin Madoka repository inside your Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=dasimon135&repository=daikin_madoka&category=integration)

Download it there, then restart Home Assistant. If the button does not reach
your instance, open HACS yourself and search for **Daikin Madoka**.

**Manual:**
Copy `custom_components/daikin_madoka/` into your HA `custom_components/` directory, then restart.

### Setup

If a thermostat is advertising nearby (directly or via a Bluetooth proxy), Home Assistant will discover it and offer to add it — just confirm, optionally give it a name, and pick the **appliance type** (*thermostat* for a regular heat/cool unit, or *ventilation* for a VAM/HRV). Otherwise go to **Settings → Devices & Services → Add Integration → Daikin Madoka** and pick it from the dropdown (or type its MAC address).

The poll interval (default 60 s) can be changed from the integration's **Configure** dialog.

### What you get in Home Assistant

One device per thermostat, carrying:

- a **thermostat control** — mode, target temperature, fan speed, and the
  temperature the unit currently reads (separate heating and cooling setpoints
  in AUTO mode, on units configured for a range);
- **indoor and outdoor temperature** as their own sensors (a ventilation unit is
  indoor-only, so it gets no outdoor sensor);
- **running hours** — how long the unit has been on in total, kept across
  restarts. It counts in poll-sized steps, so treat it as a trend, not a stopwatch;
- **electricity used** — daily, weekly and yearly totals the thermostat keeps by
  itself, on units that report them. It is off by default: open the
  integration's **Configure** dialog and tick **Read energy consumption**. The
  six sensors exist only while it is on, and changing it reloads the entry
  (the thermostat reconnects within a few minutes). Today's figure refreshes
  every five minutes, the older totals once a day, to keep Bluetooth traffic
  down. **Energy today** is the one to pick in the Energy dashboard; the other
  five are plain read-outs. Not every indoor unit keeps these counters. An
  FBA140A indoor unit with one BRC1H reports them
  ([#166](https://github.com/dasimon135/daikin_madoka/issues/166)); one
  that does not answers with an empty value, the integration says so once in
  the log and stops asking, and the sensors stay empty while everything else
  carries on;
- a **filter alert**, and a **button to clear it** once you have cleaned the filter;
- **screen brightness**, 0 to 19.

Four more sit under the device's diagnostics, because you only need them when
something is wrong:

- **signal strength** (switched off until you enable it), and **which proxy is
  currently serving the thermostat**;
- a **connection status** that tells the failures apart instead of just saying
  "unavailable": `not_advertising` means nothing can see the thermostat at all —
  range, or power; `needs_pairing` means a proxy was actively refused and you
  need to pair it again; `pairing_slow` means the handshake keeps timing out,
  often just a busy proxy. These keep reporting when every other entity has gone
  `unavailable`, which is precisely when you want them;
- a **Reconnect** button that drops the Bluetooth link and builds it again.

### Ventilation units (VAM / HRV)

If you set the appliance type to **ventilation**, the `climate.*` entity adapts
to a VAM (Ventilation Air Management / heat-recovery unit): it exposes **Off** and
**Fan only** modes, a **fan speed** (Low/High) and a **preset** selecting how the
unit routes air — *Auto*, *Heat exchange* or *Bypass*. There is no temperature
setpoint, since a VAM only ventilates. The unit is indoor-only, so no outdoor
temperature sensor is created — the indoor temperature is reported by the
`climate.*` entity and by `sensor.*_indoor_temperature`. Remaining VAM-specific
features (filter, air quality) are not mapped yet —
see [docs/reverse-engineering-vam.md](docs/reverse-engineering-vam.md) to help capture them.

### Requirements

The BRC1H requires an **authenticated (MITM) pairing** — it silently ignores every command, and even notification subscriptions, on an unauthenticated link. How you satisfy that depends on your Bluetooth path:

#### Via an ESPHome Bluetooth proxy (validated on hardware)

The **stock bluetooth-proxy firmware cannot pair with the BRC1H** (it runs `io_capability: none` and nothing answers the numeric-comparison confirmation). Add this to the proxy's YAML and reflash:

```yaml
# io_capability enables the pairing the BRC1H requires. No sdkconfig option is
# needed: the Bluedroid stack already ships with SMP enabled and persists bonds
# to NVS by default (CONFIG_BT_BLE_SMP_ENABLE and
# CONFIG_BT_BLE_SMP_BOND_NVS_FLASH are both default y).
#
# max_connections is NOT optional. esp32_ble allows 3 connections by default
# and bluetooth_proxy reserves all 3 (connection_slots), so a responder below
# finds no slot: ESPHome only WARNS at compile time ("BLE components require 4
# connection slot(s) but only 3 configured"), the ble_client fails at boot, and
# its trigger never runs. Count 3 for the proxy plus 1 per responder, and
# RE-COUNT every time you add a thermostat to this proxy: a number that was
# right for one responder is wrong for two, and the build still succeeds.
# Slots plus responders cannot exceed 6 (ESP-IDF's GATT app limit), whatever
# max_connections says: see docs/esphome-proxy.md for more than 3 thermostats.
esp32_ble:
  io_capability: display_yes_no
  max_connections: 4   # 3 proxy slots + 1 responder

# Pairing responder: never connects (auto_connect: false), only auto-confirms
# the numeric-comparison pairing for the thermostat's address.
ble_client:
  - mac_address: "AA:BB:CC:DD:EE:FF"   # your BRC1H MAC
    id: madoka_pairing
    auto_connect: false
    on_numeric_comparison_request:
      then:
        - ble_client.numeric_comparison_reply:
            id: madoka_pairing
            accept: true
```

Then add the integration: on the first connection the thermostat shows a pairing prompt on its display — **accept it within a few seconds**. Notes:
- The bond is stored **per proxy**: if several proxies can reach the thermostat, each one triggers its own (one-time) pairing prompt, and each needs the YAML above.
- If pairing loops (prompt appears, then fails, then re-appears), un-pair on the thermostat (Bluetooth menu → forget) and retry.

##### When a thermostat stops connecting

A thermostat that has been added always loads, even when it cannot be reached: its entities go `unavailable` and Home Assistant keeps retrying in the background, rather than the device disappearing from the UI. Read `sensor.*_connection_status` first — it stays available and says which problem you have. Then, in order of effort:

1. **`not_advertising`** — nothing to re-pair: the thermostat is off, out of range, or its proxy is down.
2. **`pairing_slow`** — the handshake keeps timing out. Often a congested proxy; Home Assistant slows its attempts to one every 15 minutes and recovers on its own. Reloading the proxy's config entry frees stale connection slots and frequently fixes it.
3. **`needs_pairing`** — a proxy explicitly refused the bond, which only a human at the thermostat can fix. Home Assistant raises a repair with a **Fix** button that walks you through it (stand at the thermostat, submit, accept the prompt on its screen). The device's **Reconnect** button does the same thing from the dashboard; the repair also works when the device has no entities at all.

Remember the bond is per proxy: re-pairing restores one path, and another proxy may still need its own prompt.

📘 **Reference proxy setup**: for the complete, annotated configuration — including a pairing responder per thermostat that pushes the 6-digit pairing code to Home Assistant as a notification (so you know *which* thermostat is pairing through *which* proxy), the passive-proxy alternative, and a troubleshooting table for multi-proxy homes — see **[docs/esphome-proxy.md](docs/esphome-proxy.md)**.

#### Via the HA host's own adapter

> ℹ️ **Reported working by users, not tested here** (all thermostats here sit
> behind ESPHome proxies). A user runs three BRC1H this way on Home Assistant
> OS with a Raspberry Pi 4's built-in adapter
> ([#149](https://github.com/dasimon135/daikin_madoka/issues/149#issuecomment-7475975259)),
> and the sequence below paired a BRC1H52W on another Pi
> ([#172](https://github.com/dasimon135/daikin_madoka/issues/172#issuecomment-7498250902)).

The config flow cannot pair over the local adapter by itself: the BRC1H only
accepts a pairing confirmed with its 6-digit code, and Home Assistant registers
no Bluetooth pairing agent to offer that confirmation. On its own, setup is
refused with nothing on the thermostat's screen
([#143](https://github.com/dasimon135/daikin_madoka/issues/143),
[#172](https://github.com/dasimon135/daikin_madoka/issues/172)). Pair the
thermostat once from the host with `bluetoothctl`, then finish the setup in
Home Assistant.

**Reaching `bluetoothctl` on Home Assistant OS:** install the official
**Terminal & SSH** app and open it from the sidebar. `bluetoothctl` is
available there and talks to the host's Bluetooth stack.

**Before you start:** stand next to the thermostat with its screen awake, and
close the Daikin app on any phone nearby (a phone connected to the BRC1H blocks
the pairing).

```bash
bluetoothctl
agent KeyboardDisplay
default-agent
remove <MAC_ADDRESS>     # only if the host already knows the thermostat
scan on
# wait until the BRC1H shows up, then:
scan off
pair <MAC_ADDRESS>
# the terminal shows the code and asks to confirm: type yes AND confirm
# on the thermostat right away, it times out after a few seconds
info <MAC_ADDRESS>       # check Paired: yes and Bonded: yes
trust <MAC_ADDRESS>
disconnect <MAC_ADDRESS>
exit
```

Then add the thermostat in Home Assistant (or submit the setup that was
waiting).

Without `agent KeyboardDisplay` and `default-agent`, no code appears on the
thermostat and it hangs up after a few seconds
(`Connection terminated by remote user`, `AuthenticationCanceled`).

If `pair` fails with `AuthenticationFailed`, the thermostat still holds an old
bond, for example after the host was reinstalled: forget the pairing in the
thermostat's Bluetooth menu (in one case, cutting the unit's power at the
breaker for a minute was needed), then try once more. A built-in adapter has a
short range: if the BRC1H does not show up during the scan, or the link drops
during pairing, the ESPHome proxy above is the supported answer, not more
attempts on the local adapter.

> If running HA in Docker: mount `/var/run/dbus/system_bus_socket` and run in privileged mode.

#### If pairing has already failed several times

This applies to **both** routes above.

After a handful of failed attempts the BRC1H's Bluetooth stack stays jammed and
refuses even a correct configuration, so every retry past the first few tells
you nothing. Clearing it takes both sides:

1. **On the thermostat**: Bluetooth menu → forget the pairing, then toggle
   Bluetooth off and on again.
2. **On the host or proxy**: drop the stored bond too — `remove <MAC_ADDRESS>`
   in `bluetoothctl`, or reflash the ESP32. A host that reports
   `Bonded: yes` after a *failed* pairing has kept a key from that attempt and
   will reuse it.
3. Then make **one** attempt, and confirm on the thermostat screen within a few
   seconds. Retrying in a loop is what puts it back into the jammed state.

---

## Option 2 — ESPHome (ESP32 Proxy)

An ESP32 bridges the Bluetooth connection over WiFi. HA talks to the ESP via the standard ESPHome API — no special configuration needed on the HA side.

> ⚠️ **Upgrading from a ref before the shared transport landed**: add
> **`madoka_base`** to your `components:` list, next to `madoka` or
> `madoka_vam`. The BLE transport the two components used to carry a copy of
> each now lives in that third component, and ESPHome only copies the
> components you list. Nothing else changes — your existing node keeps running
> its current firmware until you recompile, and if you forget, the build stops
> with `Component not found: madoka_base` rather than misbehaving.

### Minimal config

```yaml
external_components:
  - source:
      type: git
      url: https://github.com/dasimon135/daikin_madoka
      ref: v3.12.1
      path: esphome/components
    components: [madoka, madoka_base]

# The BRC1H only accepts an authenticated (MITM) link, established through a
# numeric comparison. Both lines below are required — see the note after this
# config for what happens if either is missing.
esp32_ble:
  io_capability: display_yes_no

esp32_ble_tracker:
  scan_parameters:
    interval: 320ms
    window: 30ms
    active: true

ble_client:
  - mac_address: "AA:BB:CC:DD:EE:FF"
    id: my_madoka
    # Answers the thermostat's numeric-comparison request. Without this the
    # pairing starts, nothing confirms it, and the link fails.
    on_numeric_comparison_request:
      then:
        - ble_client.numeric_comparison_reply:
            id: my_madoka
            accept: true
    on_disconnect:
      then:
        - delay: 10s
        - ble_client.connect: my_madoka

climate:
  - platform: madoka
    name: "Living Room"
    ble_client_id: my_madoka
    update_interval: 15s
```

> ### Pairing: why both lines matter
>
> The BRC1H pairs by **numeric comparison** — both sides show a 6-digit code
> and each confirms it matches. It silently ignores every command, and even
> notification subscriptions, on an unauthenticated link.
>
> - **`io_capability: display_yes_no`** lets the ESP32 take part in that
>   exchange at all. The default (`none`) cannot, and `keyboard` offers
>   passkey *entry* — a different pairing model the thermostat never asks for.
> - **`on_numeric_comparison_request`** answers it. Without the responder the
>   pairing starts, the confirmation is never given, and the connection ends
>   as `AuthenticationCanceled` — often without any prompt appearing on the
>   thermostat screen.
>
> On the first connection the thermostat shows the pairing prompt: accept it
> within a few seconds. The bond is stored on the ESP32 and survives reboots.
>
> **If pairing already failed several times**, the BRC1H's Bluetooth stack
> stays jammed and will refuse even a correct configuration. See
> [If pairing has already failed several times](#if-pairing-has-already-failed-several-times)
> for the sequence that clears it — it applies here too.

### Optional entities

Add any of these under your `climate: - platform: madoka` block:

```yaml
    outdoor_temperature:
      name: "Outdoor Temperature"
    clean_filter:
      name: "Filter Alert"
    setback:
      name: "Setback"
    defrost:
      name: "Defrost"
    setback_heating_setpoint:
      name: "Setback heating"
    setback_cooling_setpoint:
      name: "Setback cooling"
    firmware_version:
      name: "Firmware"
    eye_brightness:
      name: "Display Brightness"
    reset_filter:
      name: "Reset Filter"
```

### Options

| Option | Default | Description |
|---|---|---|
| `dual_setpoint` | `false` | Advertise two setpoints (heating/cooling range) instead of one. |

The BRC1H can work with a single setpoint or with a heating/cooling **range**.
The HA integration (Option 1) switches between the two automatically, because
Home Assistant lets an entity change its supported features at runtime. ESPHome
cannot: climate traits are sent once, when the ESP32 lists its entities, so the
choice has to be made at build time.

Leave `dual_setpoint` unset (single setpoint) unless range mode is enabled on
the thermostat itself:

```yaml
climate:
  - platform: madoka
    name: "Living Room"
    ble_client_id: my_madoka
    dual_setpoint: true    # only if range mode is enabled on the BRC1H
```

In single mode the component writes the setpoint register matching the active
mode (heating in `heat`, cooling otherwise) and leaves the other one as the
thermostat last reported it — the same rule the HA integration follows.

> **Behaviour change**: the ESP32 entity used to advertise two setpoints
> unconditionally. After updating the external component, it exposes a single
> setpoint unless you add `dual_setpoint: true`.

### Entities exposed

Each thermostat creates:
- `climate.*` — thermostat (mode, setpoint, fan speed, current temperature)
- `sensor.*_outdoor_temperature` — outdoor temperature (optional)
- `binary_sensor.*_clean_filter` — filter alert (optional)
- `binary_sensor.*_setback` — on while the unit runs to hold the setback
  temperature; the climate entity stays `off` meanwhile (optional)
- `binary_sensor.*_defrost` — on while the indoor unit defrosts or hot-starts (optional)
- `number.*_setback_heating_setpoint`, `number.*_setback_cooling_setpoint` — setback temperatures (optional)
- `text_sensor.*_firmware_version` — firmware version (optional)
- `number.*_eye_brightness` — display LED brightness 0–19 (optional)
- `button.*_reset_filter` — reset filter timer (optional)

### Ventilation units (VAM / HRV) — `madoka_vam` platform

For a Daikin VAM (ventilation-only unit), use the dedicated **`madoka_vam`**
platform instead of `madoka`. It exposes **Off** / **Fan only** modes, a fan
speed (LOW/HIGH), a **preset** for the ventilation mode (*Auto*, *Heat
exchange*, *Bypass*) and the current temperature — a VAM has no
temperature setpoint.

A VAM reports its airflow on BLE function `0x0031` (argument `0x21`, with the
ventilation mode alongside in argument `0x20`), not on the `0x0050` function the
thermostat uses; see
[docs/reverse-engineering-vam.md](docs/reverse-engineering-vam.md#2-known-functions).

```yaml
external_components:
  - source:
      type: git
      url: https://github.com/dasimon135/daikin_madoka
      ref: v3.12.1       # replace with latest tag
      path: esphome/components
    components: [madoka_vam, madoka_base]

esp32_ble:
  io_capability: display_yes_no

esp32_ble_tracker:

ble_client:
  - mac_address: "AA:BB:CC:DD:EE:FF"
    id: vam_client
    on_disconnect:
      then:
        - delay: 10s
        - ble_client.connect: vam_client

climate:
  - platform: madoka_vam
    name: "Ventilation"
    ble_client_id: vam_client
    update_interval: 15s
    firmware_version:
      name: "Firmware"
    dump_raw: false        # set true to hex-log received BLE frames (reverse engineering)
```

Set `dump_raw: true` to hex-log every frame received from the controller, at
INFO level. A frame for a function the component does not decode is logged
even without it. Useful for mapping VAM-specific features. See [docs/reverse-engineering-vam.md](docs/reverse-engineering-vam.md).

### Pinning versions

Always pin to a specific release tag — never track `main` directly (main may contain work-in-progress changes):

```yaml
external_components:
  - source:
      type: git
      url: https://github.com/dasimon135/daikin_madoka
      ref: v3.12.1       # replace with latest tag
      path: esphome/components
    components: [madoka, madoka_base]
```

See [CHANGELOG.md](CHANGELOG.md) for available versions.

---

## Dashboard cards

### Madoka Card (bundled)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="images/madoka-card-dark.png">
  <img src="images/madoka-card.png" width="820"
       alt="Madoka Card: the full dial layout next to a stack of tile rows, the last one offline showing its Reconnect button">
</picture>

A dial-style card that mirrors the physical BRC1H — a glowing halo that follows
the mode, a setpoint arc, fan segments, an eye-brightness slider, a 12 h
temperature sparkline and filter/signal chips. It ships **inside the
integration** (no separate install) and registers itself automatically; pick
**Madoka Card** from the dashboard card picker and set it up in the visual
editor, or add it in YAML:

```yaml
type: custom:madoka-card
entity: climate.my_madoka
# layout: full           # full | compact | tile  (default: full)
# compact: true          # alias for layout: compact
# name: "Bedroom"        # override the title
# reconnect: auto        # auto | always | never  (default: auto)
# show_decimals: true    # ambient in tenths instead of whole degrees
# show_graph_times: true # clock times under the sparkline
# tile_tap: popup        # popup | more-info  (tile layout, default: popup)
```

**It works with any `climate` entity**, not only with a Madoka. The dial is
modelled on the BRC1H and that is what it looks best on, but nothing in the
card is specific to this integration: point it at any thermostat Home
Assistant exposes and it draws it. The two options above exist because of one
such user, driving a Daikin through an Airzone Aidoo.

`show_decimals` shows the ambient temperature in tenths, dropping a trailing
zero, so `23.9` stays `23.9` and a flat `25` stays `25`. Off by default,
because whole degrees are what the physical screen shows.

`show_graph_times` writes clock times under the sparkline: whole hours every
three hours, plus the newest reading with its minutes, in your locale's format.
Only the marks that exist are drawn, so four hours of recorded history never
claims twelve.

Three layouts: **full** (the dial with fan/brightness/graph), **compact**
(dial + controls + modes only) and **tile** — an ultra-compact row (a
mode-colored status dot + name + current→target + `−`/`+`) that lines up with
Home Assistant's tile cards in a dense grid.

**Reconnect on the spot**: when a thermostat drops off the air, the card
surfaces its **Reconnect** button right where you noticed the problem — as a
banner in the full/compact layouts, and in the tile layout in place of the
`−`/`+` pair (which is inert while the device is unreachable). It disappears
as soon as the link is back. Set `reconnect: always` to keep it visible at all
times, or `reconnect: never` to hide it.

The related entities (outdoor temperature, eye brightness, filter, signal,
reconnect button) are discovered automatically from the same device — you only
need the `climate.*` entity. It follows your Home Assistant theme and language (mode names use HA's
own climate translations). The signal chip appears once you enable the
disabled-by-default `sensor.*_signal_strength`.

#### Theming

The card renders inside a real `ha-card`, so it takes the card background,
radius, border and shadow from your theme like any other card. Its own colours
are CSS variables with the stock values as fallbacks — set any of them in a
theme YAML (without the leading dashes) to repaint the card:

| Variable | What it colours |
|---|---|
| `madoka-accent` | Focus rings, hover borders, chip tint (falls back to `primary-color`) |
| `madoka-mode-heat`, `-cool`, `-auto`, `-dry`, `-fan`, `-off` | The mode colour (dial halo, arc, mode button, graph); add `-2` for the second gradient stop |
| `madoka-face`, `madoka-face-2`, `madoka-bezel`, `madoka-face-edge` | The dial's "device face" |
| `madoka-screen-ink`, `madoka-dev-ink`, `madoka-dev-soft`, `madoka-dev-hairline` | Text and hairlines drawn on the dial |
| `madoka-range-low`, `madoka-range-high` | The two setpoints of a range |
| `madoka-warn`, `madoka-warn-2`, `madoka-warn-ink` | The reconnect button and the warning chip |
| `madoka-error`, `madoka-error-2` | A rejected reconnect, the error banner |
| `madoka-on-state` | Text painted over a mode or warning gradient |

```yaml
my-theme:
  madoka-mode-heat: "#E0784A"
  madoka-mode-cool: "#8FB8C8"
  madoka-face: "#1F1B19"
```

### Thermostat card

```yaml
type: thermostat
entity: climate.my_madoka
```

### Full entity card

```yaml
type: entities
entities:
  - entity: climate.my_madoka
  - entity: sensor.my_madoka_outdoor_temperature
  - entity: binary_sensor.my_madoka_clean_filter
  - entity: button.my_madoka_reset_filter
```

---

## Known limitations

Things that are expected behaviour rather than defects, and open gaps worth
knowing about before you open an issue. Connection and pairing problems have
their own walkthrough above — see [When a thermostat stops connecting](#when-a-thermostat-stops-connecting).

### Only the European BRC1H is validated

Everything here is confirmed against a BRC1H. Other regional variants are **not
verified**, and at least one of them cannot be supported over Bluetooth at all.

On a **BRC1H71 (North America)** the Bluetooth link connects and pairs normally,
state reads come back wrong and commands have no effect — and that is not a gap
in this integration. The BLE protocol that controller exposes is the one used by
Daikin's *Quick Set* commissioning app, and it contains no runtime HVAC commands:
power, mode, setpoints and fan speed are exchanged with the indoor unit over the
wired **P1P2** bus instead. This was established from the controller's own
firmware, command whitelist included, in
[#62](https://github.com/dasimon135/daikin_madoka/issues/62).

There is therefore nothing this integration can add for a BRC1H71 over
Bluetooth. Driving one from Home Assistant means being on the P1P2 bus, with
hardware acting as an auxiliary controller — a different project from this one.

The **BRC1HHDAK**, the Madoka fitted with Altherma 3 heat pumps, is reported by
an owner to use Bluetooth for firmware updates only, which leaves nothing to
control from Home Assistant
([#187](https://github.com/dasimon135/daikin_madoka/issues/187)). This has not
been verified on that hardware here.

If you have a variant that is not a plain BRC1H, say so in your report and
include the exact model marking. Do not assume a fix that worked on a BRC1H
transfers.

### An unattended reconnect can pick a proxy that holds no bond

The bond is stored **per proxy**. Home Assistant's Bluetooth stack
(`habluetooth`) chooses the connection path by signal strength, and that choice
overrides the integration's preference for a proxy that is actually bonded. A
reconnect happening while nobody is around can therefore land on an unbonded
proxy, start a real pairing exchange, and wait for a confirmation on the
thermostat's screen that never comes.

The practical answer is the one in [Requirements](#requirements): give **every**
proxy that can reach the thermostat the pairing YAML, and accept its one-time
prompt. `sensor.*_connection_status` shows `needs_pairing` when this is what
happened.

Tracked in [#58](https://github.com/dasimon135/daikin_madoka/issues/58). The
bookkeeping half of this was fixed in v3.9.0; the routing policy is still open.

### State is polled, not pushed

The integration reads the thermostat on a timer (default **60 s**, configurable
in the **Configure** dialog). A change made at the thermostat itself, or by
another remote, appears in Home Assistant at the next poll — not immediately.
Up to one poll interval of staleness is normal and is not a bug.

Shortening the interval means more Bluetooth traffic and more chances to collide
with another connection; 60 s is a deliberate default.

### Some settings are locked by the unit, not by this integration

The BRC1H acknowledges frames it does not apply. A write that appears to do
nothing has therefore always got two possible readings: the command was wrong,
or the controller declined it. The acknowledgement alone never tells them
apart.

One case is confirmed. On **firmware 01.10.03**, the LED ring intensity and the
screen brightness cannot be changed at all: the official Daikin app moves the
same sliders with no effect either, and the controller's own installer menu
shows both entries crossed out
([#76](https://github.com/dasimon135/daikin_madoka/issues/76)). Screen contrast
still responds on that firmware. There is nothing to fix here — the write is
sent, and the unit refuses it.

**The interface cannot tell you whether a setting took effect.** After every
write this integration re-reads the controller rather than trusting the
acknowledgement, so the entity shows what the controller *reports*. A unit that
stores a value in its register without acting on it reports that value back,
and the entity keeps showing it. Judge these settings by the hardware, not by
Home Assistant.

Note also that the LED intensity is exposed on the protocol's own **0-19**
scale, while the Daikin app presents 0-100. The two numbers describe the same
setting and will not match.

### Protocol-level behaviour lives upstream

This repository handles the Home Assistant side: entities, discovery, options,
connection management. The Bluetooth protocol itself — GATT characteristics,
command and response encoding, the pairing handshake — is implemented in
[pymadoka](https://github.com/dasimon135/pymadoka), shipped as `pymadoka-ng` and
pinned in `manifest.json`.

A bug in how a command is encoded, or in how the thermostat's answer is parsed,
belongs there rather than here. Report it here anyway if you are unsure — it
gets routed — but include a debug log with **both** loggers enabled:

```yaml
logger:
  default: warning
  logs:
    custom_components.daikin_madoka: debug
    pymadoka: debug
```

Without `pymadoka: debug` the log says almost nothing about the Bluetooth
exchange itself.

---

## Support

Open an issue here for anything about this integration — a bug, a question, or a
feature request. Forum threads are for general discussion and user-to-user help;
nothing raised there is tracked, and it can be lost. An issue cannot.

Before you open one, read [Known limitations](#known-limitations). A good share
of reported problems are documented behaviour rather than defects.

To get a useful answer on the first exchange, include:

- your Home Assistant version and the version of this integration;
- the thermostat model, and how you reach it — a local Bluetooth adapter or an
  ESPHome proxy, and which board;
- the diagnostics download (device page → **⋮** → *Download diagnostics*);
- a debug log, plus what you did, what you expected, and what happened instead.
  Enable **both** loggers — see
  [Protocol-level behaviour lives upstream](#protocol-level-behaviour-lives-upstream).

### Staying informed

New versions are announced here first. A short note may follow in the forum
thread, but this page is the only complete record. To hear about one:

- **HACS already offers you the update**, release notes included — nothing to do;
- subscribe to `https://github.com/dasimon135/daikin_madoka/releases.atom` in any
  RSS reader, or inside Home Assistant through the `feedreader` integration;
- or use **Watch → Custom → Releases** on this repository.

### How replies are written

Some triage replies here are drafted by an agent that reads this repository's
README and source, then posts a single comment — an answer, a request for the
missing information, or a diagnosis. Those comments say so on their last line.

Three things that never happen:

- **No reply is posted without me running it.** Nothing is triggered
  automatically by opening an issue. I start each triage myself and read what
  goes out.
- **The agent never changes code.** No commits, no branches, no pull requests.
  A proposed fix appears as a diff inside the comment and nothing more.
- **Nothing is posted anywhere by a tool.** On
  [community.home-assistant.io](https://community.home-assistant.io), on the
  HACF forum and everywhere else, every reply is posted by me, in my own name,
  after I have read it. The agent has no account there and never sends a word.

If a triage reply is wrong or misses the point, say so in the thread. I read
every issue myself and I would rather know.

---

## Credits

Based on the original work by [@mduran80](https://github.com/mduran80/daikin_madoka).  
ESPHome madoka component adapted from [Petapton/esphome](https://github.com/Petapton/esphome).

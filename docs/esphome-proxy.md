# ESPHome Bluetooth Proxy Reference for the Daikin BRC1H (Madoka)

The BRC1H only talks to clients over an **authenticated (MITM) Bluetooth
link** — on an unauthenticated connection it silently ignores every command
and even notification subscriptions. The **stock ESPHome bluetooth-proxy
firmware cannot establish that link**: it runs with `io_capability: none`
(so it cannot take part in a numeric-comparison pairing), and nothing in
the stock firmware answers the pairing confirmation event, so an
HA-initiated pairing shows a prompt on the thermostat screen and then
times out. This document is the reference configuration that fixes both:
it enables MITM-capable pairing on the proxy and adds a small
**pairing responder** per thermostat that confirms the numeric comparison
and tells you, via a Home Assistant notification, which code to check on
which thermostat screen.

> ## The golden rule
>
> **Every ACTIVE proxy in range must be paired with each thermostat it can
> reach.** The Bluetooth bond lives on the proxy, not in Home Assistant —
> so a bond with proxy A does nothing for proxy B. Home Assistant may route
> any connection through any active proxy in range; an active proxy that is
> *not* bonded will accept the connection and then fail with
> "Insufficient authentication", making the thermostat unreachable.
>
> For each active proxy you have two options:
>
> 1. **Pair it once per thermostat**: flash the configuration below, then
>    watch for the pairing prompt on the thermostat screen (and the
>    matching notification in Home Assistant) and confirm it.
> 2. **Keep the proxy passive** (`bluetooth_proxy: active: false`): a
>    passive proxy only relays advertisements and never carries
>    connections, so it never needs a bond.

## Full configuration

The example below configures one proxy (`living-room-proxy`) that serves
two thermostats (`thermostat_living_room` and `thermostat_bedroom`).
Replace the MAC addresses with your thermostats' addresses (shown in the
integration's device page, or in the BRC1H Bluetooth menu).

```yaml
esphome:
  name: living-room-proxy
  friendly_name: Living Room Proxy

# Start from the stock bluetooth-proxy package for your board
# (https://github.com/esphome/bluetooth-proxies), then add everything below.
packages:
  esphome.bluetooth-proxy: github://esphome/bluetooth-proxies/m5stack/m5stack-atom-s3.yaml@main

# ESP-IDF 5.5.6 and 6.1.1 clear a bonded device's key on every plain
# re-encryption: the BRC1H works once, then shows a new pairing prompt at the
# next reconnect and stays unavailable until someone confirms it (issues #145,
# #146; espressif/esp-idf#19303). ESPHome works around it (esphome/esphome#22559)
# when it builds with its default native ESP-IDF toolchain:
#   - ESPHome 2026.12.0 and later, on any host: nothing to add.
#   - ESPHome 2026.11.x: nothing to add on Linux or macOS, which includes the
#     ESPHome Device Builder app in Home Assistant; a build on Windows does not
#     get the workaround.
# On ESPHome 2026.10.x, on 2026.11.x built on Windows, or through the
# PlatformIO toolchain, pin an ESP-IDF without the bug instead (5.5.5, or
# 5.4.4; 5.3.x no longer builds since ESPHome 2026.10). The pin merges into
# the package's esp32: block:
#
# esp32:
#   framework:
#     type: esp-idf
#     version: 5.5.5

# --- Pairing support for the Daikin BRC1H (Madoka) ---
# io_capability enables the MITM-capable pairing (display + yes/no
# confirmation) the BRC1H requires, overriding the esp32_ble default
# (io_capability: none), which the BRC1H rejects. No sdkconfig_options are
# needed — the Bluedroid stack
# already ships with SMP enabled and persists bonds to NVS across reboots
# by default (CONFIG_BT_BLE_SMP_ENABLE and CONFIG_BT_BLE_SMP_BOND_NVS_FLASH
# are both default y; the CONFIG_BLE_SM_* options previously listed here
# are NimBLE symbols that Bluedroid never reads).
#
# max_connections is NOT optional. esp32_ble allows 3 connections by default
# and bluetooth_proxy reserves all 3 for itself (connection_slots), so the
# responders below would find no slot. ESPHome only WARNS about it at compile
# time ("BLE components require 5 connection slot(s) but only 3 configured"):
# the build succeeds, each ble_client fails at boot, and its trigger never
# runs. Count 3 for the proxy plus 1 per responder.
#
# The ceiling is 6, not the 9 esp32_ble accepts. Every proxy slot and every
# ble_client registers one GATT client app, and ESP-IDF's Bluedroid allows 8
# apps of which it uses 2 itself (GATT_MAX_APPS in bt_target.h). Past 6, the
# last ones to register fail at boot ("ble_client is marked FAILED"), a
# different pair after each reboot, and max_connections cannot lift it. With
# more than 3 thermostats, lower bluetooth_proxy connection_slots (2 slots + 4
# responders = 6) and split the thermostats over two proxies: one ESP32
# carrying four permanent thermostat links also drops them under load.
#
# RE-COUNT whenever you add a thermostat to this proxy. Both reports of this
# failure so far were a number that had been right for the responders of the
# day and stayed put when another one was added; the build succeeds either way,
# so nothing tells you except the pairing that never completes.
esp32_ble:
  io_capability: display_yes_no
  max_connections: 5   # 3 proxy slots + 2 responders

# Pairing responders — one per thermostat this proxy can reach.
# They never connect on their own (auto_connect: false); they only react
# when Home Assistant initiates a pairing through this proxy:
#   1. push the 6-digit numeric-comparison code to HA as a persistent
#      notification (so you know which thermostat is pairing through
#      which proxy, and can compare the code on the physical screen),
#   2. auto-confirm the comparison on the proxy side,
#   3. dismiss the notification a minute later: the code is useless once the
#      pairing is over (it fails after 30 s without an answer), and a
#      leftover one reads as "this thermostat needs pairing" when it does not.
# You still confirm the prompt once on each thermostat screen, per proxy.
ble_client:
  - mac_address: "AA:BB:CC:DD:EE:01"   # thermostat_living_room
    id: madoka_living_room_pairing
    auto_connect: false
    on_numeric_comparison_request:
      then:
        - homeassistant.action:
            action: persistent_notification.create
            data:
              notification_id: madoka_pairing_living_room_proxy_living_room
              title: "Madoka pairing — Living Room (via living-room-proxy)"
              message: !lambda 'return "Code on the thermostat screen: " + str_sprintf("%06u", passkey);'
        - ble_client.numeric_comparison_reply:
            id: madoka_living_room_pairing
            accept: true
        - delay: 60s
        - homeassistant.action:
            action: persistent_notification.dismiss
            data:
              notification_id: madoka_pairing_living_room_proxy_living_room

  - mac_address: "AA:BB:CC:DD:EE:02"   # thermostat_bedroom
    id: madoka_bedroom_pairing
    auto_connect: false
    on_numeric_comparison_request:
      then:
        - homeassistant.action:
            action: persistent_notification.create
            data:
              notification_id: madoka_pairing_living_room_proxy_bedroom
              title: "Madoka pairing — Bedroom (via living-room-proxy)"
              message: !lambda 'return "Code on the thermostat screen: " + str_sprintf("%06u", passkey);'
        - ble_client.numeric_comparison_reply:
            id: madoka_bedroom_pairing
            accept: true
        - delay: 60s
        - homeassistant.action:
            action: persistent_notification.dismiss
            data:
              notification_id: madoka_pairing_living_room_proxy_bedroom

api:
  encryption:
    key: !secret living_room_proxy_api_key

wifi:
  ssid: !secret wifi_ssid
  password: !secret wifi_password
```

To keep a proxy **passive** instead (relay advertisements only, never
carry connections — no pairing needed on it):

```yaml
bluetooth_proxy:
  active: false
```

## Why the pairing-code notification matters

In a household with several thermostats and several proxies, a bare
pairing prompt on a thermostat screen is ambiguous: you don't know which
proxy triggered it, and with two units pairing close together you can't
tell which prompt belongs to which connection. The notification removes
the guesswork:

- the **title** names the thermostat *and* the proxy
  ("Madoka pairing — Bedroom (via living-room-proxy)"), so you always
  know which bond is being created;
- the **message** carries the same 6-digit code the BRC1H shows on its
  screen, so you can verify you are confirming the right prompt before
  pressing accept on the unit.

> **Required HA setting**: the `homeassistant.action` call only works if
> the ESP device is allowed to perform actions. In Home Assistant go to
> **Settings → Devices & Services → ESPHome →** *(your proxy device)* and
> enable **"Allow the device to perform Home Assistant actions"**. Without
> it the pairing still succeeds — you just won't get the notification.

## Troubleshooting

| Symptom | Cause | Fix |
|---|---|---|
| Entities unavailable; logs show `Insufficient authentication` | An **unpaired ACTIVE proxy** is winning the connection (it has the strongest signal but no bond) | Pair that proxy: flash the config above, trigger a reconnect, and watch for the prompt + notification — or set it to `bluetooth_proxy: active: false` |
| The thermostat shows a code, the proxy log shows `BT_SMP: Value for numeric comparison`, but no notification arrives and `on_numeric_comparison_request` never runs | The responder has no connection slot: `max_connections` does not cover the proxy's 3 slots plus one per `ble_client` (look for the "connection slot(s)" warning in the compile log) — or the thermostat being paired has no responder of its own. A proxy that paired fine until you added a second thermostat is this, every time | Set `esp32_ble: max_connections` to 3 + the number of responders, and declare one `ble_client` per thermostat |
| At boot the proxy logs `ble_client is marked FAILED` for some responders, a different set after each reboot, although `max_connections` covers them all | More than 6 proxy slots plus responders: ESP-IDF allows 6 GATT client apps, and `max_connections` does not raise that | Lower `bluetooth_proxy: connection_slots` so slots + responders ≤ 6, and split more than 3 thermostats over two proxies |
| Pairing times out; prompt appears on the thermostat screen and then disappears | The numeric-comparison prompt was not answered on the thermostat | Retry and **confirm the prompt on the thermostat screen within a few seconds** (the proxy side is auto-confirmed by the responder) |
| A discovery card appears for a Madoka you don't recognize | Likely a neighbour's out-of-home BRC1H at the edge of range | Since v3.2.0 the integration ignores discoveries below −90 dBm; on older versions, just ignore/dismiss the card |
| A `pairing_required` repair shows up in Home Assistant | Every connection path refused the link for lack of a bond | Open the repair — it **names the proxies that refused**; pair each of them (or make them passive) following the steps above |

Two more classic pitfalls:

- **Pairing loops** (prompt appears, fails, re-appears): the thermostat
  holds a stale bond. Un-pair on the BRC1H (Bluetooth menu → forget) and
  retry.
- **Reflashing a proxy** normally keeps its bonds (they live in NVS), but
  a full flash-erase or a board swap loses them — the affected proxy must
  be paired again with each thermostat (or set passive until it is).

## See also

- The [README Requirements section](../README.md#requirements) — the
  minimal snippet, plus pairing via the HA host's own Bluetooth adapter.

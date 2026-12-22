# Changelog

## v3.16.0 - December 2026

The four v3.16.0 betas, as one stable release, on pymadoka-ng 0.7.0. The code
is that of v3.16.0-beta.4, plus the changes below that follow it: the
deprecation fixes for Home Assistant 2026.11 and 2026.12, the ESPHome
`get_log_name()` change and the ESPHome setback temperatures.

### What the thermostat reports about the unit

Each thermostat gets a **Defrost** binary sensor, on while the indoor unit
defrosts or hot-starts and holds back its fan, so an automation can bring in
another heat source meanwhile
([#159](https://github.com/dasimon135/daikin_madoka/issues/159)). Its device
class is `running` and it is enabled by default. It is confirmed on a real
unit: on a ducted FBA100A it turned on for the six minutes of a defrost cycle.

Also new, as diagnostic entities, **disabled by default**:

- an **Error code** sensor, and **Error**, **Warning** and **Alarm** binary
  sensors. The code (such as `U4-01`) shows only while one of those three
  flags is set, because the thermostat keeps answering the last code it
  recorded long after the fault clears. That recorded code stays available as
  the sensor's `last_error_code` attribute;
- six thermistor sensors, the readings the Madoka Assistant app shows on its
  "Unit status" screen
  ([#162](https://github.com/dasimon135/daikin_madoka/issues/162)): suction
  air, liquid pipe and gas pipe on the indoor unit, air, heat exchanger and
  compressor discharge on the outdoor unit. Reading them takes about ten
  exchanges with the thermostat, so the integration only does it when at least
  one of them is enabled, and then at most every five minutes. Enabling one
  reloads the integration. A sensor the unit does not have shows unknown, and
  so does every sensor if no read has succeeded for fifteen minutes. A reading
  with bit 14 set, which showed 16384 °C or more, is now read correctly. How
  the unit reports a temperature below zero is not confirmed yet.

The thermistor sequence and its decoding come from a capture of the app by the
reporter of #162, on a ducted FBA100A with an AZAS100M7V1B outdoor unit. The
bit layouts of the status flags come from the
[isakLevinson/madoka](https://github.com/isakLevinson/madoka) integration. A
VAM is not asked for the defrost and error status, so it gets none of those
entities.

### AUTO fan speed only where the unit takes it, and display brightness and contrast

Both changes come from
[@andreaippo](https://github.com/andreaippo)'s work on the library
([pymadoka#17](https://github.com/dasimon135/pymadoka/issues/17)).

**AUTO is no longer offered to a unit that ignores it.** Some indoor units do
not accept the automatic fan speed, from the official app either: picking it
did nothing. The thermostat reports which speeds the unit accepts, and the fan
modes now follow it. A unit offers AUTO until that report has been read, so
nothing disappears on a value nobody has seen yet. Ventilation (VAM) units
keep their two speeds, as before.

**Two new settings for the thermostat's display:** brightness and contrast of
the screen, each on the same 0 to 19 scale as the existing slider. That
existing slider never dimmed the screen: it dims the status ring around it, so
its English name is now "Status ring brightness". It keeps its entity id and
its history, and the French, Spanish and Italian names already said so. The
card's brightness slider stays on the ring.

Run on four BRC1H before beta.4: the two units that refuse the automatic speed
lost AUTO, the two that accept it kept it, and all four read and wrote the
display levels.

### ESPHome: setback temperatures

Two optional `number` entities on the `madoka` climate platform,
`setback_heating_setpoint` and `setback_cooling_setpoint`, set the
temperatures the unit holds while it is switched off
([#175](https://github.com/dasimon135/daikin_madoka/issues/175)).
[@gelly9](https://github.com/gelly9) found the function in the official app
and tested the heating setpoint on a BRC1H, where the Madoka app showed the
value written from Home Assistant. Writing the cooling setpoint has not been
tried on a unit.

```yaml
climate:
  - platform: madoka
    # ...
    setback_heating_setpoint:
      name: Setback heating
    setback_cooling_setpoint:
      name: Setback cooling
```

### ESPHome: setback and defrost binary sensors

The ESPHome component has two new optional binary sensors on the `madoka`
climate platform, `setback` and `defrost`, both requested by
[@gelly9](https://github.com/gelly9)
([#175](https://github.com/dasimon135/daikin_madoka/issues/175)). Setback turns
on while the unit runs its setback function, heating or cooling a room with the
thermostat switched off. Defrost follows the same bit as the integration's
defrost sensor. Both go back to unknown when the Bluetooth link drops. The
reporter tested them on BRC1H, with heating setback.

```yaml
climate:
  - platform: madoka
    # ...
    setback:
      name: Setback active
    defrost:
      name: Defrost
```

They first shipped in v3.16.0-beta.4.

### No more deprecation warnings on Home Assistant 2026.11 and 2026.12

Home Assistant 2026.11 renamed the climate temperature properties, and the
log listed five warnings for the thermostat entity at every start
([#170](https://github.com/dasimon135/daikin_madoka/issues/170)). The old names
would have stopped working in 2027.11. The entity now uses the new names, and
still works on releases older than 2026.11, which only know the old ones.

Home Assistant 2026.12 then turned the device information into a dataclass and
started warning, three times at each start, that the integration read it with
`.get()`, which stops working in 2027.12. The thermostat's model and RF module
revisions are now written to the device registry without reading them back.
The start-up sweep of orphaned devices likewise reads the device's single
config entry where the release has one, instead of the deprecated list
(stops working in 2027.10).

### The ESPHome component keeps building on ESPHome 2027.5

Since ESPHome 2026.11, building the component warned three times that
`EntityBase::get_name()` is deprecated, and ESPHome 2027.5 removes it, which
would have stopped the component from compiling
([#179](https://github.com/dasimon135/daikin_madoka/issues/179)). Those calls
only put the entity name into a warning in the log. They now use
`get_log_name()` from ESPHome 2026.11 on, and the old call on earlier
releases, where the new one does not exist yet.

### Documentation: pairing on Home Assistant OS, and no more ESP-IDF pin

The README said Home Assistant OS gives no shell on the host's Bluetooth
stack, so a thermostat could only be paired through an ESPHome proxy there.
Users have since paired BRC1H with the host's own adapter, on a Raspberry Pi
([#149](https://github.com/dasimon135/daikin_madoka/issues/149),
[#172](https://github.com/dasimon135/daikin_madoka/issues/172)): the official
Terminal & SSH app reaches the host's Bluetooth stack, and `bluetoothctl`
with `agent KeyboardDisplay` and `default-agent` is what makes the code
appear on the thermostat. The
[README](https://github.com/dasimon135/daikin_madoka#via-the-ha-hosts-own-adapter)
and the French guide now give the full sequence and the traps to avoid. It
is not tested here, since every thermostat here is behind a proxy.

The proxy example no longer pins ESP-IDF 5.5.5
([#145](https://github.com/dasimon135/daikin_madoka/issues/145)). ESPHome
now works around the ESP-IDF bug that made a proxy forget a thermostat's key
at the next reconnect: from ESPHome 2026.12 on any computer, and in 2026.11
when built on Linux or macOS, which includes the ESPHome Device Builder app
in Home Assistant. Five proxies here have run without the pin since
2026-12-07 and none has lost a key. The pin is still needed on ESPHome
2026.10, on 2026.11 built on Windows, and through the PlatformIO toolchain;
[docs/esphome-proxy.md](https://github.com/dasimon135/daikin_madoka/blob/main/docs/esphome-proxy.md) lists those cases.

## v3.16.0-beta.4 - December 2026

### AUTO fan speed only where the unit takes it, and display brightness and contrast

pymadoka-ng 0.7.0. This beta also carries everything in v3.16.0-beta.3,
unchanged. Both changes come from
[@andreaippo](https://github.com/andreaippo)'s work on the library
([pymadoka#17](https://github.com/dasimon135/pymadoka/issues/17)).

**AUTO is no longer offered to a unit that ignores it.** Some indoor units do
not accept the automatic fan speed, from the official app either: picking it
did nothing. The thermostat reports which speeds the unit accepts, and the fan
modes now follow it. A unit offers AUTO until that report has been read, so
nothing disappears on a value nobody has seen yet. Ventilation (VAM) units
keep their two speeds, as before.

**Two new settings for the thermostat's display:** brightness and contrast of
the screen, each on the same 0 to 19 scale as the existing slider. That
existing slider never dimmed the screen: it dims the status ring around it, so
its English name is now "Status ring brightness". It keeps its entity id and
its history, and the French, Spanish and Italian names already said so. The
card's brightness slider stays on the ring.

Run on four BRC1H before release: the two units that refuse the automatic
speed lost AUTO, the two that accept it kept it, and all four read and wrote
the display levels.

## v3.16.0-beta.3 - November 2026

### A thermistor no longer reads 16384 degrees

pymadoka-ng 0.6.1. This beta also carries everything in v3.16.0-beta.2,
unchanged. Now and then a thermistor reading comes with bit 14 set, and the
sensor showed 16384 °C or more. That bit is a flag, not part of the
temperature: the reporter of
[#162](https://github.com/dasimon135/daikin_madoka/issues/162) got four such
reads in three days, on the liquid pipe and the outdoor heat exchanger, and
each matched the reads around it once the bit was cleared. It is now cleared.
How the unit reports a temperature below zero is not confirmed yet.

The defrost sensor of beta.1 is now confirmed on a real unit: on a ducted
FBA100A it turned on for the six minutes of a defrost cycle
([#159](https://github.com/dasimon135/daikin_madoka/issues/159)).

## v3.16.0-beta.2 - November 2026

### Unit status thermistors

pymadoka-ng 0.6.0. This beta also carries everything in v3.16.0-beta.1,
unchanged. Each thermostat gets six temperature sensors, the thermistor
readings the Madoka Assistant app shows on its "Unit status" screen
([#162](https://github.com/dasimon135/daikin_madoka/issues/162)):

- indoor unit: suction air, liquid pipe, gas pipe;
- outdoor unit: air, heat exchanger, compressor discharge.

They are diagnostic entities, **disabled by default**: reading them takes
about ten exchanges with the thermostat, so the integration only does it when
at least one of them is enabled, and then at most every five minutes. Enabling
one reloads the integration, and the first values appear on the next poll. A
sensor the unit does not have shows unknown, and so does every sensor if no
read has succeeded for fifteen minutes. A failed read never affects the
rest of the poll.

The sequence and its decoding come from a capture of the app by the reporter
of #162, on a ducted FBA100A with an AZAS100M7V1B outdoor unit. Values are
whole degrees.

## v3.16.0-beta.1 - November 2026

### Defrost and error sensors

pymadoka-ng 0.5.1. This beta also carries everything in v3.15.1-beta.4,
unchanged. Each thermostat gets a **Defrost** binary sensor, on while
the indoor unit defrosts or hot-starts and holds back its fan, so an
automation can bring in another heat source meanwhile
([#159](https://github.com/dasimon135/daikin_madoka/issues/159)). Its device
class is `running`, and it is enabled by default.

Also new, as diagnostic entities: an **Error code** sensor, and **Error**,
**Warning** and **Alarm** binary sensors, disabled by default. The error code
sensor shows a code (such as `U4-01`) only while one of those three flags is
set. The thermostat keeps answering the last code it recorded long after the
fault clears: four healthy thermostats here, all flags clear, still answered
`U0-00` and `A5-00`. That recorded code is kept as the sensor's
`last_error_code` attribute, so it is still there when diagnosing, without
passing for a fault in progress.

The bit layout comes from the
[isakLevinson/madoka](https://github.com/isakLevinson/madoka) integration,
whose defrost flag the reporter of #159 uses on a ducted FBA100A. The
maintainer's thermostats, which were not heating, all answer the query and
read "no defrost" with every fault flag clear; the defrost flag itself turning
on has not been seen here. A VAM gets none of these entities: it is not asked
for this status.


## v3.15.1 - November 2026

The four v3.15.1 betas, as one stable release. The code is that of
v3.15.1-beta.4, unchanged; it has run on the maintainer's four thermostats
since 2026-11-16. The defrost and error sensors of v3.16.0-beta.1 are not part
of it.

### The target temperature stays readable on a local Bluetooth adapter

On a Raspberry Pi built-in adapter, a thermostat could deliver every
notification several times after a reconnect, and its target temperature then
went unreadable ([#149](https://github.com/dasimon135/daikin_madoka/issues/149)).
The duplicates came from BlueZ, which delivered every notification once per
subscription left on the thermostat. pymadoka-ng 0.4.6 subscribes in a way
that gives each connection its own channel (`AcquireNotify`), so a leftover
subscription can no longer repeat the answers. It also keeps the 0.4.5 guard:
it listens to the current connection only and closes a previous connection
that is still up before opening a new one.

Validated on local adapters by @ismaelibanez480 (two forced reconnects in a
row, every answer arrived once) and by @bureaufx-create (a full night on a
Raspberry Pi 4 with three thermostats: target temperature readable throughout,
every setpoint change accepted at the first attempt, every answer processed
once). Through ESPHome Bluetooth proxies nothing changes; that side was
checked on the maintainer's four thermostats.

### A thermostat no longer waits 15 minutes after a restart when HA picks the wrong proxy first

After a restart, Home Assistant can keep routing a thermostat through stronger
proxies it is not paired with. The integration refuses to pair there, so
nothing appears on the thermostat screen, but after three such rounds it used
to wait 15 minutes before the next attempt and open a re-pair request, even
though nothing needed re-pairing. The first time this happens since the last
successful poll, it now retries at the normal cadence instead. A second time
in a row still gets the 15-minute wait, the repair and the re-pair request, as
before. Covered by tests and by the logs of the case that prompted it; the new
path itself has not yet been seen running on real hardware.

### The filter reset button clears the filter sign

Pressing Reset filter timer acknowledged the command but left the filter sign
on, on the thermostat screen and in Home Assistant
([#74](https://github.com/dasimon135/daikin_madoka/issues/74),
[#148](https://github.com/dasimon135/daikin_madoka/issues/148)). The library
sent only half of the command. pymadoka-ng 0.4.4 sends the same frame as the
ESPHome component of this repository, which clears the sign on the same
thermostats. This is confirmed byte for byte against the ESPHome frame, not
yet on a thermostat showing the sign through this integration: none of the
maintainer's does at the moment.

### The card has a visual editor

Card 0.10.0. Every option that used to need YAML (layout, decimals, graph
times, what a tap on the tile opens, the reconnect button, the entity
overrides) is now a field, labelled in the dashboard's language. In a sections
view the card tells Home Assistant its size: the tile layout is one grid row,
the dial layouts take the height their content needs. The default width is
unchanged.

## v3.15.1-beta.4 - November 2026

### The target temperature stays readable on a local Bluetooth adapter

pymadoka-ng 0.4.6. v3.15.1-beta.2 did not fix
[#149](https://github.com/dasimon135/daikin_madoka/issues/149) on a local
adapter: two reporters still saw the target temperature go unreadable after a
reconnect. The duplicated notifications did not come from a replaced
connection, as beta.2 assumed, but from BlueZ itself, which delivered every
notification once per subscription left on the thermostat. The library now
subscribes in a way that gives each connection its own channel
(`AcquireNotify`), so a leftover subscription can no longer repeat the answers.

Validated by @ismaelibanez480 on a Raspberry Pi with a local adapter: after
two forced reconnects in a row, every answer arrived once and the target
temperature was read on every poll. Through an ESPHome Bluetooth proxy nothing
changes; that side was checked on the maintainer's four thermostats.

### A thermostat no longer waits 15 minutes after a restart when HA picks the wrong proxy first

After a restart, Home Assistant can keep routing a thermostat through stronger
proxies it is not paired with. The integration refuses to pair there, so
nothing appears on the thermostat screen, but after three such rounds it used
to wait 15 minutes before the next attempt and open a re-pair request, even
though nothing needed re-pairing. The first time this happens since the last
successful poll, it now retries at the normal cadence instead. A second time
in a row still gets the 15-minute wait, the repair and the re-pair request, as
before.

Covered by tests and by the logs of the case that prompted it, a thermostat
that sat unavailable for 15 minutes on the maintainer's installation and then
connected at the first attempt after the wait. The new path itself has not yet
been seen running on real hardware: on the restart used to test it, the
thermostat reached its paired proxy but the radio link failed, a different
problem.

## v3.15.1-beta.3 - November 2026

### The card has a visual editor

Card 0.10.0. This beta also carries the fixes of v3.15.1-beta.1 (the filter
reset clears the filter sign) and v3.15.1-beta.2 (the target temperature stays
readable when notifications arrive several times), unchanged.

- The card has a visual editor. Every option that used to need YAML (layout,
  decimals, graph times, what a tap on the tile opens, the reconnect button,
  the entity overrides) is now a field, labelled in the dashboard's language.
- In a sections view the card tells Home Assistant its size: the tile layout
  is one grid row, the dial layouts take the height their content needs. The
  default width is unchanged.

## v3.15.1-beta.2 - November 2026

### The target temperature no longer goes unreadable when notifications arrive several times

On a Raspberry Pi built-in Bluetooth adapter, one thermostat delivered every
notification five times, and its target temperature could not be read any more
([#149](https://github.com/dasimon135/daikin_madoka/issues/149)). Connections
the library had replaced were still relaying notifications into the one in
use, and a repeated piece of a long answer made the library discard the whole
answer.

pymadoka-ng 0.4.5 listens to the current connection only, and closes a
previous connection that is still up before opening a new one. When either
happens it says so in the log, as `a replaced connection is still relaying
notifications` (warning) or `the previous connection is still connected`
(info).

This is a beta: the maintainer's thermostats all go through ESPHome proxies,
where the duplicates do not occur. There the change was checked for
regressions only. Why the replaced connections stayed subscribed on a local
adapter is not established.

## v3.15.1-beta.1 - November 2026

### The filter reset button clears the filter sign

Pressing Reset filter timer acknowledged the command but left the filter sign
on, on the thermostat screen and in Home Assistant
([#74](https://github.com/dasimon135/daikin_madoka/issues/74),
[#148](https://github.com/dasimon135/daikin_madoka/issues/148)). The library
sent only half of the command. pymadoka-ng 0.4.4 now sends the same frame as
the ESPHome component of this repository, which clears the sign on the same
thermostats.

This is a beta: none of the maintainer's thermostats shows the filter sign at
the moment, so the fix is confirmed byte for byte against the ESPHome frame but
not yet on a thermostat through this integration.

## v3.15.0 - November 2026

### You can take a proxy off a thermostat's paired list

The integration only lets Home Assistant pair a thermostat through the proxies
it has seen pair with it before. When one of them loses the key, after a
firmware bug or a reflash, it stays on that list, and every attempt through it
puts a pairing code on the thermostat screen for nobody to confirm. The
integration drops such a proxy on its own only after several of these
attempts: on the maintainer's installation that meant about ten codes in ten
minutes on 2026-11-11.

The thermostat's options now list the proxies it is paired with. Untick one
that no longer holds the key (BlueSight shows which keys each proxy holds) and
Home Assistant stops pairing through it straight away. At least one proxy has
to stay ticked, and the list only appears when there are two or more. To pair a
proxy again, press Reconnect at the thermostat as before.

### A proxy with a dead bond is dropped even when another proxy connects

When a proxy has lost a thermostat's pairing key but is still listed as paired,
every attempt through it puts a pairing code on the thermostat screen and times
out. The integration already drops such a proxy after a streak of these
timeouts, but it only ever saw them when the whole attempt failed. If the same
attempt then connected through another proxy, nothing reported the timeout,
and Home Assistant kept sending the thermostat back to the dead proxy. Seen on
the maintainer's installation on 2026-09-18.

pymadoka-ng (since 0.4.1) now reports those timeouts after a successful
connect too, and the integration counts them. Because another proxy
authenticated in the same attempt, poor radio conditions cannot explain them,
so two such attempts are enough to drop the proxy. A thermostat is never left with no paired proxy
at all, and any success through the accused proxy clears its record.

### A proxy kept only because it was the last one is dropped later

When the only proxy listed as paired with a thermostat proves it no longer
holds the key, the integration keeps it anyway: an empty list would let any
proxy start a pairing. Once you paired the thermostat through another proxy,
though, nothing went back to that decision, and the dead proxy stayed listed
for good. Seen on the maintainer's installation on 2026-11-10. It is now
dropped at the next successful connection, including on installations already
in that state.

### The "Re-pair" notification goes away when the thermostat comes back

When the integration concluded that a thermostat needed re-pairing, it opened
a "Re-pair" flow, and Home Assistant listed it under notifications and repairs.
If the thermostat then reconnected on its own, or after a press on Reconnect,
the integration's own repairs disappeared, but the flow stayed open and kept
asking you to re-pair a thermostat that was working. It is now closed as soon
as a poll succeeds. A flow that is pairing at that moment, with you standing at
the thermostat, is left alone: the next successful poll closes it.

### A thermostat no longer gets stuck on a proxy it holds no bond with

With several Bluetooth proxies, Home Assistant picks the one that hears the
thermostat best, and an integration cannot override that choice. When that
proxy holds no bond, the integration drops the link rather than prompt the
thermostat for a pairing nobody will confirm. Home Assistant counts that link
as a success, so it chose the same proxy again on every attempt. The
thermostat stayed unavailable, with an "unbonded path" repair, until someone
pressed Reconnect. One short network blip on the proxies, or a restart, was
enough to trigger it. The integration now marks such a proxy as failing for
that thermostat, by just enough for Home Assistant to choose a bonded proxy
on the next attempt. That also covers a proxy that only looks full because the
dropped attempt holds its last slot. Nothing changes when no bonded proxy can
hear the thermostat, or when all of them are full.

Pressing Reconnect lifts that restriction, since pairing a new proxy is what it
is for. Each attempt in that window used to land on the proxy that hears the
thermostat best, even after it failed to pair, so the thermostat showed the
same prompt several times through a proxy that could not complete it. Each
attempt now goes to a proxy the window has not tried yet, and everything is
put back when the window closes.

### A refused pairing no longer says a prompt is waiting

When the thermostat refused to pair, setup always said a pairing prompt was
probably waiting on its screen. That is only true when pairing times out. An
outright refusal comes back at once, often with nothing on the screen, because
the adapter or proxy offered no 6-digit code confirmation, which the BRC1H
requires ([#143](https://github.com/dasimon135/daikin_madoka/issues/143)). Setup
now says so, points to an ESPHome Bluetooth proxy, and warns that retrying as
is can jam the thermostat's Bluetooth. The log records which path refused. The
README no longer claims that setup pairs over the host's own adapter by itself.

## v3.14.1 - September 2026

### A negative outdoor temperature reads as negative

The outdoor temperature sensor read the thermostat's byte as unsigned, so a
frost of -5 °C would have shown as 133 °C. The integration now requires
pymadoka-ng 0.4.2, which decodes it as sign and magnitude, as the protocol's
reverse-engineering reference does. Positive temperatures are unchanged. No
reading below 0 °C has confirmed the rule on a real unit yet: if yours shows
something odd once it freezes, please open an issue.

## v3.14.0 - September 2026

A full review of the integration, the card and the ESPHome components. Everything
below was validated on four BRC1H thermostats, except where it says otherwise.

### The card follows your commands at once

Turning a unit off from the card took three to four seconds to show, although
the thermostat itself reacted immediately: the card waited for a full Bluetooth
read of every value before updating. It now shows the new state as soon as the
thermostat acknowledges the command, and the read that follows confirms it (or
puts the old value back if the thermostat refused it).

### Card 0.9.5

- The power button turns a unit on in its last mode. It used to switch it to
  cooling every time.
- A setpoint press made just before closing the popup is sent instead of lost,
  and a setpoint the thermostat refused no longer stays on screen.
- The + and - buttons follow the entity's own temperature step.
- With a heat/cool range, the high setpoint can no longer be pushed below the
  low one.

### Setpoints and limits follow the unit's mode

- `climate.set_temperature` with an `hvac_mode` now applies that mode first, as
  Home Assistant expects. The mode used to be ignored.
- While a unit is off, the setpoint and limits shown are those of the mode it
  will restart in, so what you see is what a change writes.
- `min_temp` and `max_temp` are those of the current mode, and they keep room
  for the minimum gap the unit enforces between its heating and cooling
  setpoints. A setpoint the unit would silently reject now raises an error
  instead.
- The range (dual setpoint) half of this could not be tested on real hardware:
  the thermostats it was validated on all run in single-setpoint mode.

### Connection

- Pressing Reconnect while a read is in progress waits for it and then
  reconnects. The press used to be dropped.
- Reconnect also clears the library's count of pairing timeouts, so a unit that
  had timed out before gets a fresh pairing budget.
- A value the thermostat stops answering goes to unknown after three polls in a
  row, instead of showing its last reading forever.
- Unloading or reconfiguring an entry stops its poll in flight, so an old poll
  can no longer reconnect or write state after the entry is gone.

### Configuration

- Reconfiguring or re-authenticating no longer uses a Home Assistant helper
  that is deprecated for integrations like this one and stops working in
  2026.12.
- Changing a thermostat's MAC address in Reconfigure moves its entities and
  device to the new address instead of leaving them orphaned.

### ESPHome components

Checked by compiling the three example configurations and by a host test of the
frame parser; not run on a thermostat.

- A malformed or truncated frame can no longer make the parser read past the
  end of its buffer.
- With several thermostats on one ESP32, each `madoka` node only answers the
  pairing requests of its own thermostat.
- `dump_raw` now exists on `madoka_vam`, as the documentation said it did. It
  logs received frames only; the documentation used to say both directions.
- The outdoor temperature is decoded as sign and magnitude (`0x85` = -5 °C), as
  the protocol's reverse-engineering reference does. No capture below 0 °C
  confirms it yet.

## v3.13.6 - September 2026

### The last hour marker no longer prints over the newest reading

Seen on **@speynaud**'s own card on v3.13.5 ([#100](https://github.com/dasimon135/daikin_madoka/issues/100)):
with history ending at 19:29, the 19 h marker printed right on top of it, which
read `19 h19:29`. The guard that was meant to drop a whole hour too close to the
newest reading measured that closeness in minutes, and 29 minutes cleared it.
But how close two labels sit on screen depends on how many hours the graph
spans, so the guard now measures a share of the graph's width, sized for the
narrowest case (the tile popup with a 12-hour clock).

## v3.13.5 - September 2026

### The sparkline's markers sit on whole hours

Reported by **@speynaud** ([#100](https://github.com/dasimon135/daikin_madoka/issues/100))
on v3.13.4: the markers were three hours apart counting back from the newest
reading, so they all carried the same minutes as it did, and the row read
`11:37 14:37 17:37 20:37`. Those minutes said nothing.

The marks now sit on whole hours, which lets them be labelled by the hour
alone, and only the newest reading keeps its minutes: `11 h 14 h 17 h 20:37`.
A whole hour falling within twenty-five minutes of the newest reading is
dropped rather than printed on top of it.

### The tile's popup keeps the options you set on the tile

Tapping a tile opens the full card, and that card was built from five named
options. Everything else you had configured was dropped on the way: the
decimals, the graph times, and the entities you had pointed at by hand. It now
opens with your own configuration, the layout aside.

(Worth knowing while we are here: `show_graph_times` only draws anything in the
`full` and `compact` layouts, since the tile has no graph. On a tile it now
reaches the graph through the popup.)

## v3.13.4 - September 2026

### The sparkline's markers are clock times

Asked for by **@speynaud** ([#100](https://github.com/dasimon135/daikin_madoka/issues/100)):
`show_graph_times` labelled its markers `-3h`, `-6h`, `-9h`, and then ended the
row with the actual time of the newest reading. So it mixed two ways of reading
the same axis, and the offsets made you do the arithmetic yourself. They are all
clock times now, in your locale's format. Nothing else about the row changes: it
is still off by default, and still only labels hours the recorder really
returned.

### Smaller things

- The config flow takes the same one-connect-at-a-time lock the thermostats use
  for their own reconnects. It could previously connect while a poll was in
  flight, which the BRC1H does not allow, at the one moment somebody is standing
  at it.
- Changing a thermostat's Bluetooth address in the options now forgets what the
  integration had concluded about the old one. That verdict outlived the entry,
  so putting the old thermostat back (without restarting Home Assistant) could
  start it off quarantined.
- Home Assistant 2026.9 deprecated two device-registry calls this integration
  made on every start, for removal in 2027.8 and 2027.9. Both warnings are gone,
  and the older cores this integration still supports keep working.
- `tile_tap` is documented in the README; it was shipped without.

## v3.13.3 - September 2026

Three changes of behaviour that came out of a full review of the integration.

### A thermostat that was simply absent is no longer put on the slow cadence

After five failed polls in a row the integration retries only every fifteen
minutes. That brake exists because each connect attempt takes a Bluetooth proxy
slot and starts a pairing exchange with a thermostat that answers none of it.
But a poll that fails because the thermostat is not advertising at all costs
nothing: it never touches a radio. Those polls filled the same counter, so a
thermostat that lost power for six minutes came back to a quarter of an hour of
waiting, and with the counter already full, a single failed connect on its
return was enough to brake it on the spot.

Only failures that actually reached a radio count towards the brake now. The
"unreachable" repair still appears after five failed polls of any kind, absent
thermostat included, and a brake earned by real failures is not lifted by the
thermostat going quiet.

### Reconnect keeps its pairing window when a poll was already running

Pressing Reconnect opens a short window in which unpaired proxies may be used
and the pairing gets a human-sized delay. When the press landed while an
automatic attempt was still failing, that attempt closed the window on its way
out, and the attempt you had asked for ran like any automatic one. Only the
attempt that started under the window closes it now.

### The energy sensors exist only while the energy option is on

The six energy sensors were created whether or not *Read energy consumption*
was on, so every install that never enabled it carried six entities per
thermostat stuck at `unknown`. They are now created with the option and removed
without it, **so on this update they disappear if the option is off**. Turning
the option on or off reloads the integration, and the thermostat reconnects
within a few minutes.

Checked on the maintainer's four BRC1H behind ESPHome proxies: after a restart
all four came back by themselves within four minutes, the 24 idle energy
entities were gone, and Reconnect on a healthy thermostat brought it back in
five seconds. The absent-thermostat case needs a thermostat without power to
observe; it is covered by tests, not by this check.

## v3.13.2 - September 2026

### The card keeps up with your fingers

Pressing `+` three times quickly used to raise the target by one degree, not
three. Every press was computed from the target Home Assistant still showed, and
a write over Bluetooth takes a few seconds to read back, so the three presses
asked for the same value three times. Presses are now gathered for a moment and
sent as one write, and the readout follows them at once instead of waiting for
the thermostat.

Also in the card:

- In fan and dry modes the dial's `+` and `−` stayed live although there is no
  setpoint to move; on a climate entity that reports no target there, a press
  wrote the minimum temperature. They are now disabled, as the tile already did.
- Changing `layout` on a card that was already on screen (in the editor) broke
  it until the page was reloaded. It now rebuilds itself.
- The outdoor temperature, brightness, filter and signal are found whatever
  language Home Assistant named their entities in. They were matched on the
  entity id, which only worked in English, French and Spanish.
- The card re-rendered on every state change anywhere in Home Assistant, and
  walked the whole entity registry each time. It now renders only when
  something it shows has changed.

Checked on the maintainer's dashboard and in the Android app: the three layouts
render as before.

### Diagnostics no longer carry the thermostat's address

The download redacted the `address` field, but the address also appeared in two
places redaction by field name cannot reach: as the key of the saved pairing
state, and inside the text of the last pairing error. Both now read `device_0`.
Worth knowing if you attached a diagnostics file to a public issue: the proxy
addresses were, and still are, left in on purpose, because they are what makes
a multi-proxy report readable.

### The minimum Home Assistant version is 2025.3, and says so

HACS advertised 2025.1.0, but every platform imports a helper that first
shipped in 2025.3.0, so on 2025.1 or 2025.2 the integration could not load at
all. Nothing changes for anyone it already worked for.

### Italian catches up

Nine strings had been added without their Italian version, so they showed in
English: the six energy sensors, the energy option, and the "unpaired proxy"
repair. A test now fails when a language falls behind `strings.json`.

## v3.13.1 - September 2026

### A thermostat on the host's own Bluetooth adapter reconnects after a restart

Reported by **@Quev1n** ([#105](https://github.com/dasimon135/daikin_madoka/issues/105)):
after every Home Assistant restart the thermostat stayed unavailable, for hours
if nobody intervened, until the device's Reconnect button was pressed.

Automatic reconnects only offer paths known to hold a bond, and the bonded list
records the scanner that actually carried the last session. The candidate list
was matched against something else: the `source` key of the BLEDevice's
details. ESPHome proxies set that key, but a local adapter's BLEDevice comes
straight from bleak with BlueZ details and has no such key. So a thermostat
bonded through the host's adapter was filtered out of its own candidate list,
and every automatic attempt failed within milliseconds as "not seen by any
adapter/proxy". Reconnect worked because it opens the pairing window, which
lifts the restriction.

Candidates are now matched on the scanner's source, the same key the bonded
list is written with. Proxy-only setups are unaffected: for a proxy the two
keys hold the same MAC. An unbonded path is still never offered to an
unattended reconnect.

Validated by **@Quev1n** on a TP-Link UB500 Plus plugged into the Home
Assistant host: after a restart the thermostat reconnects by itself
([#105](https://github.com/dasimon135/daikin_madoka/issues/105)). The
proxy-only path was checked on the maintainer's four BRC1H behind ESPHome
proxies: after a restart all four came back on their usual proxies within
three minutes.

## v3.13.0 - September 2026

Three changes to the card, all of them from one report by **@speynaud**
([#100](https://github.com/dasimon135/daikin_madoka/issues/100)), who drives a
Daikin through an Airzone Aidoo and had been keeping a fork of the card to work
around them.

### The card is for any climate entity, and says so

`setConfig` has only ever asked for `entity: climate.*`, so the card has always
drawn whatever thermostat it was pointed at. That was an accident of the
implementation rather than a promise, and the README now states it.

The first consequence is a bug fix. Home Assistant's climate domain has **two**
automatic modes, `auto` and `heat_cool`, and the card knew only the first — so
on an integration that reports `heat_cool` the mode button did not render at
all. It now maps to the same paint as `auto`, with the label coming from Home
Assistant's own translations. This integration is unaffected either way: it
maps the Daikin automatic mode to `auto`.

### The ambient temperature can show tenths

`show_decimals: true` shows one decimal instead of rounding to whole degrees,
dropping a trailing zero so a flat reading is `25` rather than `25.0`. Off by
default: whole degrees are what the BRC1H screen shows, and mimicking it is why
most people pick this card. It is on a thermostat that reports tenths that the
rounding loses something worth keeping.

### The sparkline's axis is time, and can be labelled

Asking for time markers under the graph is what found this: **the axis was not
time.** The points were spaced evenly by their position in the history, and the
recorder writes a row when something changes rather than on a clock, so an hour
in which the temperature moved fifty times was drawn as wide as a quiet night.
Measured on a synthetic series of twelve hours: the last hour occupied 91% of
the width where it should have occupied 8%. Any marker drawn under that axis
would have stated something false with confidence, which is worse than a graph
with no marker at all.

The drawing now uses each reading's timestamp, which the code had been
discarding. Flat stretches are wide and busy ones are narrow, as they were on
the air. `show_graph_times: true` then adds the markers, off by default because
they put a row of text under a card whose point is to look like a thermostat.
They are drawn only where they fall inside the history that actually came back,
so four hours of recorded data never claims `-12h`.

Checked on the author's own install, rendered through the screenshot add-on: the
card is unchanged with default settings and, importantly, **no second Auto
button appears** on a thermostat that reports `auto` rather than `heat_cool`.
With `show_graph_times` the markers came out `-9h`, `-6h`, `-3h` and the current
time, evenly spaced, with no `-12h` because the recorder had less than twelve
hours to give — the guard doing its job on real data. Two halves belong to
@speynaud's hardware, because a BRC1H cannot produce them: the `heat_cool`
button, and a reading with a decimal in it (on a thermostat reporting exactly
23, `show_decimals` correctly shows `23`, which is the trailing-zero trim and
not the decimal).

## v3.12.1 - September 2026

### The tile layout is one grid row tall, like every other card

The tile layout drew its icon in a 42 px dot, which made the card 62 px tall. A Home Assistant section grid row is 56 px, and that is exactly what the native tile card and Mushroom occupy (10 px padding + 36 px icon + 10 px). Side by side in a column, this card stood 6 px proud of its neighbours.

The dot is now 36 px, and the name/state pair carries Home Assistant's own text metrics (14 px on a 20 px line, 12 px on a 16 px line) instead of an unset line-height that made it 38 px tall — the two together are what put the card on the grid row. The name is a hair smaller than before, which is the size the native tile card and Mushroom use.

## v3.12.0 - September 2026

### The card can be themed

Until now the Madoka card carried 36 colours of its own — the six HVAC mode palettes, the dial's navy "device face", the reconnect and error gradients — as literals in its stylesheet. A Home Assistant theme could recolour the text and the panel around them, and nothing else: on a warm or light theme the dial stayed a purple-on-navy island.

Every one of those colours is now the fallback of a CSS variable a theme can set. Nothing changes if a theme sets none of them — the defaults are the values the card has always used. The variables are `--madoka-accent`, `--madoka-mode-{heat,cool,auto,dry,fan,off}` with a `-2` partner for the second gradient stop, `--madoka-face`, `--madoka-face-2`, `--madoka-bezel`, `--madoka-face-edge`, `--madoka-screen-ink`, `--madoka-dev-ink`, `--madoka-dev-soft`, `--madoka-dev-hairline`, `--madoka-range-{low,high}`, `--madoka-warn`, `--madoka-warn-2`, `--madoka-warn-ink`, `--madoka-error`, `--madoka-error-2` and `--madoka-on-state` (the text painted over a mode gradient). Set them in a theme YAML without the leading dashes, e.g. `madoka-mode-heat: "#E0784A"`.

### The card is a real `ha-card`

The card's outer container was a `<div>` styled to look like a Home Assistant card. Theme variables reached it, but anything applied *to the card element* did not: a theme's `ha-card-box-shadow`, a theme's `card-mod-card` block, a user's per-card `card_mod`. All of it selects `ha-card`, and there was none. Both layouts now render inside a real `<ha-card>`.

**One visible consequence on the default theme:** the corner radius follows Home Assistant's own card radius (12 px) instead of the card's private 16 px, so the Madoka card now matches every other card on the page.

A test scans the shipped file so neither property can regress: the container must be `ha-card`, and no colour literal may appear outside a `var()` fallback.

## v3.11.2 - September 2026

### VAM ventilation moved into pymadoka-ng, and a VAM stops polling a function it cannot use

Function 0x0031 — how a VAM keeps its ventilation mode and fan speed — lived in this integration, which reached into the library's controller to attach it. Reverse-engineered protocol knowledge belongs in the library, and while it lived here no other consumer of pymadoka-ng could talk to a VAM at all. It now ships in [pymadoka-ng 0.4.0](https://github.com/dasimon135/pymadoka/releases/tag/v0.4.0), and the pin moves with it.

The controller is told which kind of unit it is driving, and picks its own features from that: a VAM gets ventilation and **no fan speed**, a thermostat the reverse. A VAM does answer function 0x0050 — which is why this went unnoticed — but every argument comes back with length 0 and none of them ever change, so querying it cost a round trip on every poll for a value nothing could read or write.

**Nothing changes for a thermostat**, and nothing changes in what a VAM exposes: same entities, same presets, same fan modes. The ventilation path remains hardware-validated only by @Frank802, on his own unit; the maintainer owns no VAM.

The contract tests stay in this repository rather than moving with the code. If a future library release changes the wire format or the merge-on-write behaviour, they are what notices before a VAM owner does.

## v3.11.1 - September 2026

### The bundled card is registered as a Lovelace resource

The card rendered as a configuration error in the Android companion app on every load, while the same dashboard worked in a desktop browser and in Chrome on the same phone.

The two ways to auto-load a card are not equivalent. A **Lovelace resource** is loaded by Lovelace itself, which waits for it before rendering any card. A **frontend module URL** is handed to the shell and *nothing waits for it* — that is what this integration used. The card is now registered the way HACS registers a plugin: a storage-mode resource, adopting an entry already on that path instead of adding a competing second one, and removing duplicates, since two copies race to define the same element and the loser cannot be replaced.

The module list stays as a fallback for YAML mode and for an install with no Lovelace. Never both, or the page gets two copies.

This is not a one-install theory: [ha-rf-fan#44](https://github.com/dasimon135/ha-rf-fan/issues/44), filed by a different user against a different integration, reports the identical failure and was fixed the same way.

Alongside it, two cache-correctness fixes that are *not* the fix above: the `?v=` marker is now a digest of the file rather than a hand-maintained version that did not move when the file changed, and the static path drops its month-long cache headers so a hand-registered resource cannot freeze.

Nothing else changes. No entity, no configuration, no BLE behaviour.

## v3.11.0 - September 2026

Two features that came from outside this repository, and the ESPHome side stops carrying two copies of the same BLE transport.

### Daikin VAM ventilation units are supported

Contributed by @Frank802, the first external contribution this integration has had. A ventilation-only VAM is now its own device type rather than a thermostat that answers oddly: the climate entity exposes off and fan-only, two fan speeds, and the ventilation mode as a preset, and the setpoint controls a VAM has no use for are gone. On the ESPHome side a new `madoka_vam` component sits alongside `madoka`. An Italian translation came with it.

Stated plainly, because it decides who can trust what: the maintainer owns no VAM. Everything about the ventilation path was written and measured by @Frank802 on his own unit. What was verified here is the other half — that a BRC1H thermostat still behaves exactly as it did before, since this release moves code both device types share.

### Energy consumption sensors

Contributed by @sharkoz. Six sensors — today, yesterday, this week, last week, this year, last year — reading the counters the Madoka keeps internally. They are **off by default**: turn on *Read energy consumption* in the entry options. "Energy today" can be added to the Energy dashboard; it is read every five minutes, the other periods once a day.

Not every unit keeps those counters. One that answers the query with an empty value is not a failure and is no longer treated as one: the integration says so once in the log and turns energy polling off for that thermostat, leaving every other reading untouched. That path is not theoretical — the maintainer's own four BRC1H report no counters at all, which is how it was found.

The protocol behind it is documented nowhere public: the `0x0120` reads sit behind a `0x4112` privilege write, and @sharkoz established that by decompiling the official Madoka Assistant app, where the same sequence precedes the same reads.

### ESPHome component — breaking change

`madoka_vam.cpp` carried a copy of `madoka.cpp`'s entire transport layer: seven functions identical character for character, four more differing only by a log label or a command id. The next transport fix would have landed in one copy and drifted in the other, and CI could not have noticed — it compiles these components, it never runs them. The shared half now lives once, in a new `madoka_base` component that `Madoka` and `MadokaVam` derive from. 1398 lines become 1225.

**This changes your YAML.** ESPHome only copies the external components named in `components:`, and AUTO_LOAD cannot reach one that is not listed there, so `madoka_base` has to be named explicitly:

```yaml
external_components:
  - source:
      type: local
      path: esphome_components
    components: [ madoka, madoka_base ]          # add madoka_vam too if you have a VAM
```

Then recompile. Miss it and the build fails on a missing component, loudly and immediately — it cannot silently produce a half-updated firmware.

The poll order is preserved exactly: same commands, same delays, same sequence as before, on both components.

### ESPHome — housekeeping

The vendored `esphome/components/ble_client/` copy is gone. It had been dead for months without anyone being able to tell: every configuration in the repo and the docs lists `components: [ madoka ]`, so ESPHome always resolved `ble_client` to its own, and the CI firmware builds have never compiled the fork. Removing it changes no produced binary. Everything it existed for — numeric-comparison and passkey replies, bond removal, `auto_connect` — has been upstream since ESPHome 2026.7.2. The pinned ESPHome moves to 2026.8.2 in the same pass.

## v3.10.0 - August 2026

Thermostat screens stop being asked to confirm pairings nobody can answer.

### The pairing prompts on the thermostat screen are gone

The integration has restricted automatic reconnects to proxies known to hold a bond since v3.6.0, by filtering the candidate list it hands to pymadoka. That restriction was advisory and could not have been anything else: Home Assistant keeps only the *address* of the `BLEDevice` it is given and re-scores every connectable path itself at connect time. So a reconnect could — and regularly did — land on a proxy the integration had deliberately excluded, and pairing there put a six-digit confirmation prompt on the thermostat screen that no unattended retry can ever answer.

Field measurement behind this release: one thermostat produced eight such prompts in a single hour, every one of them through a proxy absent from its `bonded_sources`. Nothing was visible in Home Assistant — the device stayed available throughout, because the next candidate succeeded — so the only trace was a log line and an illuminated screen in the living room.

The check now happens where it binds: after the link is up and *before* `pair()`, against the path the backend really used. An unsanctioned path is dropped without pairing. It costs a connect and a disconnect, no SMP exchange, and nothing appears on the thermostat.

Worth stating plainly: the scoring that picks these paths is not simply "nearest proxy wins". In the measured case the elected proxy was 15 dB *weaker* than an available bonded one, and won because free-slot and failure-count penalties outweighed the signal difference. Any of the proxies in range can be elected at any time, which is why the veto had to move to the real path rather than the offered one.

### A new repair for the case only a human can fix

If every path Home Assistant chooses stays unsanctioned for three consecutive rounds, a new `unbonded_path` repair names the proxy the connection keeps landing on and offers the reauth flow. This replaces harassing the thermostat with telling the user, in Home Assistant, which proxy to go and pair with.

It is a WARNING, not an error, and it convicts nobody: no bond is evicted and reconnects are not suspended, because nothing was refused — no pairing was attempted at all. The poll cadence is slowed to 15 minutes because the retries are futile while the scoring stands, not because the thermostat did anything wrong. The condition often clears on its own when signal conditions shift.

### What it costs when the veto is the only thing left

Stated plainly, because a day of field observation made it concrete rather than
theoretical. When Home Assistant elects an unsanctioned proxy for every attempt
of a round — which it will, since it re-scores each attempt and a free proxy
scores well — the veto refuses all of them and the round cannot fall through to
a bonded path. The device then goes UNAVAILABLE.

That is the intended trade, and it is worth being deliberate about: a thermostat
whose entities are unavailable, with a repair naming the proxy to pair with, is
better than one that works while lighting a six-digit code nobody answers, every
night, invisibly. But it is a real cost and it is not hypothetical.

Measured 2026-08-29 on the maintainer's install. The stale proxy was dropped at
15:12; the veto then refused it on every round and the thermostat was
unreachable from 16:29. At 16:52 the scoring shifted — the good proxy's failure
count had decayed, putting it back in front by a single point — the round fell
through to it, and the device recovered on its own with no pairing, no prompt
and no user action. Both repairs closed themselves.

So the unavailability lasts as long as the scoring insists, which is minutes to
hours, and the Reconnect button ends it deliberately at any time.

### bonded_sources no longer claims a key the proxy has lost

The bonded-proxy list records what a session once succeeded through. It is not a reading of the proxy's keystore, and the two drift apart — which matters more than it sounds, because the new veto trusts that list: a stale entry is precisely a path it will still allow pairing on.

Measured on the maintainer's install the same evening: one proxy listed as bonded for two thermostats had lost both their keys while keeping a third's. Every attempt through it therefore started a real numeric-comparison pairing. This is not inferred — the ESPHome pairing responders pushed the passkeys into Home Assistant as notifications (two of them, minutes apart), and a second integration independently reported "this proxy does not have the pairing key" for the same two devices. Each of those attempts left a six-digit code lit on a thermostat, waiting for a confirmation nobody was there to give, until it timed out.

A proxy is now dropped from the list after five consecutive pairing timeouts unbroken by any success on that same proxy. The evidence is deliberately not "it timed out" — congestion produces that too — but "it never succeeds": a valid bond re-encrypts silently as soon as the proxy is free, and a single success clears the streak, while a keyless path cannot complete on its own at all because completing it requires a person at the thermostat.

Both eviction triggers — proven refusals and stale-key timeouts — now share one routine, so the safety rules cannot hold for one and not the other. Chief among them: the last known bond is never dropped, because an empty list reads as "unrestricted" everywhere and emptying it would switch the entire anti-prompt policy off instead of tightening it.

Being wrong is cheap and self-announcing: a wrongly dropped path stops being paired on, and if it was the only usable one, the unbonded_path repair names it and a single Reconnect restores it.

### A proxy that proved it holds no key is no longer forgiven every round

Found on live hardware while this release was under observation, and it is the
half that made the eviction above unreachable in practice.

A proxy refused a thermostat's bond outright — the strongest evidence there
is — and then timed out on every round afterwards, because that is what a
keyless proxy does: the prompt goes up on the screen and nobody answers it.
The library retains a proven refusal precisely so the later rounds inherit it,
but the retention was consulted one branch too late to ever see a timeout, so
the verdict decayed to "timeout" from the second round onward and the
integration, which acts only on proven refusals, charged nobody. The proxy
kept its place in `bonded_sources` — the very list the veto trusts — and every
reconnect lit a fresh six-digit code with nothing able to conclude otherwise.

The arithmetic left over was hopeless: reaching eviction through the timeout
route alone takes 3 library rounds x 3 candidates x 5 errors, about 45 pairing
attempts, every one of them consecutive and every one of them a prompt.

Fixed in pymadoka-ng 0.3.13. Nothing in this integration changed: it was
already asking the right question, and now gets a truthful answer.

### Congestion does not pick a favourite proxy

The eviction above waits for five timeout rounds on one path because a timeout
is ambiguous: congestion produces one on a perfectly good bond, and convicting
a healthy proxy costs a re-pair with a human standing at the thermostat. Held
against the field, that bar was never cleared — one proxy took every attempt of
every round for seventeen hours while the others polled the same thermostat
normally in between, and every round lit a fresh six-digit code.

But congestion is a property of the air, not of a proxy. It cannot make one
path time out while another authenticates against the same thermostat minutes
apart. So a successful session on a DIFFERENT path, while this one's streak is
running, removes the only innocent explanation the streak had, and two rounds
then suffice instead of five.

This is the mirror of the rule that already governs refusals, where a session
completed minutes earlier downgrades a "refused the bond" verdict to the
timeout tier. The same evidence, read in the other direction.

Nothing is convicted on congestion alone: with no contemporaneous success
elsewhere the long streak still applies, and any success on the accused path
itself clears both the streak and the corroboration.

### Requires pymadoka-ng 0.3.13

The veto lives in the library (`allowed_sources_callback`), which the integration now supplies from the same bonded-proxy list that orders the candidates — one definition, so the two can never disagree about what is allowed.

### The card no longer renders as "custom element doesn't exist"

Reported as intermittent with no pattern anyone could pin down ([#65](https://github.com/dasimon135/daikin_madoka/issues/65)).

The dashboard resource points at `/daikin_madoka/madoka-card.js`, which the frontend requests on every page load. The static path behind that URL was registered from `async_setup_entry` — which only runs once the Bluetooth stack is up and the thermostats have had their chance to answer, seconds after Home Assistant starts accepting HTTP requests. In that window the URL returned 404, the browser parsed the error page as a JavaScript module, the custom element was never defined, and the card stayed broken on that page until it was reloaded by hand.

Opening a dashboard right after restarting Home Assistant is exactly how one lands in that window, which is what made the failure look random.

Serving the card is a component-level concern, not an entry-level one, so it moves to `async_setup`: it runs when the component is imported, before any entry, and regardless of whether any entry succeeds. ([#81](https://github.com/dasimon135/daikin_madoka/pull/81))

### The device page carries a model and a revision again

Setup called `read_info()` immediately after building the controller, before the BLE link existed. pymadoka returns an empty dict in that state without raising and without caching it, and nothing ever retried, so the model marking and firmware revision never reached the device registry: every device page showed a bare BRC1H with no version, on every installation. It is now read from a poll that has just succeeded, and stops after `DEVICE_INFO_MAX_ATTEMPTS` so a controller that publishes no Device Information service is not re-enumerated on every cycle.

Reading it on real hardware settled what that service actually describes: `UE878 RF MODULE` by Universal Electronics, Model Number String `0.1`, Software Revision `7031.05.17` — the BRC1H's **Bluetooth radio**, not the Daikin controller. So `model=f"BRC1H{model}"` was inventing a marking (it rendered as `BRC1H0.1` on all four units here), and the revisions belong to the radio. They are reported as such; the Daikin firmware version is not exposed over GATT at all. ([#78](https://github.com/dasimon135/daikin_madoka/issues/78), [#79](https://github.com/dasimon135/daikin_madoka/pull/79))

## v3.9.2 - August 2026

A follow-up to v3.9.1. The setpoint fix released there was right for the units it was reported from and wrong for a unit that keeps a minimum gap between its two setpoints.

### The temperature no longer lands a degree off on units that enforce a setpoint gap

v3.9.1 wrote the same value to both setpoint registers whenever the unit was not range-capable. That is what a `min_differential = 0` unit wants — it stores the pair as sent. A unit reporting a non-zero minimum differential cannot hold an equal pair at all: the frame applies cooling first, heating then breaks the gap, and the firmware restores it by pushing the cooling register up. Every change read back a degree high, and lowering the target by one degree looked like a dead button.

The written pair now carries the unit's own `min_differential` (argument `0x32`): the setpoint the active mode uses gets the target, and the other one is placed a differential away from it, so the controller has nothing to correct. On a unit reporting `0` this is byte for byte what v3.9.1 sent, so the units [#67](https://github.com/dasimon135/daikin_madoka/issues/67) was reported from are unaffected. A controller that does not report the argument keeps the v3.9.1 behaviour.

Confirmed on the affected hardware by @speynaud, in every mode: the target lands where it was asked for and it survives the poll, raising and lowering alike. The release shipped with COOL confirmed and HEAT derived from the same rule; HEAT was measured the day after and behaves as derived.

The ESPHome component now reads and applies the same differential. ([#65](https://github.com/dasimon135/daikin_madoka/issues/65), [#67](https://github.com/dasimon135/daikin_madoka/issues/67))

### Upgrading

Update via HACS and restart. Nothing to reconfigure; entity IDs and history are preserved. The bundled library stays at **pymadoka-ng 0.3.11**. ESPHome component users need to rebuild to pick up the setpoint fix.

## v3.9.1 - August 2026

Two field reports, two fixes. Both came from users running configurations I do not have here.

### Changing the temperature did nothing on a single-setpoint unit

On a BRC1H configured for single-setpoint logic (*Setpoint logic → Single setpoint*, so `range_enabled = 0`), setting a target temperature from Home Assistant was a no-op: reads were correct, ON/OFF worked, the thermostat accepted the same change from its own screen — only the write from HA was dropped, and dropped in silence. The unit answers with its usual UPDATE frame and the immediate re-read returns the old value.

The setpoint frame carries both registers, cooling and heating, and only the one belonging to the active mode was filled. In COOL that sent cooling = 22 alongside an unchanged heating = 24. A unit with `range_enabled = 0` never holds a mismatched pair and rejects a frame that asks it to — the same silent failure mode as the zeroed limits fixed in v2.4.0, one field over. AUTO was unaffected because both branches fired there, which is why this only ever showed in COOL and HEAT.

Both setpoints are now written to the target whenever the unit is not range-capable. On a range-capable unit outside AUTO the previous behaviour is kept, so the setpoint that unit still uses in AUTO survives. The ESPHome component had the same bug in its single-setpoint branch and is fixed with it. ([#67](https://github.com/dasimon135/daikin_madoka/issues/67))

### Setup no longer fails because of another integration's devices

The orphan-device housekeeping pass assumed every device identifier in the Home Assistant registry held exactly two elements. They can hold more — `rfxtrx` uses four — and unpacking two names out of one raised `ValueError: too many values to unpack`. Since that pass runs on every entry setup, a single such device anywhere in the registry stopped this integration from starting at all. The domain is now read by index. ([#63](https://github.com/dasimon135/daikin_madoka/issues/63))

### Upgrading

Update via HACS and restart. Nothing to reconfigure; entity IDs and history are preserved. The bundled library stays at **pymadoka-ng 0.3.11**. ESPHome component users need to rebuild to pick up the setpoint fix.

## v3.9.0 - August 2026

Requires **pymadoka-ng 0.3.11** (installed automatically).

**Two ways a perfectly healthy thermostat could be declared unpaired and locked out until somebody walked to it.** Both are fixed, and both were confirmed on real hardware rather than reasoned about.

### A thermostat that just worked is no longer quarantined as unpaired

After a Home Assistant restart, a thermostat could connect, poll successfully, and then be declared "pairing required" a couple of minutes later — automatic reconnects stopped and it stayed down until somebody walked to the unit and re-paired it (11 hours, in the case that prompted this).

Refusals are classified from the Bluetooth error text, and the BRC1H accepts only one central at a time, so a stale proxy link — or simply every thermostat reconnecting at once after a restart — produces exactly the same "insufficient authentication" as a bond that is genuinely gone. A refusal arriving within 10 minutes of a completed, authenticated session is now treated as congestion: reconnects slow to one every 15 minutes and a warning appears, but nothing is quarantined and nobody is summoned to the thermostat. One good session excuses one refusal — a bond that really is dead still surfaces on the next round. ([#51](https://github.com/dasimon135/daikin_madoka/issues/51))

### The proxy shown as carrying a thermostat is now the one that really does

Home Assistant, not this integration, decides which Bluetooth proxy serves a connection: it keeps only the thermostat's address and re-picks a proxy by signal strength on every attempt. Everything this integration recorded about proxies was therefore an *intention*, not an observation.

Measured on four thermostats in a single restart: **three were connected through a different proxy than the one recorded.** That is why proxies already listed as paired kept asking to pair again — nothing was wrong with them, they had simply never carried the session the record claimed.

The **Connection source** sensor, the list of paired proxies and the sticky-proxy preference now all report what actually happened, and the lists repair themselves as real paths are observed. A failed pairing is only charged to a proxy when the attempt can actually name it; one that cannot name a proxy now blames nobody instead of guessing, so a working proxy can no longer be dropped for a failure it had no part in. ([#53](https://github.com/dasimon135/daikin_madoka/issues/53))

### Still open

Home Assistant may route a thermostat through a proxy it has never paired with. This release makes that **visible and harmless** — the connection is reported truthfully and no proxy is blamed for it — but it does not stop it happening. A thermostat that ends up in "pairing not completing" is telling you exactly that: confirm the pairing prompt on its screen once for that proxy, or set the proxy to `bluetooth_proxy: active: false`.

### Upgrading

Update via HACS and restart. Entity IDs and history are preserved. The bundled library moves to **pymadoka-ng 0.3.11** (installed automatically). Expect the list of paired proxies to grow on the first restarts: that is the integration recording paths it was previously blind to.

## v3.8.1 - July 2026

Requires **pymadoka-ng 0.3.10** (installed automatically). The library now states outright *why* pairing failed instead of leaving it to be inferred from a side effect, which is what v3.8.0 already reads when the attribute is there — this release simply makes it the version you actually run.

- **Re-pairing a thermostat now does something you can see.** When the retry cadence had been slowed to 15 minutes, walking to the thermostat and re-pairing it changed nothing for up to a quarter of an hour: the brake was still running and the recovery action looked inert. Pressing **Reconnect**, or submitting the re-pairing form, now lifts the brake, connects straight away and — if that attempt still fails — leaves the thermostat on its normal poll interval instead of putting it back under the 15-minute one. The warning disappears as soon as a connection actually succeeds, as before.
- **"Pairing not completing" no longer re-fires on the first slow round.** The integration keeps its own copy of the timed-out-round streak so it survives a rebuilt connection; it now spends that streak when the warning is raised, exactly as the library spends its own. Without that, every rebuilt connection started at the threshold and one more slow round was enough to raise the same verdict again. The 15-minute retry cadence and the warning itself are unchanged.

## v3.8.0 - July 2026

**A thermostat can no longer become unrecoverable.** This release rewrites the connection, pairing and recovery layer after a full review of it. Three field incidents drove it: a thermostat with a perfectly good bond was quarantined as "refused the pairing" and locked out; two others ended up in `setup_retry`, where *every* entity vanishes — including the **Reconnect** button the integration's own notification tells you to press; and neither could be re-paired by any documented route, because the 60-second "walk to the thermostat" budget was nested inside a 30-second connect budget and was silently cancelled at ~28 s.

### A pairing timeout is no longer treated as a refusal

A bond is per-proxy, and automatic reconnects only ever use proxies known to hold one. On such a path nobody has to touch the thermostat, so a pairing *timeout* there means congestion — not a lost bond. Only an explicit refusal now quarantines a device. A run of timeouts instead slows the retry cadence right down and raises a plain warning that says pairing is not completing, without accusing the thermostat of anything.

The pairing budgets were re-derived so this can actually be measured: each budget is now sized against the number of proxies that will be tried, so the attempt always fits inside the connect budget. Previously, with two or more proxies in range, no verdict could ever form at all. A retry-cadence brake also engages on repeated failure regardless of the verdict, so a thermostat that never answers is polled every 15 minutes rather than every minute.

### Recovery is always reachable

- A configured thermostat now **always loads**, degraded when it cannot connect, instead of disappearing into `setup_retry`. Its entities exist and read `unavailable` — the Reconnect button among them.
- A new **re-pairing flow** appears on the integration entry after a genuine refusal, with a Fix button, and works even when no entity is available. It reports success or failure instead of leaving you guessing.
- Every pairing flow — initial setup, Reconnect, re-pairing — now gets a real human-sized budget.
- The pairing window is bounded and always closes. A failed Reconnect used to leave it open forever, which quietly disarmed the quarantine and lifted the bonded-proxy restriction.
- The verdict and failure counter survive a restart, and are purged when the entry is removed.

### Seeing what is going on

- New **Connection status** sensor: `connected`, `retrying`, `pairing not completing`, `pairing required`, `not advertising`.
- **Connection source** is now enabled by default, and it and the signal-strength sensor stay available when the link is down — they read Home Assistant's own data and never needed the thermostat.
- Diagnostics no longer crash for a thermostat that never connected, and error messages no longer end in a bare colon.
- Proxies with no free connection slot are tried last, so a saturated proxy stops blocking a thermostat while others sit idle.
- Bonds are recorded as soon as pairing succeeds, and a proxy that keeps refusing is dropped — never the last one.
- Renaming a thermostat no longer wipes its list of bonded proxies.

### Madoka Card 0.7.0 → 0.7.1

The card no longer reports a successful reconnect that never happened: it shows a real pending state while the call is in flight, and a visible error if it fails. Hard-refresh your browser once after updating.

### ESPHome component — breaking change

The dual setpoint was hardcoded, so the ESP32 entity always exposed two temperatures regardless of the thermostat's range setting. It is now the `dual_setpoint:` option, **defaulting to a single setpoint**. If you rely on the dual UI — or call `climate.set_temperature` with `target_temp_low`/`target_temp_high` on an ESPHome Madoka entity — add `dual_setpoint: true` to the climate block and recompile. Home Assistant's own integration is unaffected; it already switched automatically.

## v3.7.1 - July 2026

**No more false "pairing required" quarantine on a Home Assistant restart.** Right after a restart the Bluetooth proxies are briefly congested, so a *valid* bond's SMP encryption runs slowly. The tight 8 s pairing budget could then time out and be misread as a lost bond, quarantining a thermostat that was never actually unbonded — typically one reached through a single, busy proxy. During the post-restart window the pairing budget is now widened (30 s) so a slow-but-valid bond has room to complete, then reverts to the tight budget once the device is back. A genuinely dead bond (an outright authentication rejection) still quarantines immediately, and the manual **Reconnect** window is unchanged.

## v3.7.0 - July 2026

### Madoka Card (0.7.0)

- **Reconnect where you see the problem**: when the thermostat goes unreachable, the card now surfaces its **Reconnect** button instead of leaving you with dead controls — a banner in the `full`/`compact` layouts, and in the `tile` layout in place of the inert `−`/`+` pair. It shows a "reconnecting…" state while the BLE link is re-established and disappears on its own once the device is back. Configurable with `reconnect: auto | always | never` (default `auto`), or point it at a specific entity with `reconnect_entity:`.
- The card finds the Reconnect button on its own from the thermostat's device — no configuration, and it is never confused with the *Reset filter* button (matched on the registry translation key, so a rename cannot break it).
- The `−`/`+`/power controls of the full layout are now disabled while the thermostat is unavailable.
- Bundled card bumped to 0.7.0 — hard-refresh the browser once after updating.
- Docs: the README now shows the card (light and dark screenshots, served per the reader's theme).

## v3.6.0 - July 2026

**A dead bond can no longer flood the thermostat** — fixes the slow-motion pairing storm v3.5.0 left open ([#41](https://github.com/dasimon135/daikin_madoka/issues/41)). When a proxy listed as bonded had actually lost its bond, every 600 s setup retry re-initiated an SMP exchange with an 8 s budget no human can meet — an endless salvo of prompts that eventually jams the thermostat.

- **The pairing-timeout streak survives entry retries.** The library's 3-round threshold was unreachable because Home Assistant rebuilds the connection on every retry and the counter restarted from zero; it now continues across rebuilds, so the refusal is actually concluded and the repair fires.
- **A concluded refusal suspends automatic reconnects indefinitely** instead of re-prompting a screen nobody is watching every 5 minutes. The device is left alone until you press **Reconnect** (which opens the 60 s pairing window) or a session succeeds; the suspension survives retries and reloads.
- **A suspended device still loads** in a degraded state, so the Reconnect button — the only remedy — actually exists. Previously the entry never finished setting up and the button never appeared.
- Repair text rewritten (en/fr/es); diagnostics expose `pairing_suspended`.
- Docs: dropped `CONFIG_BLE_SM_SC` / `CONFIG_BLE_SM_LEGACY` from the proxy guide — NimBLE symbols the Bluedroid stack never reads. A stock proxy only needs `io_capability: display_yes_no`.
- No dependency change (pymadoka-ng stays at 0.3.9).

[Full release notes](https://github.com/dasimon135/daikin_madoka/releases/tag/v3.6.0)

## v3.5.0 - July 2026

**Pairing becomes a deliberate act** — fixes the root cause behind the phantom pairing prompts that v3.4.0 only partly contained. A proxy sitting closer to a thermostat wins the RSSI ordering and gets tried first on every reconnect while holding *no bond*, so each attempt began a real numeric-comparison pairing nobody could confirm in time — and those half-finished SMP exchanges jam the BRC1H.

- **Automatic reconnects can no longer start a pairing.** Every proxy that completes an authenticated session is recorded as bonded, and unattended reconnects are restricted to those, so they can only ever re-encrypt an existing bond. Entries predating the list fall back to their known preferred proxy; an install with nothing on record stays unrestricted so a first connect still works.
- **The reconnect button opens a pairing window**: pressing it means you are standing at the thermostat, so unbonded proxies become reachable and the pairing budget widens to 60 s — enough to compare the code and accept. The window closes on the next successful poll.
- **Pairing state survives the config-entry retry cycle** (moved to `hass.data`), so the backoff actually accumulates — on the coordinator it reset on every retry and never did.
- Requires **pymadoka-ng 0.3.9** (configurable pairing budget).

[Full release notes](https://github.com/dasimon135/daikin_madoka/releases/tag/v3.5.0)

## v3.4.0 - July 2026

**No more phantom pairing prompts** — fixes a failure mode where the integration wrongly concluded a thermostat had lost its bond, put a pairing prompt on its screen, and by retrying every poll jammed its Bluetooth stack until it was toggled off and on by hand. Under the connection contention of a restart, the encryption handshake of an **already valid** bond routinely exceeded its timeout, and a timeout was treated as proof the bond was gone.

- **A pairing timeout is no longer proof of a missing bond** (via pymadoka-ng 0.3.8): it is treated as ambiguous and retried, and the pairing error is only reported after several consecutive rounds in which *every* path timed out. An explicit authentication rejection still reports immediately.
- **Connects are serialized across devices**, so thermostats stop competing for the proxies that serve them. The lock is only held around a reconnect, never around a normal poll.
- **A pairing refusal now backs off** (60 s, doubling, capped at 5 minutes) instead of re-attempting every poll. The reconnect button bypasses the backoff entirely.

[Full release notes](https://github.com/dasimon135/daikin_madoka/releases/tag/v3.4.0)

## v3.3.0 - July 2026

Quality release: easier reconfiguration, better observability, and a big step up in internal quality (typing, CI, test coverage).

- **Reconfigure flow**: rename a thermostat or change its MAC address from the entry's ⋮ menu — no more delete + re-add. A MAC change runs the full authenticated connection test before being accepted.
- **New "Connection source" diagnostic sensor** (disabled by default — enable it on the device page): shows which Bluetooth proxy each thermostat is currently connected through. In multi-proxy homes this answers the #1 debugging question at a glance.
- **Richer diagnostics download**: now includes coordinator health (last update success, failure count, update interval, active repair flags and the resolved preferred proxy) — much more useful bug reports.
- **Fixes**: removed a latent `HVACMode.OFF → AUTO` mapping that could have silently switched the unit to AUTO; README entity list updated (operating time sensor, reconnect button).
- **Internal quality**: migration to `ConfigEntry.runtime_data`, full type annotations with mypy in CI, test coverage measured in CI (40% → 81%, climate 90%), Dependabot, pinned CI actions, pre-commit hooks.

## v3.2.0 - July 2026

Validated on hardware (4 thermostats, 4 proxies) — including a live replay of
the incident that motivated this release.

Multi-proxy robustness: reliable in homes with several Bluetooth proxies and several thermostats.

- **Sticky proxy**: the integration remembers which proxy last authenticated with each thermostat and tries it first on every reconnect. A closer proxy that has no bond can no longer steal the connection and take the thermostat down with `Insufficient authentication`.
- **`pairing_required` repair**: when every connection path refuses the link for lack of a bond, an actionable repair appears that **names the refusing proxies**, so you know exactly which one to pair (or set passive) — see the new [ESPHome proxy reference](docs/esphome-proxy.md).
- **Stale-value grace**: 1–2 transient poll failures no longer punch holes in graphs or flicker entities to unavailable — sensors keep their last value for a short grace period while the connection recovers. Real outages (and pairing failures) still surface immediately.
- **Saner discovery & onboarding**: discovery ignores advertisements below −90 dBm (no more discovery cards for out-of-home devices at the edge of range), and the config flow now tests the connection — including pairing — before creating the entry, so a misconfigured setup fails in the flow instead of producing a dead device.
- **Registry hygiene**: orphaned devices left behind by removed entries are cleaned up at startup, and devices can now be deleted individually from the device page.
- Requires **pymadoka-ng 0.3.7** (typed connection errors, candidate proxy list, preferred-proxy support; 0.3.7 additionally makes each connection attempt a single path decision, so a mid-retry failover can no longer hand the device to an unbonded proxy; installed automatically).

## v3.1.1 - July 2026

- **Config flow**: manual setup ("Add integration") now takes over a pending
  Bluetooth discovery flow for the same device instead of aborting with
  `already_in_progress`; the discovery card is dismissed automatically once
  the entry is created.
- **Tests/CI**: first pytest suite (Home Assistant test harness) wired into
  the CI workflow alongside ruff.

## v3.1.0 - July 2026

### Madoka Card

- **Tap-to-open on the tile layout**: tapping a `tile` row now opens the **full dial card in a popup** — a self-contained modal overlay (close on ✕, scrim click, or Escape), with no external dependency (browser_mod not required). It stays theme-aware and localized, and updates live. Set `tile_tap: more-info` to open Home Assistant's native more-info dialog instead. Keyboard accessible (Enter/Space, focus ring).
- Bundled card bumped to 0.6.1 — hard-refresh the browser once after updating.

## v3.0.1 - July 2026

- **Madoka Card**: the **tile** layout now keeps the ambient temperature visible when the unit is off (e.g. `23° · Off`) instead of showing only the "Off" label, so the row stays informative in a dense grid. Bundled card bumped to 0.5.2 — hard-refresh the browser once after updating.

## v3.0.0 - July 2026

A first-class dashboard experience, guided recovery, and self-healing reliability.

### Madoka Card (bundled)

- A dial-style Lovelace card shipped **inside the integration** (auto-registered, no separate install) that mirrors the physical BRC1H: a state-colored glowing halo, a setpoint arc, fan segments, `−`/`○`/`+` controls, a mode switcher, an eye-brightness slider, a 12 h temperature sparkline and filter/signal chips.
- Three layouts: **full** (default), **compact**, and an ultra-compact **tile** row (`layout: tile`) that lines up with HA's tile cards in a dense grid.
- Zero config — it auto-discovers the sibling entities (outdoor temperature, brightness, filter, signal) from the same device; you only give it the `climate.*` entity. Theme-aware, and internationalized (mode names from HA's own climate translations; card words in en/fr/es/de/it/nl).

### Setup & recovery

- **Repair issue**: after several consecutive failed polls, an actionable *device unreachable* repair appears (linking the pairing/proxy documentation) and clears itself on recovery — turning a silent unavailable device into a fixable message.
- **Reconnect button** (diagnostic, always available): drops and re-establishes the Bluetooth link on demand.

### Reliability & stats

- **Self-healing reconnect fixed** (requires **pymadoka-ng 0.3.5**): re-pairing now happens on every reconnect. Because the bond is stored per Bluetooth proxy, a dropped link — or the Reconnect button — used to fail with `Insufficient authentication`; it now recovers cleanly. Validated on hardware.
- **Adaptive polling**: a command triggers an immediate refresh plus a short follow-up, so the UI reflects the device applying the change without waiting a poll cycle.
- **Operating-time sensor**: cumulative hours the unit has been powered on, persisted across restarts.
- Brand icon ships locally (displayed on HA ≥ 2026.3); entity icons via `icons.json`, including a state-aware filter alert.

### Upgrading from 2.4.x

Update via HACS and restart. Entity IDs and history are preserved (a couple of new diagnostic entities appear). The bundled library moves to **pymadoka-ng 0.3.5** on PyPI (installed automatically). The Madoka Card resource is registered automatically — hard-refresh the browser once.

## v2.4.0 - July 2026

### HA Integration — "Modern Bluetooth" release

- **ESPHome Bluetooth proxy support**: connections now go exclusively through Home Assistant's Bluetooth stack (`bleak-retry-connector`), so the thermostat can be reached through any ESPHome Bluetooth proxy — the HA server no longer needs to be within BLE range. The Linux-only `bluetoothctl` shell-out at setup is gone (`force_update` entry option is now ignored).
- **Automatic discovery**: BRC1H thermostats advertised near HA are discovered and offered in the UI (matched on the Madoka BLE service UUID — the units advertise the local name "Daikin", verified on hardware). The manual flow now shows a dropdown of discovered devices with a free-MAC fallback.
- **DataUpdateCoordinator**: one shared BLE poll per device instead of independent per-entity updates; entities become unavailable when polling fails; setup raises "not ready" (with automatic retry) when the device is unreachable.
- **Dual setpoint in AUTO mode**: when the device reports `range_enabled`, the climate entity exposes separate heating/cooling target temperatures (`TARGET_TEMPERATURE_RANGE`).
- **Device-reported temperature limits**: `min_temp`/`max_temp` are read from the thermostat's own setpoint limits when available (fallback 16–32 °C).
- **New entity**: Bluetooth signal strength (RSSI) diagnostic sensor, disabled by default.
- **Options flow**: configurable poll interval (10–600 s, default 60 s).
- **Diagnostics**: downloadable config-entry diagnostics with MAC redaction.
- **Device registry**: model, hardware and software versions from the device info characteristics.
- **Modern entity naming** (`has_entity_name` + translation keys) and a **French translation** (en/es/fr). Entity IDs and unique IDs are unchanged; displayed names may differ slightly.
- **Brand icon**: a BRC1H-inspired icon ships inside the integration (`brand/` folder, displayed on HA ≥ 2026.3) — no more "icon not available" placeholder on discovery cards; entity icons move to `icons.json` with a state-aware filter alert.
- **Self-healing polling**: every poll cycle re-establishes the BLE connection if it dropped (or aborted), so a transient failure no longer requires reloading the integration.
- **Errors surface in the UI**: failed commands (set temperature, mode, fan, etc.) now raise a visible Home Assistant error instead of silently reverting on the next poll.
- **Setpoint writes no longer clobber device settings**: updates echo the thermostat's own range mode and configured limits back instead of resetting them (long-standing pymadoka behavior, fixed in 0.3.0).
- **MAC normalization**: manually entered addresses are normalized to the canonical form, fixing "device not found" loops for `aa-bb-...` style input and preventing duplicate entries from discovery.
- **Proxy pairing (validated on hardware)**: pymadoka now pairs explicitly (MITM) before subscribing to notifications — the BRC1H silently ignores unauthenticated clients, which is why proxied connections used to hang with no response. The proxy itself needs a small YAML addition (io_capability + a numeric-comparison responder); see the README's Requirements section.
- **pymadoka-ng 0.3.2** (dist renamed; import stays `pymadoka`): modern pyproject packaging (lean core: `bleak` + `bleak-retry-connector`; CLI/MQTT moved to extras), unit tests + CI, explicit `pair()` + settle delay before the first command, per-feature query retry, fix for a hang when the device was out of range at setup (swallowed task cancellation), proper cancellation propagation in the send path, and orphan-reconnect prevention on unload. The dist rename also works around HA never re-installing a git requirement whose package is already present.
- Version bumped to 2.4.0; requires **pymadoka-ng 0.3.4 from PyPI** (`pymadoka-ng==0.3.4`, no longer a git requirement — HA now reinstalls cleanly on every version bump).
- **Upgrading from ≤ v2.3.x**: the old `pymadoka` Python dist may remain installed alongside `pymadoka-ng` (they share files). Harmless day to day, but avoid `pip uninstall pymadoka` inside the HA container — it would delete shared files. The situation resolves itself at the next HA Core update (fresh container).

No ESPHome changes. ESPHome users should keep `ref: v2.1.1`.

---

## v2.3.0 - Juin 2026

### HA Integration

- **Correctif `bleak`** : la lib `pymadoka` n'importe plus `discover` (supprimé dans bleak 0.20). L'intégration HA native fonctionne désormais sur les versions récentes de Home Assistant — l'option ESPHome n'est plus un contournement obligatoire. Merci à [@andreaippo](https://github.com/andreaippo) (PR #13 + pymadoka #30).
- **Chemin Bluetooth HA** : connexion via la pile Bluetooth de Home Assistant (`bleak_retry_connector`) avec reconnexion à backoff exponentiel ; ajout de `dependencies: ["bluetooth"]`. Le chemin standalone/CLI de pymadoka reste fonctionnel (`hass=None`).
- **Robustesse** : verrou par opération + timeout de 10 s sur chaque commande, garde anti-réentrance sur `start()`, `cleanup()` plus sûr.
- **Config flow par appareil** : un thermostat par entrée (`address` + `friendly_name`), `unique_id` = MAC. Corrige le blocage du flow avec plusieurs adresses MAC. Les entrées existantes (liste `devices`) restent prises en charge (rétro-compatibilité, pas de re-création nécessaire).
- **Nouvelle entité** : `number` pour la luminosité de la LED (eye brightness), 0–19 — parité avec le composant ESPHome.
- **Correctifs** : `async_unload_entry` libère désormais correctement les ressources (`stop()` des controllers, retour de l'état) ; `sensor` utilise `native_unit_of_measurement` ; `hacs.json` corrigé.
- Version bumped to 2.3.0 ; pymadoka 0.2.16.

No ESPHome changes. ESPHome users should keep `ref: v2.1.1`.

---

## v2.2.0 - Juin 2026

### HA Integration

- **Nouvelle entité** : `binary_sensor` pour l'alerte filtre (`device_class: problem`)
- **Nouvelle entité** : `button` pour réinitialiser le compteur filtre (`entity_category: diagnostic`)
- **Restructuration** : fichiers déplacés vers `custom_components/daikin_madoka/` (standard HACS — installation transparente pour les utilisateurs existants)
- **Parité ESPHome** : l'intégration HA directe expose désormais les mêmes entités filtre que le composant ESPHome
- Version bumped to 2.2.0

No ESPHome changes. ESPHome users should keep `ref: v2.1.1`.

---

## v2.1.1 - Avril 2026

### Fixes

- **ble_client**: declare `synchronous=True/False` on all 6 `register_action()` calls — removes ESPHome 2026.4 warnings about missing `synchronous=` parameter
- **madoka**: both `esphome/components/` and `esphome_components/` copies now use `add_feature_flags()` consistently — removes remaining `-Wdeprecated-declarations` compiler warnings

No behaviour change. Thanks to [@Dvorf](https://github.com/Dvorf) for identifying both issues.

---

## v2.1.0 - Avril 2026

### ESPHome

- **Nouvelles entités** : `outdoor_temperature`, `clean_filter`, `firmware_version`, `eye_brightness`, `reset_filter` exposées par le composant madoka
- **Suppression du `ble_client` local** : ESPHome 2026.4 gère nativement la gestion des connexions BLE, le composant local n'est plus nécessaire
- **Correction deprecations ESPHome 2026.4** : `ClimateTraits.set_supports_current_temperature()` et `set_supports_two_point_target_temperature()` remplacés par `add_feature_flags()`
- **Correction `AUTO_LOAD`** : ajout des dépendances `binary_sensor`, `button`, `number`, `sensor`, `text_sensor` dans `climate.py`
- **Script stop/start BLE amélioré** : ajout de `ble_client.disconnect` explicite en plus de `stop_scan()` pour libérer correctement le thermostat lors du ré-appairage téléphone
- **Reconnexion conditionnelle** : le `on_disconnect` ne relance la connexion que si le switch proxy est actif

### Compatibilité

Requiert **ESPHome 2025.10+**. Testé et validé sur ESPHome 2026.4.0.

---

## v2.0.0 - Octobre 2025

### Ajouts

- Composants ESPHome dans `esphome_components/madoka/`
- Support ESP32-S3 (M5Stack Atom S3 Lite)
- Documentation complète (README, exemple de configuration)
- Intégration HA directe (existante, inchangée)

### Crédits

- Intégration HA originale : [@mduran80](https://github.com/mduran80/daikin_madoka)
- Composant ESPHome madoka : [Petapton/esphome](https://github.com/Petapton/esphome)
- Support ESP32-S3 et switch ré-appairage : [@Quev1n](https://forum.hacf.fr)

"""Support for the Daikin Madoka HVAC."""
import copy
from typing import Any

from pymadoka import (
    FanSpeedEnum,
    FanSpeedStatus,
    OperationModeEnum,
    OperationModeStatus,
    PowerStateStatus,
    SetPointStatus,
    VentilationModeEnum,
    VentilationStatus,
)

from homeassistant.components.climate import (
    ClimateEntity,
    ClimateEntityFeature,
    HVACAction,
    HVACMode,
)
from homeassistant.components.climate.const import (
    ATTR_HVAC_MODE,
    ATTR_TARGET_TEMP_HIGH,
    ATTR_TARGET_TEMP_LOW,
    FAN_AUTO,
    FAN_HIGH,
    FAN_LOW,
    FAN_MEDIUM,
)
from homeassistant.const import ATTR_TEMPERATURE, UnitOfTemperature
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import (
    CONF_DEVICE_TYPE,
    DEFAULT_DEVICE_TYPE,
    DEVICE_TYPE_VENTILATION,
    DOMAIN,
    MAX_TEMP,
    MIN_TEMP,
)
from .coordinator import MadokaConfigEntry
from .entity import MadokaEntity

# Home Assistant 2026.11 renamed the climate temperature members to native_*
# (the old names warn and stop working in 2027.11). Older cores only read the
# old names, so they are aliased below when the core predates the rename.
_NATIVE_TEMPERATURES = hasattr(ClimateEntity, "native_current_temperature")

# HVACMode.OFF has no Daikin operation mode on purpose: the BRC1H models
# "off" as a power state, not a mode. async_set_hvac_mode handles OFF by
# writing the power state only, and hvac_mode reports OFF from the power
# state before consulting this map.
HA_MODE_TO_DAIKIN = {
    HVACMode.FAN_ONLY: OperationModeEnum.FAN,
    HVACMode.DRY: OperationModeEnum.DRY,
    HVACMode.COOL: OperationModeEnum.COOL,
    HVACMode.HEAT: OperationModeEnum.HEAT,
    HVACMode.AUTO: OperationModeEnum.AUTO,
}

DAIKIN_TO_HA_MODE = {
    OperationModeEnum.FAN: HVACMode.FAN_ONLY,
    OperationModeEnum.DRY: HVACMode.DRY,
    OperationModeEnum.COOL: HVACMode.COOL,
    OperationModeEnum.HEAT: HVACMode.HEAT,
    OperationModeEnum.AUTO: HVACMode.AUTO,
}

# A VAM (ventilation-only) unit reports/accepts operation mode VENTILATION and
# exposes just OFF + FAN_ONLY. FAN_ONLY must map to VENTILATION here (not FAN, as
# a thermostat does), which is why the write mapping is per-device-type.
# As with HA_MODE_TO_DAIKIN, HVACMode.OFF is deliberately absent: it is a power
# state, not an operation mode.
HA_MODE_TO_DAIKIN_VENTILATION = {
    HVACMode.FAN_ONLY: OperationModeEnum.VENTILATION,
}

DAIKIN_TO_HA_MODE_VENTILATION = {
    OperationModeEnum.VENTILATION: HVACMode.FAN_ONLY,
}

VENTILATION_HVAC_MODES = [HVACMode.OFF, HVACMode.FAN_ONLY]

HA_FAN_MODE_TO_DAIKIN = {
    FAN_LOW: FanSpeedEnum.LOW,
    FAN_MEDIUM: FanSpeedEnum.MID,
    FAN_HIGH: FanSpeedEnum.HIGH,
    FAN_AUTO: FanSpeedEnum.AUTO,
}

# A VAM runs its fan at two speeds only. Asked for anything else it does not
# answer with an error, it simply ignores the write and stays where it was, so
# offering MID or AUTO would give a control that silently does nothing.
VENTILATION_FAN_MODES = [FAN_LOW, FAN_HIGH]

# How the VAM routes air. It has nothing to do with HVACMode, so it is exposed
# as the preset instead: on function 0x0031 this is argument 0x20, alongside
# the fan speed in argument 0x21.
PRESET_VENTILATION_AUTO = "ventilation_auto"
PRESET_HEAT_EXCHANGE = "heat_exchange"
PRESET_BYPASS = "bypass"

HA_PRESET_TO_VENTILATION_MODE = {
    PRESET_VENTILATION_AUTO: VentilationModeEnum.AUTO,
    PRESET_HEAT_EXCHANGE: VentilationModeEnum.HEAT_EXCHANGE,
    PRESET_BYPASS: VentilationModeEnum.BYPASS,
}

VENTILATION_MODE_TO_HA_PRESET = {
    mode: preset for preset, mode in HA_PRESET_TO_VENTILATION_MODE.items()
}

DAIKIN_TO_HA_FAN_MODE = {
    FanSpeedEnum.LOW: FAN_LOW,
    FanSpeedEnum.MID: FAN_MEDIUM,
    FanSpeedEnum.HIGH: FAN_HIGH,
    FanSpeedEnum.AUTO: FAN_AUTO,
}

DAIKIN_TO_HA_CURRENT_HVAC_MODE = {
    OperationModeEnum.FAN: HVACAction.FAN,
    OperationModeEnum.DRY: HVACAction.DRYING,
    OperationModeEnum.COOL: HVACAction.COOLING,
    OperationModeEnum.HEAT: HVACAction.HEATING,
    OperationModeEnum.VENTILATION: HVACAction.FAN,
}


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MadokaConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up Daikin climate based on config_entry."""
    device_type = entry.data.get(CONF_DEVICE_TYPE, DEFAULT_DEVICE_TYPE)
    async_add_entities(
        DaikinMadokaClimate(coordinator, device_type)
        for coordinator in entry.runtime_data.values()
    )


class DaikinMadokaClimate(MadokaEntity, ClimateEntity):
    """Representation of a Daikin HVAC."""

    _attr_name = None
    _attr_translation_key = "madoka"
    _attr_native_temperature_unit = UnitOfTemperature.CELSIUS
    if not _NATIVE_TEMPERATURES:
        _attr_temperature_unit = UnitOfTemperature.CELSIUS
    # The BLE frames carry 1/128 degree resolution, but pymadoka-ng's SetPointStatus API is
    # whole-degree only (int setpoints, round() on decode), so a finer step
    # would just snap back after the next poll.
    _attr_target_temperature_step = 1
    _attr_hvac_modes = [*HA_MODE_TO_DAIKIN, HVACMode.OFF]
    _attr_fan_modes = list(HA_FAN_MODE_TO_DAIKIN)

    @property
    def fan_modes(self) -> list[str]:
        """The fan speeds the unit accepts.

        Function 0x0050 reports a mask of the accepted speeds per mode
        (arguments 0x12 cooling, 0x13 heating), and bit 0 is the automatic
        speed: an indoor unit without it ignores an AUTO write, from the
        official app as much as from here. pymadoka-ng reads it as
        supports_auto, true until the masks have been read.
        """
        if self._is_ventilation:
            return self._attr_fan_modes
        status = self.controller.fan_speed.status
        if status is not None and not status.supports_auto:
            return [mode for mode in self._attr_fan_modes if mode != FAN_AUTO]
        return self._attr_fan_modes

    def __init__(self, coordinator, device_type: str = DEFAULT_DEVICE_TYPE) -> None:
        """Initialize; a VAM exposes only OFF + FAN_ONLY and two fan speeds."""
        super().__init__(coordinator)
        self._is_ventilation = device_type == DEVICE_TYPE_VENTILATION
        if self._is_ventilation:
            self._attr_hvac_modes = VENTILATION_HVAC_MODES
            self._attr_fan_modes = VENTILATION_FAN_MODES
            self._mode_to_daikin = HA_MODE_TO_DAIKIN_VENTILATION
            self._daikin_to_mode = DAIKIN_TO_HA_MODE_VENTILATION
        else:
            self._attr_hvac_modes = [*HA_MODE_TO_DAIKIN, HVACMode.OFF]
            self._attr_fan_modes = list(HA_FAN_MODE_TO_DAIKIN)
            self._mode_to_daikin = HA_MODE_TO_DAIKIN
            self._daikin_to_mode = DAIKIN_TO_HA_MODE

    @property
    def _set_point(self) -> SetPointStatus | None:
        return self.controller.set_point.status

    @property
    def _device_mode(self) -> OperationModeEnum | None:
        """The unit's operation mode, which it keeps while powered off.

        Setpoint display, limits and fan speed follow this rather than
        hvac_mode: a setpoint write made while off is built from it, so the
        UI has to show the register that write will move.
        """
        status = self.controller.operation_mode.status
        return None if status is None else status.operation_mode

    @property
    def _range_active(self) -> bool:
        """Dual setpoint UI applies in AUTO mode when the device has it enabled."""
        return (
            self._device_mode == OperationModeEnum.AUTO
            and self._set_point is not None
            and bool(self._set_point.range_enabled)
        )

    @property
    def supported_features(self) -> ClimateEntityFeature:
        """Return the list of supported features."""
        features = (
            ClimateEntityFeature.FAN_MODE
            | ClimateEntityFeature.TURN_ON
            | ClimateEntityFeature.TURN_OFF
        )
        # A ventilation (VAM) unit has no temperature setpoint. Its ventilation
        # mode (auto / heat exchange / bypass) rides on the preset instead.
        if self._is_ventilation:
            return features | ClimateEntityFeature.PRESET_MODE
        if self._range_active:
            features |= ClimateEntityFeature.TARGET_TEMPERATURE_RANGE
        else:
            features |= ClimateEntityFeature.TARGET_TEMPERATURE
        return features

    @property
    def native_current_temperature(self) -> float | None:
        """Return the current temperature."""
        if self.controller.temperatures.status is None:
            return None
        return self.controller.temperatures.status.indoor

    @property
    def native_target_temperature(self) -> float | None:
        """Return the temperature we try to reach."""
        if self._is_ventilation:
            return None
        if self._set_point is None or self._range_active:
            return None
        if self._device_mode == OperationModeEnum.HEAT:
            return self._set_point.heating_set_point
        return self._set_point.cooling_set_point

    @property
    def native_target_temperature_low(self) -> float | None:
        """Return the lower (heating) setpoint in AUTO range mode."""
        if (set_point := self._set_point) is None or not self._range_active:
            return None
        return set_point.heating_set_point

    @property
    def native_target_temperature_high(self) -> float | None:
        """Return the upper (cooling) setpoint in AUTO range mode."""
        if (set_point := self._set_point) is None or not self._range_active:
            return None
        return set_point.cooling_set_point

    if not _NATIVE_TEMPERATURES:
        current_temperature = property(lambda self: self.native_current_temperature)
        target_temperature = property(lambda self: self.native_target_temperature)
        target_temperature_low = property(
            lambda self: self.native_target_temperature_low
        )
        target_temperature_high = property(
            lambda self: self.native_target_temperature_high
        )

    def _register_limits(
        self,
    ) -> tuple[int | None, int | None, int | None, int | None]:
        """Cooling low/high, heating low/high; None where not reported (0)."""
        set_point = self._set_point
        if set_point is None:
            return None, None, None, None
        return (
            set_point.cooling_lowerlimit or None,
            set_point.cooling_upperlimit or None,
            set_point.heating_lowerlimit or None,
            set_point.heating_upperlimit or None,
        )

    def _mode_limits(self, mode: OperationModeEnum | None) -> tuple[float, float]:
        """Range a single target may take in mode without losing the write.

        It mirrors the pair async_set_temperature builds: every register that
        write moves has to stay inside its own limits, the companion one
        (target -/+ min_differential) included, or the unit drops the pair.
        A limit the device does not report bounds nothing, so the fallback
        MIN_TEMP/MAX_TEMP is never shrunk by the differential.
        """
        set_point = self._set_point
        if set_point is None:
            return MIN_TEMP, MAX_TEMP
        cool_low, cool_high, heat_low, heat_high = self._register_limits()
        gap = set_point.min_differential or 0

        def shifted(limit: int | None, delta: int) -> int | None:
            return None if limit is None else limit + delta

        lows: list[int | None]
        highs: list[int | None]
        if set_point.range_enabled:
            if mode == OperationModeEnum.HEAT:
                lows, highs = [heat_low], [heat_high]
            elif mode == OperationModeEnum.COOL:
                lows, highs = [cool_low], [cool_high]
            elif mode == OperationModeEnum.AUTO:
                # The two range handles ride different registers; each one is
                # checked against its own limits in async_set_temperature.
                lows, highs = [cool_low, heat_low], [cool_high, heat_high]
                return (
                    min((v for v in lows if v is not None), default=MIN_TEMP),
                    max((v for v in highs if v is not None), default=MAX_TEMP),
                )
            else:
                # DRY/FAN: cooling = target, heating may drop to target - gap.
                lows, highs = [cool_low, shifted(heat_low, gap)], [cool_high]
        elif mode == OperationModeEnum.HEAT:
            # heating = target, cooling = target + gap.
            lows = [heat_low, shifted(cool_low, -gap)]
            highs = [heat_high, shifted(cool_high, -gap)]
        else:
            # cooling = target, heating = target - gap.
            lows = [cool_low, shifted(heat_low, gap)]
            highs = [cool_high, shifted(heat_high, gap)]
        return (
            max((v for v in lows if v is not None), default=MIN_TEMP),
            min((v for v in highs if v is not None), default=MAX_TEMP),
        )

    @property
    def min_temp(self) -> float:
        """Return the minimum temperature for the unit's operation mode."""
        return self._mode_limits(self._device_mode)[0]

    @property
    def max_temp(self) -> float:
        """Return the maximum temperature for the unit's operation mode."""
        return self._mode_limits(self._device_mode)[1]

    def _check_in_range(self, temperature: float, low: float, high: float) -> None:
        """Refuse a setpoint the unit would drop without a word."""
        if low <= temperature <= high:
            return
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="temperature_out_of_range",
            translation_placeholders={
                "temperature": str(temperature),
                "min_temp": str(low),
                "max_temp": str(high),
                "device": self.coordinator.device_name,
            },
        )

    async def async_set_temperature(self, **kwargs: Any) -> None:
        """Set new target temperature (single setpoint or AUTO range).

        With hvac_mode (climate.set_temperature accepts it), the mode is
        written first and the setpoint pair is built for that new mode.
        Everything is validated before the first write, so a refused
        temperature does not leave the mode switched behind it.
        """
        if self._is_ventilation:
            return
        set_point = self._set_point
        device_mode = self._device_mode
        if set_point is None or device_mode is None:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="status_unavailable",
                translation_placeholders={"device": self.coordinator.device_name},
            )

        hvac_mode = kwargs.get(ATTR_HVAC_MODE)
        # OFF is a power write only: the unit keeps its operation mode, and
        # the setpoint arithmetic keeps following it. An unsupported mode
        # falls through here and is refused by async_set_hvac_mode before it
        # writes anything.
        operation_mode = (
            device_mode
            if hvac_mode is None
            else self._mode_to_daikin.get(hvac_mode, device_mode)
        )
        differential = set_point.min_differential or 0

        # Copy the parsed status so the write echoes the device's own range
        # mode and limits instead of resetting them.
        new_status: SetPointStatus = copy.copy(set_point)

        target_low = kwargs.get(ATTR_TARGET_TEMP_LOW)
        target_high = kwargs.get(ATTR_TARGET_TEMP_HIGH)
        target = kwargs.get(ATTR_TEMPERATURE)

        if target_low is not None:
            new_status.heating_set_point = round(target_low)
        if target_high is not None:
            new_status.cooling_set_point = round(target_high)
        if target_low is not None or target_high is not None:
            # Each range handle rides its own register, so HA's one
            # min_temp/max_temp cannot bound both: check them here.
            cool_low, cool_high, heat_low, heat_high = self._register_limits()
            if target_low is not None:
                self._check_in_range(
                    new_status.heating_set_point,
                    heat_low or MIN_TEMP,
                    heat_high or MAX_TEMP,
                )
            if target_high is not None:
                self._check_in_range(
                    new_status.cooling_set_point,
                    cool_low or MIN_TEMP,
                    cool_high or MAX_TEMP,
                )
            gap = new_status.cooling_set_point - new_status.heating_set_point
            if gap < differential:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="setpoint_gap_too_small",
                    translation_placeholders={
                        "low": str(new_status.heating_set_point),
                        "high": str(new_status.cooling_set_point),
                        "differential": str(differential),
                        "device": self.coordinator.device_name,
                    },
                )

        if target is not None:
            self._check_in_range(round(target), *self._mode_limits(operation_mode))
            if not set_point.range_enabled:
                # A unit configured for single-setpoint logic (range_enabled = 0)
                # applies the whole pair, so both registers have to carry a
                # value it can accept. Writing only the mode's own setpoint
                # leaves the other one behind, and the BRC1H rejects that
                # mismatch silently: the frame is acknowledged and the setpoint
                # never moves.
                #
                # The pair is not always "both equal". min_differential (attr
                # 0x32) is the minimum gap the unit keeps between cooling and
                # heating. Units reporting 0 store an equal pair as sent. A unit
                # reporting 1 cannot hold one: the frame carries cooling first,
                # so applying heating afterwards breaks the gap and the firmware
                # restores it by pushing cooling up -- which reads back a degree
                # high on every change, and makes a one-degree decrease a no-op.
                # Writing the gap explicitly leaves it nothing to correct.
                if operation_mode == OperationModeEnum.HEAT:
                    new_status.heating_set_point = round(target)
                    new_status.cooling_set_point = round(target) + differential
                else:
                    new_status.cooling_set_point = round(target)
                    new_status.heating_set_point = round(target) - differential
            elif operation_mode == OperationModeEnum.HEAT:
                # Range-capable unit outside AUTO: touch only the setpoint the
                # current mode uses, so the other one survives for AUTO.
                new_status.heating_set_point = round(target)
            elif operation_mode == OperationModeEnum.COOL:
                new_status.cooling_set_point = round(target)
            else:
                # DRY/FAN show and write the cooling register. Setting heating
                # to the same value would break min_differential, so keep it
                # where it is while it respects the gap, else hold it the gap
                # below.
                new_status.cooling_set_point = round(target)
                new_status.heating_set_point = min(
                    new_status.heating_set_point, round(target) - differential
                )

        if hvac_mode is not None:
            await self.async_set_hvac_mode(hvac_mode)
        await self._async_execute(
            "set target temperature",
            lambda: self.controller.set_point.update(new_status),
        )

    @property
    def hvac_mode(self) -> HVACMode | None:
        """Return current operation ie. heat, cool, idle."""
        if self.controller.power_state.status is None:
            return None
        if self.controller.operation_mode.status is None:
            return None

        if self.controller.power_state.status.turn_on is False:
            return HVACMode.OFF

        return self._daikin_to_mode.get(
            self.controller.operation_mode.status.operation_mode
        )

    @property
    def hvac_action(self) -> HVACAction | None:
        """Return the HVAC current action."""
        if self.controller.power_state.status is None:
            return None
        if self.controller.operation_mode.status is None:
            return None

        if self.controller.power_state.status.turn_on is False:
            return HVACAction.OFF

        if (
            self.controller.operation_mode.status.operation_mode
            == OperationModeEnum.AUTO
        ):
            current = self.native_current_temperature
            if current is None:
                return None
            if self._range_active:
                low = self.native_target_temperature_low
                high = self.native_target_temperature_high
                if low is None or high is None:
                    return None
                if current < low:
                    return HVACAction.HEATING
                if current > high:
                    return HVACAction.COOLING
                return HVACAction.IDLE
            if self.native_target_temperature is None:
                return None
            if self.native_target_temperature >= current:
                return HVACAction.HEATING
            return HVACAction.COOLING

        return DAIKIN_TO_HA_CURRENT_HVAC_MODE.get(
            self.controller.operation_mode.status.operation_mode
        )

    async def async_set_hvac_mode(self, hvac_mode: HVACMode) -> None:
        """Set HVAC mode.

        OFF is a power-state write only (the device keeps its last operation
        mode); every other mode writes the operation mode and turns the unit
        on in the same session.
        """
        calls = []
        if hvac_mode != HVACMode.OFF:
            daikin_mode = self._mode_to_daikin.get(hvac_mode)
            if daikin_mode is None:
                raise ServiceValidationError(
                    f"HVAC mode {hvac_mode} is not supported by this device"
                )
            calls.append(
                lambda: self.controller.operation_mode.update(
                    OperationModeStatus(daikin_mode)
                )
            )
        calls.append(
            lambda: self.controller.power_state.update(
                PowerStateStatus(hvac_mode != HVACMode.OFF)
            )
        )
        await self._async_execute("set HVAC mode", *calls)

    @property
    def fan_mode(self) -> str | None:
        """Return the fan setting."""
        if self._is_ventilation:
            status = self._ventilation_status
            if status is None or status.fan_speed is None:
                return None
            mode = DAIKIN_TO_HA_FAN_MODE.get(status.fan_speed)
            # A VAM only advertises two speeds: never report one it does not
            # offer, HA logs an invalid state for a mode outside fan_modes.
            if mode not in self._attr_fan_modes:
                return None
            return mode
        if self.controller.fan_speed.status is None:
            return None
        if self._device_mode == OperationModeEnum.HEAT:
            return DAIKIN_TO_HA_FAN_MODE.get(
                self.controller.fan_speed.status.heating_fan_speed
            )
        return DAIKIN_TO_HA_FAN_MODE.get(
            self.controller.fan_speed.status.cooling_fan_speed
        )

    async def async_set_fan_mode(self, fan_mode: str) -> None:
        """Set fan mode."""
        if self._is_ventilation:
            await self._async_execute(
                "set fan mode",
                lambda: self.controller.ventilation.update(
                    VentilationStatus(fan_speed=HA_FAN_MODE_TO_DAIKIN.get(fan_mode))
                ),
            )
            return
        await self._async_execute(
            "set fan mode",
            lambda: self.controller.fan_speed.update(
                FanSpeedStatus(
                    HA_FAN_MODE_TO_DAIKIN.get(fan_mode),
                    HA_FAN_MODE_TO_DAIKIN.get(fan_mode),
                )
            ),
        )

    @property
    def _ventilation_status(self) -> VentilationStatus | None:
        """Status of function 0x0031, or None on a thermostat."""
        feature = getattr(self.controller, "ventilation", None)
        if feature is None:
            return None
        return feature.status

    @property
    def preset_modes(self) -> list[str] | None:
        """Ventilation modes the VAM reports it supports, in argument 0x12."""
        if not self._is_ventilation:
            return None
        status = self._ventilation_status
        return [
            preset
            for preset, mode in HA_PRESET_TO_VENTILATION_MODE.items()
            if status is None or status.supports_mode(mode)
        ]

    @property
    def preset_mode(self) -> str | None:
        """Return how the VAM is currently routing air."""
        status = self._ventilation_status
        if not self._is_ventilation or status is None:
            return None
        mode = status.ventilation_mode
        if mode is None:
            return None
        return VENTILATION_MODE_TO_HA_PRESET.get(mode)

    async def async_set_preset_mode(self, preset_mode: str) -> None:
        """Set how the VAM routes air."""
        if not self._is_ventilation:
            raise ServiceValidationError(
                "Presets are only available on a ventilation unit"
            )
        mode = HA_PRESET_TO_VENTILATION_MODE.get(preset_mode)
        if mode is None:
            raise ServiceValidationError(
                f"Preset mode {preset_mode} is not supported by this device"
            )
        await self._async_execute(
            "set ventilation mode",
            lambda: self.controller.ventilation.update(
                VentilationStatus(ventilation_mode=mode)
            ),
        )

    async def async_turn_on(self) -> None:
        """Turn device on."""
        await self._async_execute(
            "turn on", lambda: self.controller.power_state.update(PowerStateStatus(True))
        )

    async def async_turn_off(self) -> None:
        """Turn device off."""
        await self._async_execute(
            "turn off",
            lambda: self.controller.power_state.update(PowerStateStatus(False)),
        )

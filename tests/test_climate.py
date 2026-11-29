"""Tests for the climate entity: mode/fan mappings, setpoints, power."""

from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from pymadoka import (
    ConnectionException,
    FanSpeedEnum,
    FanSpeedStatus,
    OperationModeEnum,
    VentilationModeEnum,
    VentilationStatus,
)
from pymadoka.connection import ConnectionStatus
from pytest_homeassistant_custom_component.common import MockConfigEntry

from homeassistant import config_entries
from homeassistant.components.climate import (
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
from homeassistant.const import ATTR_TEMPERATURE
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError

from custom_components.daikin_madoka.climate import (
    DAIKIN_TO_HA_MODE,
    HA_MODE_TO_DAIKIN,
    DaikinMadokaClimate,
)
from custom_components.daikin_madoka.const import (
    CONF_MAC,
    DEFAULT_DEVICE_TYPE,
    DEVICE_TYPE_VENTILATION,
    DOMAIN,
    MAX_TEMP,
    MIN_TEMP,
)
from custom_components.daikin_madoka.coordinator import MadokaCoordinator

MAC = "D0:CF:13:0F:11:F6"


def _set_point_status(
    cooling: int = 25,
    heating: int = 22,
    range_enabled: bool = False,
    min_differential: int = 0,
    cooling_lowerlimit: int | None = None,
    cooling_upperlimit: int | None = None,
    heating_lowerlimit: int | None = None,
    heating_upperlimit: int | None = None,
) -> SimpleNamespace:
    """Setpoint status shaped like pymadoka's SetPointStatus."""
    return SimpleNamespace(
        cooling_set_point=cooling,
        heating_set_point=heating,
        range_enabled=range_enabled,
        min_differential=min_differential,
        cooling_lowerlimit=cooling_lowerlimit,
        cooling_upperlimit=cooling_upperlimit,
        heating_lowerlimit=heating_lowerlimit,
        heating_upperlimit=heating_upperlimit,
    )


def _mock_controller() -> MagicMock:
    """Controller stub with a full, healthy feature snapshot."""
    controller = MagicMock()
    controller.connection.address = MAC
    controller.connection.name = "Daikin"
    controller.connection.connection_status = ConnectionStatus.CONNECTED
    controller.power_state.status = SimpleNamespace(turn_on=True)
    controller.power_state.update = AsyncMock()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.COOL
    )
    controller.operation_mode.update = AsyncMock()
    controller.fan_speed.status = FanSpeedStatus(FanSpeedEnum.HIGH, FanSpeedEnum.LOW)
    controller.fan_speed.update = AsyncMock()
    controller.temperatures.status = SimpleNamespace(indoor=23.0, outdoor=30.0)
    controller.set_point.status = _set_point_status()
    controller.set_point.update = AsyncMock()
    return controller


def _mock_ventilation_controller(
    ventilation_mode: VentilationModeEnum | None = VentilationModeEnum.AUTO,
    fan_speed: FanSpeedEnum | None = FanSpeedEnum.LOW,
    supported_modes: int | None = 0x07,
) -> MagicMock:
    """Controller for a VAM: operation mode VENTILATION plus function 0x0031."""
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.VENTILATION
    )
    status = VentilationStatus(ventilation_mode, fan_speed)
    status.supported_modes = supported_modes
    controller.ventilation = MagicMock()
    controller.ventilation.status = status
    controller.ventilation.update = AsyncMock()
    return controller


def _entity(
    hass: HomeAssistant,
    controller: MagicMock,
    device_type: str = DEFAULT_DEVICE_TYPE,
) -> DaikinMadokaClimate:
    """Climate entity on a coordinator bound to an entry, boost stubbed out."""
    entry = MockConfigEntry(domain=DOMAIN, data={CONF_MAC: MAC})
    entry.add_to_hass(hass)
    token = config_entries.current_entry.set(entry)
    try:
        coordinator = MadokaCoordinator(hass, controller, scan_interval=60)
    finally:
        config_entries.current_entry.reset(token)
    # Write tests only assert the device command; the refresh boost would
    # schedule timers and re-poll the mocked controller for nothing.
    coordinator.async_boost = AsyncMock()
    entity = DaikinMadokaClimate(coordinator, device_type)
    entity.hass = hass
    return entity


# --- Mode mappings ---------------------------------------------------------


@pytest.mark.parametrize(("daikin_mode", "ha_mode"), list(DAIKIN_TO_HA_MODE.items()))
async def test_hvac_mode_maps_daikin_to_ha(
    hass: HomeAssistant, daikin_mode: OperationModeEnum, ha_mode: HVACMode
) -> None:
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(operation_mode=daikin_mode)
    entity = _entity(hass, controller)

    assert entity.hvac_mode is ha_mode


async def test_hvac_mode_off_comes_from_power_state(hass: HomeAssistant) -> None:
    controller = _mock_controller()
    controller.power_state.status = SimpleNamespace(turn_on=False)
    entity = _entity(hass, controller)

    assert entity.hvac_mode is HVACMode.OFF
    assert entity.hvac_action is HVACAction.OFF


async def test_hvac_mode_unknown_while_statuses_missing(
    hass: HomeAssistant,
) -> None:
    controller = _mock_controller()
    controller.power_state.status = None
    entity = _entity(hass, controller)

    assert entity.hvac_mode is None
    assert entity.hvac_action is None


async def test_off_is_offered_but_not_a_device_mode(hass: HomeAssistant) -> None:
    """OFF must be selectable in HA yet never map to a Daikin operation mode."""
    entity = _entity(hass, _mock_controller())

    assert HVACMode.OFF in entity.hvac_modes
    assert HVACMode.OFF not in HA_MODE_TO_DAIKIN


@pytest.mark.parametrize(("ha_mode", "daikin_mode"), list(HA_MODE_TO_DAIKIN.items()))
async def test_set_hvac_mode_writes_mode_and_power(
    hass: HomeAssistant, ha_mode: HVACMode, daikin_mode: OperationModeEnum
) -> None:
    controller = _mock_controller()
    entity = _entity(hass, controller)

    await entity.async_set_hvac_mode(ha_mode)

    assert (
        controller.operation_mode.update.call_args[0][0].operation_mode
        is daikin_mode
    )
    assert controller.power_state.update.call_args[0][0].turn_on is True


async def test_set_hvac_mode_off_writes_power_only(hass: HomeAssistant) -> None:
    controller = _mock_controller()
    entity = _entity(hass, controller)

    await entity.async_set_hvac_mode(HVACMode.OFF)

    controller.operation_mode.update.assert_not_called()
    assert controller.power_state.update.call_args[0][0].turn_on is False


# --- Fan modes -------------------------------------------------------------


async def test_fan_mode_follows_cooling_speed_outside_heat(
    hass: HomeAssistant,
) -> None:
    entity = _entity(hass, _mock_controller())

    assert entity.fan_mode == FAN_HIGH


async def test_fan_mode_follows_heating_speed_in_heat(hass: HomeAssistant) -> None:
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.HEAT
    )
    entity = _entity(hass, controller)

    assert entity.fan_mode == FAN_LOW


async def test_set_fan_mode_writes_both_speeds(hass: HomeAssistant) -> None:
    controller = _mock_controller()
    entity = _entity(hass, controller)

    await entity.async_set_fan_mode(FAN_LOW)

    status = controller.fan_speed.update.call_args[0][0]
    assert status.cooling_fan_speed is FanSpeedEnum.LOW
    assert status.heating_fan_speed is FanSpeedEnum.LOW


async def test_ventilation_offers_two_fan_speeds(hass: HomeAssistant) -> None:
    """A VAM runs at LOW or HIGH; it ignores a write of anything else."""
    entity = _entity(hass, _mock_controller(), DEVICE_TYPE_VENTILATION)

    assert entity.fan_modes == [FAN_LOW, FAN_HIGH]


async def test_thermostat_keeps_all_fan_speeds(hass: HomeAssistant) -> None:
    """Restricting the VAM must not narrow a thermostat's fan modes."""
    entity = _entity(hass, _mock_controller())

    assert entity.fan_modes == [FAN_LOW, FAN_MEDIUM, FAN_HIGH, FAN_AUTO]


def _fan_speed_status(heating_mask: int | None) -> FanSpeedStatus:
    """The fan speed block as read from 0x0050, heating mask as given."""
    status = FanSpeedStatus()
    values = {0x20: bytearray([0x01]), 0x21: bytearray([0x01])}
    if heating_mask is not None:
        values |= {0x12: bytearray([0x1D]), 0x13: bytearray([heating_mask])}
    status.set_values(values)
    return status


async def test_a_unit_refusing_auto_is_not_offered_it(hass: HomeAssistant) -> None:
    """0x0c on the heating mask: the unit ignores AUTO, so it is not offered."""
    controller = _mock_controller()
    controller.fan_speed.status = _fan_speed_status(0x0C)
    entity = _entity(hass, controller)

    assert entity.fan_modes == [FAN_LOW, FAN_MEDIUM, FAN_HIGH]


async def test_a_unit_accepting_auto_keeps_it(hass: HomeAssistant) -> None:
    controller = _mock_controller()
    controller.fan_speed.status = _fan_speed_status(0x0D)
    entity = _entity(hass, controller)

    assert entity.fan_modes == [FAN_LOW, FAN_MEDIUM, FAN_HIGH, FAN_AUTO]


@pytest.mark.parametrize("unread", [None, "no status"])
async def test_auto_is_offered_until_the_masks_are_read(
    hass: HomeAssistant, unread: str | None
) -> None:
    """Nothing is taken away on the strength of a value nobody has read."""
    controller = _mock_controller()
    controller.fan_speed.status = None if unread else _fan_speed_status(None)
    entity = _entity(hass, controller)

    assert entity.fan_modes == [FAN_LOW, FAN_MEDIUM, FAN_HIGH, FAN_AUTO]


async def test_ventilation_ignores_the_thermostat_masks(hass: HomeAssistant) -> None:
    """A VAM's two speeds come from 0x0031, whatever 0x0050 reports."""
    controller = _mock_ventilation_controller()
    controller.fan_speed.status = _fan_speed_status(0x0C)
    entity = _entity(hass, controller, DEVICE_TYPE_VENTILATION)

    assert entity.fan_modes == [FAN_LOW, FAN_HIGH]


# --- Ventilation (VAM, function 0x0031) ------------------------------------


async def test_ventilation_fan_mode_reads_function_0031(
    hass: HomeAssistant,
) -> None:
    """Fan speed must come from 0x0031, not from the inert 0x0050."""
    controller = _mock_ventilation_controller(fan_speed=FanSpeedEnum.HIGH)
    # 0x0050 answers on a VAM but never changes; reading it would report LOW.
    controller.fan_speed.status = SimpleNamespace(
        cooling_fan_speed=FanSpeedEnum.LOW, heating_fan_speed=FanSpeedEnum.LOW
    )
    entity = _entity(hass, controller, DEVICE_TYPE_VENTILATION)

    assert entity.fan_mode == FAN_HIGH


async def test_ventilation_fan_mode_is_unknown_without_a_status(
    hass: HomeAssistant,
) -> None:
    controller = _mock_ventilation_controller()
    controller.ventilation.status = None
    entity = _entity(hass, controller, DEVICE_TYPE_VENTILATION)

    assert entity.fan_mode is None


async def test_ventilation_fan_mode_ignores_a_speed_it_does_not_offer(
    hass: HomeAssistant,
) -> None:
    """Reporting a mode outside fan_modes makes HA log an invalid state."""
    controller = _mock_ventilation_controller(fan_speed=FanSpeedEnum.MID)
    entity = _entity(hass, controller, DEVICE_TYPE_VENTILATION)

    assert entity.fan_mode is None


async def test_ventilation_set_hvac_mode_rejects_an_unsupported_mode(
    hass: HomeAssistant,
) -> None:
    """A mode with no Daikin equivalent must fail, not write a null mode."""
    controller = _mock_ventilation_controller()
    entity = _entity(hass, controller, DEVICE_TYPE_VENTILATION)

    with pytest.raises(ServiceValidationError):
        await entity.async_set_hvac_mode(HVACMode.HEAT)

    controller.operation_mode.update.assert_not_called()
    controller.power_state.update.assert_not_called()


async def test_ventilation_set_fan_mode_writes_only_the_speed(
    hass: HomeAssistant,
) -> None:
    """The unit applies whatever it is sent, so the mode must not ride along."""
    controller = _mock_ventilation_controller()
    entity = _entity(hass, controller, DEVICE_TYPE_VENTILATION)

    await entity.async_set_fan_mode(FAN_HIGH)

    controller.fan_speed.update.assert_not_called()
    status = controller.ventilation.update.call_args[0][0]
    assert status.fan_speed is FanSpeedEnum.HIGH
    assert status.ventilation_mode is None


async def test_ventilation_exposes_the_mode_as_a_preset(
    hass: HomeAssistant,
) -> None:
    entity = _entity(
        hass,
        _mock_ventilation_controller(VentilationModeEnum.BYPASS),
        DEVICE_TYPE_VENTILATION,
    )

    assert entity.preset_mode == "bypass"
    assert entity.preset_modes == ["ventilation_auto", "heat_exchange", "bypass"]
    assert ClimateEntityFeature.PRESET_MODE in entity.supported_features


async def test_ventilation_presets_follow_the_supported_mask(
    hass: HomeAssistant,
) -> None:
    """Argument 0x12 says which modes the unit actually has."""
    entity = _entity(
        hass,
        _mock_ventilation_controller(supported_modes=0x03),
        DEVICE_TYPE_VENTILATION,
    )

    assert entity.preset_modes == ["ventilation_auto", "heat_exchange"]


async def test_ventilation_set_preset_writes_only_the_mode(
    hass: HomeAssistant,
) -> None:
    controller = _mock_ventilation_controller()
    entity = _entity(hass, controller, DEVICE_TYPE_VENTILATION)

    await entity.async_set_preset_mode("heat_exchange")

    status = controller.ventilation.update.call_args[0][0]
    assert status.ventilation_mode is VentilationModeEnum.HEAT_EXCHANGE
    assert status.fan_speed is None


async def test_ventilation_rejects_an_unknown_preset(hass: HomeAssistant) -> None:
    """An unusable preset raises rather than doing nothing in silence."""
    controller = _mock_ventilation_controller()
    entity = _entity(hass, controller, DEVICE_TYPE_VENTILATION)

    with pytest.raises(ServiceValidationError):
        await entity.async_set_preset_mode("turbo")

    controller.ventilation.update.assert_not_called()


async def test_thermostat_rejects_a_preset(hass: HomeAssistant) -> None:
    """A thermostat has no presets at all, so any of them is a service error."""
    controller = _mock_controller()
    entity = _entity(hass, controller)

    with pytest.raises(ServiceValidationError):
        await entity.async_set_preset_mode("auto")


async def test_thermostat_has_no_preset(hass: HomeAssistant) -> None:
    """Presets are the VAM's air routing; a thermostat has nothing to put there."""
    entity = _entity(hass, _mock_controller())

    assert entity.preset_modes is None
    assert entity.preset_mode is None
    assert ClimateEntityFeature.PRESET_MODE not in entity.supported_features


# --- AUTO range / supported features ---------------------------------------


async def test_range_inactive_outside_auto(hass: HomeAssistant) -> None:
    controller = _mock_controller()
    controller.set_point.status = _set_point_status(range_enabled=True)
    entity = _entity(hass, controller)

    # COOL mode: range stays off even though the device has it enabled.
    assert entity._range_active is False
    assert entity.supported_features & ClimateEntityFeature.TARGET_TEMPERATURE
    assert entity.native_target_temperature == 25
    assert entity.native_target_temperature_low is None


async def test_range_active_in_auto_with_range_enabled(
    hass: HomeAssistant,
) -> None:
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.AUTO
    )
    controller.set_point.status = _set_point_status(range_enabled=True)
    entity = _entity(hass, controller)

    assert entity._range_active is True
    assert entity.supported_features & ClimateEntityFeature.TARGET_TEMPERATURE_RANGE
    assert entity.native_target_temperature is None
    assert entity.native_target_temperature_low == 22
    assert entity.native_target_temperature_high == 25


async def test_auto_without_range_uses_single_setpoint(
    hass: HomeAssistant,
) -> None:
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.AUTO
    )
    entity = _entity(hass, controller)

    assert entity._range_active is False
    assert entity.supported_features & ClimateEntityFeature.TARGET_TEMPERATURE


async def test_hvac_action_in_auto_range(hass: HomeAssistant) -> None:
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.AUTO
    )
    controller.set_point.status = _set_point_status(
        cooling=25, heating=22, range_enabled=True
    )
    entity = _entity(hass, controller)

    controller.temperatures.status = SimpleNamespace(indoor=20.0, outdoor=30.0)
    assert entity.hvac_action is HVACAction.HEATING
    controller.temperatures.status = SimpleNamespace(indoor=27.0, outdoor=30.0)
    assert entity.hvac_action is HVACAction.COOLING
    controller.temperatures.status = SimpleNamespace(indoor=23.0, outdoor=30.0)
    assert entity.hvac_action is HVACAction.IDLE


# --- Temperature limits ----------------------------------------------------


_LIMITS = {
    "cooling_lowerlimit": 18,
    "cooling_upperlimit": 30,
    "heating_lowerlimit": 10,
    "heating_upperlimit": 26,
}


@pytest.mark.parametrize(
    ("mode", "differential", "expected"),
    [
        # COOL writes cooling = target and heating = target - differential,
        # so both registers bound the target.
        (OperationModeEnum.COOL, 0, (18, 26)),
        (OperationModeEnum.COOL, 1, (18, 27)),
        # HEAT writes heating = target and cooling = target + differential.
        (OperationModeEnum.HEAT, 0, (18, 26)),
        (OperationModeEnum.HEAT, 1, (17, 26)),
        # AUTO, DRY and FAN take the COOL arithmetic on a single-setpoint unit.
        (OperationModeEnum.AUTO, 1, (18, 27)),
        (OperationModeEnum.DRY, 0, (18, 26)),
    ],
)
async def test_min_max_on_single_setpoint_unit_keep_both_registers_valid(
    hass: HomeAssistant,
    mode: OperationModeEnum,
    differential: int,
    expected: tuple[int, int],
) -> None:
    """Both registers are written, so neither may leave its own range.

    Taking min/max over both registers let HA accept a target under the
    cooling lower limit in COOL, and at the edges the companion register
    (target -/+ differential) fell outside its range: the unit then drops
    the whole pair without a word.
    """
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(operation_mode=mode)
    controller.set_point.status = _set_point_status(
        min_differential=differential, **_LIMITS
    )
    entity = _entity(hass, controller)

    assert (entity.min_temp, entity.max_temp) == expected


@pytest.mark.parametrize(
    ("mode", "expected"),
    [
        (OperationModeEnum.COOL, (18, 30)),
        (OperationModeEnum.HEAT, (10, 26)),
        # The range handles each ride their own register, checked on write.
        (OperationModeEnum.AUTO, (10, 30)),
        # DRY/FAN write cooling, and may pull heating down by the gap.
        (OperationModeEnum.DRY, (18, 30)),
    ],
)
async def test_min_max_on_range_capable_unit_follow_the_written_register(
    hass: HomeAssistant, mode: OperationModeEnum, expected: tuple[int, int]
) -> None:
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(operation_mode=mode)
    controller.set_point.status = _set_point_status(
        range_enabled=True, min_differential=1, **_LIMITS
    )
    entity = _entity(hass, controller)

    assert (entity.min_temp, entity.max_temp) == expected


async def test_min_max_follow_the_last_mode_while_off(hass: HomeAssistant) -> None:
    """Off, the limits belong to the mode the next write will use."""
    controller = _mock_controller()
    controller.power_state.status = SimpleNamespace(turn_on=False)
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.HEAT
    )
    controller.set_point.status = _set_point_status(range_enabled=True, **_LIMITS)
    entity = _entity(hass, controller)

    assert (entity.min_temp, entity.max_temp) == (10, 26)


async def test_min_max_do_not_shrink_on_unreported_limits(
    hass: HomeAssistant,
) -> None:
    """MIN_TEMP/MAX_TEMP are a fallback, not the device's own range."""
    controller = _mock_controller()
    controller.set_point.status = _set_point_status(min_differential=1)
    entity = _entity(hass, controller)

    assert entity.min_temp == MIN_TEMP
    assert entity.max_temp == MAX_TEMP


async def test_min_max_defaults_without_device_limits(
    hass: HomeAssistant,
) -> None:
    controller = _mock_controller()
    entity = _entity(hass, controller)
    assert entity.min_temp == MIN_TEMP
    assert entity.max_temp == MAX_TEMP

    controller.set_point.status = None
    assert entity.min_temp == MIN_TEMP
    assert entity.max_temp == MAX_TEMP


# --- Setpoint writes -------------------------------------------------------


async def test_set_temperature_in_cool_updates_cooling_only_when_range_capable(
    hass: HomeAssistant,
) -> None:
    """A range-capable unit keeps its heating setpoint for AUTO."""
    controller = _mock_controller()
    controller.set_point.status = _set_point_status(range_enabled=True)
    entity = _entity(hass, controller)

    await entity.async_set_temperature(**{ATTR_TEMPERATURE: 20.6})

    status = controller.set_point.update.call_args[0][0]
    assert status.cooling_set_point == 21
    assert status.heating_set_point == 22  # untouched


async def test_set_temperature_in_heat_updates_heating_only_when_range_capable(
    hass: HomeAssistant,
) -> None:
    """A range-capable unit keeps its cooling setpoint for AUTO."""
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.HEAT
    )
    controller.set_point.status = _set_point_status(range_enabled=True)
    entity = _entity(hass, controller)

    await entity.async_set_temperature(**{ATTR_TEMPERATURE: 19})

    status = controller.set_point.update.call_args[0][0]
    assert status.heating_set_point == 19
    assert status.cooling_set_point == 25  # untouched


async def test_set_temperature_in_auto_updates_both(hass: HomeAssistant) -> None:
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.AUTO
    )
    entity = _entity(hass, controller)

    await entity.async_set_temperature(**{ATTR_TEMPERATURE: 24})

    status = controller.set_point.update.call_args[0][0]
    assert status.cooling_set_point == 24
    assert status.heating_set_point == 24


async def test_set_temperature_range_updates_both_setpoints(
    hass: HomeAssistant,
) -> None:
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.AUTO
    )
    controller.set_point.status = _set_point_status(range_enabled=True)
    entity = _entity(hass, controller)

    await entity.async_set_temperature(
        **{ATTR_TARGET_TEMP_LOW: 20, ATTR_TARGET_TEMP_HIGH: 26}
    )

    status = controller.set_point.update.call_args[0][0]
    assert status.heating_set_point == 20
    assert status.cooling_set_point == 26
    # The write echoes the device's own range mode instead of resetting it.
    assert status.range_enabled is True


async def test_set_temperature_on_single_setpoint_unit_writes_both_in_cool(
    hass: HomeAssistant,
) -> None:
    """A unit with range_enabled = 0 only accepts a matching setpoint pair.

    Writing cooling alone leaves the pair mismatched, which the BRC1H rejects
    silently: the frame is acknowledged and the setpoint never moves.
    """
    controller = _mock_controller()
    controller.set_point.status = _set_point_status(cooling=24, heating=24)
    entity = _entity(hass, controller)

    await entity.async_set_temperature(**{ATTR_TEMPERATURE: 22})

    status = controller.set_point.update.call_args[0][0]
    assert status.cooling_set_point == 22
    assert status.heating_set_point == 22


async def test_set_temperature_on_single_setpoint_unit_writes_both_in_heat(
    hass: HomeAssistant,
) -> None:
    """Same in HEAT: the cooling setpoint has to follow, not stay behind."""
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.HEAT
    )
    controller.set_point.status = _set_point_status(cooling=24, heating=24)
    entity = _entity(hass, controller)

    await entity.async_set_temperature(**{ATTR_TEMPERATURE: 19})

    status = controller.set_point.update.call_args[0][0]
    assert status.heating_set_point == 19
    assert status.cooling_set_point == 19


async def test_set_temperature_keeps_the_minimum_differential_in_cool(
    hass: HomeAssistant,
) -> None:
    """A unit reporting a minimum gap cannot hold an equal pair.

    Reported in #65: writing cooling = heating on a unit with
    min_differential = 1 makes the firmware restore the gap by pushing the
    cooling register up, so every change read back a degree high and a
    one-degree decrease did nothing. Carry the gap in the written pair.
    """
    controller = _mock_controller()
    controller.set_point.status = _set_point_status(
        cooling=27, heating=26, min_differential=1
    )
    entity = _entity(hass, controller)

    await entity.async_set_temperature(**{ATTR_TEMPERATURE: 26})

    status = controller.set_point.update.call_args[0][0]
    assert status.cooling_set_point == 26
    assert status.heating_set_point == 25


async def test_set_temperature_keeps_the_minimum_differential_in_heat(
    hass: HomeAssistant,
) -> None:
    """In HEAT the gap opens upwards: the heating setpoint is the target."""
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.HEAT
    )
    controller.set_point.status = _set_point_status(
        cooling=21, heating=20, min_differential=1
    )
    entity = _entity(hass, controller)

    await entity.async_set_temperature(**{ATTR_TEMPERATURE: 19})

    status = controller.set_point.update.call_args[0][0]
    assert status.heating_set_point == 19
    assert status.cooling_set_point == 20


async def test_set_temperature_ignores_the_differential_when_range_capable(
    hass: HomeAssistant,
) -> None:
    """The gap only applies to the single-setpoint path.

    A range-capable unit keeps the setpoint the active mode does not use, so
    the differential must not be allowed to overwrite it.
    """
    controller = _mock_controller()
    controller.set_point.status = _set_point_status(
        cooling=25, heating=22, range_enabled=True, min_differential=1
    )
    entity = _entity(hass, controller)

    await entity.async_set_temperature(**{ATTR_TEMPERATURE: 23})

    status = controller.set_point.update.call_args[0][0]
    assert status.cooling_set_point == 23
    assert status.heating_set_point == 22


@pytest.mark.parametrize("missing", ["set_point", "operation_mode"])
async def test_set_temperature_without_status_raises(
    hass: HomeAssistant, missing: str
) -> None:
    """A write that cannot be built must say so, not return in silence."""
    controller = _mock_controller()
    getattr(controller, missing).status = None
    entity = _entity(hass, controller)

    with pytest.raises(HomeAssistantError) as err:
        await entity.async_set_temperature(**{ATTR_TEMPERATURE: 24})

    assert err.value.translation_key == "status_unavailable"
    controller.set_point.update.assert_not_called()


# --- hvac_mode passed with the temperature ---------------------------------


def _record_writes(controller: MagicMock) -> list[str]:
    """Log device writes in order; mode writes stored like pymadoka does.

    pymadoka's Feature.update ends with ``self.status = update_status``, so
    after a mode write operation_mode.status already holds the new mode.
    """
    writes: list[str] = []

    async def mode_update(status):
        writes.append("mode")
        controller.operation_mode.status = status

    async def power_update(status):
        writes.append("power")
        controller.power_state.status = status

    async def set_point_update(status):
        writes.append("set_point")

    controller.operation_mode.update = AsyncMock(side_effect=mode_update)
    controller.power_state.update = AsyncMock(side_effect=power_update)
    controller.set_point.update = AsyncMock(side_effect=set_point_update)
    return writes


async def test_set_temperature_applies_hvac_mode_first(hass: HomeAssistant) -> None:
    """climate.set_temperature with hvac_mode must switch mode, then write.

    The setpoint pair has to be built for the NEW mode: in HEAT the target is
    the heating register and cooling carries the gap above it.
    """
    controller = _mock_controller()
    controller.set_point.status = _set_point_status(
        cooling=25, heating=24, min_differential=1
    )
    writes = _record_writes(controller)
    entity = _entity(hass, controller)

    await entity.async_set_temperature(
        **{ATTR_TEMPERATURE: 19, ATTR_HVAC_MODE: HVACMode.HEAT}
    )

    assert writes == ["mode", "power", "set_point"]
    assert (
        controller.operation_mode.update.call_args[0][0].operation_mode
        is OperationModeEnum.HEAT
    )
    assert controller.power_state.update.call_args[0][0].turn_on is True
    status = controller.set_point.update.call_args[0][0]
    assert status.heating_set_point == 19
    assert status.cooling_set_point == 20


async def test_set_temperature_with_hvac_mode_off_powers_off_then_writes(
    hass: HomeAssistant,
) -> None:
    """OFF is a power write; the setpoint still follows the unit's own mode."""
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.HEAT
    )
    controller.set_point.status = _set_point_status(
        cooling=21, heating=20, min_differential=1
    )
    writes = _record_writes(controller)
    entity = _entity(hass, controller)

    await entity.async_set_temperature(
        **{ATTR_TEMPERATURE: 18, ATTR_HVAC_MODE: HVACMode.OFF}
    )

    assert writes == ["power", "set_point"]
    assert controller.power_state.update.call_args[0][0].turn_on is False
    status = controller.set_point.update.call_args[0][0]
    assert status.heating_set_point == 18
    assert status.cooling_set_point == 19


async def test_set_temperature_checks_limits_of_the_new_mode(
    hass: HomeAssistant,
) -> None:
    """HA checked the target against the OLD mode's limits; re-check it.

    Refused before anything is written, so the mode does not switch either.
    """
    controller = _mock_controller()
    controller.set_point.status = _set_point_status(
        range_enabled=True, **_LIMITS
    )
    writes = _record_writes(controller)
    entity = _entity(hass, controller)

    with pytest.raises(ServiceValidationError) as err:
        await entity.async_set_temperature(
            **{ATTR_TEMPERATURE: 28, ATTR_HVAC_MODE: HVACMode.HEAT}
        )

    assert err.value.translation_key == "temperature_out_of_range"
    assert writes == []


# --- Powered off: display and write agree ----------------------------------


async def test_target_temperature_follows_the_last_mode_while_off(
    hass: HomeAssistant,
) -> None:
    """Off after HEAT, a write sets heating = target, so show heating.

    Showing cooling (the OFF view) made every change made while off read
    back a degree high on a unit with min_differential = 1.
    """
    controller = _mock_controller()
    controller.power_state.status = SimpleNamespace(turn_on=False)
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.HEAT
    )
    controller.set_point.status = _set_point_status(
        cooling=21, heating=20, min_differential=1
    )
    entity = _entity(hass, controller)

    assert entity.native_target_temperature == 20

    await entity.async_set_temperature(**{ATTR_TEMPERATURE: 19})

    status = controller.set_point.update.call_args[0][0]
    assert status.heating_set_point == 19
    assert status.cooling_set_point == 20


async def test_fan_mode_follows_the_last_mode_while_off(hass: HomeAssistant) -> None:
    controller = _mock_controller()
    controller.power_state.status = SimpleNamespace(turn_on=False)
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.HEAT
    )
    entity = _entity(hass, controller)

    assert entity.fan_mode == FAN_LOW


async def test_range_survives_power_off_after_auto(hass: HomeAssistant) -> None:
    """Off after AUTO on a range unit, a single target would collapse the range."""
    controller = _mock_controller()
    controller.power_state.status = SimpleNamespace(turn_on=False)
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.AUTO
    )
    controller.set_point.status = _set_point_status(range_enabled=True)
    entity = _entity(hass, controller)

    assert entity.hvac_mode is HVACMode.OFF
    assert entity._range_active is True
    features = entity.supported_features
    assert features & ClimateEntityFeature.TARGET_TEMPERATURE_RANGE
    assert not features & ClimateEntityFeature.TARGET_TEMPERATURE
    assert entity.native_target_temperature is None
    assert entity.native_target_temperature_low == 22
    assert entity.native_target_temperature_high == 25


# --- min_differential on a range-capable unit ------------------------------


async def test_set_temperature_range_rejects_a_gap_below_the_differential(
    hass: HomeAssistant,
) -> None:
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.AUTO
    )
    controller.set_point.status = _set_point_status(
        range_enabled=True, min_differential=2
    )
    entity = _entity(hass, controller)

    with pytest.raises(ServiceValidationError) as err:
        await entity.async_set_temperature(
            **{ATTR_TARGET_TEMP_LOW: 24, ATTR_TARGET_TEMP_HIGH: 25}
        )

    assert err.value.translation_key == "setpoint_gap_too_small"
    controller.set_point.update.assert_not_called()


async def test_set_temperature_range_rejects_one_handle_crossing_the_other(
    hass: HomeAssistant,
) -> None:
    """Moving only the low handle is checked against the kept high one."""
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.AUTO
    )
    controller.set_point.status = _set_point_status(
        cooling=25, heating=22, range_enabled=True, min_differential=1
    )
    entity = _entity(hass, controller)

    with pytest.raises(ServiceValidationError):
        await entity.async_set_temperature(**{ATTR_TARGET_TEMP_LOW: 25})

    controller.set_point.update.assert_not_called()


async def test_set_temperature_range_rejects_a_handle_outside_its_register(
    hass: HomeAssistant,
) -> None:
    """Each handle rides its own register and is checked against its limits."""
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(
        operation_mode=OperationModeEnum.AUTO
    )
    controller.set_point.status = _set_point_status(
        range_enabled=True, **_LIMITS
    )
    entity = _entity(hass, controller)

    with pytest.raises(ServiceValidationError):
        await entity.async_set_temperature(
            # 17 is inside min_temp..max_temp (10-30) but under the
            # cooling register's own lower limit (18).
            **{ATTR_TARGET_TEMP_LOW: 12, ATTR_TARGET_TEMP_HIGH: 17}
        )

    controller.set_point.update.assert_not_called()


@pytest.mark.parametrize(
    ("target", "cooling", "heating"),
    [
        # Heating 22 would sit above cooling 22 - 1: pull it down by the gap.
        (22, 22, 21),
        # Heating 22 respects the gap below 25: leave it where it is.
        (25, 25, 22),
    ],
)
@pytest.mark.parametrize("mode", [OperationModeEnum.DRY, OperationModeEnum.FAN])
async def test_set_temperature_in_dry_or_fan_keeps_the_gap_when_range_capable(
    hass: HomeAssistant,
    mode: OperationModeEnum,
    target: int,
    cooling: int,
    heating: int,
) -> None:
    """Writing both registers to the target breaks min_differential."""
    controller = _mock_controller()
    controller.operation_mode.status = SimpleNamespace(operation_mode=mode)
    controller.set_point.status = _set_point_status(
        cooling=25, heating=22, range_enabled=True, min_differential=1
    )
    entity = _entity(hass, controller)

    await entity.async_set_temperature(**{ATTR_TEMPERATURE: target})

    status = controller.set_point.update.call_args[0][0]
    assert status.cooling_set_point == cooling
    assert status.heating_set_point == heating


# --- Power -----------------------------------------------------------------


async def test_turn_on_and_off_write_power_state(hass: HomeAssistant) -> None:
    controller = _mock_controller()
    entity = _entity(hass, controller)

    await entity.async_turn_on()
    assert controller.power_state.update.call_args[0][0].turn_on is True

    await entity.async_turn_off()
    assert controller.power_state.update.call_args[0][0].turn_on is False


async def test_command_failure_raises_homeassistant_error(
    hass: HomeAssistant,
) -> None:
    controller = _mock_controller()
    controller.power_state.update = AsyncMock(
        side_effect=ConnectionException("link lost")
    )
    entity = _entity(hass, controller)

    with pytest.raises(HomeAssistantError):
        await entity.async_turn_on()


# --- Write feedback ---------------------------------------------------------


async def test_write_pushes_the_new_state_before_the_confirming_poll(
    hass: HomeAssistant,
) -> None:
    """The acknowledged value reaches the UI before the full re-poll runs.

    pymadoka stores the written status as soon as the unit acknowledges it,
    so the entity can show it at once; waiting for the boost refresh (a
    whole poll over BLE) left the card showing the old state for seconds.
    """
    entity = _entity(hass, _mock_controller())
    coordinator = entity.coordinator
    order: list[str] = []
    coordinator.async_update_listeners = MagicMock(
        side_effect=lambda: order.append("push")
    )
    coordinator.async_boost = AsyncMock(side_effect=lambda: order.append("boost"))

    await entity.async_turn_off()

    assert order[:2] == ["push", "boost"]

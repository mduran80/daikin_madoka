"""Support for Daikin Madoka numbers: the levels of the on-board display."""

from pymadoka.features.display import DisplayStatus

from homeassistant.components.number import NumberEntity, NumberMode
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import MadokaConfigEntry, MadokaCoordinator
from .entity import MadokaEntity

# Function 0x0302 (write 0x4302) carries the display levels, each one byte on
# a 0-19 scale. Attribute of DisplayStatus, then the unique_id suffix and
# translation key. The ring keeps "eye_brightness", its name before pymadoka-ng
# 0.7.0 showed that parameter 0x33 dims the status ring, not the screen, so
# the entity people already have keeps its id and history.
DISPLAY_LEVELS = (
    ("ring_brightness", "eye_brightness"),  # 0x33
    ("brightness", "display_brightness"),  # 0x32
    ("contrast", "display_contrast"),  # 0x31
)


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MadokaConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up Daikin Madoka numbers based on config_entry."""
    async_add_entities(
        MadokaDisplayNumber(coordinator, level, key)
        for coordinator in entry.runtime_data.values()
        for level, key in DISPLAY_LEVELS
    )


class MadokaDisplayNumber(MadokaEntity, NumberEntity):
    """One level of the thermostat's display (screen or status ring)."""

    _attr_entity_category = EntityCategory.CONFIG
    _attr_native_min_value = 0
    _attr_native_max_value = 19
    _attr_native_step = 1
    _attr_mode = NumberMode.SLIDER

    def __init__(self, coordinator: MadokaCoordinator, level: str, key: str) -> None:
        super().__init__(coordinator, key)
        self._level = level
        self._key = key
        self._attr_translation_key = key

    @property
    def native_value(self) -> int | None:
        """Return the level from the last read of the display block."""
        status = self.controller.display.status
        if status is None:
            return None
        return getattr(status, self._level)

    async def async_set_native_value(self, value: float) -> None:
        """Write this level alone, as the official app does."""
        await self._async_execute(
            f"set {self._key.replace('_', ' ')}",
            lambda: self.controller.display.update(
                DisplayStatus(**{self._level: int(value)})
            ),
        )

/*
 * Madoka Card — a dial-style Lovelace card for the Daikin BRC1H thermostat.
 * Ships with the daikin_madoka integration (auto-registered, no separate install).
 * Vanilla custom element: no external dependencies, works across HA versions.
 */
const MADOKA_CARD_VERSION = "0.10.0";
const SETPOINT_MODES = ["cool", "heat", "auto", "heat_cool"]; // modes where a target is meaningful

const MODES = {
  cool: { label: "Cooling", color: "var(--madoka-mode-cool, #38c6ff)", color2: "var(--madoka-mode-cool-2, #4d8bff)", mdi: "mdi:snowflake" },
  heat: { label: "Heating", color: "var(--madoka-mode-heat, #ff7a3d)", color2: "var(--madoka-mode-heat-2, #ff5152)", mdi: "mdi:fire" },
  auto: { label: "Auto", color: "var(--madoka-mode-auto, #8a5cff)", color2: "var(--madoka-mode-auto-2, #5b74ff)", mdi: "mdi:autorenew" },
  // Home Assistant's climate domain has TWO automatic modes and this card knew
  // only one, so on an integration that reports `heat_cool` the mode button did
  // not render at all (issue 100, an Airzone Aidoo). Same paint as `auto`: to a user
  // it is the same idea, and `_modeLabel` prefers HA's own translation anyway,
  // so the label below is only the fallback. This integration is unaffected —
  // it maps the Daikin automatic mode to `auto` — and an entity reporting both
  // would show two buttons, which is what such an entity would be asking for.
  heat_cool: { label: "Auto", color: "var(--madoka-mode-auto, #8a5cff)", color2: "var(--madoka-mode-auto-2, #5b74ff)", mdi: "mdi:autorenew" },
  fan_only: { label: "Fan", color: "var(--madoka-mode-fan, #35e0b0)", color2: "var(--madoka-mode-fan-2, #2bc6c6)", mdi: "mdi:fan" },
  dry: { label: "Dry", color: "var(--madoka-mode-dry, #ffc93d)", color2: "var(--madoka-mode-dry-2, #ff9f3d)", mdi: "mdi:water-percent" },
  off: { label: "Off", color: "var(--madoka-mode-off, #565a6e)", color2: "var(--madoka-mode-off-2, #3d4050)", mdi: "mdi:power" },
};
const MODE_ORDER = ["cool", "heat", "auto", "heat_cool", "fan_only", "dry", "off"];

// Card-specific words. Mode names come from HA's own climate translations
// (hass.localize) so they always match the user's HA language; these cover
// only the labels HA does not provide. English is the fallback.
const CARD_STRINGS = {
  en: { to: "to", standby: "standby", display: "Display", fan: "Fan", fanMode: "Fan", filterOk: "OK", filterClean: "Clean", reconnect: "Reconnect", reconnecting: "Reconnecting…", reconnectFailed: "Reconnect failed — retry" },
  fr: { to: "vers", standby: "en veille", display: "Voyant", fan: "Ventilation", fanMode: "Ventilation", filterOk: "OK", filterClean: "Nettoyer", reconnect: "Reconnecter", reconnecting: "Reconnexion…", reconnectFailed: "Échec — réessayer" },
  es: { to: "a", standby: "en espera", display: "Pantalla", fan: "Ventilación", fanMode: "Ventilación", filterOk: "OK", filterClean: "Limpiar", reconnect: "Reconectar", reconnecting: "Reconectando…", reconnectFailed: "Fallo — reintentar" },
  de: { to: "auf", standby: "Standby", display: "Anzeige", fan: "Lüftung", fanMode: "Lüftung", filterOk: "OK", filterClean: "Reinigen", reconnect: "Neu verbinden", reconnecting: "Verbinde…", reconnectFailed: "Fehlgeschlagen — erneut" },
  it: { to: "a", standby: "in pausa", display: "Display", fan: "Ventola", fanMode: "Ventola", filterOk: "OK", filterClean: "Pulire", reconnect: "Riconnetti", reconnecting: "Riconnessione…", reconnectFailed: "Non riuscito — riprova" },
  nl: { to: "naar", standby: "stand-by", display: "Display", fan: "Ventilatie", fanMode: "Ventilatie", filterOk: "OK", filterClean: "Reinigen", reconnect: "Opnieuw verbinden", reconnecting: "Verbinden…", reconnectFailed: "Mislukt — opnieuw" },
};
// Labels of the visual editor (getConfigForm), keyed by option name; the
// `opt_*` entries are the choices of the three dropdowns. English is the
// fallback, as above.
const EDITOR_STRINGS = {
  en: { entity: "Entity", name: "Name", layout: "Layout", display: "Display", overrides: "Entity overrides",
    show_decimals: "Ambient temperature in tenths", show_graph_times: "Clock times under the graph",
    tile_tap: "Tapping the tile opens", reconnect: "Reconnect button",
    temperature_entity: "Indoor temperature", outdoor_entity: "Outdoor temperature", brightness_entity: "Display brightness",
    filter_entity: "Filter sign", rssi_entity: "Signal strength", reconnect_entity: "Reconnect button entity",
    opt_full: "Full dial", opt_compact: "Compact dial", opt_tile: "Tile row", opt_popup: "The full card",
    "opt_more-info": "The entity dialog", opt_auto: "Only while offline", opt_always: "Always", opt_never: "Never" },
  fr: { entity: "Entité", name: "Nom", layout: "Disposition", display: "Affichage", overrides: "Entités à substituer",
    show_decimals: "Température ambiante au dixième", show_graph_times: "Heures sous le graphique",
    tile_tap: "Un appui sur la tuile ouvre", reconnect: "Bouton Reconnecter",
    temperature_entity: "Température intérieure", outdoor_entity: "Température extérieure", brightness_entity: "Luminosité du voyant",
    filter_entity: "Témoin de filtre", rssi_entity: "Force du signal", reconnect_entity: "Entité du bouton Reconnecter",
    opt_full: "Cadran complet", opt_compact: "Cadran compact", opt_tile: "Tuile", opt_popup: "La carte complète",
    "opt_more-info": "La fenêtre de l'entité", opt_auto: "Seulement hors ligne", opt_always: "Toujours", opt_never: "Jamais" },
  es: { entity: "Entidad", name: "Nombre", layout: "Diseño", display: "Visualización", overrides: "Entidades a sustituir",
    show_decimals: "Temperatura ambiente en décimas", show_graph_times: "Horas bajo el gráfico",
    tile_tap: "Al tocar la fila se abre", reconnect: "Botón Reconectar",
    temperature_entity: "Temperatura interior", outdoor_entity: "Temperatura exterior", brightness_entity: "Brillo de la pantalla",
    filter_entity: "Aviso de filtro", rssi_entity: "Intensidad de la señal", reconnect_entity: "Entidad del botón Reconectar",
    opt_full: "Dial completo", opt_compact: "Dial compacto", opt_tile: "Fila", opt_popup: "La tarjeta completa",
    "opt_more-info": "El diálogo de la entidad", opt_auto: "Solo sin conexión", opt_always: "Siempre", opt_never: "Nunca" },
  de: { entity: "Entität", name: "Name", layout: "Layout", display: "Anzeige", overrides: "Entitäten überschreiben",
    show_decimals: "Raumtemperatur in Zehnteln", show_graph_times: "Uhrzeiten unter dem Diagramm",
    tile_tap: "Tippen auf die Kachel öffnet", reconnect: "Schaltfläche Neu verbinden",
    temperature_entity: "Innentemperatur", outdoor_entity: "Außentemperatur", brightness_entity: "Helligkeit der Anzeige",
    filter_entity: "Filteranzeige", rssi_entity: "Signalstärke", reconnect_entity: "Entität der Schaltfläche Neu verbinden",
    opt_full: "Volles Zifferblatt", opt_compact: "Kompaktes Zifferblatt", opt_tile: "Kachel", opt_popup: "Die volle Karte",
    "opt_more-info": "Den Entitätsdialog", opt_auto: "Nur offline", opt_always: "Immer", opt_never: "Nie" },
  it: { entity: "Entità", name: "Nome", layout: "Disposizione", display: "Visualizzazione", overrides: "Entità da sostituire",
    show_decimals: "Temperatura ambiente in decimi", show_graph_times: "Orari sotto il grafico",
    tile_tap: "Toccando la riga si apre", reconnect: "Pulsante Riconnetti",
    temperature_entity: "Temperatura interna", outdoor_entity: "Temperatura esterna", brightness_entity: "Luminosità del display",
    filter_entity: "Spia del filtro", rssi_entity: "Intensità del segnale", reconnect_entity: "Entità del pulsante Riconnetti",
    opt_full: "Quadrante completo", opt_compact: "Quadrante compatto", opt_tile: "Riga", opt_popup: "La scheda completa",
    "opt_more-info": "La finestra dell'entità", opt_auto: "Solo se offline", opt_always: "Sempre", opt_never: "Mai" },
  nl: { entity: "Entiteit", name: "Naam", layout: "Indeling", display: "Weergave", overrides: "Entiteiten overschrijven",
    show_decimals: "Kamertemperatuur in tienden", show_graph_times: "Kloktijden onder de grafiek",
    tile_tap: "Tikken op de tegel opent", reconnect: "Knop Opnieuw verbinden",
    temperature_entity: "Binnentemperatuur", outdoor_entity: "Buitentemperatuur", brightness_entity: "Helderheid van het display",
    filter_entity: "Filtermelding", rssi_entity: "Signaalsterkte", reconnect_entity: "Entiteit van de knop Opnieuw verbinden",
    opt_full: "Volledige wijzerplaat", opt_compact: "Compacte wijzerplaat", opt_tile: "Tegel", opt_popup: "De volledige kaart",
    "opt_more-info": "Het entiteitsvenster", opt_auto: "Alleen offline", opt_always: "Altijd", opt_never: "Nooit" },
};
// The editor is built from a static method, which is handed no `hass`; Home
// Assistant keeps the frontend language on the root element.
const editorLabel = (key) => {
  const root = typeof document !== "undefined" && document.documentElement;
  const lang = ((root && root.lang) || "en").split("-")[0];
  return (EDITOR_STRINGS[lang] && EDITOR_STRINGS[lang][key]) || EDITOR_STRINGS.en[key];
};
// How long the reconnect button stays in its "working" state before it can be
// pressed again — a BLE reconnect through a proxy takes a few seconds.
const RECONNECT_BUSY_MS = 30000;
// A whole-hour marker closer than this share of the graph's width to the newest
// reading would overprint it. A share, not a duration: the same 30 minutes is a
// sliver of a 12 h graph and a fifth of a 3 h one. Sized for the narrowest case,
// the 360 px popup with a 12-hour locale, where the last label ("04:30 PM") is
// about an eighth of the width and sits right-aligned against the edge.
const HOUR_MARK_MIN_GAP = 0.18;
const FAN_SHORT = {
  en: { auto: "Auto", low: "Low", medium: "Mid", high: "High" },
  fr: { auto: "Auto", low: "Bas", medium: "Moy", high: "Haut" },
  es: { auto: "Auto", low: "Baja", medium: "Med", high: "Alta" },
  de: { auto: "Auto", low: "Nied", medium: "Mit", high: "Hoch" },
  it: { auto: "Auto", low: "Bas", medium: "Med", high: "Alt" },
  nl: { auto: "Auto", low: "Laag", medium: "Mid", high: "Hoog" },
};
const ARC_LEN = 207; // visible arc length (270° of the r=44 ring)
const MIN_FALLBACK = 16, MAX_FALLBACK = 32;

// Attribute values (fan modes, sensor states) come from whatever climate entity
// the card is pointed at, and they end up in innerHTML.
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => (
  { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// ClimateEntityFeature bits, from supported_features.
const FEATURE_TURN_ON = 128, FEATURE_TURN_OFF = 256;
// The entity's own setpoint step. Absent means 1: whole degrees, what this card
// always did and what the BRC1H itself offers. An Aidoo reports 0.5.
const stepOf = (a) => (Number(a.target_temp_step) > 0 ? Number(a.target_temp_step) : 1);
// Snap to the step; toFixed drops the float noise of 0.1 * 3.
const snap = (v, step) => Number((Math.round(v / step) * step).toFixed(2));
// Presses are gathered for this long and sent as ONE write: a BLE write takes
// seconds to read back, so computing each press from the state HA still shows
// turned + + + into three writes of the same value.
const BUMP_SEND_MS = 600;
// How long an unconfirmed target may stand in for the entity's own.
const BUMP_PENDING_MS = 15000;
// Registry translation keys of the integration's sibling entities. The
// entity_id is only a fallback: it is generated in the user's language.
const SIBLING_KEYS = {
  outdoor_temperature: "outdoor", indoor_temperature: "indoor",
  eye_brightness: "brightness", clean_filter: "filter", rssi: "rssi", reconnect: "reconnect",
};
// Native HA / Material Design icons — crisp and familiar.
const mdi = (name, cls) => `<ha-icon icon="${name}"${cls ? ` class="${cls}"` : ""}></ha-icon>`;

class MadokaCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._built = false;
    this._histAt = 0;
    this._histEntity = null;
    this._histPoints = null;
    this._dragY = null;
    this._dialog = null;
    this._dialogCard = null;
    this._dialogKey = null;
    this._reconAt = 0;
    this._reconTimer = null;
    this._reconPending = false;
    this._reconErr = false;
    this._builtLayout = null;
    this._resolved = null;
    this._seen = null;
    this._pending = null;
    this._bumpTimer = null;
    this._expiryTimer = null;
  }

  static getStubConfig(hass) {
    const climate = Object.keys(hass.states).find((e) => e.startsWith("climate."));
    return { entity: climate || "climate.madoka" };
  }

  setConfig(config) {
    if (!config || !config.entity || !config.entity.startsWith("climate.")) {
      throw new Error("Set an 'entity' pointing at a climate.* entity");
    }
    this._config = config;
    this._resolved = null;
    this._seen = null;
    if (!this._built) return;
    // The dial and the tile are two different templates: updating one with the
    // other's code dereferences elements that are not there.
    if (this._builtLayout !== this._templateKind()) this._build();
    this._update();
  }

  getCardSize() { return this._config && this._layout() === "tile" ? 1 : 7; }

  // Sections views. The width stays the full section in every layout, which is
  // what the card got before it declared anything; the tile is exactly one
  // grid row, and the dial takes the height its content needs.
  getGridOptions() {
    return this._config && this._layout() === "tile"
      ? { columns: 12, rows: 1, min_columns: 6, min_rows: 1 }
      : { columns: 12, rows: "auto", min_columns: 6 };
  }

  // The visual editor, as a form Home Assistant renders itself. `compact: true`
  // has no field: it is the old alias of `layout: compact`, which the Layout
  // dropdown writes, and a config that still carries it keeps working.
  static getConfigForm() {
    const choice = (name, values) => ({
      name,
      selector: { select: { mode: "dropdown", options: values.map((value) => ({ value, label: editorLabel(`opt_${value}`) })) } },
    });
    const entity = (name, domain) => ({ name, selector: { entity: { domain } } });
    return {
      schema: [
        { ...entity("entity", "climate"), required: true },
        { name: "name", selector: { text: {} } },
        choice("layout", ["full", "compact", "tile"]),
        { name: "display", type: "expandable", flatten: true, schema: [
          { name: "show_decimals", selector: { boolean: {} } },
          { name: "show_graph_times", selector: { boolean: {} } },
          choice("tile_tap", ["popup", "more-info"]),
          choice("reconnect", ["auto", "always", "never"]),
        ] },
        // Found on the thermostat's own device when left empty (see _resolve).
        { name: "overrides", type: "expandable", flatten: true, schema: [
          entity("temperature_entity", "sensor"),
          entity("outdoor_entity", "sensor"),
          entity("brightness_entity", "number"),
          entity("filter_entity", "binary_sensor"),
          entity("rssi_entity", "sensor"),
          entity("reconnect_entity", "button"),
        ] },
      ],
      computeLabel: (schema) => editorLabel(schema.name),
    };
  }

  /* ------------------------------ i18n ------------------------------ */
  _lang() { return ((this._hass && this._hass.language) || "en").split("-")[0]; }
  _t(key) {
    const l = this._lang();
    return (CARD_STRINGS[l] && CARD_STRINGS[l][key]) || CARD_STRINGS.en[key];
  }
  _ambientText(cur) {
    // Whole degrees by default, because that is what the BRC1H screen shows and
    // mimicking it is why people pick this card. `show_decimals: true` is for a
    // thermostat whose reading is the point — an Aidoo reports tenths — and it
    // drops a trailing zero so a flat 25 reads as `25`, not `25.0` (issue 100).
    if (!this._config.show_decimals) return Math.round(cur);
    return parseFloat(Number(cur).toFixed(1));
  }

  _modeLabel(mode) {
    // HA translates fan_only as the verbose "Fan only" / "Ventilation
    // uniquement"; use a short card-specific label for this one mode.
    if (mode === "fan_only") return this._t("fanMode");
    const t = this._hass.localize &&
      this._hass.localize(`component.climate.entity_component._.state.${mode}`);
    return t || (MODES[mode] ? MODES[mode].label : mode);
  }
  _fanLabel(mode) {
    const k = String(mode).toLowerCase(), l = this._lang();
    if (FAN_SHORT[l] && FAN_SHORT[l][k]) return FAN_SHORT[l][k];
    if (FAN_SHORT.en[k]) return FAN_SHORT.en[k];
    if (this._hass.formatEntityAttributeValue) {
      try { return this._hass.formatEntityAttributeValue(this._hass.states[this._config.entity], "fan_mode", mode); } catch (e) { /* noop */ }
    }
    return mode;
  }
  _unavailLabel(st) {
    if (this._hass.formatEntityState) {
      try { return this._hass.formatEntityState(st); } catch (e) { /* noop */ }
    }
    return "Unavailable";
  }

  set hass(hass) {
    this._hass = hass;
    if (this._dialogCard) this._dialogCard.hass = hass;
    if (!this._built) this._build();
    // HA hands every card a new hass on ANY state change in the house. State
    // objects are replaced, never mutated, so identity says whether anything
    // this card shows has moved.
    const seen = this._watched();
    const graphDue = Date.now() - this._histAt >= 5 * 60 * 1000;
    if (!graphDue && this._seen && seen.length === this._seen.length &&
        seen.every((v, i) => v === this._seen[i])) return;
    this._seen = seen;
    this._update();
  }

  _watched() {
    const hass = this._hass, ids = this._resolve();
    return [hass.entities, hass.language, hass.states[this._config.entity],
      ...Object.values(ids).map((id) => (id ? hass.states[id] : undefined))];
  }

  /* ---------- entity resolution (zero-config sibling discovery) ---------- */
  _resolve() {
    const cfg = this._config, hass = this._hass;
    // The registry object is replaced when it changes, so its identity is the
    // cache key; without it this walked every entity in the house per render.
    if (this._resolved && this._resolved.reg === hass.entities) return this._resolved.ids;
    const out = {
      outdoor: cfg.outdoor_entity || null,
      indoor: cfg.temperature_entity || null,
      brightness: cfg.brightness_entity || null,
      filter: cfg.filter_entity || null,
      rssi: cfg.rssi_entity || null,
      reconnect: cfg.reconnect_entity || null,
    };
    const reg = hass.entities || {};
    const devId = reg[cfg.entity] && reg[cfg.entity].device_id;
    // A sibling whose state has not arrived yet (startup) cannot be classified
    // by the fallbacks below, so such a walk must not be cached.
    let complete = true;
    if (devId) {
      for (const eid of Object.keys(reg)) {
        if (reg[eid].device_id !== devId || eid === cfg.entity) continue;
        const slot = SIBLING_KEYS[reg[eid].translation_key];
        if (slot) { if (!out[slot]) out[slot] = eid; continue; }
        const st = hass.states[eid];
        if (!st) { complete = false; continue; }
        const domain = eid.split(".")[0];
        const dc = st.attributes.device_class;
        if (!out.outdoor && domain === "sensor" && /outdoor|exterieur|exterior/.test(eid)) out.outdoor = eid;
        if (!out.indoor && domain === "sensor" && dc === "temperature" && /indoor|interieur|interior/.test(eid)) out.indoor = eid;
        // The display levels are numbers too: only a number with no
        // registry key at all can be the ring by elimination.
        if (!out.brightness && domain === "number" && !reg[eid].translation_key) out.brightness = eid;
        if (!out.filter && domain === "binary_sensor" && dc === "problem") out.filter = eid;
        if (!out.rssi && domain === "sensor" && dc === "signal_strength") out.rssi = eid;
        // The device also owns a "reset filter" button, so match on the
        // registry translation key first; the entity_id is only a fallback
        // (it survives a rename, the id does not).
        if (!out.reconnect && domain === "button" &&
            (reg[eid].translation_key === "reconnect" || /reconnect/.test(eid))) {
          out.reconnect = eid;
        }
      }
    }
    this._resolved = complete ? { reg: hass.entities, ids: out } : null;
    return out;
  }

  /* --------------------------- reconnect action --------------------------- */
  // `reconnect: auto` (default) surfaces the button only while the thermostat
  // is unreachable — exactly when it is useful. `always` pins it, `never` hides it.
  _reconnectMode() {
    const m = this._config.reconnect;
    return m === "always" || m === "never" ? m : "auto";
  }

  // The integration keeps the Reconnect button available on purpose (it is the
  // remedy for a dead link), so "unavailable" here means the entity is really
  // gone — disabled in the registry, or its entry not loaded. Pressing it then
  // does nothing at all, so the button must not be offered. Note "unknown" is
  // the NORMAL state of a button that has never been pressed: it is usable.
  _reconnectEntityUsable(ids) {
    const st = ids.reconnect && this._hass.states[ids.reconnect];
    return !!st && st.state !== "unavailable";
  }

  _showReconnect(ids, unavailable) {
    const mode = this._reconnectMode();
    if (mode === "never") return false;
    // A failure must stay on screen even if the entity vanished meanwhile —
    // that is the message the user needs.
    if (this._reconErr) return true;
    if (!this._reconnectEntityUsable(ids)) return false;
    return mode === "always" || unavailable || this._reconnectBusy() || this._reconPending;
  }

  _reconnectBusy() {
    if (!this._reconAt) return false;
    if (Date.now() - this._reconAt > RECONNECT_BUSY_MS) { this._reconAt = 0; return false; }
    return true;
  }

  // Three honest states instead of one optimistic one:
  //   pending — the service call is in flight (true right now);
  //   busy    — it was ACCEPTED, so the link really is being re-established;
  //   error   — it was rejected, and the user is told so.
  // The busy window used to start before callService and there was no .catch,
  // so a press that failed (or hit a nonexistent entity) showed a spinner for
  // 30s, then nothing, plus an unhandled promise rejection in the console.
  _reconnect(ids) {
    if (this._reconnectBusy() || this._reconPending) return;
    if (!this._reconnectEntityUsable(ids)) {
      this._reconErr = true;
      this._update();
      return;
    }
    this._reconErr = false;
    this._reconPending = true;
    this._update();
    Promise.resolve(this._hass.callService("button", "press", { entity_id: ids.reconnect }))
      .then(() => {
        this._reconPending = false;
        this._reconAt = Date.now();
        // The entity may stay unavailable while the link is re-established, so
        // schedule our own repaint to clear the busy state.
        if (this._reconTimer) clearTimeout(this._reconTimer);
        this._reconTimer = setTimeout(() => { this._reconAt = 0; this._update(); }, RECONNECT_BUSY_MS);
        this._update();
      })
      .catch(() => {
        this._reconPending = false;
        this._reconAt = 0;
        this._reconErr = true;
        this._update();
      });
  }

  /* ---------------------------- rendering ---------------------------- */
  _update() {
    if (!this._hass || !this._config) return;
    const st = this._hass.states[this._config.entity];
    const root = this.shadowRoot;
    if (!st) {
      root.getElementById("err").textContent = `Entity ${this._config.entity} not found`;
      root.getElementById("err").style.display = "block";
      root.getElementById("card").style.display = "none";
      return;
    }
    root.getElementById("err").style.display = "none";
    const cardEl = root.getElementById("card");
    cardEl.style.display = "flex";
    if (this._layout() === "tile") { this._updateTile(st); return; }
    cardEl.classList.toggle("compact", this._layout() === "compact");

    const a = st.attributes;
    const ids = this._resolve();
    const hvac = st.state; // off / cool / heat / auto / dry / fan_only
    const unavailable = hvac === "unavailable" || hvac === "unknown";
    const on = !unavailable && hvac !== "off";
    // The link is back: nothing left to report, success or failure.
    // _reconPending is deliberately untouched - a call in flight is still
    // in flight, and its own handlers own that flag.
    if (!unavailable) { this._reconAt = 0; this._reconErr = false; }
    const modeKey = MODES[hvac] ? hvac : "off";
    const M = MODES[modeKey];
    const min = a.min_temp != null ? a.min_temp : MIN_FALLBACK;
    const max = a.max_temp != null ? a.max_temp : MAX_FALLBACK;
    const isRange = a.target_temp_low != null && a.target_temp_high != null;
    const goal = this._goal(a, isRange);
    const step = stepOf(a);

    // state color
    root.host.style.setProperty("--state", M.color);
    root.host.style.setProperty("--state-2", M.color2);
    root.getElementById("dial").classList.toggle("off", !on);

    // title
    root.getElementById("title").textContent = this._config.name || a.friendly_name || "Madoka";

    // center: mode + ambient + target
    // An hvac state this card does not know falls through to its raw string.
    root.getElementById("modeRow").innerHTML = on
      ? mdi(M.mdi) + `<span>${esc(this._modeLabel(hvac))}</span>`
      : `<span>${esc(unavailable ? this._unavailLabel(st) : this._modeLabel("off"))}</span>`;
    const cur = a.current_temperature;
    root.getElementById("ambient").textContent = cur != null ? this._ambientText(cur) : "--";

    const tb = root.getElementById("targetBox");
    const meaningful = SETPOINT_MODES.includes(hvac);
    if (!on) {
      tb.className = "target";
      tb.innerHTML = unavailable ? "" : `<span>${this._t("standby")}</span>`;
      this._setArc(null, min, max);
    } else if (!meaningful) {
      // Fan / Dry: no relevant setpoint — keep the readout clean.
      tb.className = "target"; tb.innerHTML = "";
      this._setArc(null, min, max);
    } else if (isRange) {
      tb.className = "target range";
      tb.innerHTML = `<span class="goal low">${snap(a.target_temp_low, step)}°</span><span>–</span>` +
        `<span class="goal high">${snap(goal, step)}°</span>`;
      this._setArc(goal, min, max);
    } else {
      tb.className = "target";
      const t = goal;
      tb.innerHTML = `<span>${this._t("to")}</span><span class="goal">${t != null ? snap(t, step) : "--"}°</span>`;
      this._setArc(t, min, max);
    }

    // fan segments + selector
    this._renderFan(on, a);

    // mode switcher (only modes the device supports + off)
    const supported = (a.hvac_modes || MODE_ORDER).filter((m) => MODES[m]);
    const order = MODE_ORDER.filter((m) => supported.includes(m));
    root.getElementById("modes").innerHTML = order.map((m) =>
      `<button class="mode-btn" role="tab" data-mode="${m}" aria-selected="${m === hvac}">` +
      mdi(MODES[m].mdi) + `<span>${esc(this._modeLabel(m))}</span></button>`).join("");

    // localized static labels
    root.getElementById("fanLbl").textContent = this._t("fan");
    root.getElementById("brightLbl").textContent = this._t("display");

    // chips: rssi, outdoor, filter
    this._renderChips(ids);

    // reconnect (offline recovery)
    this._renderReconnect(ids, unavailable);

    // nothing to command while the thermostat is unreachable; and no setpoint
    // to move when it is off or in a mode that has none (the tile does the same)
    root.getElementById("power").disabled = unavailable;
    root.getElementById("plus").disabled = !on || !meaningful;
    root.getElementById("minus").disabled = !on || !meaningful;

    // brightness slider
    this._renderBrightness(ids);

    // graph
    this._maybeGraph(ids, min, max);

    // aria
    root.getElementById("dial").setAttribute("aria-valuenow", a.temperature != null ? a.temperature : "");
    this._min = min; this._max = max; this._isRange = isRange; this._on = on;
  }

  // The target to show: what the user is heading for while HA has not caught
  // up, the entity's own otherwise. Reaching it is what retires the pending one.
  _goal(a, isRange) {
    const own = isRange ? a.target_temp_high : a.temperature;
    const pending = this._pendingTarget();
    if (pending == null) return own;
    if (own != null && snap(own, stepOf(a)) === pending) { this._pending = null; return own; }
    return pending;
  }

  _setArc(temp, min, max) {
    const el = this.shadowRoot.getElementById("arcFill");
    if (temp == null) { el.style.opacity = "0.25"; return; }
    el.style.opacity = "1";
    const frac = Math.min(1, Math.max(0, (temp - min) / (max - min)));
    el.setAttribute("stroke-dashoffset", (ARC_LEN * (1 - frac)).toFixed(1));
  }

  _renderFan(on, a) {
    const modes = a.fan_modes || [];
    const cur = a.fan_mode;
    const key = (cur || "").toLowerCase();
    // 3 bars = the 3 real speeds. High fills all three; Auto fills all three
    // but pulses (it is adaptive, not "faster than High").
    const rank = { low: 1, medium: 2, high: 3, auto: 3 };
    const level = on ? (rank[key] || 3) : 0;
    const fanEl = this.shadowRoot.getElementById("fan");
    fanEl.classList.toggle("auto", on && key === "auto");
    this.shadowRoot.querySelectorAll("#fan i").forEach((el, i) =>
      el.classList.toggle("on", i < level));
    fanEl.style.opacity = on ? "1" : "0.35";
    const sel = this.shadowRoot.getElementById("fanSel");
    if (!modes.length) { sel.style.display = "none"; return; }
    sel.style.display = "flex";
    sel.innerHTML = modes.map((m) =>
      `<button class="fanbtn" data-fan="${esc(m)}" aria-pressed="${m === cur}">${esc(this._fanLabel(m))}</button>`
    ).join("");
  }

  _renderChips(ids) {
    const hass = this._hass;
    const wrap = this.shadowRoot.getElementById("chips");
    const chips = [];
    if (ids.rssi && hass.states[ids.rssi]) {
      const v = hass.states[ids.rssi].state;
      chips.push(`<span class="chip" title="Bluetooth signal">` +
        mdi("mdi:bluetooth") + `${esc(v)}</span>`);
    }
    if (ids.outdoor && hass.states[ids.outdoor]) {
      const v = hass.states[ids.outdoor].state;
      if (v != null && v !== "unknown" && v !== "unavailable") {
        chips.push(`<span class="chip" title="Outdoor">` +
          mdi("mdi:thermometer") + `${Math.round(Number(v))}°</span>`);
      }
    }
    if (ids.filter && hass.states[ids.filter]) {
      const on = hass.states[ids.filter].state === "on";
      chips.push(`<span class="chip ${on ? "warn" : ""}" title="Filter">` +
        mdi("mdi:air-filter") + `${on ? this._t("filterClean") : this._t("filterOk")}</span>`);
    }
    wrap.innerHTML = chips.join("");
  }

  // busy = the press was accepted; failed = it was not. Never both.
  _reconVisual() {
    const busy = this._reconPending || this._reconnectBusy();
    const failed = !busy && this._reconErr;
    return {
      busy,
      failed,
      icon: failed ? "mdi:alert-circle-outline"
        : busy ? "mdi:bluetooth-transfer" : "mdi:bluetooth-connect",
      label: this._t(failed ? "reconnectFailed" : busy ? "reconnecting" : "reconnect"),
    };
  }

  _renderReconnect(ids, unavailable) {
    const row = this.shadowRoot.getElementById("reconRow");
    if (!this._showReconnect(ids, unavailable)) { row.style.display = "none"; return; }
    row.style.display = "flex";
    const btn = this.shadowRoot.getElementById("reconBtn");
    const v = this._reconVisual();
    // Only the in-flight/accepted states lock the button: after a failure the
    // user must be able to press it again straight away.
    btn.disabled = v.busy;
    btn.classList.toggle("busy", v.busy);
    btn.classList.toggle("failed", v.failed);
    btn.innerHTML = mdi(v.icon) + `<span>${v.label}</span>`;
  }

  _renderBrightness(ids) {
    const row = this.shadowRoot.getElementById("brightRow");
    if (!ids.brightness || !this._hass.states[ids.brightness]) { row.style.display = "none"; return; }
    row.style.display = "flex";
    const st = this._hass.states[ids.brightness];
    const min = st.attributes.min != null ? st.attributes.min : 0;
    const max = st.attributes.max != null ? st.attributes.max : 19;
    const val = Number(st.state);
    const sl = this.shadowRoot.getElementById("bright");
    sl.min = min; sl.max = max; sl.value = isNaN(val) ? min : val;
    this._brightEntity = ids.brightness;
  }

  /* ------------------------------ graph ------------------------------ */
  _maybeGraph(ids, min, max) {
    const entity = ids.indoor || this._config.entity;
    const now = Date.now();
    if (entity === this._histEntity && now - this._histAt < 5 * 60 * 1000) {
      this._drawGraph(min, max);
      return;
    }
    this._histEntity = entity;
    this._histAt = now;
    const start = new Date(now - 12 * 3600 * 1000).toISOString();
    const useAttr = !ids.indoor; // climate: current_temperature lives in attributes
    this._hass.callWS({
      type: "history/history_during_period",
      start_time: start,
      entity_ids: [entity],
      minimal_response: !useAttr,
      no_attributes: !useAttr,
      significant_changes_only: false,
    }).then((res) => {
      const rows = res && res[entity] ? res[entity] : [];
      const pts = [];
      for (const r of rows) {
        const v = useAttr
          ? (r.a && r.a.current_temperature)
          : Number(r.s);
        if (v == null || isNaN(v)) continue;
        // `lu` (last_updated, epoch seconds) was thrown away here, which is
        // what made the axis below a row index rather than a clock (issue 100).
        const t = r.lu != null ? Number(r.lu) * 1000 : null;
        pts.push({ t: isNaN(t) ? null : t, v });
      }
      this._histPoints = pts.slice(-120);
      this._drawGraph(min, max);
    }).catch(() => { this._histPoints = null; this._drawGraph(min, max); });
  }

  _drawGraph(min, max) {
    const el = this.shadowRoot.getElementById("spark");
    // A history request can land after the card was rebuilt as a tile, which
    // has no graph.
    if (!el) return;
    const times = this.shadowRoot.getElementById("sparkTimes");
    if (times) { times.hidden = true; times.innerHTML = ""; }
    const pts = this._histPoints;
    if (!pts || pts.length < 2) { el.innerHTML = ""; return; }
    const W = 100, H = 28, pad = 2;
    const vals = pts.map((p) => p.v);
    const lo = Math.min(...vals), hi = Math.max(...vals);
    const span = hi - lo || 1;
    // The axis is TIME, not the row number. The recorder writes a row when
    // something changes, not on a clock, so spacing points evenly made an hour
    // of activity as wide as a quiet night — and any marker drawn under such an
    // axis states something false with confidence (issue 100, where asking for
    // markers is what exposed this). Falls back to even spacing when the rows
    // carry no usable timestamp, which is also when no marker is drawn.
    const t0 = pts[0].t, t1 = pts[pts.length - 1].t;
    const tspan = (t0 != null && t1 != null && t1 > t0) ? t1 - t0 : 0;
    const stepX = (W - pad * 2) / (pts.length - 1);
    const xAt = (p, i) => (tspan
      ? pad + ((p.t - t0) / tspan) * (W - pad * 2)
      : pad + i * stepX);
    const y = (v) => H - pad - ((v - lo) / span) * (H - pad * 2);
    let d = "";
    pts.forEach((p, i) => { d += (i ? "L" : "M") + xAt(p, i).toFixed(1) + " " + y(p.v).toFixed(1) + " "; });
    const lastX = xAt(pts[pts.length - 1], pts.length - 1);
    const area = d + `L${lastX.toFixed(1)} ${H} L${pad} ${H} Z`;
    el.innerHTML =
      `<path class="area" d="${area}"/><path class="line" d="${d}"/>` +
      `<circle class="dot" cx="${lastX.toFixed(1)}" cy="${y(pts[pts.length - 1].v).toFixed(1)}" r="1.6"/>`;
    if (times) this._drawGraphTimes(times, t0, t1, tspan);
  }

  _clockLabel(t, withMinutes) {
    return new Date(t).toLocaleTimeString(
      (this._hass && this._hass.language) || undefined,
      withMinutes ? { hour: "2-digit", minute: "2-digit" } : { hour: "numeric" },
    );
  }

  _drawGraphTimes(el, t0, t1, tspan) {
    // Markers every three hours back from the newest point, and the time of
    // that point. Only those that actually fall inside the window the recorder
    // returned are drawn: asking for twelve hours does not mean twelve hours
    // exist, and a marker sitting at the left edge of four hours of history
    // would be the same lie the axis used to tell. Opt-in: they add a row of
    // text under a card whose point is to look like a thermostat.
    //
    // Clock times, not offsets like "-3h" (asked for by @speynaud in the Aidoo
    // issue): reading an offset means doing the arithmetic yourself, the row
    // already ended with the absolute time of the last point, and Home
    // Assistant's own history charts label their axis this way. Formatted in
    // the user's locale, so a 12-hour locale gets 12-hour labels.
    if (!this._config.show_graph_times || !tspan) return;
    const marks = [];
    // Walk back in three-hour steps from the whole hour at or before the newest
    // reading. On round hours the hour alone says everything, which is what
    // makes the row readable: relative marks carried the same minutes as "now"
    // over and over (17:37, 14:37, 11:37), and those minutes meant nothing.
    const hour = new Date(t1);
    hour.setMinutes(0, 0, 0);
    for (let t = hour.getTime(); t >= t0; t -= 3 * 3600 * 1000) {
      // The newest reading brings its own label just below; a whole hour too
      // close behind it would print on top of it.
      if ((t1 - t) / tspan < HOUR_MARK_MIN_GAP) continue;
      marks.unshift({ t, label: this._clockLabel(t, false) });
    }
    // Only this one needs its minutes: it is the one instant the graph ends on.
    marks.push({ t: t1, label: this._clockLabel(t1, true) });
    // 2..98 of the viewBox is the plotted area, and the SVG is stretched to the
    // full width, so a viewBox unit is one per cent of the element.
    el.innerHTML = marks.map(({ t, label }) => {
      const left = 2 + ((t - t0) / tspan) * 96;
      return `<span class="${left > 88 ? "edge" : ""}" style="left:${left.toFixed(1)}%">${label}</span>`;
    }).join("");
    el.hidden = false;
  }

  /* ---------------------------- services ---------------------------- */
  // HA already reports a failed call to the user; the promise is caught so it
  // is not also an unhandled rejection, and so a caller can undo its own state.
  _call(domain, service, data, onFail) {
    return Promise.resolve(this._hass.callService(domain, service,
      Object.assign({ entity_id: this._config.entity }, data))).catch(() => { if (onFail) onFail(); });
  }
  // The target the user is heading for, while HA has not caught up with it.
  _pendingTarget() {
    if (this._pending && Date.now() - this._pending.at > BUMP_PENDING_MS) this._pending = null;
    return this._pending ? this._pending.value : null;
  }

  _bump(delta) {
    const entity = this._hass.states[this._config.entity];
    // Fan and dry have no setpoint worth moving, and Math.round(null) is 0:
    // without this guard a press there wrote min_temp.
    if (!this._on || !entity || !SETPOINT_MODES.includes(entity.state)) return;
    const st = entity.attributes;
    const step = stepOf(st);
    const shown = this._isRange ? st.target_temp_high : st.temperature;
    const base = this._pendingTarget() != null ? this._pendingTarget() : shown;
    if (base == null || isNaN(Number(base))) return;
    let value = Math.min(this._max, Math.max(this._min, snap(snap(base, step) + delta * step, step)));
    // The bump moves only the high end of a range; it must not cross the low one.
    if (this._isRange && st.target_temp_low != null) value = Math.max(value, st.target_temp_low);
    const pending = this._pending = { value, at: Date.now() };
    // Nothing else redraws a card whose entity never changes, so the expiry
    // has to: otherwise a write HA never confirmed stays on screen for good.
    if (this._expiryTimer) clearTimeout(this._expiryTimer);
    this._expiryTimer = setTimeout(() => {
      this._expiryTimer = null;
      if (this._pending === pending) { this._pending = null; this._update(); }
    }, BUMP_PENDING_MS);
    if (this._bumpTimer) clearTimeout(this._bumpTimer);
    this._bumpTimer = setTimeout(() => { this._bumpTimer = null; this._sendPending(); }, BUMP_SEND_MS);
    this._update();
  }
  _sendPending() {
    const now = this._hass.states[this._config.entity];
    const sent = this._pending;
    if (!now || sent == null) return;
    // A rejected write is not the target: show the entity's own again. Only if
    // no newer press replaced it meanwhile, or that one would be lost too.
    this._call("climate", "set_temperature", this._isRange
      ? { target_temp_low: now.attributes.target_temp_low, target_temp_high: sent.value }
      : { temperature: sent.value },
    () => { if (this._pending === sent) { this._pending = null; this._update(); } });
  }
  _setMode(m) { this._call("climate", "set_hvac_mode", { hvac_mode: m }); }
  _setFan(m) { this._call("climate", "set_fan_mode", { fan_mode: m }); }
  _power() {
    const st = this._hass.states[this._config.entity];
    const features = st.attributes.supported_features || 0;
    if (st.state === "off") {
      // The device knows the mode it was in; guessing "cool" first gave a
      // heating user switched off in winter the air conditioning back.
      if (features & FEATURE_TURN_ON) { this._call("climate", "turn_on"); return; }
      const modes = st.attributes.hvac_modes || ["cool"];
      const restore = ["cool", "heat", "auto"].find((m) => modes.includes(m)) || modes.find((m) => m !== "off");
      this._setMode(restore || "cool");
    } else if (features & FEATURE_TURN_OFF) {
      this._call("climate", "turn_off");
    } else {
      this._setMode("off");
    }
  }

  /* ---------------------------- build DOM ---------------------------- */
  _layout() {
    return this._config.layout || (this._config.compact ? "compact" : "full");
  }
  // "compact" is the dial template with a class on it; only the tile differs.
  _templateKind() { return this._layout() === "tile" ? "tile" : "dial"; }

  _buildTile() {
    this.shadowRoot.innerHTML = this._tileTemplate();
    const root = this.shadowRoot;
    root.getElementById("tdot").addEventListener("click", () => this._power());
    root.getElementById("tminus").addEventListener("click", () => this._bump(-1));
    root.getElementById("tplus").addEventListener("click", () => this._bump(1));
    root.getElementById("trecon").addEventListener("click", (e) => {
      e.stopPropagation();
      this._reconnect(this._resolve());
    });
    // Tapping the name/state opens the full card in a popup (or HA's
    // native more-info dialog when `tile_tap: more-info` is configured).
    const info = root.getElementById("tinfo");
    info.addEventListener("click", () => this._onTileTap());
    info.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); this._onTileTap(); }
    });
  }

  _onTileTap() {
    if (this._config.tile_tap === "more-info") { this._moreInfo(); return; }
    this._openCardDialog();
  }

  _moreInfo() {
    this.dispatchEvent(new CustomEvent("hass-more-info", {
      detail: { entityId: this._config.entity },
      bubbles: true, composed: true,
    }));
  }

  // Open the full dial card in a self-contained modal overlay (no external
  // dependency). Mounted on document.body so it is never clipped by the
  // tile's grid cell; HA theme custom properties inherit through the shadow.
  _openCardDialog() {
    if (this._dialog) return;
    const host = document.createElement("div");
    const sr = host.attachShadow({ mode: "open" });
    sr.innerHTML = `<style>
      .scrim { position:fixed; inset:0; z-index:1000; display:grid; place-items:center;
        box-sizing:border-box; padding:16px; background:rgba(0,0,0,.5);
        animation:mkfade .15s ease; }
      @keyframes mkfade { from{opacity:0} to{opacity:1} }
      .wrap { position:relative; width:100%; max-width:360px; }
      .x { position:absolute; top:-12px; right:-12px; z-index:1; width:34px; height:34px;
        border-radius:50%; border:none; cursor:pointer; font-size:17px; line-height:1;
        display:grid; place-items:center;
        background:var(--card-background-color,#fff); color:var(--primary-text-color,#222);
        box-shadow:0 2px 10px rgba(0,0,0,.35); }
      .x:focus-visible { outline:2px solid var(--primary-color,#03a9f4); outline-offset:2px; }
      @media (prefers-reduced-motion: reduce) { .scrim { animation:none } }
    </style>
    <div class="scrim"><div class="wrap"><button class="x" aria-label="Close">✕</button></div></div>`;
    const card = document.createElement("madoka-card");
    // The whole configuration, with only the layout overridden: this popup is
    // meant to be the same card at full size. Listing the keys to carry over
    // meant every option added later was silently dropped here, which is what
    // happened to show_decimals, show_graph_times and the entity overrides.
    card.setConfig({ ...this._config, layout: "full" });
    card.hass = this._hass;
    sr.querySelector(".wrap").appendChild(card);
    const close = () => this._closeCardDialog();
    sr.querySelector(".scrim").addEventListener("click", (e) => { if (e.target === e.currentTarget) close(); });
    sr.querySelector(".x").addEventListener("click", close);
    this._dialogKey = (e) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", this._dialogKey);
    document.body.appendChild(host);
    this._dialog = host;
    this._dialogCard = card;
  }

  _closeCardDialog() {
    if (this._dialogKey) window.removeEventListener("keydown", this._dialogKey);
    if (this._dialog) this._dialog.remove();
    this._dialog = null;
    this._dialogCard = null;
    this._dialogKey = null;
  }

  disconnectedCallback() {
    if (this._reconTimer) { clearTimeout(this._reconTimer); this._reconTimer = null; }
    // A press still waiting for its send (the popup closed with Escape right
    // after it) is sent now rather than dropped.
    if (this._bumpTimer) { clearTimeout(this._bumpTimer); this._bumpTimer = null; this._sendPending(); }
    this._closeCardDialog();
  }

  _build() {
    this._built = true;
    this._builtLayout = this._templateKind();
    if (this._builtLayout === "tile") { this._buildTile(); return; }
    this.shadowRoot.innerHTML = this._template();
    const root = this.shadowRoot;
    root.getElementById("plus").addEventListener("click", () => this._bump(1));
    root.getElementById("minus").addEventListener("click", () => this._bump(-1));
    root.getElementById("power").addEventListener("click", () => this._power());
    root.getElementById("reconBtn").addEventListener("click", () => this._reconnect(this._resolve()));
    root.getElementById("modes").addEventListener("click", (e) => {
      const b = e.target.closest(".mode-btn"); if (b) this._setMode(b.dataset.mode);
    });
    root.getElementById("fanSel").addEventListener("click", (e) => {
      const b = e.target.closest(".fanbtn"); if (b) this._setFan(b.dataset.fan);
    });
    const br = root.getElementById("bright");
    br.addEventListener("change", () => {
      if (this._brightEntity) this._hass.callService("number", "set_value",
        { entity_id: this._brightEntity, value: Number(br.value) });
    });
    const dial = root.getElementById("dial");
    dial.addEventListener("keydown", (e) => {
      if (["ArrowUp", "ArrowRight"].includes(e.key)) { this._bump(1); e.preventDefault(); }
      if (["ArrowDown", "ArrowLeft"].includes(e.key)) { this._bump(-1); e.preventDefault(); }
    });
    dial.addEventListener("pointerdown", (e) => { this._dragY = e.clientY; dial.setPointerCapture(e.pointerId); });
    dial.addEventListener("pointermove", (e) => {
      if (this._dragY == null) return;
      const dy = this._dragY - e.clientY;
      if (Math.abs(dy) >= 16) { this._bump(dy > 0 ? 1 : -1); this._dragY = e.clientY; }
    });
    const end = () => { this._dragY = null; };
    dial.addEventListener("pointerup", end);
    dial.addEventListener("pointercancel", end);
  }

  _template() {
    return `<style>${this._css()}</style>
<div id="err" class="err"></div>
<ha-card class="card" id="card">
  <div class="head">
    <b id="title">Madoka</b>
    <div class="chips" id="chips"></div>
  </div>
  <div class="dial-wrap">
    <div class="dial" id="dial" role="slider" aria-label="Target temperature"
         aria-valuemin="16" aria-valuemax="32" tabindex="0">
      <div class="halo"></div>
      <svg class="arc" viewBox="0 0 100 100" aria-hidden="true">
        <circle class="track" cx="50" cy="50" r="44" stroke-dasharray="207 276"/>
        <circle class="fill" id="arcFill" cx="50" cy="50" r="44" stroke-dasharray="207 276" stroke-dashoffset="0"/>
      </svg>
      <div class="readout">
        <div class="mode-row" id="modeRow"></div>
        <div class="temp"><span id="ambient">--</span><span class="deg">°</span></div>
        <div class="target" id="targetBox"></div>
        <div class="fan" id="fan"><i></i><i></i><i></i></div>
      </div>
    </div>
  </div>
  <div class="controls">
    <button class="ctl" id="minus" type="button" aria-label="Lower">−</button>
    <button class="ctl power" id="power" type="button" aria-label="Power">
      ${mdi("mdi:power")}
    </button>
    <button class="ctl" id="plus" type="button" aria-label="Raise">+</button>
  </div>
  <div class="reconrow" id="reconRow"><button class="reconbtn" id="reconBtn" type="button"></button></div>
  <div class="fanrow"><span class="lbl" id="fanLbl">Fan</span><div class="fansel" id="fanSel"></div></div>
  <div class="brightrow" id="brightRow">
    <span class="lbl" id="brightLbl">Display</span>
    <input type="range" id="bright" min="0" max="19" step="1"/>
    ${mdi("mdi:brightness-6", "brighticon")}
  </div>
  <svg class="graph" id="spark" viewBox="0 0 100 28" preserveAspectRatio="none" aria-hidden="true"></svg>
  <div class="graphtimes" id="sparkTimes" aria-hidden="true" hidden></div>
  <div class="modes" id="modes" role="tablist"></div>
</ha-card>`;
  }

  _tileTemplate() {
    return `<style>${this._css()}</style>
<div id="err" class="err"></div>
<ha-card class="card tile" id="card">
  <button class="tdot" id="tdot" type="button" aria-label="Power"><ha-icon id="ticon"></ha-icon></button>
  <div class="tinfo" id="tinfo" role="button" tabindex="0" aria-label="Details">
    <span class="tname" id="tname">Madoka</span>
    <span class="tsub" id="tsub"></span>
  </div>
  <div class="tctl">
    <button class="tbtn" id="tminus" type="button" aria-label="Lower">−</button>
    <button class="tbtn" id="tplus" type="button" aria-label="Raise">+</button>
    <button class="tbtn recon" id="trecon" type="button"></button>
  </div>
</ha-card>`;
  }

  _updateTile(st) {
    const root = this.shadowRoot;
    const a = st.attributes;
    const hvac = st.state;
    const unavailable = hvac === "unavailable" || hvac === "unknown";
    const on = !unavailable && hvac !== "off";
    // The link is back: nothing left to report, success or failure.
    // _reconPending is deliberately untouched - a call in flight is still
    // in flight, and its own handlers own that flag.
    if (!unavailable) { this._reconAt = 0; this._reconErr = false; }
    const M = MODES[MODES[hvac] ? hvac : "off"];
    root.host.style.setProperty("--state", M.color);
    root.host.style.setProperty("--state-2", M.color2);
    root.getElementById("card").classList.toggle("off", !on);
    root.getElementById("ticon").setAttribute("icon", unavailable ? "mdi:bluetooth-off" : M.mdi);
    root.getElementById("tname").textContent =
      this._config.name || a.friendly_name || "Madoka";

    const cur = a.current_temperature != null ? this._ambientText(a.current_temperature) : "--";
    const meaningful = SETPOINT_MODES.includes(hvac);
    let sub;
    if (unavailable) {
      sub = this._unavailLabel(st);
    } else if (!on) {
      // Keep the ambient temperature visible even when the unit is off.
      sub = a.current_temperature != null
        ? `${cur}° · ${this._modeLabel("off")}`
        : this._modeLabel("off");
    } else if (a.target_temp_low != null && a.target_temp_high != null) {
      sub = `${cur}° → ${snap(a.target_temp_low, stepOf(a))}–${snap(this._goal(a, true), stepOf(a))}° · ${this._modeLabel(hvac)}`;
    } else if (meaningful && a.temperature != null) {
      sub = `${cur}° → ${snap(this._goal(a, false), stepOf(a))}° · ${this._modeLabel(hvac)}`;
    } else {
      sub = `${cur}° · ${this._modeLabel(hvac)}`;
    }
    root.getElementById("tsub").textContent = sub;

    const disabled = !on || !meaningful;
    root.getElementById("tminus").disabled = disabled;
    root.getElementById("tplus").disabled = disabled;

    // Offline: the −/+ pair is inert anyway, so give the row over to the
    // reconnect button instead of showing two dead controls.
    const ids = this._resolve();
    const recon = this._showReconnect(ids, unavailable);
    const tr = root.getElementById("trecon");
    tr.style.display = recon ? "grid" : "none";
    if (recon) {
      const v = this._reconVisual();
      tr.disabled = v.busy;
      tr.classList.toggle("busy", v.busy);
      tr.classList.toggle("failed", v.failed);
      tr.title = v.label;
      tr.setAttribute("aria-label", tr.title);
      tr.innerHTML = mdi(v.icon);
    }
    const hideBumps = recon && unavailable;
    root.getElementById("tminus").style.display = hideBumps ? "none" : "";
    root.getElementById("tplus").style.display = hideBumps ? "none" : "";

    // state used by _bump / _power
    this._min = a.min_temp != null ? a.min_temp : MIN_FALLBACK;
    this._max = a.max_temp != null ? a.max_temp : MAX_FALLBACK;
    this._isRange = a.target_temp_low != null && a.target_temp_high != null;
    this._on = on;
  }

  _css() {
    return `
:host {
  --face: var(--madoka-face, #16161d); --face-2: var(--madoka-face-2, #1d1d27);
  --bezel: var(--madoka-bezel, #0a0a0e); --face-edge: var(--madoka-face-edge, #34364a);
  --screen-ink: var(--madoka-screen-ink, #cabfff); --dev-ink: var(--madoka-dev-ink, #f2f0ff);
  --dev-soft: var(--madoka-dev-soft, #8f8ca8); --dev-hairline: var(--madoka-dev-hairline, #2c2c3a);
  --state: var(--madoka-mode-auto, #8a5cff); --state-2: var(--madoka-mode-auto-2, #5b74ff);
  --panel: var(--ha-card-background, var(--card-background-color, #fff));
  --ink: var(--primary-text-color, #1b1a26);
  --ink-soft: var(--secondary-text-color, #5b5a6e);
  --hairline: var(--divider-color, #dcdae6);
  --accent: var(--madoka-accent, var(--primary-color, #6d4bff));
  display: block;
}
* { box-sizing: border-box; }
.err { display:none; padding:16px; color:var(--madoka-error, #c0392b); font:14px system-ui; }
.card {
  padding: 18px 18px 16px;
  display: flex; flex-direction: column; gap: 15px;
  font-family: var(--paper-font-body1_-_font-family, "Segoe UI", system-ui, sans-serif);
  color: var(--ink);
}
.head { display:flex; align-items:center; justify-content:space-between; gap:10px; }
.head b { font-size:1rem; font-weight:600; letter-spacing:-.01em; }
.chips { display:flex; gap:6px; flex-wrap:wrap; justify-content:flex-end; }
.chip { display:inline-flex; align-items:center; gap:5px; font-size:.68rem; font-weight:600;
  color: var(--ink-soft); background: color-mix(in srgb, var(--accent) 8%, transparent);
  border:1px solid var(--hairline); padding:3px 8px; border-radius:999px; white-space:nowrap; }
.chip.warn { color:var(--madoka-warn-ink, #d98324); background: color-mix(in srgb,var(--madoka-warn, #f0a33a) 18%,transparent); border-color:transparent; }
.chip svg, .chip ha-icon { width:12px; height:12px; --mdc-icon-size:12px; }
.dial-wrap { display:grid; place-items:center; padding:4px 0 0; }
.dial { position:relative; width:250px; height:250px; border-radius:50%;
  background: radial-gradient(circle at 50% 38%, var(--face-2), var(--face) 62%, var(--bezel) 100%);
  box-shadow: inset 0 0 0 1px var(--face-edge), inset 0 2px 10px rgba(0,0,0,.6), 0 16px 36px -18px rgba(0,0,0,.8);
  display:grid; place-items:center; cursor:grab; touch-action:none; user-select:none; }
.dial:active { cursor:grabbing; }
.dial:focus-visible { outline:2px solid var(--accent); outline-offset:3px; }
.halo { position:absolute; inset:15px; border-radius:50%; border:3px solid var(--state);
  box-shadow: 0 0 20px 2px color-mix(in srgb,var(--state) 70%,transparent),
    0 0 42px 6px color-mix(in srgb,var(--state) 42%,transparent),
    inset 0 0 16px 0 color-mix(in srgb,var(--state) 42%,transparent);
  transition: border-color .7s ease, box-shadow .7s ease, opacity .4s ease;
  animation: breathe 4.2s ease-in-out infinite; }
@keyframes breathe { 0%,100%{opacity:.82;transform:scale(1);} 50%{opacity:1;transform:scale(1.012);} }
.dial.off .halo { animation:none; opacity:.45; }
.arc { position:absolute; inset:8px; transform:rotate(135deg); pointer-events:none; }
.arc circle { fill:none; stroke-width:5; stroke-linecap:round; }
.arc .track { stroke: var(--dev-hairline); }
.arc .fill { stroke: var(--state); transition: stroke-dashoffset .5s cubic-bezier(.4,1.2,.4,1), stroke .7s ease, opacity .4s;
  filter: drop-shadow(0 0 4px color-mix(in srgb,var(--state) 60%,transparent)); }
.readout { position:relative; z-index:2; text-align:center; color:var(--dev-ink); line-height:1; }
.mode-row { display:flex; align-items:center; justify-content:center; gap:6px; height:18px; margin-bottom:6px; }
.mode-row svg, .mode-row ha-icon { width:16px; height:16px; color:var(--state); --mdc-icon-size:16px; }
.mode-row span { font-size:.62rem; letter-spacing:.14em; text-transform:uppercase; color:var(--dev-soft); font-weight:700; }
.temp { font-size:3.3rem; font-weight:350; letter-spacing:-.02em; font-variant-numeric:tabular-nums; display:inline-flex; align-items:flex-start; }
.temp .deg { font-size:1.3rem; font-weight:400; margin-top:.45rem; color:var(--dev-soft); }
.target { margin-top:5px; font-size:.8rem; color:var(--screen-ink); font-variant-numeric:tabular-nums; display:inline-flex; gap:6px; align-items:center; min-height:1.1em; }
.target .goal { color:var(--dev-ink); font-weight:650; }
.target.range .goal.low { color:var(--madoka-range-low, #7fd0ff); } .target.range .goal.high { color:var(--madoka-range-high, #ff9f7a); }
.fan { margin-top:10px; display:inline-flex; gap:4px; align-items:flex-end; height:16px; }
.fan i { width:4px; border-radius:2px; background:var(--dev-hairline); transition:background .3s,height .3s; }
.fan i:nth-child(1){height:7px;} .fan i:nth-child(2){height:11px;} .fan i:nth-child(3){height:15px;}
.fan i.on { background:var(--state); }
.fan.auto i.on { animation: fanpulse 1.6s ease-in-out infinite; }
@keyframes fanpulse { 0%,100%{opacity:.5;} 50%{opacity:1;} }
.controls { display:flex; align-items:center; justify-content:center; gap:28px; }
.ctl { width:44px; height:44px; border-radius:50%; border:1px solid var(--hairline);
  background: color-mix(in srgb,var(--accent) 6%,var(--panel)); color:var(--ink); font-size:1.35rem;
  display:grid; place-items:center; cursor:pointer; transition:transform .12s,background .2s,border-color .2s; }
.ctl:hover { border-color:var(--accent); background: color-mix(in srgb,var(--accent) 14%,var(--panel)); }
.ctl:active { transform:scale(.9); }
.ctl:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.ctl.power svg, .ctl.power ha-icon { width:20px; height:20px; --mdc-icon-size:20px; }
.fanrow, .brightrow { display:flex; align-items:center; gap:10px; }
/* Reconnect — shown only while the thermostat is unreachable (config: reconnect) */
.reconrow { display:none; }
.reconbtn { flex:1; display:inline-flex; align-items:center; justify-content:center; gap:8px;
  font-size:.8rem; font-weight:650; cursor:pointer; padding:9px 12px; border-radius:10px;
  color:var(--madoka-on-state, #fff); border:1px solid transparent; background:linear-gradient(135deg,var(--madoka-warn, #f0a33a),var(--madoka-warn-2, #e2703a));
  box-shadow:0 6px 16px -8px color-mix(in srgb,var(--madoka-warn-2, #e2703a) 90%,transparent); transition:transform .12s, filter .2s; }
.reconbtn ha-icon { --mdc-icon-size:17px; width:17px; height:17px; }
.reconbtn:hover:not(:disabled) { filter:brightness(1.07); }
.reconbtn:active:not(:disabled) { transform:scale(.98); }
.reconbtn:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
.reconbtn:disabled { cursor:default; }
.reconbtn.busy, .tbtn.recon.busy { opacity:.75; animation: reconpulse 1.4s ease-in-out infinite; }
@keyframes reconpulse { 0%,100%{opacity:.55;} 50%{opacity:1;} }
/* A press that was REJECTED: never dressed up as progress, and still pressable. */
.reconbtn.failed, .tbtn.recon.failed { background:linear-gradient(135deg,var(--madoka-error, #e05a52),var(--madoka-error-2, #b3312a));
  box-shadow:0 6px 16px -8px color-mix(in srgb,var(--madoka-error-2, #b3312a) 90%,transparent); }
.lbl { font-size:.68rem; text-transform:uppercase; letter-spacing:.12em; font-weight:700; color:var(--ink-soft); min-width:52px; }
.fansel { display:flex; gap:4px; flex:1; }
.fanbtn { flex:1; font-size:.72rem; font-weight:600; color:var(--ink-soft); background:transparent;
  border:1px solid var(--hairline); border-radius:8px; padding:5px 0; cursor:pointer; transition:all .16s; }
.fanbtn:hover { border-color:var(--accent); color:var(--ink); }
.fanbtn[aria-pressed="true"] { color:var(--madoka-on-state, #fff); border-color:transparent; background:linear-gradient(135deg,var(--state),var(--state-2)); }
.brightrow input[type=range] { flex:1; accent-color: var(--state); height:4px; }
.brighticon { width:15px; height:15px; --mdc-icon-size:15px; color:var(--ink-soft); }
.graph { width:100%; height:34px; display:block; }
.graph .area { fill: color-mix(in srgb,var(--state) 16%,transparent); stroke:none; }
.graph .line { fill:none; stroke:var(--state); stroke-width:1.4; stroke-linejoin:round; stroke-linecap:round; }
.graph .dot { fill:var(--state); }
.graphtimes { position:relative; height:11px; margin-top:1px; font-size:.6rem; color:var(--ink-soft); }
.graphtimes span { position:absolute; top:0; transform:translateX(-50%); white-space:nowrap; }
.graphtimes span.edge { transform:translateX(-100%); }
.modes { display:flex; flex-wrap:wrap; gap:6px; justify-content:center; }
.mode-btn { display:inline-flex; align-items:center; gap:6px; font-size:.74rem; font-weight:600; color:var(--ink-soft);
  background:transparent; border:1px solid var(--hairline); border-radius:999px; padding:6px 12px; cursor:pointer; transition:all .18s; }
.mode-btn svg, .mode-btn ha-icon { width:14px; height:14px; --mdc-icon-size:14px; }
.mode-btn:hover { border-color:var(--accent); color:var(--ink); }
.mode-btn[aria-selected="true"] { color:var(--madoka-on-state, #fff); border-color:transparent;
  background:linear-gradient(135deg,var(--state),var(--state-2)); box-shadow:0 6px 16px -6px color-mix(in srgb,var(--state) 80%,transparent); }
.mode-btn:focus-visible, .fanbtn:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }
/* Tile (ultra-compact) layout — config: layout: tile */
.card.tile { flex-direction:row; align-items:center; gap:12px; padding:10px 12px; }
.tdot { flex:0 0 auto; width:36px; height:36px; border-radius:50%; border:none; cursor:pointer;
  display:grid; place-items:center;
  background: radial-gradient(circle at 50% 40%, color-mix(in srgb,var(--state) 45%, var(--face)), var(--face) 78%);
  box-shadow: 0 0 0 2px color-mix(in srgb,var(--state) 70%,transparent),
    0 0 14px 1px color-mix(in srgb,var(--state) 55%,transparent);
  transition: box-shadow .5s ease, background .5s ease; }
.tdot ha-icon { --mdc-icon-size:20px; width:20px; height:20px; color:var(--state); }
.card.tile.off .tdot { box-shadow: inset 0 0 0 1px var(--hairline); background:var(--face); }
.card.tile.off .tdot ha-icon { color:var(--ink-soft); }
.tinfo { flex:1 1 auto; min-width:0; display:flex; flex-direction:column; gap:0; cursor:pointer; border-radius:8px; outline:none; }
.tinfo:focus-visible { box-shadow: 0 0 0 2px var(--accent); }
.tname { font-size:14px; line-height:20px; font-weight:600; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.tsub { font-size:12px; line-height:16px; color:var(--ink-soft); font-variant-numeric:tabular-nums; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.tctl { flex:0 0 auto; display:flex; gap:6px; }
.tbtn { width:34px; height:34px; border-radius:9px; border:1px solid var(--hairline);
  background: color-mix(in srgb,var(--accent) 6%,var(--panel)); color:var(--ink); font-size:1.1rem;
  cursor:pointer; transition:transform .12s,background .2s,border-color .2s; }
.tbtn:hover:not(:disabled) { border-color:var(--accent); background: color-mix(in srgb,var(--accent) 14%,var(--panel)); }
.tbtn:active:not(:disabled) { transform:scale(.9); }
.tbtn:disabled { opacity:.4; cursor:default; }
.tbtn.recon { display:none; place-items:center; color:var(--madoka-on-state, #fff); border-color:transparent;
  background:linear-gradient(135deg,var(--madoka-warn, #f0a33a),var(--madoka-warn-2, #e2703a)); }
.tbtn.recon ha-icon { --mdc-icon-size:19px; width:19px; height:19px; }
.tbtn.recon:hover:not(:disabled) { filter:brightness(1.07); background:linear-gradient(135deg,var(--madoka-warn, #f0a33a),var(--madoka-warn-2, #e2703a)); }
.tbtn.recon:disabled { opacity:1; }
.tdot:focus-visible, .tbtn:focus-visible { outline:2px solid var(--accent); outline-offset:2px; }

/* Compact variant (config: compact: true) — dial + controls + modes only */
.card.compact { gap:12px; padding:14px 14px 12px; }
.card.compact .dial { width:184px; height:184px; }
.card.compact .halo { inset:12px; }
.card.compact .temp { font-size:2.5rem; }
.card.compact .temp .deg { font-size:1rem; margin-top:.3rem; }
.card.compact .fan { margin-top:8px; }
.card.compact .controls { gap:22px; }
.card.compact .ctl { width:40px; height:40px; font-size:1.2rem; }
.card.compact .fanrow, .card.compact .brightrow, .card.compact .graph,
.card.compact .graphtimes { display:none !important; }
@media (prefers-reduced-motion: reduce) { .halo, .fan.auto i.on, .reconbtn.busy, .tbtn.recon.busy { animation:none; } * { transition-duration:60ms !important; } }
`;
  }
}

if (!customElements.get("madoka-card")) {
  customElements.define("madoka-card", MadokaCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "madoka-card",
    name: "Madoka Card",
    preview: true,
    description: "Dial-style card for the Daikin BRC1H (Madoka) thermostat.",
  });
  console.info(`%c MADOKA-CARD %c ${MADOKA_CARD_VERSION} `,
    "color:#fff;background:#8a5cff;border-radius:3px 0 0 3px;padding:1px 4px",
    "color:#8a5cff;background:#2b2170;border-radius:0 3px 3px 0;padding:1px 4px");
}

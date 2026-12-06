// Klimakort for Home Assistant
//
// 1. Kopier denne filen til /config/www/glow-climate-card.js
// 2. Innstillinger → Oversikter → ⋮ → Ressurser → Legg til ressurs
//    URL: /local/glow-climate-card.js
//    Type: JavaScript-modul
// 3. Oppdater nettleseren. Legg til kortet «Klimakort».

const DOMAIN_ICONS = {
  light: "mdi:lightbulb",
  switch: "mdi:power-socket-eu",
  fan: "mdi:fan",
  cover: "mdi:blinds",
  climate: "mdi:thermostat",
  media_player: "mdi:speaker",
  lock: "mdi:lock",
  binary_sensor: "mdi:radiobox-marked",
  sensor: "mdi:eye",
  input_boolean: "mdi:toggle-switch",
  automation: "mdi:robot",
  script: "mdi:script-text",
};

const HVAC_LABELS = {
  heat: "Varme",
  cool: "Kjøling",
  heat_cool: "Varme/kjøl",
  auto: "Auto",
  dry: "Tørk",
  fan_only: "Vifte",
  off: "Av",
  heating: "Varme",
  cooling: "Kjøling",
  idle: "Hvile",
  drying: "Tørk",
  fan: "Vifte",
};

const TOGGLE_DOMAINS = new Set(["light", "switch", "fan", "input_boolean", "siren", "humidifier", "automation", "script"]);

const SCHEMA = [
  { name: "name", selector: { text: {} } },
  { name: "entity", selector: { entity: { filter: [{ domain: "climate" }] } } },
  { name: "motion_entity", selector: { entity: { filter: [{ domain: "binary_sensor" }] } } },
  { name: "temperature_entity", selector: { entity: { filter: [{ domain: "sensor" }] } } },
  { name: "alarm_entity", selector: { entity: { filter: [{ domain: "binary_sensor" }, { domain: "alarm_control_panel" }] } } },
  { name: "fire_entity", selector: { entity: { filter: [{ domain: "binary_sensor" }] } } },
  {
    name: "automations",
    selector: { entity: { multiple: true, filter: [{ domain: "automation" }] } },
  },
  { name: "entities", selector: { entity: { multiple: true } } },
  {
    name: "ovens",
    selector: {
      entity: {
        multiple: true,
        filter: [{ domain: "climate" }, { domain: "switch" }, { domain: "input_boolean" }],
      },
    },
  },
  { name: "media_player", selector: { entity: { filter: [{ domain: "media_player" }] } } },
  { name: "tv", selector: { entity: { filter: [{ domain: "media_player" }] } } },
  {
    name: "tv_volume",
    selector: {
      entity: {
        filter: [{ domain: "number" }, { domain: "input_number" }, { domain: "media_player" }],
      },
    },
  },
  { name: "background_image", selector: { text: {} } },
  {
    name: "background_fade",
    selector: { number: { min: 0, max: 100, step: 5, mode: "slider", unit_of_measurement: "%" } },
  },
];

const LABELS = {
  name: "Tittel",
  entity: "Klima",
  motion_entity: "Bevegelse",
  temperature_entity: "Temperatursensor",
  alarm_entity: "Alarm",
  fire_entity: "Brannalarm",
  automations: "Automatiseringer",
  entities: "Entiteter",
  ovens: "Ovner",
  media_player: "Mediespiller",
  tv: "TV",
  tv_volume: "TV-volum",
  background_image: "Bakgrunnsbilde",
  background_fade: "Uttoning",
};

function safePhoto(value) {
  const raw = String(value || "").trim();
  if (!raw || raw.length > 2048) return "";
  if (/[\u0000-\u001f"'\\()]/.test(raw)) return "";
  if (!/^(https?:\/\/|\/)/i.test(raw)) return "";
  return raw;
}

function entityList(value) {
  if (!value) return [];
  const items = Array.isArray(value) ? value : [value];
  return items
    .map((item) => (typeof item === "string" ? item : item && item.entity))
    .filter(Boolean);
}

function formatTemp(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return "–";
  return `${number.toFixed(1).replace(".", ",")}°`;
}

function domainOf(entityId) {
  return String(entityId || "").split(".")[0];
}

function isUnavailable(stateObj) {
  return !stateObj || stateObj.state === "unavailable" || stateObj.state === "unknown";
}

function isOn(stateObj) {
  return !!stateObj && ["on", "open", "opening", "unlocked", "heat", "cool", "playing", "triggered"].includes(stateObj.state);
}

function iconFor(stateObj, entityId) {
  if (stateObj && stateObj.attributes && stateObj.attributes.icon) return stateObj.attributes.icon;
  return DOMAIN_ICONS[domainOf(entityId)] || "mdi:eye";
}

class GlowClimateCard extends HTMLElement {
  static getConfigElement() {
    return document.createElement("glow-climate-card-editor");
  }

  static getStubConfig(hass) {
    const states = (hass && hass.states) || {};
    const entity = Object.keys(states).find((id) => id.startsWith("climate.")) || "";
    return entity ? { entity } : {};
  }

  setConfig(config) {
    this._config = config || {};
    if (this._hass) this._render();
  }

  set hass(hass) {
    this._hass = hass;
    if (!this._config) return;
    const active = (this.shadowRoot && this.shadowRoot.activeElement) || document.activeElement;
    if ((this._slider && active === this._slider) || (this._volume && active === this._volume) || (this._tvVolume && active === this._tvVolume)) {
      this._updateHeader();
      this._updateEntities();
      this._updateOvens();
      this._updateGlow();
      return;
    }
    this._render();
  }

  connectedCallback() {
    if (this._hass && this._config) this._render();
  }

  _climate() {
    return this._hass.states[this._config.entity];
  }

  _currentTemp(climate) {
    const sensorId = this._config.temperature_entity;
    if (sensorId) {
      const sensor = this._hass.states[sensorId];
      if (!sensor || isUnavailable(sensor) || !Number.isFinite(Number(sensor.state))) return null;
      return Number(sensor.state);
    }
    const value = climate && climate.attributes.current_temperature;
    return Number.isFinite(Number(value)) ? Number(value) : null;
  }

  _render() {
    if (!this._hass || !this._config) return;
    const climate = this._config.entity ? this._climate() : null;
    if (this._config.entity && !climate) {
      this._renderMessage(`Fant ikke ${this._config.entity}`);
      return;
    }

    const shell = document.createElement("div");
    shell.className = "glow-shell";
    const root = document.createElement("ha-card");
    const photo = safePhoto(this._config.background_image);
    if (photo) {
      root.classList.add("has-photo");
      const fade = Number(this._config.background_fade);
      const alpha = Number.isFinite(fade) ? Math.min(100, Math.max(0, fade)) / 100 : 0.75;
      root.style.setProperty("--photo", `url("${photo}")`);
      root.style.setProperty("--photo-fade", String(alpha));
    }
    const header = document.createElement("div");
    header.className = "header";

    const automations = entityList(this._config.automations);
    if (automations.length) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "auto-icon";
      button.setAttribute("role", "switch");
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        this._toggleAutomations(automations);
      });
      const icon = document.createElement("ha-icon");
      icon.icon = "mdi:robot-off";
      button.append(icon);
      header.append(button);
      this._autoButton = button;
      this._autoIcon = icon;
    } else {
      this._autoButton = null;
      this._autoIcon = null;
    }

    const name = document.createElement("div");
    name.className = "name";
    const now = document.createElement("div");
    now.className = "now";
    header.append(name, now);

    const list = document.createElement("div");
    list.className = "entities";

    let slider = null;
    let setpoint = null;
    let sliderBlock = null;
    let min = 7;
    let max = 35;
    if (climate) {
      sliderBlock = document.createElement("div");
      sliderBlock.className = "slider-block";
      slider = document.createElement("input");
      slider.type = "range";
      slider.className = "temp-slider";
      min = Number(climate.attributes.min_temp ?? 7);
      max = Number(climate.attributes.max_temp ?? 35);
      const step = Number(climate.attributes.target_temp_step ?? 0.5);
      slider.min = String(min);
      slider.max = String(max);
      slider.step = String(step);
      const scheduleTemp = () => {
        const temperature = Number(slider.value);
        clearTimeout(this._tempTimer);
        this._tempTimer = setTimeout(() => {
          this._tempTimer = null;
          if (!this._hass || !this._config.entity) return;
          this._hass.callService("climate", "set_temperature", {
            entity_id: this._config.entity,
            temperature,
          });
        }, 2000);
      };
      const paintTemp = () => {
        if (this._setpoint) this._setpoint.textContent = formatTemp(slider.value);
        sliderBlock.style.setProperty("--fill", `${((Number(slider.value) - min) / (max - min)) * 100}%`);
      };
      this._bindVolumeHold(slider, paintTemp, scheduleTemp);
      const scale = document.createElement("div");
      scale.className = "scale";
      const minLabel = document.createElement("span");
      minLabel.textContent = `${min}°`;
      setpoint = document.createElement("span");
      setpoint.className = "setpoint";
      const maxLabel = document.createElement("span");
      maxLabel.textContent = `${max}°`;
      scale.append(minLabel, setpoint, maxLabel);
      sliderBlock.append(slider, scale);
    }

    const ovens = document.createElement("div");
    ovens.className = "ovens";
    const media = this._musicBlock();
    const tv = this._tvBlock();

    root.append(header, list, ovens);
    if (media) root.append(media);
    if (tv) root.append(tv);
    if (sliderBlock) root.append(sliderBlock);
    shell.append(root);
    const shadow = this._shadow();
    for (const node of [...shadow.childNodes]) {
      if (node.nodeName !== "STYLE") node.remove();
    }
    shadow.append(shell);

    this._card = shell;
    this._name = name;
    this._now = now;
    this._list = list;
    this._ovens = ovens;
    this._slider = slider;
    this._setpoint = setpoint;
    this._sliderBlock = sliderBlock;
    this._volume = media ? media.querySelector("input") : null;
    this._tvVolume = tv ? tv.querySelector("input") : null;
    this._updateHeader();
    this._updateEntities();
    this._updateOvens();
    this._updateGlow();
    if (climate && slider) this._updateSlider(climate, min, max);
  }

  _shadow() {
    if (!this.shadowRoot) {
      const shadow = this.attachShadow({ mode: "open" });
      const style = document.createElement("style");
      style.textContent = CARD_STYLE;
      shadow.append(style);
    }
    return this.shadowRoot;
  }

  _renderMessage(text) {
    const card = document.createElement("ha-card");
    const note = document.createElement("div");
    note.className = "missing";
    note.textContent = text;
    card.append(note);
    const shadow = this._shadow();
    for (const node of [...shadow.childNodes]) {
      if (node.nodeName !== "STYLE") node.remove();
    }
    shadow.append(card);
    this._slider = null;
    this._volume = null;
    this._tvVolume = null;
  }

  _updateHeader() {
    const climate = this._config.entity ? this._climate() : null;
    if (!this._name) return;
    this._name.textContent = this._config.name || (climate && climate.attributes.friendly_name) || "Klimakort";
    const temp = this._currentTemp(climate);
    if (this._now) {
      const missingSensor = this._config.temperature_entity && temp == null;
      if (missingSensor) {
        this._now.hidden = false;
        this._now.textContent = "N/A";
      } else if (temp == null) {
        this._now.hidden = true;
        this._now.textContent = "";
      } else {
        this._now.hidden = false;
        this._now.textContent = formatTemp(temp);
      }
    }

    if (this._autoButton) {
      const ids = entityList(this._config.automations);
      const on = ids.length > 0 && ids.every((id) => this._hass.states[id] && this._hass.states[id].state === "on");
      this._autoButton.classList.toggle("on", on);
      this._autoButton.setAttribute("aria-checked", on ? "true" : "false");
      this._autoButton.setAttribute("aria-label", on ? "Slå av automatisering" : "Slå på automatisering");
      if (this._autoIcon) this._autoIcon.icon = on ? "mdi:robot" : "mdi:robot-off";
    }
    if (this._slider && climate) {
      this._slider.disabled = climate.state === "off";
    }
  }

  _updateEntities() {
    if (!this._list) return;
    this._list.replaceChildren();
    for (const entityId of entityList(this._config.entities)) {
      if (entityId === this._config.entity || entityId === this._config.media_player || entityId === this._config.tv || entityId === this._config.tv_volume) continue;
      if (this._ovenIds().includes(entityId)) continue;
      const stateObj = this._hass.states[entityId];
      this._list.append(this._entityRow(entityId, stateObj));
    }
  }

  _entityRow(entityId, stateObj) {
    const row = document.createElement("div");
    row.className = "row";
    const unavailable = isUnavailable(stateObj);
    if (unavailable) row.classList.add("unavailable");
    const main = document.createElement("button");
    main.type = "button";
    main.className = "row-main";
    const icon = document.createElement("ha-icon");
    icon.icon = iconFor(stateObj, entityId);
    const name = document.createElement("span");
    name.className = "row-name";
    name.textContent = (stateObj && stateObj.attributes.friendly_name) || entityId;
    main.append(icon, name);
    main.addEventListener("click", (event) => {
      event.stopPropagation();
      this._moreInfo(entityId);
    });
    row.append(main);

    const domain = domainOf(entityId);
    const active = !unavailable && isOn(stateObj);
    if (active) icon.classList.add("active");

    if (TOGGLE_DOMAINS.has(domain)) {
      const toggle = document.createElement("button");
      toggle.type = "button";
      toggle.className = active ? "switch on" : "switch";
      toggle.setAttribute("role", "switch");
      toggle.setAttribute("aria-checked", active ? "true" : "false");
      toggle.setAttribute("aria-label", unavailable ? "Utilgjengelig" : active ? "Slå av" : "Slå på");
      toggle.append(document.createElement("span"));
      if (unavailable) {
        toggle.disabled = true;
      } else {
        toggle.addEventListener("click", (event) => {
          event.stopPropagation();
          this._hass.callService("homeassistant", "toggle", { entity_id: entityId });
        });
      }
      row.append(toggle);
    } else if (domain === "cover") {
      const value = document.createElement("span");
      value.className = "row-value";
      value.textContent = unavailable ? "Utilgjengelig" : stateObj && stateObj.state === "open" ? "Åpen" : stateObj && stateObj.state === "opening" ? "Åpner" : stateObj && stateObj.state === "closing" ? "Lukker" : "Lukket";
      row.append(value);
    } else {
      const value = document.createElement("span");
      value.className = "row-value";
      value.textContent = unavailable ? "Utilgjengelig" : stateObj ? (this._hass.formatEntityState ? this._hass.formatEntityState(stateObj) : stateObj.state) : "Utilgjengelig";
      row.append(value);
    }
    return row;
  }

  _updateSlider(climate, min, max) {
    if (this._tempTimer) return;
    const target = Number(climate.attributes.temperature ?? climate.attributes.current_temperature ?? min);
    if (!this._slider) return;
    this._slider.value = String(target);
    this._setpoint.textContent = formatTemp(target);
    this._sliderBlock.style.setProperty("--fill", `${((target - min) / (max - min)) * 100}%`);
    this._slider.setAttribute("aria-label", "Måltemperatur");
  }

  _updateGlow() {
    if (!this._card) return;
    const motion = this._config.motion_entity && this._hass.states[this._config.motion_entity];
    const alarm = this._config.alarm_entity && this._hass.states[this._config.alarm_entity];
    const fire = this._config.fire_entity && this._hass.states[this._config.fire_entity];
    const alert = isOn(alarm) || isOn(fire) || (alarm && alarm.state === "triggered") || (fire && ["on", "detected"].includes(fire.state));
    this._card.classList.toggle("alarm", !!alert);
    this._card.classList.toggle("motion", !alert && isOn(motion));
  }

  _toggleAutomations(ids) {
    const turnOff = ids.every((id) => this._hass.states[id] && this._hass.states[id].state === "on");
    for (const entityId of ids) {
      this._hass.callService("automation", turnOff ? "turn_off" : "turn_on", { entity_id: entityId });
    }
  }

  _ovenIds() {
    const configured = entityList(this._config.ovens);
    if (configured.length) return [...new Set(configured)];
    return this._config.entity ? [this._config.entity] : [];
  }

  _ovenIsOn(stateObj) {
    if (!stateObj || stateObj.state === "unavailable" || stateObj.state === "unknown") return false;
    if (domainOf(stateObj.entity_id) === "climate") return stateObj.state !== "off";
    return stateObj.state === "on";
  }

  _updateOvens() {
    if (!this._ovens) return;
    this._ovens.replaceChildren();
    for (const entityId of this._ovenIds()) {
      const stateObj = this._hass.states[entityId];
      const unavailable = isUnavailable(stateObj);
      const on = !unavailable && this._ovenIsOn(stateObj);
      const row = document.createElement("div");
      row.className = unavailable ? "oven-row unavailable" : "oven-row";
      const name = document.createElement("button");
      name.type = "button";
      name.className = "row-name oven-name";
      name.textContent = (stateObj && stateObj.attributes.friendly_name) || entityId;
      name.addEventListener("click", (event) => {
        event.stopPropagation();
        this._moreInfo(entityId);
      });
      const button = document.createElement("button");
      button.type = "button";
      const cooling = this._isCooling(stateObj);
      button.className = on ? (cooling ? "oven-icon on cool" : "oven-icon on") : "oven-icon";
      button.setAttribute("aria-label", "Åpne klimameny");
      const icon = document.createElement("ha-icon");
      icon.icon = this._ovenIcon(stateObj, on);
      button.append(icon);
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        const climateId = domainOf(entityId) === "climate" ? entityId : this._config.entity || entityId;
        this._moreInfo(climateId);
      });
      row.append(name, button);
      this._ovens.append(row);
    }
  }

  _isCooling(stateObj) {
    if (!stateObj || domainOf(stateObj.entity_id) !== "climate") return false;
    const action = stateObj.attributes && stateObj.attributes.hvac_action;
    return stateObj.state === "cool" || action === "cooling";
  }

  _ovenIcon(stateObj, on) {
    if (this._isCooling(stateObj)) return on ? "mdi:snowflake" : "mdi:snowflake-off";
    return on ? "mdi:radiator" : "mdi:radiator-off";
  }

  _musicBlock() {
    const entityId = this._config.media_player;
    const stateObj = entityId && this._hass.states[entityId];
    if (!stateObj || stateObj.state !== "playing") return null;
    const block = document.createElement("div");
    block.className = "media";
    const title = document.createElement("div");
    title.className = "media-title";
    const song = stateObj.attributes.media_title || "Ukjent spor";
    const artist = stateObj.attributes.media_artist;
    title.textContent = artist ? `${artist} — ${song}` : song;
    block.append(title);
    this._volumeSlider(block, entityId, stateObj);
    return block;
  }

  _tvBlock() {
    const entityId = this._config.tv;
    const stateObj = entityId && this._hass.states[entityId];
    if (!stateObj || !["on", "playing", "paused", "idle", "buffering"].includes(stateObj.state)) return null;
    const block = document.createElement("div");
    block.className = "media";
    const head = document.createElement("div");
    head.className = "media-head";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "media-icon";
    button.setAttribute("aria-label", "Åpne TV-meny");
    const icon = document.createElement("ha-icon");
    icon.icon = stateObj.state === "playing" ? "mdi:television-play" : "mdi:television";
    button.append(icon);
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      this._moreInfo(entityId);
    });
    const title = document.createElement("div");
    title.className = "media-title";
    const song = stateObj.attributes.media_title;
    const artist = stateObj.attributes.media_artist;
    const source = stateObj.attributes.app_name || stateObj.attributes.source;
    title.textContent = song ? (artist ? `${artist} — ${song}` : song) : source || stateObj.attributes.friendly_name || "TV";
    head.append(button, title);
    block.append(head);
    if (this._config.tv_volume) this._entityVolumeSlider(block, this._config.tv_volume);
    else this._volumeSlider(block, entityId, stateObj);
    return block;
  }

  _entityVolumeSlider(block, entityId) {
    const stateObj = this._hass.states[entityId];
    if (!stateObj || isUnavailable(stateObj)) return;
    const domain = domainOf(entityId);
    let min = 0;
    let max = 1;
    let step = 0.01;
    let fallback = 0;
    if (domain === "media_player") {
      const level = Number(stateObj.attributes && stateObj.attributes.volume_level);
      fallback = Number.isFinite(level) ? level : 0;
    } else {
      fallback = Number(stateObj.state);
      min = Number(stateObj.attributes.min ?? 0);
      max = Number(stateObj.attributes.max ?? 100);
      step = Number(stateObj.attributes.step ?? 1);
      if (!Number.isFinite(fallback) && !this._hasPendingVolume(entityId)) return;
    }
    const value = this._pendingOr(entityId, fallback);
    if (!Number.isFinite(value)) return;
    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "vol-slider";
    slider.min = String(min);
    slider.max = String(max);
    slider.step = String(step);
    slider.value = String(value);
    slider.setAttribute("aria-label", "TV-volum");
    const paint = () => {
      const span = Number(slider.max) - Number(slider.min) || 1;
      block.style.setProperty("--vol", `${((Number(slider.value) - Number(slider.min)) / span) * 100}%`);
    };
    paint();
    const send = (next) => {
      if (domain === "media_player") {
        this._hass.callService("media_player", "volume_set", { entity_id: entityId, volume_level: next });
      } else if (domain === "input_number") {
        this._hass.callService("input_number", "set_value", { entity_id: entityId, value: next });
      } else {
        this._hass.callService("number", "set_value", { entity_id: entityId, value: next });
      }
    };
    this._bindVolumeHold(slider, paint, () => this._armVolume(entityId, Number(slider.value), send));
    block.append(slider);
  }

  _volumeSlider(block, entityId, stateObj) {
    const reported = Number(stateObj.attributes.volume_level);
    const level = this._pendingOr(entityId, reported);
    if (!Number.isFinite(level)) return;
    const slider = document.createElement("input");
    slider.type = "range";
    slider.className = "vol-slider";
    slider.min = "0";
    slider.max = "1";
    slider.step = "0.01";
    slider.value = String(level);
    slider.setAttribute("aria-label", "Volum");
    const paint = () => block.style.setProperty("--vol", `${Number(slider.value) * 100}%`);
    paint();
    this._bindVolumeHold(slider, paint, () => {
      this._armVolume(entityId, Number(slider.value), (next) => {
        this._hass.callService("media_player", "volume_set", {
          entity_id: entityId,
          volume_level: next,
        });
      });
    });
    block.append(slider);
  }

  _bindVolumeHold(slider, paint, schedule) {
    let armed = false;
    let changed = false;
    let locked = Number(slider.value);
    let timer = null;
    const restore = () => {
      slider.value = String(locked);
      paint();
    };
    slider.addEventListener("pointerdown", (event) => {
      if (event.button != null && event.button !== 0) return;
      locked = Number(slider.value);
      restore();
      armed = false;
      changed = false;
      slider.classList.add("holding");
      slider.classList.remove("armed");
      try {
        slider.setPointerCapture(event.pointerId);
      } catch (err) {
        /* pointer capture is optional */
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        armed = true;
        slider.classList.add("armed");
      }, 1000);
    });
    const end = () => {
      clearTimeout(timer);
      if (!armed) restore();
      else if (changed) schedule();
      armed = false;
      changed = false;
      slider.classList.remove("holding", "armed");
    };
    slider.addEventListener("pointerup", end);
    slider.addEventListener("pointercancel", end);
    slider.addEventListener("keydown", () => {
      armed = true;
    });
    slider.addEventListener("input", () => {
      if (!armed) {
        restore();
        return;
      }
      locked = Number(slider.value);
      changed = true;
      paint();
      schedule();
    });
  }

  _hasPendingVolume(entityId) {
    return !!(this._pendingVolume && Object.prototype.hasOwnProperty.call(this._pendingVolume, entityId));
  }

  _pendingOr(entityId, fallback) {
    return this._hasPendingVolume(entityId) ? this._pendingVolume[entityId] : fallback;
  }

  _armVolume(entityId, value, send) {
    this._pendingVolume = this._pendingVolume || {};
    this._volumeTimers = this._volumeTimers || {};
    this._pendingVolume[entityId] = value;
    clearTimeout(this._volumeTimers[entityId]);
    this._volumeTimers[entityId] = setTimeout(() => {
      delete this._volumeTimers[entityId];
      const next = this._pendingVolume[entityId];
      delete this._pendingVolume[entityId];
      if (next == null || !this._hass) return;
      send(next);
    }, 2000);
  }

  _toggleOven(entityId) {
    const turnOff = this._ovenIsOn(this._hass.states[entityId]);
    const stateObj = this._hass.states[entityId];
    if (domainOf(entityId) === "climate") {
      const modes = (stateObj && stateObj.attributes.hvac_modes) || ["heat", "off"];
      if (turnOff) {
        if (modes.includes("off")) {
          this._hass.callService("climate", "set_hvac_mode", { entity_id: entityId, hvac_mode: "off" });
        } else {
          this._hass.callService("climate", "turn_off", { entity_id: entityId });
        }
      } else if (modes.includes("heat")) {
        this._hass.callService("climate", "set_hvac_mode", { entity_id: entityId, hvac_mode: "heat" });
      } else {
        const next = modes.find((mode) => mode !== "off");
        if (next) this._hass.callService("climate", "set_hvac_mode", { entity_id: entityId, hvac_mode: next });
        else this._hass.callService("climate", "turn_on", { entity_id: entityId });
      }
    } else {
      this._hass.callService("homeassistant", turnOff ? "turn_off" : "turn_on", { entity_id: entityId });
    }
  }

  _moreInfo(entityId) {
    const event = new Event("hass-more-info", { bubbles: true, composed: true });
    event.detail = { entityId };
    this.dispatchEvent(event);
  }
}

class GlowClimateCardEditor extends HTMLElement {
  setConfig(config) {
    this._config = { ...config };
    if (this._form) this._form.data = this._config;
  }

  set hass(hass) {
    this._hass = hass;
    if (this._form) this._form.hass = hass;
    this._ensureForm();
  }

  connectedCallback() {
    this._ensureForm();
  }

  _ensureForm() {
    if (this._form || !this._hass || !this._config) return;
    const form = document.createElement("ha-form");
    form.hass = this._hass;
    form.data = this._config;
    form.schema = SCHEMA;
    form.computeLabel = (schema) => LABELS[schema.name] || schema.name;
    form.addEventListener("value-changed", (event) => {
      const config = { ...event.detail.value };
      this._config = config;
      form.data = config;
      this.dispatchEvent(new CustomEvent("config-changed", { detail: { config }, bubbles: true, composed: true }));
    });
    this.append(form);
    this._form = form;
  }
}

const CARD_STYLE = `
:host, glow-climate-card {
  display: block;
}
.glow-shell {
  border-radius: var(--ha-card-border-radius, var(--ha-border-radius, 12px));
  background: transparent;
}
.glow-shell.motion,
.glow-shell.alarm {
  box-shadow: none;
}
ha-card {
  position: relative;
  z-index: 1;
  padding: 12px 16px 14px;
  color: var(--primary-text-color);
  border-radius: 12px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: var(--ha-card-background, var(--card-background-color, var(--primary-background-color, Canvas))) !important;
  box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18) !important;
  transition: all 0.3s ease;
}
.glow-shell.motion ha-card {
  background: rgba(255, 200, 50, 0.28) !important;
  border: 1.5px solid rgba(255, 180, 0, 0.85);
  box-shadow:
    0 0 18px rgba(255, 180, 0, 0.55),
    0 4px 14px rgba(0, 0, 0, 0.25) !important;
}
.glow-shell.alarm ha-card {
  background: rgba(255, 70, 50, 0.28) !important;
  border: 1.5px solid rgba(255, 70, 50, 0.85);
  box-shadow:
    0 0 18px rgba(255, 70, 50, 0.55),
    0 4px 14px rgba(0, 0, 0, 0.25) !important;
}
ha-card.has-photo,
.glow-shell.motion ha-card.has-photo,
.glow-shell.alarm ha-card.has-photo {
  background-color: transparent !important;
  background-image: var(--photo) !important;
  background-size: cover !important;
  background-position: center !important;
  background-repeat: no-repeat !important;
}
ha-card.has-photo::before {
  content: "";
  position: absolute;
  inset: 0;
  border-radius: inherit;
  pointer-events: none;
  background: var(--ha-card-background, var(--card-background-color, var(--primary-background-color, #1c1c1f)));
  opacity: var(--photo-fade, 0.75);
}
.glow-shell.motion ha-card.has-photo::before {
  background: rgba(255, 200, 50, 0.62);
  opacity: 1;
}
.glow-shell.alarm ha-card.has-photo::before {
  background: rgba(255, 70, 50, 0.55);
  opacity: 1;
}
ha-card > * {
  position: relative;
  z-index: 1;
}
.header, .auto, .row, .scale {
  display: flex;
  align-items: center;
}
.header {
  gap: 12px;
  min-height: 56px;
  margin: 0 0 8px;
  padding: 8px 10px;
  border-radius: 14px;
  background: linear-gradient(285deg, #2b2148 0%, #123246 52%, #3d2914 100%);
}
.glow-shell.motion .header,
.glow-shell.alarm .header {
  background: linear-gradient(285deg, #d7ebff 0%, #fff4dc 55%, #f6d3be 100%);
}
.name {
  font-size: 1.28rem;
  font-weight: 650;
  letter-spacing: -0.03em;
  line-height: 1.15;
  min-width: 0;
  color: #f3e2b3;
}
.now {
  margin-left: auto;
  font-size: 2rem;
  font-weight: 750;
  letter-spacing: -0.04em;
  line-height: 1;
  white-space: nowrap;
  font-variant-numeric: tabular-nums;
  color: #ffd7a1;
}
@supports ((-webkit-background-clip: text) or (background-clip: text)) {
  .name, .now {
    background-image: linear-gradient(105deg, #f6e7c1 0%, #9fd7ff 58%, #e4c4ff 100%);
    -webkit-background-clip: text;
    background-clip: text;
    color: transparent;
  }
  .glow-shell.motion .name,
  .glow-shell.motion .now,
  .glow-shell.alarm .name,
  .glow-shell.alarm .now {
    background-image: linear-gradient(105deg, #8a4b12 0%, #1d4e78 100%);
  }
}
.auto-icon {
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.06);
  display: grid;
  place-items: center;
  cursor: pointer;
  padding: 0;
  flex: none;
}
.auto-icon,
.auto-icon ha-icon {
  color: #e53935;
  --icon-primary-color: #e53935;
}
.auto-icon.on,
.auto-icon.on ha-icon {
  color: #2e9d4a;
  --icon-primary-color: #2e9d4a;
}
.glow-shell.motion .auto-icon,
.glow-shell.alarm .auto-icon {
  background: rgba(0, 0, 0, 0.06);
}
.auto-word { color: var(--secondary-text-color); min-width: 2.4rem; }
.switch {
  width: 42px; height: 24px; border: 0; border-radius: 999px; padding: 2px;
  background: var(--disabled-color, #9e9e9e); display: flex; align-items: center; cursor: pointer;
}
.switch.on { background: var(--state-switch-active-color, var(--primary-color)); justify-content: flex-end; }
.switch span { width: 20px; height: 20px; border-radius: 999px; background: #fff; display: block; }
.entities { margin-top: 6px; }
.row {
  width: 100%; min-height: 48px; color: inherit;
  display: grid; grid-template-columns: 1fr auto; gap: 12px; align-items: center;
  padding: 0;
}
.row-main {
  min-height: 48px; border: 0; background: transparent; color: inherit;
  display: grid; grid-template-columns: 28px 1fr; gap: 12px; align-items: center;
  text-align: left; cursor: pointer; padding: 0; font: inherit;
}
.oven-name {
  border: 0; background: transparent; color: inherit; font: inherit; font-size: 1rem;
  text-align: left; cursor: pointer; padding: 0;
}
.row.unavailable,
.row.unavailable .row-name,
.row.unavailable ha-icon,
.oven-row.unavailable,
.oven-row.unavailable .oven-name,
.oven-row.unavailable ha-icon {
  color: var(--disabled-text-color, #9e9e9e);
}
.row.unavailable .switch,
.oven-row.unavailable .oven-icon {
  background: var(--switch-unchecked-button-color, #e0e0e0);
  opacity: 0.6;
  cursor: default;
}
.row.unavailable .switch span {
  background: var(--switch-unchecked-color, #fafafa);
}
ha-icon { color: var(--state-icon-color, var(--secondary-text-color)); }
ha-icon.active { color: var(--state-icon-active-color, var(--state-light-active-color, #ffb74d)); }
.row-name { font-size: 1rem; }
.row-value { color: var(--primary-text-color); }
.oven-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  min-height: 48px;
}
.oven-icon {
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--secondary-text-color);
  display: grid;
  place-items: center;
  cursor: pointer;
  padding: 0;
}
.oven-icon.on { color: var(--state-climate-heat-color, #e39a45); }
.oven-icon.cool { color: var(--state-climate-cool-color, #039be5); }
.media { margin-top: 6px; }
.media-head {
  display: flex;
  align-items: center;
  gap: 10px;
  min-height: 40px;
}
.media-icon {
  width: 36px;
  height: 36px;
  border: 0;
  border-radius: 999px;
  background: transparent;
  color: var(--primary-text-color);
  display: grid;
  place-items: center;
  cursor: pointer;
  padding: 0;
  flex: none;
}
.media-title { font-size: 0.95rem; font-weight: 600; line-height: 1.3; min-width: 0; }
.vol-slider, .temp-slider {
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 48px;
  margin: 10px 0 0;
  border: 0;
  border-radius: 16px;
  background: transparent;
  outline: none;
  touch-action: none;
  cursor: pointer;
}
.vol-slider::-webkit-slider-runnable-track,
.temp-slider::-webkit-slider-runnable-track {
  height: 48px;
  border-radius: 16px;
}
.vol-slider::-webkit-slider-runnable-track {
  background: linear-gradient(to right, #5b9dff var(--vol, 30%), rgba(91, 157, 255, 0.22) var(--vol, 30%));
}
.temp-slider::-webkit-slider-runnable-track {
  background: linear-gradient(to right, #ff9f43 var(--fill, 40%), rgba(255, 159, 67, 0.22) var(--fill, 40%));
}
.vol-slider::-moz-range-track,
.temp-slider::-moz-range-track {
  height: 48px;
  border: 0;
  border-radius: 16px;
}
.vol-slider::-moz-range-track {
  background: linear-gradient(to right, #5b9dff var(--vol, 30%), rgba(91, 157, 255, 0.22) var(--vol, 30%));
}
.temp-slider::-moz-range-track {
  background: linear-gradient(to right, #ff9f43 var(--fill, 40%), rgba(255, 159, 67, 0.22) var(--fill, 40%));
}
.vol-slider::-webkit-slider-thumb,
.temp-slider::-webkit-slider-thumb {
  -webkit-appearance: none;
  width: 6px;
  height: 26px;
  margin-top: 11px;
  border: 0;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.92);
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.25);
  cursor: pointer;
}
.vol-slider::-moz-range-thumb,
.temp-slider::-moz-range-thumb {
  width: 6px;
  height: 26px;
  border: 0;
  border-radius: 4px;
  background: rgba(255, 255, 255, 0.92);
  cursor: pointer;
}
.vol-slider.holding:not(.armed),
.temp-slider.holding:not(.armed) { opacity: 0.55; }
.vol-slider.armed,
.temp-slider.armed { outline: 2px solid rgba(255, 255, 255, 0.8); outline-offset: 2px; }
.slider-block { margin-top: 8px; }
.scale { display: grid; grid-template-columns: 1fr auto 1fr; align-items: baseline; color: var(--secondary-text-color); }
.scale span:last-child { justify-self: end; }
.setpoint { justify-self: center; color: var(--primary-text-color); font-size: 1.85rem; font-weight: 700; }
.missing { padding: 16px; color: var(--secondary-text-color); }
`;

customElements.define("glow-climate-card", GlowClimateCard);
customElements.define("glow-climate-card-editor", GlowClimateCardEditor);

window.customCards = window.customCards || [];
window.customCards.push({
  type: "glow-climate-card",
  name: "Klimakort",
  description: "Klima med glød, automatisering, ovner og mediespiller",
  preview: true,
});

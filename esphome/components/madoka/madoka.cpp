#include "madoka.h"

#include "esphome/core/log.h"
#include <cinttypes>
#include <utility>

#ifdef USE_ESP32

namespace esphome {
namespace madoka {

static const char *const TAG = "madoka";

using namespace esphome::climate;
// The GATT plumbing, the chunking and every command a BRC1H answers whatever
// is behind it live in MadokaBase; only what is specific to a thermostat is
// below.
using namespace esphome::madoka_base;

static const uint16_t CMD_GET_SETPOINT = 0x0040;
static const uint16_t CMD_SET_SETPOINT = 0x4040;
static const uint16_t CMD_GET_FAN_SPEED = 0x0050;
static const uint16_t CMD_SET_FAN_SPEED = 0x4050;
// Setback setpoints. Layout from the reporter of #175, who read it in the
// official app; reading confirmed on a BRC1H (heating 10 -> 15 -> 10 C):
// 0x20 cooling and 0x21 heating setpoint (1/128 C), 0xA2/0xA3 lower and
// 0xB2/0xB3 upper limits (cooling/heating, whole degrees). The write carries
// only the argument being changed.
static const uint16_t CMD_GET_SETBACK = 0x0021;
static const uint16_t CMD_SET_SETBACK = 0x4021;

void MadokaEyeBrightnessNumber::control(float value) {
  int level = static_cast<int>(value + 0.5f);
  if (level < 0) {
    level = 0;
  }
  if (level > 19) {
    level = 19;
  }
  this->parent_->set_eye_brightness(level);
}

void MadokaResetFilterButton::press_action() { this->parent_->reset_filter(); }

void MadokaSetbackNumber::control(float value) { this->parent_->set_setback_setpoint(this->heating_, value); }

void Madoka::set_setback_setpoint(bool heating, float value) {
  if (this->node_state != espbt::ClientState::ESTABLISHED) {
    return;
  }
  const int celsius = static_cast<int>(std::lround(value));
  const int lower = heating ? this->setback_heating_lower_ : this->setback_cooling_lower_;
  const int upper = heating ? this->setback_heating_upper_ : this->setback_cooling_upper_;
  if (!setback_allowed(celsius, lower, upper)) {
    ESP_LOGW(TAG, "Setback %s setpoint %d C refused: the unit accepts %d to %d C", heating ? "heating" : "cooling",
             celsius, lower, upper);
    return;
  }
  uint8_t hi, lo;
  encode_setpoint(celsius, hi, lo);
  this->query_(CMD_SET_SETBACK, std::vector<uint8_t>{(uint8_t) (heating ? 0x21 : 0x20), 0x02, hi, lo}, 200);
  // Read back on the next poll, which corrects this if the unit did not take it.
  this->should_update_ = true;
}

const char *Madoka::tag_() const { return TAG; }

void Madoka::dump_config() { LOG_CLIMATE(TAG, "Daikin Madoka Climate Controller", this); }

void Madoka::query_appliance_state_() {
  this->query_(CMD_GET_SETPOINT, std::vector<uint8_t>{0x00, 0x00}, 50);
  this->query_(CMD_GET_FAN_SPEED, std::vector<uint8_t>{0x00, 0x00}, 50);
  if (this->setback_heating_number_ != nullptr || this->setback_cooling_number_ != nullptr) {
    this->query_(CMD_GET_SETBACK, std::vector<uint8_t>{0x00, 0x00}, 50);
  }
}

void Madoka::on_disconnect_() {
  // A VAM has no setpoint, so clearing it is the thermostat's business rather
  // than the base's.
  this->target_temperature = NAN;
  // Both say what the unit is doing right now. Go back to unknown rather than
  // keep showing "running" for as long as the thermostat is out of reach.
  if (this->setback_binary_sensor_ != nullptr) {
    this->setback_binary_sensor_->invalidate_state();
  }
  if (this->defrost_binary_sensor_ != nullptr) {
    this->defrost_binary_sensor_->invalidate_state();
  }
}

void Madoka::control(const ClimateCall &call) {
  if (this->node_state != espbt::ClientState::ESTABLISHED)
    return;
  if (call.get_mode().has_value()) {
    ClimateMode mode = *call.get_mode();
    uint8_t mode_out = 255, status_out = 0;
    switch (mode) {
      case climate::CLIMATE_MODE_OFF:
        status_out = 0;
        break;
      case climate::CLIMATE_MODE_HEAT_COOL:
        status_out = 1;
        mode_out = 2;
        break;
      case climate::CLIMATE_MODE_COOL:
        status_out = 1;
        mode_out = 3;
        break;
      case climate::CLIMATE_MODE_HEAT:
        status_out = 1;
        mode_out = 4;
        break;
      case climate::CLIMATE_MODE_FAN_ONLY:
        status_out = 1;
        mode_out = 0;
        break;
      case climate::CLIMATE_MODE_DRY:
        status_out = 1;
        mode_out = 1;
        break;
      default:
        ESP_LOGW(TAG, "Unsupported mode: %d", mode);
        break;
    }
    ESP_LOGD(TAG, "status: %d, mode: %d", status_out, mode_out);
    if (mode_out != 255) {
      this->query_(CMD_SET_OPERATION_MODE, std::vector<uint8_t>{0x20, 0x01, (uint8_t) mode_out}, 600);
    }
    this->query_(CMD_SET_SETTING_STATUS, std::vector<uint8_t>{0x20, 0x01, (uint8_t) status_out}, 200);
  }
  if (this->dual_setpoint_ && call.get_target_temperature_low().has_value() &&
      call.get_target_temperature_high().has_value()) {
    uint16_t target_low = *call.get_target_temperature_low() * 128;
    uint16_t target_high = *call.get_target_temperature_high() * 128;
    this->query_(CMD_SET_SETPOINT,
                 std::vector<uint8_t>{0x20, 0x02, (uint8_t) ((target_high >> 8) & 0xFF), (uint8_t) (target_high & 0xFF),
                                      0x21, 0x02, (uint8_t) ((target_low >> 8) & 0xFF), (uint8_t) (target_low & 0xFF)},
                 400);
  }
  if (!this->dual_setpoint_ && call.get_target_temperature().has_value()) {
    float target = *call.get_target_temperature();
    // The setpoint frame always carries both registers (0x20 cooling,
    // 0x21 heating): see the dual branch above and CMD_GET_SETPOINT in
    // parse_cb_. Both slots have to carry a value the unit can accept.
    //
    // Carrying the other register over from the last poll -- which this used
    // to do, keyed on the active mode -- produces a mismatched pair, and a
    // BRC1H that is not in range mode rejects that pair silently: the frame is
    // acknowledged and the setpoint never moves. dual_setpoint is documented
    // as "only if range mode is enabled on the BRC1H", so reaching this branch
    // means the unit holds a single setpoint.
    //
    // The pair is not always "both equal". min_differential_ (argument 0x32)
    // is the minimum gap the unit keeps between the two registers. Units
    // reporting 0 store an equal pair as sent. A unit reporting 1 cannot hold
    // one: the frame applies cooling first, so heating then breaks the gap and
    // the firmware restores it by pushing cooling up -- a degree high on every
    // change, and a one-degree decrease that does nothing. Writing the gap
    // leaves it nothing to correct.
    // Same rule as the native integration's async_set_temperature().
    float differential = (float) this->min_differential_;
    float cooling = target;
    float heating = target;
    // A single call can carry both a mode and a setpoint; the mode being asked
    // for is the one the pair has to suit.
    ClimateMode effective_mode = call.get_mode().value_or(this->mode);
    if (effective_mode == climate::CLIMATE_MODE_HEAT) {
      cooling = target + differential;
    } else {
      heating = target - differential;
    }
    uint16_t target_cooling = cooling * 128;
    uint16_t target_heating = heating * 128;
    this->query_(
        CMD_SET_SETPOINT,
        std::vector<uint8_t>{0x20, 0x02, (uint8_t) ((target_cooling >> 8) & 0xFF), (uint8_t) (target_cooling & 0xFF),
                             0x21, 0x02, (uint8_t) ((target_heating >> 8) & 0xFF), (uint8_t) (target_heating & 0xFF)},
        400);
  }
  if (call.get_fan_mode().has_value()) {
    uint8_t fan_mode = call.get_fan_mode().value();
    uint8_t fan_mode_out = 255;
    switch (fan_mode) {
      case climate::CLIMATE_FAN_AUTO:
        fan_mode_out = 0;
        break;
      case climate::CLIMATE_FAN_LOW:
        fan_mode_out = 1;
        break;
      case climate::CLIMATE_FAN_MEDIUM:
        fan_mode_out = 3;
        break;
      case climate::CLIMATE_FAN_HIGH:
        fan_mode_out = 5;
        break;
      default:
        ESP_LOGW(TAG, "Unsupported fan mode: %d", fan_mode);
        break;
    }
    if (fan_mode_out != 255) {
      this->query_(CMD_SET_FAN_SPEED,
                   std::vector<uint8_t>{0x20, 0x01, (uint8_t) fan_mode_out, 0x21, 0x01, (uint8_t) fan_mode_out}, 200);
    }
  }
  this->should_update_ = true;
}


void Madoka::parse_cb_(std::vector<uint8_t> msg) {
  // Every argument goes through for_each_argument_, which never reads past
  // the frame; each case below still checks arg.len before reading, because
  // real units send zero-length values.
  const uint16_t function_id = frame_function_id(msg);

  switch (function_id) {
    case CMD_GET_SETTING_STATUS:
      this->for_each_argument_(msg, [this](const FrameArgument &arg) {
        if (arg.id == 0x20 && arg.len >= 1) {
          this->cur_status_.status = arg.value[0];
        }
      });
      break;
    case CMD_GET_OPERATION_MODE:
      this->for_each_argument_(msg, [this](const FrameArgument &arg) {
        if (arg.id == 0x20 && arg.len >= 1) {
          this->cur_status_.mode = arg.value[0];
        }
      });
      break;
    default:
      break;
  }
  switch (function_id) {
    case CMD_GET_SETTING_STATUS:
    case CMD_GET_OPERATION_MODE:
      // ESP_LOGI(TAG, "status: %d, mode: %d", this->cur_status_.status, this->cur_status_.mode);
      if (this->cur_status_.status) {
        switch (this->cur_status_.mode) {
          case 0:
            this->mode = climate::CLIMATE_MODE_FAN_ONLY;
            break;
          case 1:
            this->mode = climate::CLIMATE_MODE_DRY;
            break;
          case 2:
            this->mode = climate::CLIMATE_MODE_HEAT_COOL;
            break;
          case 3:
            this->mode = climate::CLIMATE_MODE_COOL;
            break;
          case 4:
            this->mode = climate::CLIMATE_MODE_HEAT;
            break;
        }
      } else {
        this->mode = climate::CLIMATE_MODE_OFF;
      }
      break;
    case CMD_GET_SETPOINT:
      this->for_each_argument_(msg, [this](const FrameArgument &arg) {
        switch (arg.id) {
          case 0x20:
            // Setpoints are 16-bit big-endian, in 1/128 degree.
            if (arg.len >= 2) {
              this->cooling_setpoint_ = (float) arg.u16() / 128;
            }
            break;
          case 0x21:
            if (arg.len >= 2) {
              this->heating_setpoint_ = (float) arg.u16() / 128;
            }
            break;
          case 0x32:
            // Minimum differential between the two setpoints. Needed when
            // writing a single setpoint: see control(). Not every controller
            // reports it; the 0 default is the historical behaviour.
            if (arg.len >= 1 && arg.value[0] != this->min_differential_) {
              this->min_differential_ = arg.value[0];
              ESP_LOGD(TAG, "Minimum setpoint differential: %u", this->min_differential_);
            }
            break;
        }
      });
      break;
    case CMD_GET_FAN_SPEED: {
      uint8_t fan_mode = 255;
      this->for_each_argument_(msg, [this, &fan_mode](const FrameArgument &arg) {
        if (this->cur_status_.mode == 1) {
        } else if ((arg.id == 0x21 && arg.len == 1 && this->cur_status_.mode == 4) ||
                   (arg.id == 0x20 && arg.len == 1 && this->cur_status_.mode != 4)) {
          fan_mode = arg.value[0];
        }
      });
      switch (fan_mode) {
        case 0:
          this->fan_mode = climate::CLIMATE_FAN_AUTO;
          break;
        case 1:
          this->fan_mode = climate::CLIMATE_FAN_LOW;
          break;
        case 2:
        case 3:
        case 4:
          this->fan_mode = climate::CLIMATE_FAN_MEDIUM;
          break;
        case 5:
          this->fan_mode = climate::CLIMATE_FAN_HIGH;
          break;
        default:
          break;
      }
      break;
    }
    case CMD_GET_SENSOR_INFORMATION:
      this->for_each_argument_(msg, [this](const FrameArgument &arg) {
        if (arg.id == 0x40 && arg.len >= 1) {
          this->current_temperature = arg.value[0];
        } else if (arg.id == 0x41 && this->outdoor_temperature_sensor_ != nullptr && arg.len >= 1) {
          // Sign-magnitude, 0xFF = no probe: see decode_outdoor_temperature.
          int value = 0;
          if (decode_outdoor_temperature(arg.value[0], value)) {
            this->outdoor_temperature_sensor_->publish_state(value);
          }
        }
      });
      break;
    case CMD_GET_CLEAN_FILTER:
      this->for_each_argument_(msg, [this](const FrameArgument &arg) {
        if (arg.id == 0x62 && this->clean_filter_binary_sensor_ != nullptr && arg.len >= 1) {
          this->clean_filter_binary_sensor_->publish_state((arg.value[0] & 0x01) == 0x01);
        } else if (arg.id == UNIT_STATUS_SETBACK && this->setback_binary_sensor_ != nullptr) {
          bool on;
          if (decode_flag(arg, SETBACK_BIT, on)) {
            this->setback_binary_sensor_->publish_state(on);
          }
        } else if (arg.id == UNIT_STATUS_DEFROST && this->defrost_binary_sensor_ != nullptr) {
          bool on;
          if (decode_flag(arg, DEFROST_BIT, on)) {
            this->defrost_binary_sensor_->publish_state(on);
          }
        }
      });
      break;
    case CMD_GET_SETBACK:
      this->for_each_argument_(msg, [this](const FrameArgument &arg) {
        if ((arg.id == 0x20 || arg.id == 0x21) && arg.len >= 2) {
          number::Number *n = arg.id == 0x21 ? this->setback_heating_number_ : this->setback_cooling_number_;
          if (n != nullptr) {
            n->publish_state((float) arg.u16() / 128);
          }
        } else if (arg.len >= 1) {
          switch (arg.id) {
            case 0xA2:
              this->setback_cooling_lower_ = arg.value[0];
              break;
            case 0xA3:
              this->setback_heating_lower_ = arg.value[0];
              break;
            case 0xB2:
              this->setback_cooling_upper_ = arg.value[0];
              break;
            case 0xB3:
              this->setback_heating_upper_ = arg.value[0];
              break;
          }
        }
      });
      break;
    case CMD_GET_VERSION: {
      std::string rc_version;
      std::string ble_version;
      this->for_each_argument_(msg, [&rc_version, &ble_version](const FrameArgument &arg) {
        if (arg.id == 0x45 && arg.len >= 3) {
          rc_version = std::to_string(arg.value[0]) + "." + std::to_string(arg.value[1]) + "." +
                       std::to_string(arg.value[2]);
        } else if (arg.id == 0x46 && arg.len >= 2) {
          ble_version = std::to_string(arg.value[0]) + "." + std::to_string(arg.value[1]);
        }
      });
      if (this->firmware_version_text_sensor_ != nullptr) {
        if (!rc_version.empty() && !ble_version.empty()) {
          this->firmware_version_text_sensor_->publish_state("RC " + rc_version + " / BLE " + ble_version);
        } else if (!rc_version.empty()) {
          this->firmware_version_text_sensor_->publish_state(rc_version);
        } else if (!ble_version.empty()) {
          this->firmware_version_text_sensor_->publish_state("BLE " + ble_version);
        }
      }
      break;
    }
    case CMD_GET_EYE_BRIGHTNESS:
      this->for_each_argument_(msg, [this](const FrameArgument &arg) {
        if (arg.id == 0x33 && this->eye_brightness_number_ != nullptr && arg.len >= 1) {
          this->eye_brightness_number_->publish_state(arg.value[0]);
        }
      });
      break;
    default:
      break;
  }

  this->apply_setpoints_();
  this->publish_state();
}

void Madoka::apply_setpoints_() {
  // Keep the published state aligned with the advertised traits: ESPHome only
  // sends target_temperature_low/high for a two-point entity and only
  // target_temperature for a single-point one, so filling the wrong pair
  // leaves the frontend without a setpoint at all.
  // Beware: in climate.h target_temperature is a *union* with the
  // low/high pair (target_temperature aliases target_temperature_low), which
  // is why the values read from the device are cached in our own members and
  // only one of the two shapes is written here.
  if (this->dual_setpoint_) {
    this->target_temperature_high = this->cooling_setpoint_;
    this->target_temperature_low = this->heating_setpoint_;
    return;
  }
  // Single setpoint: report the register the active mode drives. Heating uses
  // 0x21, everything else (cool, dry, fan, auto and off) uses 0x20, the same
  // rule the native integration applies in its target_temperature property.
  this->target_temperature =
      this->mode == climate::CLIMATE_MODE_HEAT ? this->heating_setpoint_ : this->cooling_setpoint_;
}

}  // namespace madoka
}  // namespace esphome

#endif

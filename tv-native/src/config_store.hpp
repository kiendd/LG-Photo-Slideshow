#pragma once

#include <cstdint>
#include <string>
#include <vector>

#include "models.hpp"

namespace lgs {

std::string normalizeServerUrl(const std::string& raw);
std::string resolveWritableConfigPath(const std::vector<std::string>& candidates);
std::string defaultConfigFilePath(const std::string& appDir = "");

struct LocalSettingsSnapshot {
  bool hasLocal = false;
  int64_t updatedAt = 0;
  Settings settings;
};

class ConfigStore {
 public:
  explicit ConfigStore(std::string filePath);
  std::string loadServerUrl() const;
  bool saveServerUrl(const std::string& rawUrl) const;
  std::string loadOrCreateDeviceId(const std::string& prefix) const;
  std::string loadDeviceName(const std::string& defaultName) const;
  LocalSettingsSnapshot loadLocalSettings() const;
  bool saveLocalSettings(const Settings& settings, int64_t updatedAt) const;
  void clear() const;

 private:
  std::string filePath_;
};

}  // namespace lgs

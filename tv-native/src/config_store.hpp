#pragma once

#include <string>

namespace lgs {

std::string normalizeServerUrl(const std::string& raw);
std::string defaultConfigFilePath();

class ConfigStore {
 public:
  explicit ConfigStore(std::string filePath);
  std::string loadServerUrl() const;
  bool saveServerUrl(const std::string& rawUrl) const;
  void clear() const;

 private:
  std::string filePath_;
};

}  // namespace lgs

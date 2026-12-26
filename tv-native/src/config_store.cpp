#include "config_store.hpp"

#include <algorithm>
#include <cctype>
#include <cerrno>
#include <chrono>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <random>
#include <sstream>
#include <sys/stat.h>
#include <unistd.h>
#include <vector>

#include "json.hpp"

namespace lgs {
namespace {

std::string trim(const std::string& s) {
  size_t start = 0;
  while (start < s.size() && std::isspace(static_cast<unsigned char>(s[start]))) start++;
  size_t end = s.size();
  while (end > start && std::isspace(static_cast<unsigned char>(s[end - 1]))) end--;
  return s.substr(start, end - start);
}

nlohmann::json readRootObject(const std::string& path) {
  std::ifstream in(path);
  if (!in.is_open()) return nlohmann::json::object();
  std::stringstream ss;
  ss << in.rdbuf();
  try {
    auto j = nlohmann::json::parse(ss.str());
    return j.is_object() ? j : nlohmann::json::object();
  } catch (...) {
    return nlohmann::json::object();
  }
}

std::string parentDirOf(const std::string& path) {
  auto slash = path.rfind('/');
  if (slash == std::string::npos) return ".";
  if (slash == 0) return "/";
  return path.substr(0, slash);
}

bool ensureDirRecursive(const std::string& dirPath) {
  if (dirPath.empty() || dirPath == "." || dirPath == "/") return !dirPath.empty();
  struct stat st{};
  if (stat(dirPath.c_str(), &st) == 0) {
    return S_ISDIR(st.st_mode);
  }
  auto slash = dirPath.rfind('/');
  if (slash != std::string::npos && slash > 0) {
    if (!ensureDirRecursive(dirPath.substr(0, slash))) return false;
  }
  if (mkdir(dirPath.c_str(), 0755) == 0) return true;
  if (errno == EEXIST) {
    return stat(dirPath.c_str(), &st) == 0 && S_ISDIR(st.st_mode);
  }
  return false;
}

bool canWriteInDir(const std::string& dirPath) {
  if (!ensureDirRecursive(dirPath)) return false;
  std::string probe = dirPath + "/.lgs-write-probe";
  FILE* f = std::fopen(probe.c_str(), "wb");
  if (!f) return false;
  std::fclose(f);
  std::remove(probe.c_str());
  return true;
}

bool fileExists(const std::string& path) {
  struct stat st{};
  return stat(path.c_str(), &st) == 0 && S_ISREG(st.st_mode);
}

bool writeRootObject(const std::string& path, const nlohmann::json& j) {
  ensureDirRecursive(parentDirOf(path));
  const std::string tmpPath = path + ".tmp";
  {
    std::ofstream out(tmpPath, std::ios::trunc);
    if (!out.is_open()) return false;
    out << j.dump(2) << "\n";
    if (!out.good()) return false;
  }
  return std::rename(tmpPath.c_str(), path.c_str()) == 0;
}

std::string makeRandomId(const std::string& prefix) {
  auto now = std::chrono::duration_cast<std::chrono::seconds>(
                 std::chrono::system_clock::now().time_since_epoch())
                 .count();
  std::random_device rd;
  uint32_t rnd = rd() & 0xFFFFFFu;
  char buf[64];
  std::snprintf(buf, sizeof(buf), "%s-%llx-%06x", prefix.c_str(),
                static_cast<unsigned long long>(now), rnd);
  return std::string(buf).substr(0, 48);
}

}  // namespace

std::string normalizeServerUrl(const std::string& raw) {
  std::string t = trim(raw);
  if (t.empty()) return "";

  std::string lower = t;
  std::transform(lower.begin(), lower.end(), lower.begin(), [](unsigned char c) {
    return static_cast<char>(std::tolower(c));
  });
  if (lower.rfind("http://", 0) != 0 && lower.rfind("https://", 0) != 0) {
    t = "http://" + t;
  }

  auto schemeEnd = t.find("://");
  if (schemeEnd == std::string::npos) return "";
  std::string scheme = t.substr(0, schemeEnd);
  std::transform(scheme.begin(), scheme.end(), scheme.begin(), [](unsigned char c) {
    return static_cast<char>(std::tolower(c));
  });
  if (scheme != "http" && scheme != "https") return "";

  std::string rest = t.substr(schemeEnd + 3);
  auto pathPos = rest.find('/');
  std::string hostPort = (pathPos == std::string::npos) ? rest : rest.substr(0, pathPos);
  if (hostPort.empty()) return "";

  auto colonPos = hostPort.rfind(':');
  std::string host = hostPort;
  std::string portStr;
  if (colonPos != std::string::npos) {
    host = hostPort.substr(0, colonPos);
    portStr = hostPort.substr(colonPos + 1);
  }
  if (host.empty()) return "";

  if (portStr.empty() && scheme == "http") {
    portStr = "3456";
  }
  if (!portStr.empty()) {
    for (unsigned char c : portStr) {
      if (!std::isdigit(c)) return "";
    }
    return scheme + "://" + host + ":" + portStr;
  }
  return scheme + "://" + host;
}

std::string resolveWritableConfigPath(const std::vector<std::string>& candidates) {
  if (candidates.empty()) return ".lg-slideshow-native.json";
  // First pass: prefer an existing config file inside a writable directory
  for (const auto& c : candidates) {
    if (c.empty()) continue;
    if (fileExists(c) && canWriteInDir(parentDirOf(c))) {
      return c;
    }
  }
  // Second pass: pick the first candidate whose directory can be created and written
  for (const auto& c : candidates) {
    if (c.empty()) continue;
    if (canWriteInDir(parentDirOf(c))) {
      return c;
    }
  }
  return candidates.back();
}

std::string defaultConfigFilePath(const std::string& appDir) {
  if (const char* overridePath = std::getenv("LGS_CONFIG_PATH")) {
    std::string ov = trim(overridePath);
    if (!ov.empty()) return ov;
  }
  std::vector<std::string> candidates;
#ifdef __APPLE__
  if (const char* home = std::getenv("HOME"); home && home[0] != '\0') {
    candidates.push_back(std::string(home) + "/.lg-slideshow-native.json");
  }
  candidates.push_back("./.lg-slideshow-native.json");
  candidates.push_back("/tmp/.lg-slideshow-native.json");
#else
  if (const char* xdg = std::getenv("XDG_CONFIG_HOME"); xdg && xdg[0] != '\0') {
    candidates.push_back(std::string(xdg) + "/lg-slideshow/config.json");
  }
  if (const char* home = std::getenv("HOME"); home && home[0] != '\0' && std::string(home) != "/") {
    candidates.push_back(std::string(home) + "/.lg-slideshow-native.json");
  }
  if (!appDir.empty()) {
    candidates.push_back(appDir + "/data/lg-slideshow-native.json");
  }
  candidates.push_back("./data/lg-slideshow-native.json");
  candidates.push_back("./.lg-slideshow-native.json");
  candidates.push_back("/media/internal/appdata/com.lgslideshow.app/config.json");
  candidates.push_back("/tmp/.lg-slideshow-native.json");
#endif
  return resolveWritableConfigPath(candidates);
}

ConfigStore::ConfigStore(std::string filePath) : filePath_(std::move(filePath)) {}

std::string ConfigStore::loadServerUrl() const {
  auto j = readRootObject(filePath_);
  if (j.contains("serverUrl") && j["serverUrl"].is_string()) {
    return normalizeServerUrl(j["serverUrl"].get<std::string>());
  }
  return "";
}

bool ConfigStore::saveServerUrl(const std::string& rawUrl) const {
  std::string norm = normalizeServerUrl(rawUrl);
  if (norm.empty()) return false;
  auto j = readRootObject(filePath_);
  j["serverUrl"] = norm;
  return writeRootObject(filePath_, j);
}

std::string ConfigStore::loadOrCreateDeviceId(const std::string& prefix) const {
  auto j = readRootObject(filePath_);
  if (j.contains("deviceId") && j["deviceId"].is_string()) {
    std::string id = trim(j["deviceId"].get<std::string>());
    if (!id.empty()) return id;
  }
  std::string created = makeRandomId(prefix);
  j["deviceId"] = created;
  writeRootObject(filePath_, j);
  return created;
}

std::string ConfigStore::loadDeviceName(const std::string& defaultName) const {
  auto j = readRootObject(filePath_);
  if (j.contains("deviceName") && j["deviceName"].is_string()) {
    std::string name = trim(j["deviceName"].get<std::string>());
    if (!name.empty()) return name;
  }
  return defaultName;
}

LocalSettingsSnapshot ConfigStore::loadLocalSettings() const {
  LocalSettingsSnapshot snap;
  auto j = readRootObject(filePath_);
  if (j.contains("settings") && j["settings"].is_object()) {
    snap.hasLocal = true;
    snap.settings = parseSettingsJson(j["settings"].dump(), Settings{});
    if (j.contains("settingsUpdatedAt") && j["settingsUpdatedAt"].is_number()) {
      snap.updatedAt = j["settingsUpdatedAt"].get<int64_t>();
    }
  }
  return snap;
}

bool ConfigStore::saveLocalSettings(const Settings& settings, int64_t updatedAt) const {
  auto j = readRootObject(filePath_);
  try {
    j["settings"] = nlohmann::json::parse(serializeSettingsPatch(settings));
  } catch (...) {
    return false;
  }
  j["settingsUpdatedAt"] = updatedAt;
  return writeRootObject(filePath_, j);
}

void ConfigStore::clear() const {
  std::remove(filePath_.c_str());
}

}  // namespace lgs

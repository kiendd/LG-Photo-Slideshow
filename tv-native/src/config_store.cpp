#include "config_store.hpp"

#include <algorithm>
#include <cctype>
#include <cstdio>
#include <cstdlib>
#include <fstream>
#include <sstream>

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

std::string defaultConfigFilePath() {
  const char* home = std::getenv("HOME");
  std::string base = (home && home[0] != '\0') ? std::string(home) : ".";
  return base + "/.lg-slideshow-native.json";
}

ConfigStore::ConfigStore(std::string filePath) : filePath_(std::move(filePath)) {}

std::string ConfigStore::loadServerUrl() const {
  std::ifstream in(filePath_);
  if (!in.is_open()) return "";
  std::stringstream ss;
  ss << in.rdbuf();
  try {
    auto j = nlohmann::json::parse(ss.str());
    if (j.is_object() && j.contains("serverUrl") && j["serverUrl"].is_string()) {
      return normalizeServerUrl(j["serverUrl"].get<std::string>());
    }
  } catch (...) {
  }
  return "";
}

bool ConfigStore::saveServerUrl(const std::string& rawUrl) const {
  std::string norm = normalizeServerUrl(rawUrl);
  if (norm.empty()) return false;
  nlohmann::json j;
  j["serverUrl"] = norm;

  const std::string tmpPath = filePath_ + ".tmp";
  {
    std::ofstream out(tmpPath, std::ios::trunc);
    if (!out.is_open()) return false;
    out << j.dump(2) << "\n";
    if (!out.good()) return false;
  }
  return std::rename(tmpPath.c_str(), filePath_.c_str()) == 0;
}

void ConfigStore::clear() const {
  std::remove(filePath_.c_str());
}

}  // namespace lgs

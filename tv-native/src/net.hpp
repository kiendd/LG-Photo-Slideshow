#pragma once

#include <atomic>
#include <functional>
#include <string>
#include <thread>
#include <vector>

namespace lgs {

struct ParsedUrl {
  bool valid = false;
  std::string host;
  int port = 80;
  std::string path = "/";
};

struct HttpResponse {
  int statusCode = 0;
  std::vector<uint8_t> body;
  bool ok() const { return statusCode >= 200 && statusCode < 300; }
};

ParsedUrl parseUrl(const std::string& url);
std::string decodeChunkedBody(const std::string& raw);

HttpResponse httpGet(const std::string& url,
                     int timeoutMs = 15000,
                     const std::atomic<bool>* cancel = nullptr);
HttpResponse httpPutJson(const std::string& url,
                         const std::string& jsonBody,
                         int timeoutMs = 5000,
                         const std::atomic<bool>* cancel = nullptr);
HttpResponse httpPostJson(const std::string& url,
                          const std::string& jsonBody,
                          int timeoutMs = 5000,
                          const std::atomic<bool>* cancel = nullptr);

// Returns discovered base URL like "http://192.168.1.50:3456", or empty string on timeout.
std::string discoverLanServer(int timeoutMs = 2500, int discoveryPort = 41234);

class SseLineParser {
 public:
  using Callback = std::function<void(const std::string& event, const std::string& data)>;
  explicit SseLineParser(Callback cb);
  void feed(const std::string& chunk);
  void reset();

 private:
  void handleLine(const std::string& line);
  Callback cb_;
  std::string buffer_;
  std::string currentEvent_ = "message";
  std::string currentData_;
};

class SseClient {
 public:
  using EventCallback = std::function<void(const std::string& event, const std::string& data)>;
  using StateCallback = std::function<void(bool connected)>;

  SseClient();
  ~SseClient();
  void start(const std::string& eventsUrl, EventCallback onEvent, StateCallback onState);
  void stop();

 private:
  void runLoop(std::string eventsUrl, EventCallback onEvent, StateCallback onState);
  std::atomic<bool> stopRequested_{false};
  std::thread thread_;
};

}  // namespace lgs

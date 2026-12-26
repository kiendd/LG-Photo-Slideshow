#include "net.hpp"

#include <arpa/inet.h>
#include <fcntl.h>
#include <netdb.h>
#include <poll.h>
#include <sys/socket.h>
#include <sys/time.h>
#include <unistd.h>

#include <algorithm>
#include <cctype>
#include <cerrno>
#include <chrono>
#include <cstring>
#include <sstream>

#include "config_store.hpp"
#include "json.hpp"

namespace lgs {
namespace {

constexpr const char* kDiscoveryMagic = "LG_SLIDESHOW_DISCOVER_V1";

void setSocketTimeout(int fd, int timeoutMs) {
  struct timeval tv;
  tv.tv_sec = timeoutMs / 1000;
  tv.tv_usec = (timeoutMs % 1000) * 1000;
  setsockopt(fd, SOL_SOCKET, SO_RCVTIMEO, &tv, sizeof(tv));
  setsockopt(fd, SOL_SOCKET, SO_SNDTIMEO, &tv, sizeof(tv));
}

int connectTcpWithTimeout(const std::string& host,
                          int port,
                          int timeoutMs,
                          const std::atomic<bool>* cancel = nullptr) {
  if (cancel && cancel->load()) return -1;

  struct addrinfo hints{};
  hints.ai_family = AF_INET;
  hints.ai_socktype = SOCK_STREAM;

  std::string portStr = std::to_string(port);
  struct addrinfo* res = nullptr;
  if (getaddrinfo(host.c_str(), portStr.c_str(), &hints, &res) != 0 || !res) {
    return -1;
  }

  int fd = socket(res->ai_family, res->ai_socktype, res->ai_protocol);
  if (fd < 0) {
    freeaddrinfo(res);
    return -1;
  }

  int flags = fcntl(fd, F_GETFL, 0);
  if (flags >= 0) fcntl(fd, F_SETFL, flags | O_NONBLOCK);

  int rc = connect(fd, res->ai_addr, res->ai_addrlen);
  freeaddrinfo(res);
  if (rc < 0 && errno != EINPROGRESS) {
    close(fd);
    return -1;
  }

  if (rc != 0) {
    const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeoutMs);
    while (true) {
      if (cancel && cancel->load()) {
        close(fd);
        return -1;
      }
      auto now = std::chrono::steady_clock::now();
      if (now >= deadline) {
        close(fd);
        return -1;
      }
      int remainMs = static_cast<int>(
          std::chrono::duration_cast<std::chrono::milliseconds>(deadline - now).count());
      int sliceMs = std::max(1, std::min(100, remainMs));
      struct pollfd pfd{};
      pfd.fd = fd;
      pfd.events = POLLOUT;
      int prc = poll(&pfd, 1, sliceMs);
      if (prc < 0) {
        if (errno == EINTR) continue;
        close(fd);
        return -1;
      }
      if (prc > 0) break;
    }
    int soErr = 0;
    socklen_t len = sizeof(soErr);
    if (getsockopt(fd, SOL_SOCKET, SO_ERROR, &soErr, &len) < 0 || soErr != 0) {
      close(fd);
      return -1;
    }
  }

  if (flags >= 0) fcntl(fd, F_SETFL, flags);
  setSocketTimeout(fd, timeoutMs);
  return fd;
}

bool sendAll(int fd, const char* data, size_t len) {
  size_t sent = 0;
  while (sent < len) {
    ssize_t n = send(fd, data + sent, len - sent, MSG_NOSIGNAL);
    if (n <= 0) {
      if (n < 0 && errno == EINTR) continue;
      return false;
    }
    sent += static_cast<size_t>(n);
  }
  return true;
}

std::string toLowerAscii(std::string s) {
  std::transform(s.begin(), s.end(), s.begin(), [](unsigned char c) {
    return static_cast<char>(std::tolower(c));
  });
  return s;
}

HttpResponse doHttpRequest(const std::string& method,
                           const std::string& url,
                           const std::string& body,
                           const std::string& contentType,
                           int timeoutMs,
                           const std::atomic<bool>* cancel) {
  HttpResponse resp;
  if (cancel && cancel->load()) return resp;
  auto u = parseUrl(url);
  if (!u.valid) return resp;

  const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeoutMs);
  int fd = connectTcpWithTimeout(u.host, u.port, timeoutMs, cancel);
  if (fd < 0) return resp;

  std::ostringstream req;
  req << method << " " << u.path << " HTTP/1.1\r\n"
      << "Host: " << u.host << ":" << u.port << "\r\n"
      << "Connection: close\r\n"
      << "Cache-Control: no-store\r\n";
  if (!body.empty()) {
    req << "Content-Type: " << contentType << "\r\n"
        << "Content-Length: " << body.size() << "\r\n";
  }
  req << "\r\n";
  if (!body.empty()) {
    req << body;
  }

  const std::string reqStr = req.str();
  if (!sendAll(fd, reqStr.data(), reqStr.size())) {
    close(fd);
    return resp;
  }

  std::string raw;
  raw.reserve(16384);
  char buf[8192];
  bool aborted = false;
  while (true) {
    if (cancel && cancel->load()) {
      aborted = true;
      break;
    }
    auto now = std::chrono::steady_clock::now();
    if (now >= deadline) {
      break;
    }
    int remainMs = static_cast<int>(
        std::chrono::duration_cast<std::chrono::milliseconds>(deadline - now).count());
    int sliceMs = std::max(1, std::min(100, remainMs));
    struct pollfd pfd{};
    pfd.fd = fd;
    pfd.events = POLLIN;
    int prc = poll(&pfd, 1, sliceMs);
    if (prc < 0) {
      if (errno == EINTR) continue;
      break;
    }
    if (prc == 0) continue;

    ssize_t n = recv(fd, buf, sizeof(buf), 0);
    if (n > 0) {
      raw.append(buf, static_cast<size_t>(n));
    } else if (n == 0) {
      break;
    } else {
      if (errno == EINTR) continue;
      break;
    }
  }
  close(fd);
  if (aborted) return resp;

  auto hdrEnd = raw.find("\r\n\r\n");
  if (hdrEnd == std::string::npos) return resp;

  std::string headerBlock = raw.substr(0, hdrEnd);
  std::string payload = raw.substr(hdrEnd + 4);

  auto firstNl = headerBlock.find("\r\n");
  std::string statusLine =
      (firstNl == std::string::npos) ? headerBlock : headerBlock.substr(0, firstNl);
  auto sp1 = statusLine.find(' ');
  if (sp1 != std::string::npos) {
    resp.statusCode = std::atoi(statusLine.c_str() + sp1 + 1);
  }

  std::string lowerHeaders = toLowerAscii(headerBlock);
  if (lowerHeaders.find("transfer-encoding: chunked") != std::string::npos) {
    std::string decoded = decodeChunkedBody(payload);
    resp.body.assign(decoded.begin(), decoded.end());
  } else {
    resp.body.assign(payload.begin(), payload.end());
  }
  return resp;
}

}  // namespace

ParsedUrl parseUrl(const std::string& url) {
  ParsedUrl out;
  auto schemeEnd = url.find("://");
  if (schemeEnd == std::string::npos) return out;
  std::string scheme = toLowerAscii(url.substr(0, schemeEnd));
  if (scheme != "http") return out;

  std::string rest = url.substr(schemeEnd + 3);
  auto slashPos = rest.find('/');
  std::string authority = (slashPos == std::string::npos) ? rest : rest.substr(0, slashPos);
  out.path = (slashPos == std::string::npos) ? "/" : rest.substr(slashPos);
  if (authority.empty()) return out;

  auto colonPos = authority.rfind(':');
  if (colonPos != std::string::npos) {
    out.host = authority.substr(0, colonPos);
    out.port = std::atoi(authority.substr(colonPos + 1).c_str());
    if (out.port <= 0 || out.port > 65535) return out;
  } else {
    out.host = authority;
    out.port = 80;
  }
  out.valid = !out.host.empty();
  return out;
}

std::string decodeChunkedBody(const std::string& raw) {
  std::string out;
  size_t pos = 0;
  while (pos < raw.size()) {
    auto lineEnd = raw.find("\r\n", pos);
    if (lineEnd == std::string::npos) break;
    std::string lenStr = raw.substr(pos, lineEnd - pos);
    auto semi = lenStr.find(';');
    if (semi != std::string::npos) lenStr = lenStr.substr(0, semi);
    size_t chunkLen = 0;
    try {
      chunkLen = std::stoul(lenStr, nullptr, 16);
    } catch (...) {
      break;
    }
    pos = lineEnd + 2;
    if (chunkLen == 0) break;
    if (pos + chunkLen > raw.size()) {
      out.append(raw, pos, raw.size() - pos);
      break;
    }
    out.append(raw, pos, chunkLen);
    pos += chunkLen;
    if (pos + 2 <= raw.size() && raw[pos] == '\r' && raw[pos + 1] == '\n') {
      pos += 2;
    }
  }
  return out;
}

HttpResponse httpGet(const std::string& url,
                     int timeoutMs,
                     const std::atomic<bool>* cancel) {
  return doHttpRequest("GET", url, "", "", timeoutMs, cancel);
}

HttpResponse httpPutJson(const std::string& url,
                         const std::string& jsonBody,
                         int timeoutMs,
                         const std::atomic<bool>* cancel) {
  return doHttpRequest("PUT", url, jsonBody, "application/json", timeoutMs, cancel);
}

HttpResponse httpPostJson(const std::string& url,
                          const std::string& jsonBody,
                          int timeoutMs,
                          const std::atomic<bool>* cancel) {
  return doHttpRequest("POST", url, jsonBody, "application/json", timeoutMs, cancel);
}

std::string discoverLanServer(int timeoutMs, int discoveryPort) {
  int fd = socket(AF_INET, SOCK_DGRAM, 0);
  if (fd < 0) return "";

  int broadcast = 1;
  setsockopt(fd, SOL_SOCKET, SO_BROADCAST, &broadcast, sizeof(broadcast));

  struct sockaddr_in dest{};
  dest.sin_family = AF_INET;
  dest.sin_port = htons(static_cast<uint16_t>(discoveryPort));
  dest.sin_addr.s_addr = htonl(INADDR_BROADCAST);

  struct sockaddr_in local{};
  local.sin_family = AF_INET;
  local.sin_port = htons(static_cast<uint16_t>(discoveryPort));
  local.sin_addr.s_addr = htonl(INADDR_LOOPBACK);

  const auto deadline = std::chrono::steady_clock::now() + std::chrono::milliseconds(timeoutMs);
  int attempt = 0;
  char buf[1024];

  while (std::chrono::steady_clock::now() < deadline) {
    if (attempt % 2 == 0) {
      sendto(fd, kDiscoveryMagic, std::strlen(kDiscoveryMagic), 0,
             reinterpret_cast<struct sockaddr*>(&dest), sizeof(dest));
      sendto(fd, kDiscoveryMagic, std::strlen(kDiscoveryMagic), 0,
             reinterpret_cast<struct sockaddr*>(&local), sizeof(local));
    }
    attempt++;

    struct pollfd pfd{};
    pfd.fd = fd;
    pfd.events = POLLIN;
    int prc = poll(&pfd, 1, 300);
    if (prc > 0 && (pfd.revents & POLLIN)) {
      struct sockaddr_in src{};
      socklen_t srcLen = sizeof(src);
      ssize_t n = recvfrom(fd, buf, sizeof(buf) - 1, 0,
                           reinterpret_cast<struct sockaddr*>(&src), &srcLen);
      if (n > 0) {
        buf[n] = '\0';
        try {
          auto j = nlohmann::json::parse(std::string(buf, static_cast<size_t>(n)));
          if (j.is_object() && j.value("service", "") == "lg-slideshow") {
            std::string url = normalizeServerUrl(j.value("url", ""));
            if (!url.empty()) {
              close(fd);
              return url;
            }
          }
        } catch (...) {
        }
      }
    }
  }

  close(fd);
  return "";
}

SseLineParser::SseLineParser(Callback cb) : cb_(std::move(cb)) {}

void SseLineParser::reset() {
  buffer_.clear();
  currentEvent_ = "message";
  currentData_.clear();
}

void SseLineParser::feed(const std::string& chunk) {
  buffer_.append(chunk);
  while (true) {
    auto nl = buffer_.find('\n');
    if (nl == std::string::npos) break;
    std::string line = buffer_.substr(0, nl);
    buffer_.erase(0, nl + 1);
    if (!line.empty() && line.back() == '\r') line.pop_back();
    handleLine(line);
  }
}

void SseLineParser::handleLine(const std::string& line) {
  if (line.empty()) {
    if (!currentData_.empty() && cb_) {
      cb_(currentEvent_, currentData_);
    }
    currentEvent_ = "message";
    currentData_.clear();
    return;
  }
  if (line[0] == ':') return;  // comment / keepalive

  if (line.rfind("event:", 0) == 0) {
    size_t start = 6;
    if (start < line.size() && line[start] == ' ') start++;
    currentEvent_ = line.substr(start);
  } else if (line.rfind("data:", 0) == 0) {
    size_t start = 5;
    if (start < line.size() && line[start] == ' ') start++;
    if (!currentData_.empty()) currentData_.push_back('\n');
    currentData_.append(line.substr(start));
  }
}

SseClient::SseClient() = default;

SseClient::~SseClient() {
  stop();
}

void SseClient::start(const std::string& eventsUrl, EventCallback onEvent, StateCallback onState) {
  stop();
  stopRequested_ = false;
  thread_ = std::thread(&SseClient::runLoop, this, eventsUrl, std::move(onEvent), std::move(onState));
}

void SseClient::stop() {
  stopRequested_ = true;
  if (thread_.joinable()) {
    thread_.join();
  }
}

void SseClient::runLoop(std::string eventsUrl, EventCallback onEvent, StateCallback onState) {
  static const int kBackoffMs[] = {1000, 2000, 4000, 8000, 15000};
  int attempt = 0;

  while (!stopRequested_) {
    auto u = parseUrl(eventsUrl);
    if (!u.valid) break;

    int fd = connectTcpWithTimeout(u.host, u.port, 4000, &stopRequested_);
    if (fd < 0) {
      if (onState) onState(false);
      int waitMs = kBackoffMs[std::min(attempt, 4)];
      attempt++;
      for (int waited = 0; waited < waitMs && !stopRequested_; waited += 100) {
        std::this_thread::sleep_for(std::chrono::milliseconds(100));
      }
      continue;
    }

    std::ostringstream req;
    req << "GET " << u.path << " HTTP/1.1\r\n"
        << "Host: " << u.host << ":" << u.port << "\r\n"
        << "Accept: text/event-stream\r\n"
        << "Cache-Control: no-cache\r\n"
        << "Connection: keep-alive\r\n\r\n";
    const std::string reqStr = req.str();
    if (!sendAll(fd, reqStr.data(), reqStr.size())) {
      close(fd);
      if (onState) onState(false);
      continue;
    }

    attempt = 0;
    if (onState) onState(true);

    bool headersDone = false;
    std::string headerAcc;
    SseLineParser parser([&](const std::string& ev, const std::string& data) {
      if (!stopRequested_ && onEvent) onEvent(ev, data);
    });

    char buf[4096];
    while (!stopRequested_) {
      struct pollfd pfd{};
      pfd.fd = fd;
      pfd.events = POLLIN;
      int prc = poll(&pfd, 1, 500);
      if (prc < 0) {
        if (errno == EINTR) continue;
        break;
      }
      if (prc == 0) continue;

      ssize_t n = recv(fd, buf, sizeof(buf), 0);
      if (n <= 0) {
        if (n < 0 && errno == EINTR) continue;
        break;
      }
      std::string chunk(buf, static_cast<size_t>(n));
      if (!headersDone) {
        headerAcc.append(chunk);
        auto hdrEnd = headerAcc.find("\r\n\r\n");
        if (hdrEnd != std::string::npos) {
          headersDone = true;
          std::string rest = headerAcc.substr(hdrEnd + 4);
          headerAcc.clear();
          if (!rest.empty()) parser.feed(rest);
        }
      } else {
        parser.feed(chunk);
      }
    }

    close(fd);
    if (!stopRequested_ && onState) onState(false);
    for (int waited = 0; waited < 1000 && !stopRequested_; waited += 100) {
      std::this_thread::sleep_for(std::chrono::milliseconds(100));
    }
  }
}

}  // namespace lgs

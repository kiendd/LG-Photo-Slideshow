#pragma once

#include <atomic>
#include <condition_variable>
#include <deque>
#include <memory>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "models.hpp"

namespace lgs {

struct DecodedImage {
  int width = 0;
  int height = 0;
  std::vector<uint8_t> rgba;
  bool valid() const { return width > 0 && height > 0 && !rgba.empty(); }
};

struct DecodedCell {
  std::string photoId;
  DecodedImage main;
  DecodedImage blur;
};

struct DecodedFrame {
  std::string key;
  PlannedFrame frame;
  FitMode fitMode = FitMode::FitBlur;
  std::vector<DecodedCell> cells;
};

class ImageLoader {
 public:
  ImageLoader();
  ~ImageLoader();

  void start();
  void stop();

  void requestFrame(const std::string& key,
                    const std::string& baseUrl,
                    const PlannedFrame& frame,
                    FitMode fitMode,
                    bool highPriority);

  std::shared_ptr<DecodedFrame> popCompleted(const std::string& key);
  bool hasCompleted(const std::string& key) const;
  void clearQueue();

 private:
  struct Job {
    std::string key;
    std::string baseUrl;
    PlannedFrame frame;
    FitMode fitMode;
  };

  void workerLoop();
  DecodedImage fetchAndDecode(const std::string& url);

  std::atomic<bool> stop_{false};
  std::thread worker_;
  mutable std::mutex mutex_;
  std::condition_variable cv_;
  std::deque<Job> queue_;
  std::vector<std::shared_ptr<DecodedFrame>> completed_;
  std::string activeKey_;
};

}  // namespace lgs

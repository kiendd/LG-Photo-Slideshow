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
  FocalPoint focal;
};

struct DecodedFrame {
  std::string key;
  PlannedFrame frame;
  FitMode fitMode = FitMode::FitBlur;
  std::vector<DecodedCell> cells;
  bool hasValidCell() const {
    for (const auto& cell : cells) {
      if (cell.main.valid()) return true;
    }
    return false;
  }
};

struct DecodedLiveClip {
  std::string key;
  float fps = 10.0f;
  std::vector<DecodedImage> frames;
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

  void requestSingleCell(const std::string& key,
                         const std::string& baseUrl,
                         const PhotoItem& photo,
                         int cellMaxRes,
                         FitMode fitMode,
                         bool highPriority);

  std::shared_ptr<DecodedFrame> popCompleted(const std::string& key);
  bool hasCompleted(const std::string& key) const;
  bool isTracked(const std::string& key) const;
  void clearQueue();

  void requestLivePhoto(const std::string& key,
                        const std::string& baseUrl,
                        const std::string& photoId,
                        int maxRes);
  std::shared_ptr<DecodedLiveClip> popLivePhoto(const std::string& key);
  void clearLiveQueue();

 private:
  struct Job {
    std::string key;
    std::string baseUrl;
    PlannedFrame frame;
    FitMode fitMode;
    bool highPriority = true;
  };

  struct LiveJob {
    std::string key;
    std::string baseUrl;
    std::string photoId;
    int maxRes = 960;
  };

  void workerLoop();
  void liveWorkerLoop();
  DecodedImage fetchAndDecode(const std::string& url);

  std::atomic<bool> stop_{false};
  std::thread worker_;
  mutable std::mutex mutex_;
  std::condition_variable cv_;
  std::deque<Job> queue_;
  std::vector<std::shared_ptr<DecodedFrame>> completed_;
  std::string activeKey_;
  std::string priorityKey_;

  std::thread liveWorker_;
  mutable std::mutex liveMutex_;
  std::condition_variable liveCv_;
  std::deque<LiveJob> liveQueue_;
  std::vector<std::shared_ptr<DecodedLiveClip>> completedLive_;
  std::string activeLiveKey_;
};

}  // namespace lgs

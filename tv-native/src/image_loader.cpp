#include "image_loader.hpp"

#include <algorithm>
#include <cstring>
#include <future>

#include "focal_analyzer.hpp"
#include "net.hpp"

#define STB_IMAGE_IMPLEMENTATION
#define STBI_NO_GIF
#define STBI_NO_PSD
#define STBI_NO_TGA
#define STBI_NO_HDR
#define STBI_NO_PIC
#define STBI_NO_PNM
#include "stb_image.h"

namespace {
constexpr size_t kMaxQueueSize = 6u;
constexpr size_t kMaxCachedFrames = 5u;
}  // namespace

namespace lgs {

ImageLoader::ImageLoader() = default;

ImageLoader::~ImageLoader() {
  stop();
}

void ImageLoader::start() {
  stop();
  stop_ = false;
  worker_ = std::thread(&ImageLoader::workerLoop, this);
  liveWorker_ = std::thread(&ImageLoader::liveWorkerLoop, this);
}

void ImageLoader::stop() {
  {
    std::lock_guard<std::mutex> lock(mutex_);
    stop_ = true;
    queue_.clear();
  }
  {
    std::lock_guard<std::mutex> lock(liveMutex_);
    liveQueue_.clear();
  }
  cv_.notify_all();
  liveCv_.notify_all();
  if (worker_.joinable()) {
    worker_.join();
  }
  if (liveWorker_.joinable()) {
    liveWorker_.join();
  }
}

void ImageLoader::clearQueue() {
  {
    std::lock_guard<std::mutex> lock(mutex_);
    queue_.clear();
    completed_.clear();
    priorityKey_.clear();
  }
  clearLiveQueue();
}

void ImageLoader::clearLiveQueue() {
  std::lock_guard<std::mutex> lock(liveMutex_);
  liveQueue_.clear();
  completedLive_.clear();
}

void ImageLoader::requestFrame(const std::string& key,
                               const std::string& baseUrl,
                               const PlannedFrame& frame,
                               FitMode fitMode,
                               bool highPriority) {
  std::lock_guard<std::mutex> lock(mutex_);
  if (highPriority) {
    priorityKey_ = key;
  }
  if (activeKey_ == key) return;
  for (const auto& c : completed_) {
    if (c->key == key) return;
  }
  for (auto it = queue_.begin(); it != queue_.end(); ++it) {
    if (it->key == key) {
      if (highPriority) {
        it->highPriority = true;
        if (it != queue_.begin()) {
          Job promoted = std::move(*it);
          queue_.erase(it);
          queue_.push_front(std::move(promoted));
        }
      }
      return;
    }
  }
  Job job{key, baseUrl, frame, fitMode, highPriority};
  if (highPriority) {
    queue_.push_front(std::move(job));
  } else {
    queue_.push_back(std::move(job));
  }
  while (queue_.size() > kMaxQueueSize) {
    queue_.pop_back();
  }
  cv_.notify_one();
}

void ImageLoader::requestSingleCell(const std::string& key,
                                    const std::string& baseUrl,
                                    const PhotoItem& photo,
                                    int cellMaxRes,
                                    FitMode fitMode,
                                    bool highPriority) {
  PlannedFrame single;
  single.layout = "single";
  single.cellMaxResolution = cellMaxRes > 0 ? cellMaxRes : 1920;
  single.photos.push_back(photo);
  requestFrame(key, baseUrl, single, fitMode, highPriority);
}

bool ImageLoader::hasCompleted(const std::string& key) const {
  std::lock_guard<std::mutex> lock(mutex_);
  for (const auto& c : completed_) {
    if (c->key == key) return true;
  }
  return false;
}

bool ImageLoader::isTracked(const std::string& key) const {
  std::lock_guard<std::mutex> lock(mutex_);
  if (activeKey_ == key) return true;
  for (const auto& j : queue_) {
    if (j.key == key) return true;
  }
  for (const auto& c : completed_) {
    if (c->key == key) return true;
  }
  return false;
}

std::shared_ptr<DecodedFrame> ImageLoader::popCompleted(const std::string& key) {
  std::lock_guard<std::mutex> lock(mutex_);
  for (auto it = completed_.begin(); it != completed_.end(); ++it) {
    if ((*it)->key == key) {
      auto res = *it;
      // Move hit to MRU (back) and retain in bounded 5-slot LRU cache for instant Back/revisit
      completed_.erase(it);
      completed_.push_back(res);
      return res;
    }
  }
  return nullptr;
}

void ImageLoader::requestLivePhoto(const std::string& key,
                                   const std::string& baseUrl,
                                   const std::string& photoId,
                                   int maxRes) {
  std::lock_guard<std::mutex> lock(liveMutex_);
  if (activeLiveKey_ == key) return;
  for (const auto& c : completedLive_) {
    if (c->key == key) return;
  }
  for (const auto& j : liveQueue_) {
    if (j.key == key) return;
  }
  liveQueue_.push_back(LiveJob{key, baseUrl, photoId, maxRes});
  while (liveQueue_.size() > 4) {
    liveQueue_.pop_front();
  }
  liveCv_.notify_one();
}

std::shared_ptr<DecodedLiveClip> ImageLoader::popLivePhoto(const std::string& key) {
  std::lock_guard<std::mutex> lock(liveMutex_);
  for (auto it = completedLive_.begin(); it != completedLive_.end(); ++it) {
    if ((*it)->key == key) {
      auto res = *it;
      completedLive_.erase(it);
      return res;
    }
  }
  return nullptr;
}

DecodedImage ImageLoader::fetchAndDecode(const std::string& url) {
  DecodedImage out;
  auto resp = httpGet(url, 20000, &stop_);
  if (!resp.ok() || resp.body.empty()) return out;

  int w = 0;
  int h = 0;
  int ch = 0;
  unsigned char* pixels = stbi_load_from_memory(
      resp.body.data(), static_cast<int>(resp.body.size()), &w, &h, &ch, 4);
  if (!pixels || w <= 0 || h <= 0) {
    if (pixels) stbi_image_free(pixels);
    return out;
  }
  out.width = w;
  out.height = h;
  size_t byteCount = static_cast<size_t>(w) * static_cast<size_t>(h) * 4u;
  out.rgba.resize(byteCount);
  std::memcpy(out.rgba.data(), pixels, byteCount);
  stbi_image_free(pixels);
  return out;
}

void ImageLoader::workerLoop() {
  while (true) {
    Job job;
    {
      std::unique_lock<std::mutex> lock(mutex_);
      cv_.wait(lock, [&] { return stop_ || !queue_.empty(); });
      if (stop_) return;
      job = std::move(queue_.front());
      queue_.pop_front();
      activeKey_ = job.key;
    }

    auto decoded = std::make_shared<DecodedFrame>();
    decoded->key = job.key;
    decoded->frame = job.frame;
    decoded->fitMode = job.fitMode;

    int maxRes = job.frame.cellMaxResolution > 0 ? job.frame.cellMaxResolution : 1920;
    const std::string prioSuffix = job.highPriority ? "" : "&priority=low";
    const size_t nPhotos = job.frame.photos.size();
    for (size_t i = 0; i < nPhotos && !stop_; i += 2) {
      const auto& photoA = job.frame.photos[i];
      const std::string urlA =
          job.baseUrl + "/api/image/" + photoA.id + "?max=" + std::to_string(maxRes) + prioSuffix;
      const std::string blurUrlA =
          job.baseUrl + "/api/image/" + photoA.id + "?max=" + std::to_string(maxRes) +
          "&variant=blur" + prioSuffix;

      const bool hasB = (i + 1 < nPhotos);
      std::future<std::pair<DecodedImage, DecodedImage>> futB;
      if (hasB) {
        const auto& photoB = job.frame.photos[i + 1];
        const std::string urlB = job.baseUrl + "/api/image/" + photoB.id + "?max=" +
                                 std::to_string(maxRes) + prioSuffix;
        const std::string blurUrlB = job.baseUrl + "/api/image/" + photoB.id + "?max=" +
                                     std::to_string(maxRes) + "&variant=blur" + prioSuffix;
        futB = std::async(std::launch::async, [this, urlB, blurUrlB, needBlur = (job.fitMode == FitMode::FitBlur)]() {
          DecodedImage mainImg = fetchAndDecode(urlB);
          DecodedImage blurImg;
          if (needBlur && !stop_) {
            blurImg = fetchAndDecode(blurUrlB);
          }
          return std::make_pair(std::move(mainImg), std::move(blurImg));
        });
      }

      DecodedCell cellA;
      cellA.photoId = photoA.id;
      cellA.main = fetchAndDecode(urlA);
      if (job.fitMode == FitMode::FitBlur && !stop_) {
        cellA.blur = fetchAndDecode(blurUrlA);
      }

      std::pair<DecodedImage, DecodedImage> pairB;
      if (hasB) {
        pairB = futB.get();
      }

      // Run analyzeFocalPoint serially on worker thread for guaranteed thread-safety
      if (cellA.main.valid() && !stop_) {
        cellA.focal = analyzeFocalPoint(cellA.main.rgba.data(), cellA.main.width, cellA.main.height);
      }
      decoded->cells.push_back(std::move(cellA));

      if (hasB && !stop_) {
        DecodedCell cellB;
        cellB.photoId = job.frame.photos[i + 1].id;
        cellB.main = std::move(pairB.first);
        cellB.blur = std::move(pairB.second);
        if (cellB.main.valid() && !stop_) {
          cellB.focal =
              analyzeFocalPoint(cellB.main.rgba.data(), cellB.main.width, cellB.main.height);
        }
        decoded->cells.push_back(std::move(cellB));
      }
    }

    {
      std::lock_guard<std::mutex> lock(mutex_);
      activeKey_.clear();
      if (!stop_) {
        for (auto it = completed_.begin(); it != completed_.end(); ++it) {
          if ((*it)->key == decoded->key) {
            completed_.erase(it);
            break;
          }
        }
        completed_.push_back(std::move(decoded));
        while (completed_.size() > kMaxCachedFrames) {
          auto evictIt = completed_.begin();
          for (auto it = completed_.begin(); it != completed_.end(); ++it) {
            if ((*it)->key != priorityKey_) {
              evictIt = it;
              break;
            }
          }
          completed_.erase(evictIt);
        }
      }
    }
  }
}

void ImageLoader::liveWorkerLoop() {
  while (true) {
    LiveJob job;
    {
      std::unique_lock<std::mutex> lock(liveMutex_);
      liveCv_.wait(lock, [&] { return stop_ || !liveQueue_.empty(); });
      if (stop_) return;
      job = std::move(liveQueue_.front());
      liveQueue_.pop_front();
      activeLiveKey_ = job.key;
    }

    std::shared_ptr<DecodedLiveClip> clip;
    const int dim = (job.maxRes == 720 || job.maxRes == 1280) ? job.maxRes : 960;
    const std::string url =
        job.baseUrl + "/api/live/" + job.photoId + "?format=lslp&max=" + std::to_string(dim);
    auto resp = httpGet(url, 30000, &stop_);
    if (!stop_ && resp.ok() && !resp.body.empty()) {
      LslpPacket pkt;
      if (parseLslpPacket(resp.body.data(), resp.body.size(), pkt)) {
        auto built = std::make_shared<DecodedLiveClip>();
        built->key = job.key;
        built->fps = std::max(1.0f, pkt.fps);
        const size_t maxFrames = std::min<size_t>(40u, pkt.frames.size());
        built->frames.reserve(maxFrames);
        for (size_t i = 0; i < maxFrames && !stop_; ++i) {
          int w = 0, h = 0, ch = 0;
          unsigned char* pixels = stbi_load_from_memory(
              pkt.frames[i].data(), static_cast<int>(pkt.frames[i].size()), &w, &h, &ch, 4);
          if (!pixels || w <= 0 || h <= 0) {
            if (pixels) stbi_image_free(pixels);
            continue;
          }
          DecodedImage img;
          img.width = w;
          img.height = h;
          size_t bytes = static_cast<size_t>(w) * static_cast<size_t>(h) * 4u;
          img.rgba.resize(bytes);
          std::memcpy(img.rgba.data(), pixels, bytes);
          stbi_image_free(pixels);
          built->frames.push_back(std::move(img));
        }
        if (built->frames.size() >= 2) {
          clip = std::move(built);
        }
      }
    }

    {
      std::lock_guard<std::mutex> lock(liveMutex_);
      activeLiveKey_.clear();
      if (!stop_ && clip) {
        completedLive_.push_back(std::move(clip));
        while (completedLive_.size() > 2) {
          completedLive_.erase(completedLive_.begin());
        }
      }
    }
  }
}

}  // namespace lgs

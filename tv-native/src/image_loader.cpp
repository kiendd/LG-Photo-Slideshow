#include "image_loader.hpp"

#include <algorithm>
#include <cstring>

#include "net.hpp"

#define STB_IMAGE_IMPLEMENTATION
#define STBI_NO_GIF
#define STBI_NO_PSD
#define STBI_NO_TGA
#define STBI_NO_HDR
#define STBI_NO_PIC
#define STBI_NO_PNM
#include "stb_image.h"

namespace lgs {

ImageLoader::ImageLoader() = default;

ImageLoader::~ImageLoader() {
  stop();
}

void ImageLoader::start() {
  stop();
  stop_ = false;
  worker_ = std::thread(&ImageLoader::workerLoop, this);
}

void ImageLoader::stop() {
  {
    std::lock_guard<std::mutex> lock(mutex_);
    stop_ = true;
    queue_.clear();
  }
  cv_.notify_all();
  if (worker_.joinable()) {
    worker_.join();
  }
}

void ImageLoader::clearQueue() {
  std::lock_guard<std::mutex> lock(mutex_);
  queue_.clear();
  completed_.clear();
}

void ImageLoader::requestFrame(const std::string& key,
                               const std::string& baseUrl,
                               const PlannedFrame& frame,
                               FitMode fitMode,
                               bool highPriority) {
  std::lock_guard<std::mutex> lock(mutex_);
  if (activeKey_ == key) return;
  for (const auto& c : completed_) {
    if (c->key == key) return;
  }
  for (const auto& j : queue_) {
    if (j.key == key) return;
  }
  Job job{key, baseUrl, frame, fitMode};
  if (highPriority) {
    queue_.push_front(std::move(job));
  } else {
    queue_.push_back(std::move(job));
  }
  // Keep queue tight so TV memory stays flat
  while (queue_.size() > 3) {
    queue_.pop_back();
  }
  cv_.notify_one();
}

bool ImageLoader::hasCompleted(const std::string& key) const {
  std::lock_guard<std::mutex> lock(mutex_);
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
      completed_.erase(it);
      return res;
    }
  }
  return nullptr;
}

DecodedImage ImageLoader::fetchAndDecode(const std::string& url) {
  DecodedImage out;
  auto resp = httpGet(url, 20000);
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
    for (const auto& photo : job.frame.photos) {
      if (stop_) break;
      DecodedCell cell;
      cell.photoId = photo.id;
      const std::string photoUrl =
          job.baseUrl + "/api/image/" + photo.id + "?max=" + std::to_string(maxRes);
      cell.main = fetchAndDecode(photoUrl);
      if (job.fitMode == FitMode::FitBlur && !stop_) {
        const std::string blurUrl =
            job.baseUrl + "/api/image/" + photo.id + "?max=" + std::to_string(maxRes) + "&variant=blur";
        cell.blur = fetchAndDecode(blurUrl);
      }
      decoded->cells.push_back(std::move(cell));
    }

    {
      std::lock_guard<std::mutex> lock(mutex_);
      activeKey_.clear();
      if (!stop_) {
        completed_.push_back(std::move(decoded));
        // Hold at most 2 pre-decoded CPU frames in memory
        while (completed_.size() > 2) {
          completed_.erase(completed_.begin());
        }
      }
    }
  }
}

}  // namespace lgs

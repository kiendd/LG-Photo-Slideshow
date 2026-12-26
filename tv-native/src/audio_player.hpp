#pragma once

#include <atomic>
#include <condition_variable>
#include <cstdint>
#include <deque>
#include <mutex>
#include <string>
#include <thread>
#include <vector>

#include "models.hpp"

namespace lgs {

class AudioPlayer {
 public:
  AudioPlayer();
  ~AudioPlayer();

  bool init();
  void shutdown();
  bool isAvailable() const { return available_; }

  void setServerUrl(const std::string& url);
  void setTracks(const std::vector<MusicTrack>& tracks);
  void applySettings(const MusicSettings& settings);
  void setSourceDisconnected(bool disconnected);
  void setSuspended(bool suspended);
  void commandNext();
  void commandPrev();

 private:
  void workerLoop();
  void audioCallback(uint8_t* stream, int lenBytes);
  bool shouldPlay() const;
  static void sdlCallbackThunk(void* userdata, uint8_t* stream, int lenBytes);

  bool available_ = false;
  uint32_t deviceId_ = 0;
  int outputRate_ = 44100;

  std::atomic<bool> stop_{false};
  std::atomic<bool> enabled_{true};
  std::atomic<bool> disconnected_{false};
  std::atomic<bool> suspended_{false};
  std::atomic<float> targetVolume_{0.4f};
  std::atomic<bool> forceReload_{false};
  std::atomic<uint32_t> trackEpoch_{0};
  float fadeGain_ = 0.0f;

  mutable std::mutex mutex_;
  std::condition_variable cv_;
  std::string serverUrl_;
  MusicQueue queue_;
  bool trackEnded_ = false;
  std::thread worker_;

  std::mutex pcmMutex_;
  std::deque<int16_t> pcmRing_;
  bool currentTrackFullyDecoded_ = false;
};

}  // namespace lgs

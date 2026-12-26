#include "audio_player.hpp"

#include <algorithm>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstring>

#include "net.hpp"

#ifdef LGS_HAS_SDL2
#include <SDL.h>
#define DR_MP3_IMPLEMENTATION
#include "dr_mp3.h"
#endif

namespace lgs {

namespace {
constexpr size_t kMaxMp3Bytes = 25u * 1024u * 1024u;
constexpr size_t kMaxRingSamples = 44100u * 2u * 2u;  // ~2s stereo buffer
}  // namespace

AudioPlayer::AudioPlayer() = default;

AudioPlayer::~AudioPlayer() {
  shutdown();
}

bool AudioPlayer::init() {
#ifdef LGS_HAS_SDL2
  if (available_) return true;
  if (SDL_InitSubSystem(SDL_INIT_AUDIO) != 0) {
    std::fprintf(stderr, "Audio init warning (continuing silently): %s\n", SDL_GetError());
    available_ = false;
    return false;
  }

  SDL_AudioSpec want{};
  want.freq = 44100;
  want.format = AUDIO_S16SYS;
  want.channels = 2;
  want.samples = 2048;
  want.callback = &AudioPlayer::sdlCallbackThunk;
  want.userdata = this;

  SDL_AudioSpec have{};
  deviceId_ = SDL_OpenAudioDevice(nullptr, 0, &want, &have, 0);
  if (deviceId_ == 0) {
    std::fprintf(stderr, "Audio device open warning (continuing silently): %s\n", SDL_GetError());
    available_ = false;
    return false;
  }

  outputRate_ = have.freq > 0 ? have.freq : 44100;
  available_ = true;
  stop_ = false;
  SDL_PauseAudioDevice(deviceId_, 0);
  worker_ = std::thread(&AudioPlayer::workerLoop, this);
  return true;
#else
  available_ = false;
  return false;
#endif
}

void AudioPlayer::shutdown() {
  {
    std::lock_guard<std::mutex> lock(mutex_);
    stop_ = true;
    suspended_ = true;
    trackEpoch_ += 1;
  }
  // Silence and close audio device immediately before waiting for worker thread
#ifdef LGS_HAS_SDL2
  if (deviceId_ != 0) {
    SDL_PauseAudioDevice(deviceId_, 1);
    SDL_CloseAudioDevice(deviceId_);
    deviceId_ = 0;
  }
#endif
  {
    std::lock_guard<std::mutex> lock(pcmMutex_);
    pcmRing_.clear();
    fadeGain_ = 0.0f;
  }
  available_ = false;
  cv_.notify_all();
  if (worker_.joinable()) {
    worker_.join();
  }
}

bool AudioPlayer::shouldPlay() const {
  return !stop_.load() && available_ && enabled_.load() && !disconnected_.load() &&
         !suspended_.load();
}

void AudioPlayer::setServerUrl(const std::string& url) {
  {
    std::lock_guard<std::mutex> lock(mutex_);
    if (serverUrl_ == url) return;
    serverUrl_ = url;
    forceReload_ = true;
    trackEpoch_ += 1;
  }
  cv_.notify_all();
}

void AudioPlayer::setTracks(const std::vector<MusicTrack>& tracks) {
  {
    std::lock_guard<std::mutex> lock(mutex_);
    auto prevCur = queue_.current();
    queue_.setTracks(tracks);
    auto nextCur = queue_.current();
    if (!prevCur.has_value() || !nextCur.has_value() || prevCur->id != nextCur->id) {
      forceReload_ = true;
      trackEpoch_ += 1;
    }
  }
  cv_.notify_all();
}

void AudioPlayer::applySettings(const MusicSettings& settings) {
  int vol = std::max(0, std::min(100, settings.volume));
  targetVolume_.store(static_cast<float>(vol) / 100.0f);
  bool wasEnabled = enabled_.exchange(settings.enabled);
  {
    std::lock_guard<std::mutex> lock(mutex_);
    queue_.setOrder(settings.order);
    if (!wasEnabled && settings.enabled) {
      forceReload_ = true;
    }
  }
  cv_.notify_all();
}

void AudioPlayer::setSourceDisconnected(bool disconnected) {
  disconnected_.store(disconnected);
  cv_.notify_all();
}

void AudioPlayer::setSuspended(bool suspended) {
  bool prev = suspended_.exchange(suspended);
  if (prev == suspended) return;
#ifdef LGS_HAS_SDL2
  if (deviceId_ != 0) {
    SDL_PauseAudioDevice(deviceId_, suspended ? 1 : 0);
  }
#endif
  if (suspended) {
    std::lock_guard<std::mutex> lock(pcmMutex_);
    fadeGain_ = 0.0f;
  }
  cv_.notify_all();
}

void AudioPlayer::commandNext() {
  {
    std::lock_guard<std::mutex> lock(mutex_);
    queue_.resetErrorStreak();
    queue_.next();
    forceReload_ = true;
    trackEpoch_ += 1;
  }
  cv_.notify_all();
}

void AudioPlayer::commandPrev() {
  {
    std::lock_guard<std::mutex> lock(mutex_);
    queue_.resetErrorStreak();
    queue_.prev();
    forceReload_ = true;
    trackEpoch_ += 1;
  }
  cv_.notify_all();
}

void AudioPlayer::sdlCallbackThunk(void* userdata, uint8_t* stream, int lenBytes) {
  auto* self = static_cast<AudioPlayer*>(userdata);
  self->audioCallback(stream, lenBytes);
}

void AudioPlayer::audioCallback(uint8_t* stream, int lenBytes) {
  if (!stream || lenBytes <= 0) return;
  auto* out = reinterpret_cast<int16_t*>(stream);
  int totalSamples = lenBytes / static_cast<int>(sizeof(int16_t));
  int frameCount = totalSamples / 2;

  const float targetGain = shouldPlay() ? targetVolume_.load() : 0.0f;
  const float fadeStep = 1.0f / (std::max(1, outputRate_) * 0.35f);  // 350ms smooth ramp

  std::lock_guard<std::mutex> lock(pcmMutex_);
  for (int i = 0; i < frameCount; ++i) {
    if (fadeGain_ < targetGain) {
      fadeGain_ = std::min(targetGain, fadeGain_ + fadeStep);
    } else if (fadeGain_ > targetGain) {
      fadeGain_ = std::max(targetGain, fadeGain_ - fadeStep);
    }

    int16_t l = 0;
    int16_t r = 0;
    if (pcmRing_.size() >= 2 && fadeGain_ > 0.0005f) {
      l = pcmRing_.front();
      pcmRing_.pop_front();
      r = pcmRing_.front();
      pcmRing_.pop_front();
    } else if (!shouldPlay()) {
      // Keep position paused silently when toggled off or USB disconnected
      out[i * 2] = 0;
      out[i * 2 + 1] = 0;
      continue;
    }

    out[i * 2] = static_cast<int16_t>(std::max(-32768.0f, std::min(32767.0f, l * fadeGain_)));
    out[i * 2 + 1] = static_cast<int16_t>(std::max(-32768.0f, std::min(32767.0f, r * fadeGain_)));
  }

  if (currentTrackFullyDecoded_ && pcmRing_.size() < 2 && shouldPlay()) {
    std::lock_guard<std::mutex> lk(mutex_);
    trackEnded_ = true;
    cv_.notify_one();
  }
}

void AudioPlayer::workerLoop() {
#ifdef LGS_HAS_SDL2
  std::string loadedTrackId;
  while (true) {
    std::string url;
    MusicTrack track;
    uint32_t epoch = 0;
    bool hasTrack = false;

    {
      std::unique_lock<std::mutex> lock(mutex_);
      cv_.wait(lock, [&] {
        return stop_ || (shouldPlay() && !serverUrl_.empty() && !queue_.empty() &&
                         (forceReload_ || trackEnded_ || loadedTrackId.empty()));
      });
      if (stop_) return;

      if (trackEnded_) {
        trackEnded_ = false;
        queue_.resetErrorStreak();
        queue_.next();
        forceReload_ = true;
      }

      if (queue_.allFailed()) {
        loadedTrackId.clear();
        forceReload_ = false;
        lock.unlock();
        std::this_thread::sleep_for(std::chrono::seconds(2));
        continue;
      }

      auto cur = queue_.current();
      if (cur.has_value()) {
        track = *cur;
        url = serverUrl_ + "/api/music/" + track.id;
        epoch = trackEpoch_.load();
        forceReload_ = false;
        hasTrack = true;
        loadedTrackId = track.id;
      }
    }

    if (!hasTrack) continue;

    {
      std::lock_guard<std::mutex> lock(pcmMutex_);
      pcmRing_.clear();
      currentTrackFullyDecoded_ = false;
    }

    auto resp = httpGet(url, 30000, &stop_);
    if (stop_ || epoch != trackEpoch_.load()) continue;
    if (!resp.ok() || resp.body.empty() || resp.body.size() > kMaxMp3Bytes) {
      std::lock_guard<std::mutex> lock(mutex_);
      queue_.markCurrentFailed();
      queue_.next();
      forceReload_ = true;
      continue;
    }

    drmp3 mp3{};
    if (!drmp3_init_memory(&mp3, resp.body.data(), resp.body.size(), nullptr)) {
      std::lock_guard<std::mutex> lock(mutex_);
      queue_.markCurrentFailed();
      queue_.next();
      forceReload_ = true;
      continue;
    }

    const int srcRate = static_cast<int>(mp3.sampleRate > 0 ? mp3.sampleRate : 44100);
    const int srcCh = static_cast<int>(mp3.channels > 0 ? mp3.channels : 2);
    const double ratio = static_cast<double>(srcRate) / static_cast<double>(outputRate_);

    constexpr size_t kChunkFrames = 4096;
    std::vector<int16_t> chunk(kChunkFrames * static_cast<size_t>(std::max(1, srcCh)));
    std::vector<int16_t> resampled;
    double srcPos = 0.0;

    bool decodedAny = false;
    while (!stop_ && epoch == trackEpoch_.load()) {
      bool ringFull = false;
      {
        std::lock_guard<std::mutex> lock(pcmMutex_);
        ringFull = pcmRing_.size() >= kMaxRingSamples;
      }
      if (ringFull) {
        std::this_thread::sleep_for(std::chrono::milliseconds(40));
        continue;
      }

      drmp3_uint64 readFrames = drmp3_read_pcm_frames_s16(&mp3, kChunkFrames, chunk.data());
      if (readFrames == 0) break;
      decodedAny = true;

      resampled.clear();
      resampled.reserve(static_cast<size_t>(static_cast<double>(readFrames) / ratio + 8.0) * 2u);
      while (srcPos < static_cast<double>(readFrames)) {
        size_t idx = static_cast<size_t>(srcPos);
        size_t nextIdx = std::min(static_cast<size_t>(readFrames) - 1, idx + 1);
        float frac = static_cast<float>(srcPos - static_cast<double>(idx));

        int16_t l0 = chunk[idx * static_cast<size_t>(srcCh)];
        int16_t r0 = (srcCh >= 2) ? chunk[idx * static_cast<size_t>(srcCh) + 1] : l0;
        int16_t l1 = chunk[nextIdx * static_cast<size_t>(srcCh)];
        int16_t r1 = (srcCh >= 2) ? chunk[nextIdx * static_cast<size_t>(srcCh) + 1] : l1;

        resampled.push_back(static_cast<int16_t>(l0 + (l1 - l0) * frac));
        resampled.push_back(static_cast<int16_t>(r0 + (r1 - r0) * frac));
        srcPos += ratio;
      }
      srcPos -= static_cast<double>(readFrames);

      {
        std::lock_guard<std::mutex> lock(pcmMutex_);
        for (int16_t sample : resampled) {
          pcmRing_.push_back(sample);
        }
      }
    }

    drmp3_uninit(&mp3);

    if (stop_ || epoch != trackEpoch_.load()) continue;
    if (!decodedAny) {
      std::lock_guard<std::mutex> lock(mutex_);
      queue_.markCurrentFailed();
      queue_.next();
      forceReload_ = true;
      continue;
    }

    {
      std::lock_guard<std::mutex> lock(pcmMutex_);
      currentTrackFullyDecoded_ = true;
    }
    loadedTrackId = track.id;

    // Wait until track finishes or is replaced
    {
      std::unique_lock<std::mutex> lock(mutex_);
      cv_.wait(lock, [&] {
        return stop_ || forceReload_ || trackEnded_ || epoch != trackEpoch_.load();
      });
    }
  }
#endif
}

}  // namespace lgs

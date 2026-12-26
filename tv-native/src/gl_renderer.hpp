#pragma once

#include "gl_compat.hpp"
#include <memory>
#include <string>
#include <vector>

#include "image_loader.hpp"
#include "models.hpp"

namespace lgs {

struct TextureCell {
  std::string photoId;
  GLuint mainTex = 0;
  int mainW = 0;
  int mainH = 0;
  GLuint blurTex = 0;
  int blurW = 0;
  int blurH = 0;
  GLuint liveTex = 0;
  int liveW = 0;
  int liveH = 0;
  std::shared_ptr<DecodedLiveClip> liveClip;
  float liveElapsedSec = 0.0f;
  int liveLastFrame = -1;
  bool liveFinished = false;
  int kbVariant = 0;
  float kbElapsedSec = 0.0f;
  FocalPoint focal;
};

struct GpuFrame {
  std::string layout = "single";
  FitMode fitMode = FitMode::FitBlur;
  float gapPx = 6.0f;
  bool kenBurns = true;
  float kenBurnsDurationSec = 12.0f;
  float kbElapsedSec = 0.0f;
  std::vector<TextureCell> cells;
};

class GlRenderer {
 public:
  GlRenderer();
  ~GlRenderer();

  bool init(int screenW, int screenH);
  void shutdown();
  void setViewport(int screenW, int screenH);

  void commitFrame(const std::shared_ptr<DecodedFrame>& decoded,
                   const Settings& settings,
                   float frameDurationSec,
                   TransitionType resolvedTransition,
                   float resolvedTransDurationSec,
                   const std::vector<int>& cellKbVariants,
                   bool immediate);

  void commitCellSwap(size_t cellIdx,
                      const DecodedCell& newCell,
                      const Settings& settings,
                      float frameDurationSec,
                      TransitionType resolvedTransition,
                      float resolvedTransDurationSec,
                      int kbVariant,
                      bool immediate);

  void attachLiveClip(size_t cellIdx, const std::shared_ptr<DecodedLiveClip>& clip);
  void applyLiveSettings(const Settings& settings, float frameDurationSec);
  bool currentNeedsBlur() const;

  void update(float dtSec, bool paused);
  void render();

  bool isTransitioning() const { return transitioning_; }
  bool hasFrame() const { return hasCurrent_; }
  float transitionProgress() const;

  void drawSolidRect(float x, float y, float w, float h, float r, float g, float b, float a);
  void drawTexturedQuad(GLuint tex,
                        float x,
                        float y,
                        float w,
                        float h,
                        float u0,
                        float v0,
                        float u1,
                        float v1,
                        float alpha,
                        bool useAlphaMask = false,
                        float r = 1.0f,
                        float g = 1.0f,
                        float b = 1.0f);

  int width() const { return screenW_; }
  int height() const { return screenH_; }

 private:
  GLuint compileShader(GLenum type, const char* src);
  GLuint linkProgram(const char* vsSrc, const char* fsSrc);
  GLuint uploadTexture(const DecodedImage& img);
  void updateOrCreateLiveTexture(TextureCell& cell, const DecodedImage& img);
  void releaseCellLive(TextureCell& cell);
  void createTransitionFbos();
  void destroyTransitionFbos();
  void destroyTextureCell(TextureCell& cell);
  void destroyGpuFrame(GpuFrame& f);
  void renderCellQuad(const TextureCell& cell,
                      const Rect& cellRect,
                      FitMode fitMode,
                      bool kenBurns,
                      float kbDurationSec,
                      float alpha,
                      float vpW,
                      float vpH);
  void renderGpuFrame(const GpuFrame& f, float offsetX, float scale, float alpha);
  void renderTransitionShader(float progress);
  void renderCellSwapShader(float progress, const Rect& cellRect);

  int screenW_ = 1920;
  int screenH_ = 1080;

  GLuint texProgram_ = 0;
  GLint texLocPos_ = -1;
  GLint texLocUv_ = -1;
  GLint texLocViewport_ = -1;
  GLint texLocSampler_ = -1;
  GLint texLocColor_ = -1;
  GLint texLocIsMask_ = -1;

  GLuint solidProgram_ = 0;
  GLint solidLocPos_ = -1;
  GLint solidLocViewport_ = -1;
  GLint solidLocColor_ = -1;

  GLuint transProgram_ = 0;
  GLint transLocPos_ = -1;
  GLint transLocUv_ = -1;
  GLint transLocPrev_ = -1;
  GLint transLocCurr_ = -1;
  GLint transLocProgress_ = -1;
  GLint transLocMode_ = -1;
  GLint transLocAspect_ = -1;

  GLuint prevFbo_ = 0;
  GLuint prevFboTex_ = 0;
  GLuint currFbo_ = 0;
  GLuint currFboTex_ = 0;
  bool fboReady_ = false;

  GpuFrame current_;
  GpuFrame previous_;
  bool hasCurrent_ = false;
  bool hasPrevious_ = false;

  bool transitioning_ = false;
  TransitionType activeTransition_ = TransitionType::Fade;
  float transitionElapsedSec_ = 0.0f;
  float transitionDurationSec_ = 0.9f;

  int swappingCellIndex_ = -1;
  TextureCell swappingPrevCell_;
};

}  // namespace lgs

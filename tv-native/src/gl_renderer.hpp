#pragma once

#include <GLES2/gl2.h>
#include <memory>
#include <string>
#include <vector>

#include "image_loader.hpp"
#include "models.hpp"

namespace lgs {

struct TextureCell {
  GLuint mainTex = 0;
  int mainW = 0;
  int mainH = 0;
  GLuint blurTex = 0;
  int blurW = 0;
  int blurH = 0;
  int kbVariant = 0;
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
                   bool immediate);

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
  void destroyGpuFrame(GpuFrame& f);
  void renderGpuFrame(const GpuFrame& f, float offsetX, float scale, float alpha);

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

  GpuFrame current_;
  GpuFrame previous_;
  bool hasCurrent_ = false;
  bool hasPrevious_ = false;

  bool transitioning_ = false;
  TransitionType activeTransition_ = TransitionType::Fade;
  float transitionElapsedSec_ = 0.0f;
  float transitionDurationSec_ = 0.9f;
};

}  // namespace lgs

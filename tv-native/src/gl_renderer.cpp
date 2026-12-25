#include "gl_renderer.hpp"

#include <algorithm>
#include <cmath>

namespace lgs {
namespace {

const char* kTexVertexShader =
    "attribute vec2 aPos;\n"
    "attribute vec2 aUv;\n"
    "uniform vec2 uViewport;\n"
    "varying vec2 vUv;\n"
    "void main() {\n"
    "  vec2 ndc = (aPos / uViewport) * 2.0 - 1.0;\n"
    "  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);\n"
    "  vUv = aUv;\n"
    "}\n";

const char* kTexFragmentShader =
    "precision mediump float;\n"
    "uniform sampler2D uTex;\n"
    "uniform vec4 uColor;\n"
    "uniform float uIsMask;\n"
    "varying vec2 vUv;\n"
    "void main() {\n"
    "  vec4 tex = texture2D(uTex, vUv);\n"
    "  if (uIsMask > 0.5) {\n"
    "    gl_FragColor = vec4(uColor.rgb, uColor.a * tex.a);\n"
    "  } else {\n"
    "    gl_FragColor = tex * uColor;\n"
    "  }\n"
    "}\n";

const char* kSolidVertexShader =
    "attribute vec2 aPos;\n"
    "uniform vec2 uViewport;\n"
    "void main() {\n"
    "  vec2 ndc = (aPos / uViewport) * 2.0 - 1.0;\n"
    "  gl_Position = vec4(ndc.x, -ndc.y, 0.0, 1.0);\n"
    "}\n";

const char* kSolidFragmentShader =
    "precision mediump float;\n"
    "uniform vec4 uColor;\n"
    "void main() {\n"
    "  gl_FragColor = uColor;\n"
    "}\n";

float easeOutCubic(float t) {
  float inv = 1.0f - std::max(0.0f, std::min(1.0f, t));
  return 1.0f - inv * inv * inv;
}

float easeInOutCubic(float t) {
  float x = std::max(0.0f, std::min(1.0f, t));
  return x < 0.5f ? 4.0f * x * x * x : 1.0f - std::pow(-2.0f * x + 2.0f, 3.0f) * 0.5f;
}

}  // namespace

GlRenderer::GlRenderer() = default;

GlRenderer::~GlRenderer() {
  shutdown();
}

GLuint GlRenderer::compileShader(GLenum type, const char* src) {
  GLuint sh = glCreateShader(type);
  if (!sh) return 0;
  glShaderSource(sh, 1, &src, nullptr);
  glCompileShader(sh);
  GLint ok = 0;
  glGetShaderiv(sh, GL_COMPILE_STATUS, &ok);
  if (!ok) {
    glDeleteShader(sh);
    return 0;
  }
  return sh;
}

GLuint GlRenderer::linkProgram(const char* vsSrc, const char* fsSrc) {
  GLuint vs = compileShader(GL_VERTEX_SHADER, vsSrc);
  GLuint fs = compileShader(GL_FRAGMENT_SHADER, fsSrc);
  if (!vs || !fs) {
    if (vs) glDeleteShader(vs);
    if (fs) glDeleteShader(fs);
    return 0;
  }
  GLuint prog = glCreateProgram();
  glAttachShader(prog, vs);
  glAttachShader(prog, fs);
  glLinkProgram(prog);
  glDeleteShader(vs);
  glDeleteShader(fs);
  GLint ok = 0;
  glGetProgramiv(prog, GL_LINK_STATUS, &ok);
  if (!ok) {
    glDeleteProgram(prog);
    return 0;
  }
  return prog;
}

bool GlRenderer::init(int screenW, int screenH) {
  setViewport(screenW, screenH);
  texProgram_ = linkProgram(kTexVertexShader, kTexFragmentShader);
  solidProgram_ = linkProgram(kSolidVertexShader, kSolidFragmentShader);
  if (!texProgram_ || !solidProgram_) return false;

  texLocPos_ = glGetAttribLocation(texProgram_, "aPos");
  texLocUv_ = glGetAttribLocation(texProgram_, "aUv");
  texLocViewport_ = glGetUniformLocation(texProgram_, "uViewport");
  texLocSampler_ = glGetUniformLocation(texProgram_, "uTex");
  texLocColor_ = glGetUniformLocation(texProgram_, "uColor");
  texLocIsMask_ = glGetUniformLocation(texProgram_, "uIsMask");

  solidLocPos_ = glGetAttribLocation(solidProgram_, "aPos");
  solidLocViewport_ = glGetUniformLocation(solidProgram_, "uViewport");
  solidLocColor_ = glGetUniformLocation(solidProgram_, "uColor");

  glEnable(GL_BLEND);
  glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
  glDisable(GL_DEPTH_TEST);
  return true;
}

void GlRenderer::setViewport(int screenW, int screenH) {
  screenW_ = std::max(1, screenW);
  screenH_ = std::max(1, screenH);
  glViewport(0, 0, screenW_, screenH_);
}

void GlRenderer::shutdown() {
  destroyGpuFrame(current_);
  destroyGpuFrame(previous_);
  hasCurrent_ = false;
  hasPrevious_ = false;
  if (texProgram_) {
    glDeleteProgram(texProgram_);
    texProgram_ = 0;
  }
  if (solidProgram_) {
    glDeleteProgram(solidProgram_);
    solidProgram_ = 0;
  }
}

GLuint GlRenderer::uploadTexture(const DecodedImage& img) {
  if (!img.valid()) return 0;
  GLuint tex = 0;
  glGenTextures(1, &tex);
  glBindTexture(GL_TEXTURE_2D, tex);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, img.width, img.height, 0,
               GL_RGBA, GL_UNSIGNED_BYTE, img.rgba.data());
  return tex;
}

void GlRenderer::destroyGpuFrame(GpuFrame& f) {
  for (auto& cell : f.cells) {
    if (cell.mainTex) {
      glDeleteTextures(1, &cell.mainTex);
      cell.mainTex = 0;
    }
    if (cell.blurTex) {
      glDeleteTextures(1, &cell.blurTex);
      cell.blurTex = 0;
    }
  }
  f.cells.clear();
}

void GlRenderer::commitFrame(const std::shared_ptr<DecodedFrame>& decoded,
                             const Settings& settings,
                             float frameDurationSec,
                             TransitionType resolvedTransition,
                             bool immediate) {
  if (!decoded) return;

  GpuFrame next;
  next.layout = decoded->frame.layout;
  next.fitMode = decoded->fitMode;
  next.gapPx = static_cast<float>(gapSizeToPx(settings.gapSize));
  bool ultraSmooth = settings.performanceMode == PerformanceMode::UltraSmooth;
  next.kenBurns = ultraSmooth ? false : settings.kenBurns;
  next.kenBurnsDurationSec = std::max(4.0f, frameDurationSec + 2.0f);
  next.kbElapsedSec = 0.0f;

  for (size_t i = 0; i < decoded->cells.size(); ++i) {
    const auto& src = decoded->cells[i];
    if (!src.main.valid()) continue;
    TextureCell tc;
    tc.mainTex = uploadTexture(src.main);
    tc.mainW = src.main.width;
    tc.mainH = src.main.height;
    if (src.blur.valid()) {
      tc.blurTex = uploadTexture(src.blur);
      tc.blurW = src.blur.width;
      tc.blurH = src.blur.height;
    }
    tc.kbVariant = static_cast<int>(i % 2);
    next.cells.push_back(tc);
  }
  if (next.cells.empty()) {
    destroyGpuFrame(next);
    return;
  }

  TransitionType t = ultraSmooth
                         ? (resolvedTransition == TransitionType::Cut ? TransitionType::Cut
                                                                      : TransitionType::Fade)
                         : resolvedTransition;

  bool animate = hasCurrent_ && !immediate && t != TransitionType::Cut &&
                 settings.transitionDurationSec > 0.05f;
  if (!animate) {
    destroyGpuFrame(previous_);
    destroyGpuFrame(current_);
    current_ = std::move(next);
    hasCurrent_ = true;
    hasPrevious_ = false;
    transitioning_ = false;
    transitionElapsedSec_ = 0.0f;
    return;
  }

  // Drop any older previous frame immediately before replacing
  destroyGpuFrame(previous_);
  previous_ = std::move(current_);
  hasPrevious_ = true;
  current_ = std::move(next);
  hasCurrent_ = true;

  transitioning_ = true;
  activeTransition_ = t;
  transitionElapsedSec_ = 0.0f;
  transitionDurationSec_ = std::max(0.5f, std::min(2.0f, settings.transitionDurationSec));
}

void GlRenderer::update(float dtSec, bool paused) {
  if (transitioning_) {
    transitionElapsedSec_ += dtSec;
    if (transitionElapsedSec_ >= transitionDurationSec_) {
      transitioning_ = false;
      transitionElapsedSec_ = transitionDurationSec_;
      // Actively release outgoing frame VRAM right after transition completes
      destroyGpuFrame(previous_);
      hasPrevious_ = false;
    }
    return;
  }

  // Phase separation: only advance Ken Burns after transition completes
  if (hasCurrent_ && !paused && current_.kenBurns) {
    current_.kbElapsedSec = std::min(current_.kenBurnsDurationSec, current_.kbElapsedSec + dtSec);
  }
}

float GlRenderer::transitionProgress() const {
  if (!transitioning_ || transitionDurationSec_ <= 0.0f) return 1.0f;
  return std::max(0.0f, std::min(1.0f, transitionElapsedSec_ / transitionDurationSec_));
}

void GlRenderer::drawSolidRect(float x, float y, float w, float h,
                               float r, float g, float b, float a) {
  if (!solidProgram_ || w <= 0.0f || h <= 0.0f) return;
  const float verts[] = {
      x, y,
      x + w, y,
      x, y + h,
      x + w, y + h,
  };
  glUseProgram(solidProgram_);
  glUniform2f(solidLocViewport_, static_cast<float>(screenW_), static_cast<float>(screenH_));
  glUniform4f(solidLocColor_, r, g, b, a);
  glEnableVertexAttribArray(static_cast<GLuint>(solidLocPos_));
  glVertexAttribPointer(static_cast<GLuint>(solidLocPos_), 2, GL_FLOAT, GL_FALSE, 0, verts);
  glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
  glDisableVertexAttribArray(static_cast<GLuint>(solidLocPos_));
}

void GlRenderer::drawTexturedQuad(GLuint tex,
                                  float x,
                                  float y,
                                  float w,
                                  float h,
                                  float u0,
                                  float v0,
                                  float u1,
                                  float v1,
                                  float alpha,
                                  bool useAlphaMask,
                                  float r,
                                  float g,
                                  float b) {
  if (!texProgram_ || !tex || w <= 0.0f || h <= 0.0f) return;
  const float verts[] = {
      x, y,
      x + w, y,
      x, y + h,
      x + w, y + h,
  };
  const float uvs[] = {
      u0, v0,
      u1, v0,
      u0, v1,
      u1, v1,
  };
  glUseProgram(texProgram_);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, tex);
  glUniform1i(texLocSampler_, 0);
  glUniform2f(texLocViewport_, static_cast<float>(screenW_), static_cast<float>(screenH_));
  glUniform4f(texLocColor_, r, g, b, alpha);
  glUniform1f(texLocIsMask_, useAlphaMask ? 1.0f : 0.0f);
  glEnableVertexAttribArray(static_cast<GLuint>(texLocPos_));
  glEnableVertexAttribArray(static_cast<GLuint>(texLocUv_));
  glVertexAttribPointer(static_cast<GLuint>(texLocPos_), 2, GL_FLOAT, GL_FALSE, 0, verts);
  glVertexAttribPointer(static_cast<GLuint>(texLocUv_), 2, GL_FLOAT, GL_FALSE, 0, uvs);
  glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
  glDisableVertexAttribArray(static_cast<GLuint>(texLocPos_));
  glDisableVertexAttribArray(static_cast<GLuint>(texLocUv_));
}

void GlRenderer::renderGpuFrame(const GpuFrame& f, float offsetX, float scale, float alpha) {
  if (f.cells.empty() || alpha <= 0.001f) return;
  const auto rects = computeCellRects(f.layout, static_cast<float>(screenW_),
                                      static_cast<float>(screenH_), f.gapPx);
  const float sw = static_cast<float>(screenW_);
  const float sh = static_cast<float>(screenH_);
  const float cx = sw * 0.5f;
  const float cy = sh * 0.5f;

  auto xform = [&](const Rect& r) -> Rect {
    return {
        cx + (r.x - cx) * scale + offsetX,
        cy + (r.y - cy) * scale,
        r.w * scale,
        r.h * scale,
    };
  };

  // Black frame background for borders/gaps
  Rect full = xform({0.0f, 0.0f, sw, sh});
  drawSolidRect(full.x, full.y, full.w, full.h, 0.0f, 0.0f, 0.0f, alpha);

  glEnable(GL_SCISSOR_TEST);
  const size_t count = std::min(rects.size(), f.cells.size());
  for (size_t i = 0; i < count; ++i) {
    const Rect cellRect = xform(rects[i]);
    const auto& cell = f.cells[i];

    int sx = static_cast<int>(std::floor(cellRect.x));
    int sy = static_cast<int>(std::floor(sh - (cellRect.y + cellRect.h)));
    int swi = static_cast<int>(std::ceil(cellRect.w));
    int shi = static_cast<int>(std::ceil(cellRect.h));
    if (swi <= 0 || shi <= 0) continue;
    glScissor(sx, sy, swi, shi);

    // 1. Opaque pre-darkened blur backdrop when fit-blur
    if (f.fitMode == FitMode::FitBlur && cell.blurTex) {
      float cellAr = cellRect.w / std::max(1.0f, cellRect.h);
      float imgAr = static_cast<float>(cell.blurW) / std::max(1.0f, static_cast<float>(cell.blurH));
      float u0 = 0.0f, v0 = 0.0f, u1 = 1.0f, v1 = 1.0f;
      if (imgAr > cellAr) {
        float crop = cellAr / imgAr;
        u0 = (1.0f - crop) * 0.5f;
        u1 = 1.0f - u0;
      } else {
        float crop = imgAr / cellAr;
        v0 = (1.0f - crop) * 0.5f;
        v1 = 1.0f - v0;
      }
      drawTexturedQuad(cell.blurTex, cellRect.x, cellRect.y, cellRect.w, cellRect.h,
                       u0, v0, u1, v1, alpha);
    }

    // 2. Ken Burns transform (independent per cell)
    float kbScale = 1.0f;
    float kbPanX = 0.0f;
    float kbPanY = 0.0f;
    if (f.kenBurns && f.kenBurnsDurationSec > 0.0f) {
      float p = easeInOutCubic(f.kbElapsedSec / f.kenBurnsDurationSec);
      if (cell.kbVariant == 0) {
        kbScale = 1.0f + 0.10f * p;
        kbPanX = -0.018f * p * cellRect.w;
        kbPanY = -0.010f * p * cellRect.h;
      } else {
        kbScale = 1.10f - 0.10f * p;
        kbPanX = (0.018f * (1.0f - p)) * cellRect.w;
        kbPanY = (-0.010f + 0.020f * p) * cellRect.h;
      }
    }

    // 3. Foreground photo (contain for fit-blur/fit-black, cover for fill)
    float cellAr = cellRect.w / std::max(1.0f, cellRect.h);
    float imgAr = static_cast<float>(cell.mainW) / std::max(1.0f, static_cast<float>(cell.mainH));
    float dw = cellRect.w;
    float dh = cellRect.h;
    float u0 = 0.0f, v0 = 0.0f, u1 = 1.0f, v1 = 1.0f;

    if (f.fitMode == FitMode::Fill) {
      if (imgAr > cellAr) {
        float crop = cellAr / imgAr;
        u0 = (1.0f - crop) * 0.5f;
        u1 = 1.0f - u0;
      } else {
        float crop = imgAr / cellAr;
        v0 = (1.0f - crop) * 0.5f;
        v1 = 1.0f - v0;
      }
    } else {
      if (imgAr > cellAr) {
        dh = cellRect.w / imgAr;
      } else {
        dw = cellRect.h * imgAr;
      }
    }

    float scaledW = dw * kbScale;
    float scaledH = dh * kbScale;
    float dx = cellRect.x + (cellRect.w - scaledW) * 0.5f + kbPanX;
    float dy = cellRect.y + (cellRect.h - scaledH) * 0.5f + kbPanY;
    drawTexturedQuad(cell.mainTex, dx, dy, scaledW, scaledH, u0, v0, u1, v1, alpha);
  }
  glDisable(GL_SCISSOR_TEST);
}

void GlRenderer::render() {
  glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
  glClear(GL_COLOR_BUFFER_BIT);

  if (!hasCurrent_) return;

  if (!transitioning_ || !hasPrevious_) {
    renderGpuFrame(current_, 0.0f, 1.0f, 1.0f);
    return;
  }

  float p = easeOutCubic(transitionProgress());
  float sw = static_cast<float>(screenW_);

  switch (activeTransition_) {
    case TransitionType::Slide:
      renderGpuFrame(previous_, -0.35f * p * sw, 1.0f, 1.0f - 0.65f * p);
      renderGpuFrame(current_, (1.0f - p) * sw, 1.0f, 1.0f);
      break;
    case TransitionType::Push:
      renderGpuFrame(previous_, -p * sw, 1.0f, 1.0f);
      renderGpuFrame(current_, (1.0f - p) * sw, 1.0f, 1.0f);
      break;
    case TransitionType::CrossZoom:
      renderGpuFrame(previous_, 0.0f, 1.0f - 0.12f * p, 1.0f - p);
      renderGpuFrame(current_, 0.0f, 1.18f - 0.18f * p, p);
      break;
    case TransitionType::Fade:
    case TransitionType::Cut:
    case TransitionType::Random:
    default:
      renderGpuFrame(previous_, 0.0f, 1.0f - 0.02f * p, 1.0f - p);
      renderGpuFrame(current_, 0.0f, 1.04f - 0.04f * p, p);
      break;
  }
}

}  // namespace lgs

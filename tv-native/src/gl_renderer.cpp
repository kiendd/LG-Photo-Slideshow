#include "focal_analyzer.hpp"
#include "gl_renderer.hpp"

#include <algorithm>
#include <cmath>
#include <cstdio>

namespace lgs {
namespace {

#ifdef __APPLE__
#define LGS_GL_PRECISION ""
#else
#define LGS_GL_PRECISION "precision mediump float;\n"
#endif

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
    LGS_GL_PRECISION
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
    LGS_GL_PRECISION
    "uniform vec4 uColor;\n"
    "void main() {\n"
    "  gl_FragColor = uColor;\n"
    "}\n";

const char* kTransVertexShader =
    "attribute vec2 aPos;\n"
    "attribute vec2 aUv;\n"
    "varying vec2 vUv;\n"
    "void main() {\n"
    "  gl_Position = vec4(aPos, 0.0, 1.0);\n"
    "  vUv = aUv;\n"
    "}\n";

// Single GLES 2.0 / OpenGL 2.1 fragment shader covering all 14 animated transitions
// uMode: 0=fade, 1=fade-black, 2=slide, 3=slide-vertical, 4=push, 5=cross-zoom,
//        6=wipe-horizontal, 7=wipe-diagonal, 8=curtain-split, 9=iris-circle,
//        10=blinds, 11=flip-3d, 12=cube-3d, 13=blur-dissolve
const char* kTransFragmentShader =
    LGS_GL_PRECISION
    "uniform sampler2D uPrev;\n"
    "uniform sampler2D uCurr;\n"
    "uniform float uProgress;\n"
    "uniform float uMode;\n"
    "uniform float uAspect;\n"
    "varying vec2 vUv;\n"
    "vec4 sampleFbo(sampler2D s, vec2 uv) {\n"
    "  return texture2D(s, vec2(uv.x, 1.0 - uv.y));\n"
    "}\n"
    "vec4 sampleBlur9(sampler2D s, vec2 uv, float r) {\n"
    "  vec4 acc = sampleFbo(s, uv) * 0.24;\n"
    "  acc += sampleFbo(s, clamp(uv + vec2( r, 0.0), 0.0, 1.0)) * 0.11;\n"
    "  acc += sampleFbo(s, clamp(uv + vec2(-r, 0.0), 0.0, 1.0)) * 0.11;\n"
    "  acc += sampleFbo(s, clamp(uv + vec2(0.0,  r * uAspect), 0.0, 1.0)) * 0.11;\n"
    "  acc += sampleFbo(s, clamp(uv + vec2(0.0, -r * uAspect), 0.0, 1.0)) * 0.11;\n"
    "  acc += sampleFbo(s, clamp(uv + vec2( r,  r * uAspect) * 0.7, 0.0, 1.0)) * 0.08;\n"
    "  acc += sampleFbo(s, clamp(uv + vec2(-r,  r * uAspect) * 0.7, 0.0, 1.0)) * 0.08;\n"
    "  acc += sampleFbo(s, clamp(uv + vec2( r, -r * uAspect) * 0.7, 0.0, 1.0)) * 0.08;\n"
    "  acc += sampleFbo(s, clamp(uv + vec2(-r, -r * uAspect) * 0.7, 0.0, 1.0)) * 0.08;\n"
    "  return acc;\n"
    "}\n"
    "void main() {\n"
    "  float p = clamp(uProgress, 0.0, 1.0);\n"
    "  vec2 uv = vUv;\n"
    "  if (uMode < 0.5) {\n"
    "    vec2 pUv = (uv - 0.5) / (1.0 - 0.02 * p) + 0.5;\n"
    "    vec2 cUv = (uv - 0.5) / (1.04 - 0.04 * p) + 0.5;\n"
    "    gl_FragColor = mix(sampleFbo(uPrev, clamp(pUv, 0.0, 1.0)), sampleFbo(uCurr, clamp(cUv, 0.0, 1.0)), p);\n"
    "  } else if (uMode < 1.5) {\n"
    "    if (p < 0.5) {\n"
    "      float k = 1.0 - p * 2.0;\n"
    "      gl_FragColor = vec4(sampleFbo(uPrev, uv).rgb * k, 1.0);\n"
    "    } else {\n"
    "      float k = (p - 0.5) * 2.0;\n"
    "      gl_FragColor = vec4(sampleFbo(uCurr, uv).rgb * k, 1.0);\n"
    "    }\n"
    "  } else if (uMode < 2.5) {\n"
    "    float edge = 1.0 - p;\n"
    "    if (uv.x >= edge) {\n"
    "      gl_FragColor = sampleFbo(uCurr, vec2(uv.x - edge, uv.y));\n"
    "    } else {\n"
    "      float px = clamp(uv.x + 0.35 * p, 0.0, 1.0);\n"
    "      gl_FragColor = vec4(sampleFbo(uPrev, vec2(px, uv.y)).rgb * (1.0 - 0.45 * p), 1.0);\n"
    "    }\n"
    "  } else if (uMode < 3.5) {\n"
    "    float edge = 1.0 - p;\n"
    "    if (uv.y >= edge) {\n"
    "      gl_FragColor = sampleFbo(uCurr, vec2(uv.x, uv.y - edge));\n"
    "    } else {\n"
    "      float py = clamp(uv.y + 0.30 * p, 0.0, 1.0);\n"
    "      gl_FragColor = vec4(sampleFbo(uPrev, vec2(uv.x, py)).rgb * (1.0 - 0.40 * p), 1.0);\n"
    "    }\n"
    "  } else if (uMode < 4.5) {\n"
    "    float x = uv.x + p;\n"
    "    if (x < 1.0) {\n"
    "      gl_FragColor = sampleFbo(uPrev, vec2(x, uv.y));\n"
    "    } else {\n"
    "      gl_FragColor = sampleFbo(uCurr, vec2(x - 1.0, uv.y));\n"
    "    }\n"
    "  } else if (uMode < 5.5) {\n"
    "    vec2 pUv = clamp((uv - 0.5) / (1.0 - 0.12 * p) + 0.5, 0.0, 1.0);\n"
    "    vec2 cUv = clamp((uv - 0.5) / (1.18 - 0.18 * p) + 0.5, 0.0, 1.0);\n"
    "    gl_FragColor = mix(sampleFbo(uPrev, pUv), sampleFbo(uCurr, cUv), p);\n"
    "  } else if (uMode < 6.5) {\n"
    "    float m = smoothstep(p - 0.05, p + 0.05, uv.x);\n"
    "    gl_FragColor = mix(sampleFbo(uCurr, uv), sampleFbo(uPrev, uv), m);\n"
    "  } else if (uMode < 7.5) {\n"
    "    float d = (uv.x + uv.y) * 0.5;\n"
    "    float m = smoothstep(p - 0.06, p + 0.06, d);\n"
    "    gl_FragColor = mix(sampleFbo(uCurr, uv), sampleFbo(uPrev, uv), m);\n"
    "  } else if (uMode < 8.5) {\n"
    "    float d = abs(uv.x - 0.5) * 2.0;\n"
    "    float m = smoothstep(p - 0.04, p + 0.04, d);\n"
    "    gl_FragColor = mix(sampleFbo(uCurr, uv), sampleFbo(uPrev, uv), m);\n"
    "  } else if (uMode < 9.5) {\n"
    "    vec2 centered = (uv - 0.5) * vec2(uAspect, 1.0);\n"
    "    float dist = length(centered);\n"
    "    float maxR = length(vec2(uAspect * 0.5, 0.5)) * 1.05;\n"
    "    float m = smoothstep(p * maxR - 0.04, p * maxR + 0.04, dist);\n"
    "    gl_FragColor = mix(sampleFbo(uCurr, uv), sampleFbo(uPrev, uv), m);\n"
    "  } else if (uMode < 10.5) {\n"
    "    float f = fract(uv.x * 8.0);\n"
    "    float m = smoothstep(p - 0.04, p + 0.04, f);\n"
    "    gl_FragColor = mix(sampleFbo(uCurr, uv), sampleFbo(uPrev, uv), m);\n"
    "  } else if (uMode < 11.5) {\n"
    "    float ang = p * 3.14159265;\n"
    "    float c = abs(cos(ang));\n"
    "    if (c < 0.02) {\n"
    "      gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);\n"
    "    } else {\n"
    "      float nx = (uv.x - 0.5) / c + 0.5;\n"
    "      float ny = (uv.y - 0.5) / (1.0 - (1.0 - c) * 0.14 * (uv.x - 0.5) * 2.0) + 0.5;\n"
    "      if (nx < 0.0 || nx > 1.0 || ny < 0.0 || ny > 1.0) {\n"
    "        gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);\n"
    "      } else {\n"
    "        vec4 col = (p < 0.5) ? sampleFbo(uPrev, vec2(nx, ny)) : sampleFbo(uCurr, vec2(nx, ny));\n"
    "        gl_FragColor = vec4(col.rgb * (0.35 + 0.65 * c), 1.0);\n"
    "      }\n"
    "    }\n"
    "  } else if (uMode < 12.5) {\n"
    "    float split = 1.0 - p;\n"
    "    if (uv.x < split) {\n"
    "      float u = uv.x / max(0.001, split);\n"
    "      float s = mix(1.0, 0.84, p * u);\n"
    "      float ny = (uv.y - 0.5) / s + 0.5;\n"
    "      if (ny < 0.0 || ny > 1.0) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);\n"
    "      else gl_FragColor = vec4(sampleFbo(uPrev, vec2(u, ny)).rgb * mix(1.0, 0.45, p), 1.0);\n"
    "    } else {\n"
    "      float u = (uv.x - split) / max(0.001, p);\n"
    "      float s = mix(0.84, 1.0, p + (1.0 - p) * (1.0 - u));\n"
    "      float ny = (uv.y - 0.5) / s + 0.5;\n"
    "      if (ny < 0.0 || ny > 1.0) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);\n"
    "      else gl_FragColor = vec4(sampleFbo(uCurr, vec2(u, ny)).rgb * mix(0.45, 1.0, p), 1.0);\n"
    "    }\n"
    "  } else {\n"
    "    float blurAmt = sin(p * 3.14159265) * 0.018;\n"
    "    gl_FragColor = mix(sampleBlur9(uPrev, uv, blurAmt), sampleBlur9(uCurr, uv, blurAmt), p);\n"
    "  }\n"
    "}\n";

float easeOutCubic(float t) {
  float inv = 1.0f - std::max(0.0f, std::min(1.0f, t));
  return 1.0f - inv * inv * inv;
}

float easeInOutCubic(float t) {
  float x = std::max(0.0f, std::min(1.0f, t));
  return x < 0.5f ? 4.0f * x * x * x : 1.0f - std::pow(-2.0f * x + 2.0f, 3.0f) * 0.5f;
}

int transitionModeIndex(TransitionType t) {
  switch (t) {
    case TransitionType::Fade: return 0;
    case TransitionType::FadeBlack: return 1;
    case TransitionType::Slide: return 2;
    case TransitionType::SlideVertical: return 3;
    case TransitionType::Push: return 4;
    case TransitionType::CrossZoom: return 5;
    case TransitionType::WipeHorizontal: return 6;
    case TransitionType::WipeDiagonal: return 7;
    case TransitionType::CurtainSplit: return 8;
    case TransitionType::IrisCircle: return 9;
    case TransitionType::Blinds: return 10;
    case TransitionType::Flip3D: return 11;
    case TransitionType::Cube3D: return 12;
    case TransitionType::BlurDissolve: return 13;
    case TransitionType::Cut:
    case TransitionType::Random:
    default: return 0;
  }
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
    char log[1024];
    GLsizei logLen = 0;
    glGetShaderInfoLog(sh, static_cast<GLsizei>(sizeof(log)), &logLen, log);
    if (logLen > 0) {
      std::fprintf(stderr, "Shader compile error: %s\n", log);
    }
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
  texProgram_ = linkProgram(kTexVertexShader, kTexFragmentShader);
  solidProgram_ = linkProgram(kSolidVertexShader, kSolidFragmentShader);
  transProgram_ = linkProgram(kTransVertexShader, kTransFragmentShader);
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

  if (transProgram_) {
    transLocPos_ = glGetAttribLocation(transProgram_, "aPos");
    transLocUv_ = glGetAttribLocation(transProgram_, "aUv");
    transLocPrev_ = glGetUniformLocation(transProgram_, "uPrev");
    transLocCurr_ = glGetUniformLocation(transProgram_, "uCurr");
    transLocProgress_ = glGetUniformLocation(transProgram_, "uProgress");
    transLocMode_ = glGetUniformLocation(transProgram_, "uMode");
    transLocAspect_ = glGetUniformLocation(transProgram_, "uAspect");
  }

  setViewport(screenW, screenH);
  glEnable(GL_BLEND);
  glBlendFunc(GL_SRC_ALPHA, GL_ONE_MINUS_SRC_ALPHA);
  glDisable(GL_DEPTH_TEST);
  return true;
}

void GlRenderer::createTransitionFbos() {
  destroyTransitionFbos();
  if (!transProgram_ || screenW_ <= 0 || screenH_ <= 0) return;

  auto makeOne = [&](GLuint& fbo, GLuint& tex) -> bool {
    glGenTextures(1, &tex);
    glBindTexture(GL_TEXTURE_2D, tex);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
    glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
    glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, screenW_, screenH_, 0, GL_RGBA, GL_UNSIGNED_BYTE, nullptr);

    glGenFramebuffers(1, &fbo);
    glBindFramebuffer(GL_FRAMEBUFFER, fbo);
    glFramebufferTexture2D(GL_FRAMEBUFFER, GL_COLOR_ATTACHMENT0, GL_TEXTURE_2D, tex, 0);
    GLenum status = glCheckFramebufferStatus(GL_FRAMEBUFFER);
    glBindFramebuffer(GL_FRAMEBUFFER, 0);
    return status == GL_FRAMEBUFFER_COMPLETE;
  };

  bool ok1 = makeOne(prevFbo_, prevFboTex_);
  bool ok2 = ok1 && makeOne(currFbo_, currFboTex_);
  fboReady_ = ok1 && ok2;
  if (!fboReady_) {
    destroyTransitionFbos();
  }
}

void GlRenderer::destroyTransitionFbos() {
  if (prevFbo_) { glDeleteFramebuffers(1, &prevFbo_); prevFbo_ = 0; }
  if (prevFboTex_) { glDeleteTextures(1, &prevFboTex_); prevFboTex_ = 0; }
  if (currFbo_) { glDeleteFramebuffers(1, &currFbo_); currFbo_ = 0; }
  if (currFboTex_) { glDeleteTextures(1, &currFboTex_); currFboTex_ = 0; }
  fboReady_ = false;
}

void GlRenderer::setViewport(int screenW, int screenH) {
  screenW_ = std::max(1, screenW);
  screenH_ = std::max(1, screenH);
  glViewport(0, 0, screenW_, screenH_);
  createTransitionFbos();
}

void GlRenderer::shutdown() {
  destroyTextureCell(swappingPrevCell_);
  swappingCellIndex_ = -1;
  destroyGpuFrame(current_);
  destroyGpuFrame(previous_);
  hasCurrent_ = false;
  hasPrevious_ = false;
  destroyTransitionFbos();
  if (transProgram_) {
    glDeleteProgram(transProgram_);
    transProgram_ = 0;
  }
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

void GlRenderer::updateOrCreateLiveTexture(TextureCell& cell, const DecodedImage& img) {
  if (!img.valid()) return;
  glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
  if (cell.liveTex && cell.liveW == img.width && cell.liveH == img.height) {
    glBindTexture(GL_TEXTURE_2D, cell.liveTex);
    glTexSubImage2D(GL_TEXTURE_2D, 0, 0, 0, img.width, img.height,
                    GL_RGBA, GL_UNSIGNED_BYTE, img.rgba.data());
    return;
  }
  if (cell.liveTex) {
    glDeleteTextures(1, &cell.liveTex);
    cell.liveTex = 0;
  }
  cell.liveTex = uploadTexture(img);
  cell.liveW = img.width;
  cell.liveH = img.height;
}

void GlRenderer::releaseCellLive(TextureCell& cell) {
  if (cell.liveTex) {
    glDeleteTextures(1, &cell.liveTex);
    cell.liveTex = 0;
  }
  cell.liveW = 0;
  cell.liveH = 0;
  cell.liveClip.reset();
  cell.liveElapsedSec = 0.0f;
  cell.liveLastFrame = -1;
}

void GlRenderer::destroyTextureCell(TextureCell& cell) {
  releaseCellLive(cell);
  if (cell.mainTex) {
    glDeleteTextures(1, &cell.mainTex);
    cell.mainTex = 0;
  }
  if (cell.blurTex) {
    glDeleteTextures(1, &cell.blurTex);
    cell.blurTex = 0;
  }
  cell.mainW = 0;
  cell.mainH = 0;
  cell.blurW = 0;
  cell.blurH = 0;
  cell.kbElapsedSec = 0.0f;
}

void GlRenderer::destroyGpuFrame(GpuFrame& f) {
  for (auto& cell : f.cells) {
    destroyTextureCell(cell);
  }
  f.cells.clear();
}

void GlRenderer::commitFrame(const std::shared_ptr<DecodedFrame>& decoded,
                             const Settings& settings,
                             float frameDurationSec,
                             TransitionType resolvedTransition,
                             float resolvedTransDurationSec,
                             const std::vector<int>& cellKbVariants,
                             bool immediate) {
  if (!decoded) return;

  destroyTextureCell(swappingPrevCell_);
  swappingCellIndex_ = -1;

  GpuFrame next;
  next.layout = decoded->frame.layout;
  next.fitMode = decoded->fitMode;
  next.gapPx = static_cast<float>(gapSizeToPx(settings.gapSize));
  bool ultraSmooth = settings.performanceMode == PerformanceMode::UltraSmooth;
  next.kenBurns = ultraSmooth ? false : (settings.kenBurns && settings.kenBurnsMode != KenBurnsMode::Off);
  next.kenBurnsDurationSec = std::max(4.0f, frameDurationSec + 2.0f);
  next.kbElapsedSec = 0.0f;

  for (size_t i = 0; i < decoded->cells.size(); ++i) {
    const auto& src = decoded->cells[i];
    if (!src.main.valid()) continue;
    TextureCell tc;
    tc.photoId = src.photoId;
    tc.mainTex = uploadTexture(src.main);
    tc.mainW = src.main.width;
    tc.mainH = src.main.height;
    if (src.blur.valid()) {
      tc.blurTex = uploadTexture(src.blur);
      tc.blurW = src.blur.width;
      tc.blurH = src.blur.height;
    }
    tc.kbVariant = (i < cellKbVariants.size() && cellKbVariants[i] >= 0)
                       ? cellKbVariants[i]
                       : static_cast<int>(i % 6);
    tc.kbElapsedSec = 0.0f;
    tc.focal = src.focal;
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

  float clampedDur = std::max(0.5f, std::min(2.0f, resolvedTransDurationSec));
  bool animate = hasCurrent_ && !immediate && t != TransitionType::Cut && clampedDur > 0.05f;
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

  destroyGpuFrame(previous_);
  previous_ = std::move(current_);
  hasPrevious_ = true;
  current_ = std::move(next);
  hasCurrent_ = true;

  transitioning_ = true;
  activeTransition_ = t;
  transitionElapsedSec_ = 0.0f;
  transitionDurationSec_ = clampedDur;
}

void GlRenderer::commitCellSwap(size_t cellIdx,
                                const DecodedCell& newCell,
                                const Settings& settings,
                                float frameDurationSec,
                                TransitionType resolvedTransition,
                                float resolvedTransDurationSec,
                                int kbVariant,
                                bool immediate) {
  if (!hasCurrent_ || cellIdx >= current_.cells.size() || !newCell.main.valid()) return;

  destroyTextureCell(swappingPrevCell_);
  destroyGpuFrame(previous_);
  hasPrevious_ = false;

  swappingPrevCell_ = current_.cells[cellIdx];
  TextureCell replacement;
  replacement.photoId = newCell.photoId;
  replacement.mainTex = uploadTexture(newCell.main);
  replacement.mainW = newCell.main.width;
  replacement.mainH = newCell.main.height;
  if (newCell.blur.valid()) {
    replacement.blurTex = uploadTexture(newCell.blur);
    replacement.blurW = newCell.blur.width;
    replacement.blurH = newCell.blur.height;
  }
  replacement.kbVariant = kbVariant >= 0 ? kbVariant : static_cast<int>(cellIdx % 6);
  replacement.kbElapsedSec = 0.0f;
  replacement.focal = newCell.focal;
  current_.cells[cellIdx] = replacement;

  bool ultraSmooth = settings.performanceMode == PerformanceMode::UltraSmooth;
  current_.kenBurns =
      ultraSmooth ? false : (settings.kenBurns && settings.kenBurnsMode != KenBurnsMode::Off);
  current_.kenBurnsDurationSec = std::max(4.0f, frameDurationSec + 2.0f);

  TransitionType t = ultraSmooth
                         ? (resolvedTransition == TransitionType::Cut ? TransitionType::Cut
                                                                      : TransitionType::Fade)
                         : resolvedTransition;
  float clampedDur = std::max(0.5f, std::min(2.0f, resolvedTransDurationSec));
  bool animate = !immediate && t != TransitionType::Cut && clampedDur > 0.05f && fboReady_ && transProgram_;
  if (!animate) {
    destroyTextureCell(swappingPrevCell_);
    swappingCellIndex_ = -1;
    transitioning_ = false;
    transitionElapsedSec_ = 0.0f;
    return;
  }

  swappingCellIndex_ = static_cast<int>(cellIdx);
  transitioning_ = true;
  activeTransition_ = t;
  transitionElapsedSec_ = 0.0f;
  transitionDurationSec_ = clampedDur;
}

void GlRenderer::attachLiveClip(size_t cellIdx, const std::shared_ptr<DecodedLiveClip>& clip) {
  if (!hasCurrent_ || !clip || clip->frames.empty()) return;
  if (cellIdx >= current_.cells.size()) return;
  auto& cell = current_.cells[cellIdx];
  if (cell.liveFinished) return;
  cell.liveClip = clip;
  cell.liveElapsedSec = 0.0f;
  cell.liveLastFrame = -1;
}

void GlRenderer::applyLiveSettings(const Settings& settings, float frameDurationSec) {
  if (!hasCurrent_) return;
  current_.fitMode = settings.fitMode;
  current_.gapPx = static_cast<float>(gapSizeToPx(settings.gapSize));
  bool ultraSmooth = settings.performanceMode == PerformanceMode::UltraSmooth;
  current_.kenBurns =
      ultraSmooth ? false : (settings.kenBurns && settings.kenBurnsMode != KenBurnsMode::Off);
  current_.kenBurnsDurationSec = std::max(4.0f, frameDurationSec + 2.0f);
  if (!settings.livePhotoEnabled) {
    for (auto& cell : current_.cells) {
      if (cell.liveClip || cell.liveTex) {
        releaseCellLive(cell);
      }
    }
  }
}

bool GlRenderer::currentNeedsBlur() const {
  if (!hasCurrent_ || current_.fitMode != FitMode::FitBlur) return false;
  for (const auto& cell : current_.cells) {
    if (cell.blurTex == 0) return true;
  }
  return false;
}

void GlRenderer::update(float dtSec, bool paused) {
  if (transitioning_) {
    transitionElapsedSec_ += dtSec;
    if (transitionElapsedSec_ >= transitionDurationSec_) {
      transitioning_ = false;
      transitionElapsedSec_ = transitionDurationSec_;
      destroyGpuFrame(previous_);
      hasPrevious_ = false;
      destroyTextureCell(swappingPrevCell_);
      swappingCellIndex_ = -1;
    }
    return;
  }

  if (!hasCurrent_ || paused) return;

  bool anyLivePlaying = false;
  for (auto& cell : current_.cells) {
    if (!cell.liveClip || cell.liveFinished) continue;
    anyLivePlaying = true;
    cell.liveElapsedSec += dtSec;
    int idx = static_cast<int>(std::floor(cell.liveElapsedSec * cell.liveClip->fps));
    if (idx >= static_cast<int>(cell.liveClip->frames.size())) {
      cell.liveFinished = true;
      releaseCellLive(cell);
      continue;
    }
    if (idx != cell.liveLastFrame) {
      cell.liveLastFrame = idx;
      updateOrCreateLiveTexture(cell, cell.liveClip->frames[static_cast<size_t>(idx)]);
    }
  }

  // Advance Ken Burns per cell once transition completes (hold gently while Live Photo plays)
  if (!anyLivePlaying && current_.kenBurns) {
    current_.kbElapsedSec = std::min(current_.kenBurnsDurationSec, current_.kbElapsedSec + dtSec);
    for (auto& cell : current_.cells) {
      cell.kbElapsedSec = std::min(current_.kenBurnsDurationSec, cell.kbElapsedSec + dtSec);
    }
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

void GlRenderer::renderCellQuad(const TextureCell& cell,
                                const Rect& cellRect,
                                FitMode fitMode,
                                bool kenBurns,
                                float kbDurationSec,
                                float alpha,
                                float vpW,
                                float vpH) {
  auto drawQuadVp = [&](GLuint tex, float x, float y, float w, float h,
                        float u0, float v0, float u1, float v1) {
    if (!texProgram_ || !tex || w <= 0.0f || h <= 0.0f) return;
    const float verts[] = {x, y, x + w, y, x, y + h, x + w, y + h};
    const float uvs[] = {u0, v0, u1, v0, u0, v1, u1, v1};
    glUseProgram(texProgram_);
    glActiveTexture(GL_TEXTURE0);
    glBindTexture(GL_TEXTURE_2D, tex);
    glUniform1i(texLocSampler_, 0);
    glUniform2f(texLocViewport_, vpW, vpH);
    glUniform4f(texLocColor_, 1.0f, 1.0f, 1.0f, alpha);
    glUniform1f(texLocIsMask_, 0.0f);
    glEnableVertexAttribArray(static_cast<GLuint>(texLocPos_));
    glEnableVertexAttribArray(static_cast<GLuint>(texLocUv_));
    glVertexAttribPointer(static_cast<GLuint>(texLocPos_), 2, GL_FLOAT, GL_FALSE, 0, verts);
    glVertexAttribPointer(static_cast<GLuint>(texLocUv_), 2, GL_FLOAT, GL_FALSE, 0, uvs);
    glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
    glDisableVertexAttribArray(static_cast<GLuint>(texLocPos_));
    glDisableVertexAttribArray(static_cast<GLuint>(texLocUv_));
  };

  if (fitMode == FitMode::FitBlur && cell.blurTex) {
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
    drawQuadVp(cell.blurTex, cellRect.x, cellRect.y, cellRect.w, cellRect.h, u0, v0, u1, v1);
  }

  const bool playingLive = (cell.liveTex != 0 && !cell.liveFinished);
  const GLuint fgTex = playingLive ? cell.liveTex : cell.mainTex;
  const int fgW = playingLive ? cell.liveW : cell.mainW;
  const int fgH = playingLive ? cell.liveH : cell.mainH;

  float kbScale = 1.0f;
  float kbPanX = 0.0f;
  float kbPanY = 0.0f;
  if (!playingLive && kenBurns && kbDurationSec > 0.0f) {
    float p = easeInOutCubic(std::max(0.0f, std::min(1.0f, cell.kbElapsedSec / kbDurationSec)));
    const int v = ((cell.kbVariant % 6) + 6) % 6;
    if (fitMode == FitMode::Fill) {
      // Overscan >= 1.08 guarantees zero exposed black edges across all 6 motion directions
      const float panVAmp = cell.focal.hasFaces ? 0.014f : 0.026f;
      switch (v) {
        case 0: kbScale = 1.08f + 0.10f * p; break;
        case 1: kbScale = 1.18f - 0.10f * p; break;
        case 2: kbScale = 1.14f; kbPanX = (-0.028f + 0.056f * p) * cellRect.w; break;
        case 3: kbScale = 1.14f; kbPanX = (0.028f - 0.056f * p) * cellRect.w; break;
        case 4: kbScale = 1.14f; kbPanY = (-panVAmp + 2.0f * panVAmp * p) * cellRect.h; break;
        case 5: kbScale = 1.14f; kbPanY = (panVAmp - 2.0f * panVAmp * p) * cellRect.h; break;
      }
    } else {
      switch (v) {
        case 0: kbScale = 1.00f + 0.08f * p; break;
        case 1: kbScale = 1.08f - 0.08f * p; break;
        case 2: kbScale = 1.06f; kbPanX = (-0.018f + 0.036f * p) * cellRect.w; break;
        case 3: kbScale = 1.06f; kbPanX = (0.018f - 0.036f * p) * cellRect.w; break;
        case 4: kbScale = 1.06f; kbPanY = (-0.018f + 0.036f * p) * cellRect.h; break;
        case 5: kbScale = 1.06f; kbPanY = (0.018f - 0.036f * p) * cellRect.h; break;
      }
    }
  }

  float cellAr = cellRect.w / std::max(1.0f, cellRect.h);
  float imgAr = static_cast<float>(fgW) / std::max(1.0f, static_cast<float>(fgH));
  float dw = cellRect.w;
  float dh = cellRect.h;
  float u0 = 0.0f, v0 = 0.0f, u1 = 1.0f, v1 = 1.0f;

  if (fitMode == FitMode::Fill) {
    UvRect uv = computeFillCropUv(fgW, fgH, cellRect.w, cellRect.h, cell.focal);
    u0 = uv.u0;
    v0 = uv.v0;
    u1 = uv.u1;
    v1 = uv.v1;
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
  drawQuadVp(fgTex, dx, dy, scaledW, scaledH, u0, v0, u1, v1);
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

  Rect full = xform({0.0f, 0.0f, sw, sh});
  drawSolidRect(full.x, full.y, full.w, full.h, 0.0f, 0.0f, 0.0f, alpha);

  glEnable(GL_SCISSOR_TEST);
  const size_t count = std::min(rects.size(), f.cells.size());
  for (size_t i = 0; i < count; ++i) {
    const Rect cellRect = xform(rects[i]);
    int sx = static_cast<int>(std::floor(cellRect.x));
    int sy = static_cast<int>(std::floor(sh - (cellRect.y + cellRect.h)));
    int swi = static_cast<int>(std::ceil(cellRect.w));
    int shi = static_cast<int>(std::ceil(cellRect.h));
    if (swi <= 0 || shi <= 0) continue;
    glScissor(sx, sy, swi, shi);
    renderCellQuad(f.cells[i], cellRect, f.fitMode, f.kenBurns, f.kenBurnsDurationSec, alpha, sw, sh);
  }
  glDisable(GL_SCISSOR_TEST);
}

void GlRenderer::renderCellSwapShader(float progress, const Rect& cellRect) {
  const float sw = static_cast<float>(screenW_);
  const float sh = static_cast<float>(screenH_);
  const Rect local{0.0f, 0.0f, cellRect.w, cellRect.h};

  // Render outgoing single cell into prevFbo_ using cell-local viewport
  glBindFramebuffer(GL_FRAMEBUFFER, prevFbo_);
  glViewport(0, 0, screenW_, screenH_);
  glDisable(GL_SCISSOR_TEST);
  glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
  glClear(GL_COLOR_BUFFER_BIT);
  renderCellQuad(swappingPrevCell_, local, current_.fitMode, current_.kenBurns,
                 current_.kenBurnsDurationSec, 1.0f, cellRect.w, cellRect.h);

  // Render incoming single cell into currFbo_ using cell-local viewport
  glBindFramebuffer(GL_FRAMEBUFFER, currFbo_);
  glViewport(0, 0, screenW_, screenH_);
  glDisable(GL_SCISSOR_TEST);
  glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
  glClear(GL_COLOR_BUFFER_BIT);
  renderCellQuad(current_.cells[static_cast<size_t>(swappingCellIndex_)], local,
                 current_.fitMode, current_.kenBurns, current_.kenBurnsDurationSec, 1.0f,
                 cellRect.w, cellRect.h);

  // Draw unchanged collage cells directly onto main framebuffer
  glBindFramebuffer(GL_FRAMEBUFFER, 0);
  glViewport(0, 0, screenW_, screenH_);
  glDisable(GL_SCISSOR_TEST);
  glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
  glClear(GL_COLOR_BUFFER_BIT);

  const auto rects = computeCellRects(current_.layout, sw, sh, current_.gapPx);
  const size_t count = std::min(rects.size(), current_.cells.size());
  glEnable(GL_SCISSOR_TEST);
  for (size_t i = 0; i < count; ++i) {
    if (static_cast<int>(i) == swappingCellIndex_) continue;
    const Rect r = rects[i];
    int sx = static_cast<int>(std::floor(r.x));
    int sy = static_cast<int>(std::floor(sh - (r.y + r.h)));
    int swi = static_cast<int>(std::ceil(r.w));
    int shi = static_cast<int>(std::ceil(r.h));
    if (swi <= 0 || shi <= 0) continue;
    glScissor(sx, sy, swi, shi);
    renderCellQuad(current_.cells[i], r, current_.fitMode, current_.kenBurns,
                   current_.kenBurnsDurationSec, 1.0f, sw, sh);
  }

  // Scissor transProgram_ strictly to swapping cellRect
  int csx = static_cast<int>(std::floor(cellRect.x));
  int csy = static_cast<int>(std::floor(sh - (cellRect.y + cellRect.h)));
  int csw = static_cast<int>(std::ceil(cellRect.w));
  int csh = static_cast<int>(std::ceil(cellRect.h));
  glScissor(csx, csy, std::max(1, csw), std::max(1, csh));

  float x0 = (cellRect.x / sw) * 2.0f - 1.0f;
  float x1 = ((cellRect.x + cellRect.w) / sw) * 2.0f - 1.0f;
  float y0 = 1.0f - (cellRect.y / sh) * 2.0f;
  float y1 = 1.0f - ((cellRect.y + cellRect.h) / sh) * 2.0f;
  const float verts[] = {x0, y0, x1, y0, x0, y1, x1, y1};
  const float uvs[] = {0.0f, 0.0f, 1.0f, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f};

  glUseProgram(transProgram_);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, prevFboTex_);
  glUniform1i(transLocPrev_, 0);
  glActiveTexture(GL_TEXTURE1);
  glBindTexture(GL_TEXTURE_2D, currFboTex_);
  glUniform1i(transLocCurr_, 1);
  glUniform1f(transLocProgress_, progress);
  glUniform1f(transLocMode_, static_cast<float>(transitionModeIndex(activeTransition_)));
  glUniform1f(transLocAspect_, cellRect.w / std::max(1.0f, cellRect.h));
  glEnableVertexAttribArray(static_cast<GLuint>(transLocPos_));
  glEnableVertexAttribArray(static_cast<GLuint>(transLocUv_));
  glVertexAttribPointer(static_cast<GLuint>(transLocPos_), 2, GL_FLOAT, GL_FALSE, 0, verts);
  glVertexAttribPointer(static_cast<GLuint>(transLocUv_), 2, GL_FLOAT, GL_FALSE, 0, uvs);
  glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
  glDisableVertexAttribArray(static_cast<GLuint>(transLocPos_));
  glDisableVertexAttribArray(static_cast<GLuint>(transLocUv_));
  glActiveTexture(GL_TEXTURE0);
  glDisable(GL_SCISSOR_TEST);
}

void GlRenderer::renderTransitionShader(float progress) {
  glBindFramebuffer(GL_FRAMEBUFFER, prevFbo_);
  glViewport(0, 0, screenW_, screenH_);
  glDisable(GL_SCISSOR_TEST);
  glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
  glClear(GL_COLOR_BUFFER_BIT);
  renderGpuFrame(previous_, 0.0f, 1.0f, 1.0f);

  glBindFramebuffer(GL_FRAMEBUFFER, currFbo_);
  glViewport(0, 0, screenW_, screenH_);
  glDisable(GL_SCISSOR_TEST);
  glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
  glClear(GL_COLOR_BUFFER_BIT);
  renderGpuFrame(current_, 0.0f, 1.0f, 1.0f);

  glBindFramebuffer(GL_FRAMEBUFFER, 0);
  glViewport(0, 0, screenW_, screenH_);
  glDisable(GL_SCISSOR_TEST);
  glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
  glClear(GL_COLOR_BUFFER_BIT);

  const float verts[] = {
      -1.0f,  1.0f,
       1.0f,  1.0f,
      -1.0f, -1.0f,
       1.0f, -1.0f,
  };
  const float uvs[] = {
      0.0f, 0.0f,
      1.0f, 0.0f,
      0.0f, 1.0f,
      1.0f, 1.0f,
  };

  glUseProgram(transProgram_);
  glActiveTexture(GL_TEXTURE0);
  glBindTexture(GL_TEXTURE_2D, prevFboTex_);
  glUniform1i(transLocPrev_, 0);
  glActiveTexture(GL_TEXTURE1);
  glBindTexture(GL_TEXTURE_2D, currFboTex_);
  glUniform1i(transLocCurr_, 1);
  glUniform1f(transLocProgress_, progress);
  glUniform1f(transLocMode_, static_cast<float>(transitionModeIndex(activeTransition_)));
  glUniform1f(transLocAspect_, static_cast<float>(screenW_) / std::max(1.0f, static_cast<float>(screenH_)));

  glEnableVertexAttribArray(static_cast<GLuint>(transLocPos_));
  glEnableVertexAttribArray(static_cast<GLuint>(transLocUv_));
  glVertexAttribPointer(static_cast<GLuint>(transLocPos_), 2, GL_FLOAT, GL_FALSE, 0, verts);
  glVertexAttribPointer(static_cast<GLuint>(transLocUv_), 2, GL_FLOAT, GL_FALSE, 0, uvs);
  glDrawArrays(GL_TRIANGLE_STRIP, 0, 4);
  glDisableVertexAttribArray(static_cast<GLuint>(transLocPos_));
  glDisableVertexAttribArray(static_cast<GLuint>(transLocUv_));
  glActiveTexture(GL_TEXTURE0);
}

void GlRenderer::render() {
  glClearColor(0.0f, 0.0f, 0.0f, 1.0f);
  glClear(GL_COLOR_BUFFER_BIT);

  if (!hasCurrent_) return;

  if (transitioning_ && swappingCellIndex_ >= 0 &&
      static_cast<size_t>(swappingCellIndex_) < current_.cells.size() && fboReady_ && transProgram_) {
    const auto rects = computeCellRects(current_.layout, static_cast<float>(screenW_),
                                        static_cast<float>(screenH_), current_.gapPx);
    if (static_cast<size_t>(swappingCellIndex_) < rects.size()) {
      float p = easeOutCubic(transitionProgress());
      renderCellSwapShader(p, rects[static_cast<size_t>(swappingCellIndex_)]);
      return;
    }
  }

  if (!transitioning_ || !hasPrevious_) {
    renderGpuFrame(current_, 0.0f, 1.0f, 1.0f);
    return;
  }

  float p = easeOutCubic(transitionProgress());
  if (fboReady_ && transProgram_) {
    renderTransitionShader(p);
    return;
  }

  // Fallback when FBO unavailable
  renderGpuFrame(previous_, 0.0f, 1.0f - 0.02f * p, 1.0f - p);
  renderGpuFrame(current_, 0.0f, 1.04f - 0.04f * p, p);
}

}  // namespace lgs

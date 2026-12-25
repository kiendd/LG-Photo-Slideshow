#include "text_renderer.hpp"

#include <algorithm>
#include <cmath>
#include <fstream>
#include <vector>

#include "qrcodegen.h"

#define STB_TRUETYPE_IMPLEMENTATION
#include "stb_truetype.h"

namespace lgs {
namespace {

std::vector<uint32_t> buildCodepointList() {
  std::vector<uint32_t> cps;
  // Basic ASCII
  for (uint32_t cp = 0x20; cp <= 0x7E; ++cp) cps.push_back(cp);
  // Latin-1 Supplement + Latin Extended-A + B (covers Đ/đ, ă, â, ê, ô, ơ, ư)
  for (uint32_t cp = 0x00A0; cp <= 0x01B0; ++cp) cps.push_back(cp);
  // Vietnamese Latin Extended Additional (all diacritics: ạ ả ấ ầ ẩ ẫ ậ ắ ằ ẳ ẵ ặ ẹ ... ự ỳ ỵ ỷ ỹ)
  for (uint32_t cp = 0x1EA0; cp <= 0x1EF9; ++cp) cps.push_back(cp);
  // Common punctuation used in overlay
  cps.push_back(0x2013);  // –
  cps.push_back(0x2014);  // —
  cps.push_back(0x2022);  // •
  cps.push_back(0x2026);  // …
  cps.push_back(0x2192);  // →
  return cps;
}

}  // namespace

TextRenderer::TextRenderer() = default;

TextRenderer::~TextRenderer() {
  shutdown();
}

void TextRenderer::shutdown() {
  if (atlasTex_) {
    glDeleteTextures(1, &atlasTex_);
    atlasTex_ = 0;
  }
  glyphs_.clear();
}

bool TextRenderer::init(const std::string& fontPath, float pixelHeight) {
  shutdown();
  std::ifstream in(fontPath, std::ios::binary | std::ios::ate);
  if (!in.is_open()) return false;
  auto sz = in.tellg();
  if (sz <= 0) return false;
  std::vector<unsigned char> ttf(static_cast<size_t>(sz));
  in.seekg(0, std::ios::beg);
  in.read(reinterpret_cast<char*>(ttf.data()), sz);

  stbtt_fontinfo font{};
  if (!stbtt_InitFont(&font, ttf.data(), 0)) return false;

  basePx_ = pixelHeight;
  float scale = stbtt_ScaleForPixelHeight(&font, basePx_);
  int ascent = 0, descent = 0, lineGap = 0;
  stbtt_GetFontVMetrics(&font, &ascent, &descent, &lineGap);
  ascent_ = static_cast<float>(ascent) * scale;
  lineHeight_ = static_cast<float>(ascent - descent + lineGap) * scale;

  std::vector<uint8_t> atlasRgba(static_cast<size_t>(atlasW_) * static_cast<size_t>(atlasH_) * 4u, 0);
  int penX = 2;
  int penY = 2;
  int rowH = 0;

  const auto cps = buildCodepointList();
  for (uint32_t cp : cps) {
    int glyphIdx = stbtt_FindGlyphIndex(&font, static_cast<int>(cp));
    if (glyphIdx == 0 && cp != ' ') continue;

    int adv = 0, lsb = 0;
    stbtt_GetGlyphHMetrics(&font, glyphIdx, &adv, &lsb);
    int w = 0, h = 0, xoff = 0, yoff = 0;
    unsigned char* bmp = stbtt_GetGlyphBitmap(&font, scale, scale, glyphIdx, &w, &h, &xoff, &yoff);

    if (penX + w + 2 >= atlasW_) {
      penX = 2;
      penY += rowH + 2;
      rowH = 0;
    }
    if (penY + h + 2 >= atlasH_) {
      if (bmp) stbtt_FreeBitmap(bmp, nullptr);
      break;
    }

    if (bmp && w > 0 && h > 0) {
      for (int y = 0; y < h; ++y) {
        for (int x = 0; x < w; ++x) {
          uint8_t a = bmp[y * w + x];
          size_t idx = (static_cast<size_t>(penY + y) * static_cast<size_t>(atlasW_) +
                        static_cast<size_t>(penX + x)) * 4u;
          atlasRgba[idx + 0] = 255;
          atlasRgba[idx + 1] = 255;
          atlasRgba[idx + 2] = 255;
          atlasRgba[idx + 3] = a;
        }
      }
      stbtt_FreeBitmap(bmp, nullptr);
    }

    GlyphInfo gi;
    gi.w = w;
    gi.h = h;
    gi.xoff = xoff;
    gi.yoff = yoff;
    gi.advance = static_cast<float>(adv) * scale;
    gi.u0 = static_cast<float>(penX) / static_cast<float>(atlasW_);
    gi.v0 = static_cast<float>(penY) / static_cast<float>(atlasH_);
    gi.u1 = static_cast<float>(penX + w) / static_cast<float>(atlasW_);
    gi.v1 = static_cast<float>(penY + h) / static_cast<float>(atlasH_);
    glyphs_[cp] = gi;

    penX += w + 2;
    rowH = std::max(rowH, h);
  }

  glGenTextures(1, &atlasTex_);
  glBindTexture(GL_TEXTURE_2D, atlasTex_);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_LINEAR);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, atlasW_, atlasH_, 0,
               GL_RGBA, GL_UNSIGNED_BYTE, atlasRgba.data());
  return true;
}

float TextRenderer::measureText(const std::string& utf8, float scale) const {
  float w = 0.0f;
  for (uint32_t cp : decodeUtf8(utf8)) {
    auto it = glyphs_.find(cp);
    if (it != glyphs_.end()) {
      w += it->second.advance * scale;
    } else {
      auto sp = glyphs_.find(' ');
      if (sp != glyphs_.end()) w += sp->second.advance * scale * 0.6f;
    }
  }
  return w;
}

void TextRenderer::drawText(GlRenderer& gl,
                            const std::string& utf8,
                            float x,
                            float y,
                            float scale,
                            float r,
                            float g,
                            float b,
                            float a) {
  if (!atlasTex_ || utf8.empty()) return;
  float cursorX = x;
  float baselineY = y + ascent_ * scale;

  for (uint32_t cp : decodeUtf8(utf8)) {
    auto it = glyphs_.find(cp);
    if (it == glyphs_.end()) {
      auto sp = glyphs_.find(' ');
      if (sp != glyphs_.end()) cursorX += sp->second.advance * scale * 0.6f;
      continue;
    }
    const auto& gi = it->second;
    if (gi.w > 0 && gi.h > 0) {
      float gx = cursorX + static_cast<float>(gi.xoff) * scale;
      float gy = baselineY + static_cast<float>(gi.yoff) * scale;
      float gw = static_cast<float>(gi.w) * scale;
      float gh = static_cast<float>(gi.h) * scale;
      // Subtle dark shadow for crisp legibility on bright photos
      gl.drawTexturedQuad(atlasTex_, gx + 1.5f, gy + 1.5f, gw, gh,
                          gi.u0, gi.v0, gi.u1, gi.v1, a * 0.7f, false, 0.0f, 0.0f, 0.0f);
      gl.drawTexturedQuad(atlasTex_, gx, gy, gw, gh,
                          gi.u0, gi.v0, gi.u1, gi.v1, a, false, r, g, b);
    }
    cursorX += gi.advance * scale;
  }
}

void TextRenderer::drawPillText(GlRenderer& gl,
                                const std::string& utf8,
                                float x,
                                float y,
                                float scale,
                                float padX,
                                float padY,
                                float bgR,
                                float bgG,
                                float bgB,
                                float bgA,
                                float fgR,
                                float fgG,
                                float fgB) {
  float tw = measureText(utf8, scale);
  float th = lineHeight_ * scale;
  gl.drawSolidRect(x, y, tw + 2.0f * padX, th + 2.0f * padY, bgR, bgG, bgB, bgA);
  drawText(gl, utf8, x + padX, y + padY, scale, fgR, fgG, fgB, 1.0f);
}

void TextRenderer::drawSplitOverlay(GlRenderer& gl,
                                    const OverlayData& data,
                                    const PixelShiftPosition& shift) {
  if (!data.visible) return;
  const float sw = static_cast<float>(gl.width());
  const float sh = static_cast<float>(gl.height());
  const float margin = 14.0f;

  if (!data.clockText.empty()) {
    float scale = 1.05f;
    float padX = 14.0f;
    float padY = 6.0f;
    float pw = measureText(data.clockText, scale) + 2.0f * padX;
    float ph = lineHeight_ * scale + 2.0f * padY;
    float x = shift.cornerRight ? (sw - margin - pw + shift.offsetX) : (margin + shift.offsetX);
    float y = sh - margin - ph + shift.offsetY;
    drawPillText(gl, data.clockText, x, y, scale, padX, padY, 0.0f, 0.0f, 0.0f, 0.56f);
  }

  if (!data.metaText.empty()) {
    float scale = 0.66f;
    float padX = 14.0f;
    float padY = 7.0f;
    float pw = measureText(data.metaText, scale) + 2.0f * padX;
    float ph = lineHeight_ * scale + 2.0f * padY;
    float x = shift.cornerRight ? (margin + shift.offsetX) : (sw - margin - pw + shift.offsetX);
    float y = sh - margin - ph + shift.offsetY;
    drawPillText(gl, data.metaText, x, y, scale, padX, padY, 0.0f, 0.0f, 0.0f, 0.56f,
                 0.95f, 0.96f, 0.98f);
  }
}

void TextRenderer::drawProgressBar(GlRenderer& gl, float progressRatio) {
  float sw = static_cast<float>(gl.width());
  float sh = static_cast<float>(gl.height());
  float clamped = std::max(0.0f, std::min(1.0f, progressRatio));
  gl.drawSolidRect(0.0f, sh - 4.0f, sw, 4.0f, 1.0f, 1.0f, 1.0f, 0.14f);
  gl.drawSolidRect(0.0f, sh - 4.0f, sw * clamped, 4.0f, 0.38f, 0.65f, 0.98f, 0.92f);
}

void TextRenderer::drawToast(GlRenderer& gl, const std::string& text, bool warning) {
  float sw = static_cast<float>(gl.width());
  float scale = 0.68f;
  float padX = 18.0f;
  float padY = 10.0f;
  float pw = measureText(text, scale) + 2.0f * padX;
  float x = sw - 28.0f - pw;
  float y = 24.0f;
  if (warning) {
    drawPillText(gl, text, x, y, scale, padX, padY, 0.70f, 0.32f, 0.04f, 0.92f);
  } else {
    drawPillText(gl, text, x, y, scale, padX, padY, 0.07f, 0.09f, 0.15f, 0.88f);
  }
}

void TextRenderer::drawLoadingPill(GlRenderer& gl, const std::string& text, float spinnerAngle) {
  float scale = 0.66f;
  float padX = 16.0f;
  float padY = 9.0f;
  float tw = measureText(text, scale);
  float th = lineHeight_ * scale;
  float x = 28.0f;
  float y = 24.0f;
  gl.drawSolidRect(x, y, tw + 2.0f * padX + 26.0f, th + 2.0f * padY, 0.07f, 0.09f, 0.15f, 0.86f);
  // Animated orbiting dot indicator
  float cx = x + padX + 8.0f;
  float cy = y + padY + th * 0.5f;
  float ox = std::cos(spinnerAngle) * 6.0f;
  float oy = std::sin(spinnerAngle) * 6.0f;
  gl.drawSolidRect(cx + ox - 3.5f, cy + oy - 3.5f, 7.0f, 7.0f, 0.38f, 0.65f, 0.98f, 1.0f);
  drawText(gl, text, x + padX + 26.0f, y + padY, scale, 0.95f, 0.96f, 0.98f, 1.0f);
}

void TextRenderer::drawFloatingButtons(GlRenderer& gl,
                                       int hoverIdx,
                                       std::vector<UiButton>& outButtons) {
  outButtons.clear();
  const float sw = static_cast<float>(gl.width());
  const float scale = 0.66f;
  const float padX = 20.0f;
  const float padY = 10.0f;
  const std::string labels[2] = {"Cài đặt (QR)", "Điều khiển"};
  float totalW = 0.0f;
  float widths[2];
  for (int i = 0; i < 2; ++i) {
    widths[i] = measureText(labels[i], scale) + 2.0f * padX;
    totalW += widths[i];
  }
  totalW += 12.0f;
  float x = sw - 28.0f - totalW;
  float y = 24.0f;
  float bh = lineHeight_ * scale + 2.0f * padY;

  for (int i = 0; i < 2; ++i) {
    bool active = (i == hoverIdx) || (i == 0);
    float br = active ? 0.15f : 0.09f;
    float bg = active ? 0.39f : 0.13f;
    float bb = active ? 0.92f : 0.21f;
    gl.drawSolidRect(x, y, widths[i], bh, br, bg, bb, 0.92f);
    drawText(gl, labels[i], x + padX, y + padY, scale, 0.98f, 0.98f, 0.99f, 1.0f);
    outButtons.push_back({i == 0 ? "qr" : "menu", labels[i], {x, y, widths[i], bh}, i == 0});
    x += widths[i] + 12.0f;
  }
}

void TextRenderer::drawQuickBar(GlRenderer& gl,
                                const std::vector<std::string>& labels,
                                int focusedIdx,
                                std::vector<UiButton>& outButtons) {
  outButtons.clear();
  if (labels.empty()) return;
  const float sw = static_cast<float>(gl.width());
  const float sh = static_cast<float>(gl.height());
  const float scale = 0.62f;
  const float padX = 18.0f;
  const float padY = 11.0f;
  const float gap = 10.0f;
  const float rowGap = 10.0f;
  const float bh = lineHeight_ * scale + 2.0f * padY;
  const float maxRowW = sw - 120.0f;

  std::vector<float> widths(labels.size());
  float singleRowW = 0.0f;
  for (size_t i = 0; i < labels.size(); ++i) {
    widths[i] = measureText(labels[i], scale) + 2.0f * padX;
    singleRowW += widths[i] + (i > 0 ? gap : 0.0f);
  }

  std::vector<std::vector<size_t>> rows;
  if (singleRowW <= maxRowW || labels.size() <= 4) {
    std::vector<size_t> all;
    for (size_t i = 0; i < labels.size(); ++i) all.push_back(i);
    rows.push_back(std::move(all));
  } else {
    size_t split = (labels.size() + 1) / 2;
    std::vector<size_t> r0, r1;
    for (size_t i = 0; i < split; ++i) r0.push_back(i);
    for (size_t i = split; i < labels.size(); ++i) r1.push_back(i);
    rows.push_back(std::move(r0));
    rows.push_back(std::move(r1));
  }

  float barW = 0.0f;
  std::vector<float> rowWidths(rows.size(), 0.0f);
  for (size_t r = 0; r < rows.size(); ++r) {
    for (size_t j = 0; j < rows[r].size(); ++j) {
      rowWidths[r] += widths[rows[r][j]] + (j > 0 ? gap : 0.0f);
    }
    barW = std::max(barW, rowWidths[r]);
  }

  float barPad = 16.0f;
  float totalBarW = barW + 2.0f * barPad;
  float totalBarH = static_cast<float>(rows.size()) * bh +
                    static_cast<float>(rows.size() - 1) * rowGap + 2.0f * barPad;
  float barX = (sw - totalBarW) * 0.5f;
  float barY = sh - totalBarH - 42.0f;
  gl.drawSolidRect(barX, barY, totalBarW, totalBarH, 0.05f, 0.07f, 0.12f, 0.94f);

  outButtons.resize(labels.size());
  for (size_t r = 0; r < rows.size(); ++r) {
    float x = barX + (totalBarW - rowWidths[r]) * 0.5f;
    float y = barY + barPad + static_cast<float>(r) * (bh + rowGap);
    for (size_t idx : rows[r]) {
      bool focused = (static_cast<int>(idx) == focusedIdx);
      if (focused) {
        gl.drawSolidRect(x - 3.0f, y - 3.0f, widths[idx] + 6.0f, bh + 6.0f,
                         0.38f, 0.65f, 0.98f, 0.95f);
        gl.drawSolidRect(x, y, widths[idx], bh, 0.11f, 0.31f, 0.85f, 1.0f);
      } else {
        gl.drawSolidRect(x, y, widths[idx], bh, 0.12f, 0.16f, 0.22f, 1.0f);
      }
      drawText(gl, labels[idx], x + padX, y + padY, scale, 0.98f, 0.98f, 0.99f, 1.0f);
      outButtons[idx] = {std::to_string(idx), labels[idx], {x, y, widths[idx], bh}, focused};
      x += widths[idx] + gap;
    }
  }
}

void TextRenderer::drawQrModal(GlRenderer& gl,
                               const std::string& configUrl,
                               GLuint qrTex,
                               UiButton& outClose) {
  const float sw = static_cast<float>(gl.width());
  const float sh = static_cast<float>(gl.height());
  gl.drawSolidRect(0.0f, 0.0f, sw, sh, 0.0f, 0.0f, 0.0f, 0.84f);

  float cardW = 680.0f;
  float cardH = 620.0f;
  float cx = (sw - cardW) * 0.5f;
  float cy = (sh - cardH) * 0.5f;
  gl.drawSolidRect(cx, cy, cardW, cardH, 0.07f, 0.09f, 0.15f, 0.98f);

  std::string title = "Cấu hình chi tiết bằng điện thoại";
  float tw = measureText(title, 0.95f);
  drawText(gl, title, cx + (cardW - tw) * 0.5f, cy + 28.0f, 0.95f, 0.98f, 0.98f, 0.99f);

  float qrSize = 340.0f;
  float qx = cx + (cardW - qrSize) * 0.5f;
  float qy = cy + 92.0f;
  gl.drawSolidRect(qx - 16.0f, qy - 16.0f, qrSize + 32.0f, qrSize + 32.0f, 1.0f, 1.0f, 1.0f, 1.0f);
  if (qrTex) {
    gl.drawTexturedQuad(qrTex, qx, qy, qrSize, qrSize, 0.0f, 0.0f, 1.0f, 1.0f, 1.0f);
  }

  float uw = measureText(configUrl, 0.82f);
  drawText(gl, configUrl, cx + (cardW - uw) * 0.5f, qy + qrSize + 36.0f, 0.82f, 0.58f, 0.77f, 0.99f);

  std::string closeLbl = "Đóng";
  float cw = measureText(closeLbl, 0.72f) + 56.0f;
  float ch = 52.0f;
  float bx = cx + (cardW - cw) * 0.5f;
  float by = cy + cardH - 76.0f;
  gl.drawSolidRect(bx, by, cw, ch, 0.15f, 0.39f, 0.92f, 1.0f);
  drawText(gl, closeLbl, bx + 28.0f, by + 11.0f, 0.72f, 1.0f, 1.0f, 1.0f);
  outClose = {"close", closeLbl, {bx, by, cw, ch}, true};
}

void TextRenderer::drawExitModal(GlRenderer& gl,
                                 int focusedIdx,
                                 std::vector<UiButton>& outButtons) {
  outButtons.clear();
  const float sw = static_cast<float>(gl.width());
  const float sh = static_cast<float>(gl.height());
  gl.drawSolidRect(0.0f, 0.0f, sw, sh, 0.0f, 0.0f, 0.0f, 0.82f);

  float cardW = 540.0f;
  float cardH = 220.0f;
  float cx = (sw - cardW) * 0.5f;
  float cy = (sh - cardH) * 0.5f;
  gl.drawSolidRect(cx, cy, cardW, cardH, 0.07f, 0.09f, 0.15f, 0.98f);

  std::string title = "Thoát LG Slideshow?";
  float tw = measureText(title, 1.0f);
  drawText(gl, title, cx + (cardW - tw) * 0.5f, cy + 40.0f, 1.0f, 0.98f, 0.98f, 0.99f);

  const std::string lbls[2] = {"Ở lại", "Thoát"};
  float bw = 160.0f;
  float bh = 58.0f;
  float startX = cx + (cardW - (bw * 2.0f + 28.0f)) * 0.5f;
  float by = cy + 126.0f;
  for (int i = 0; i < 2; ++i) {
    float bx = startX + static_cast<float>(i) * (bw + 28.0f);
    bool f = (i == focusedIdx);
    gl.drawSolidRect(bx, by, bw, bh, f ? 0.15f : 0.15f, f ? 0.39f : 0.18f, f ? 0.92f : 0.24f, 1.0f);
    float lw = measureText(lbls[i], 0.78f);
    drawText(gl, lbls[i], bx + (bw - lw) * 0.5f, by + 13.0f, 0.78f, 1.0f, 1.0f, 1.0f);
    outButtons.push_back({i == 0 ? "stay" : "exit", lbls[i], {bx, by, bw, bh}, f});
  }
}

void TextRenderer::drawSetupModal(GlRenderer& gl,
                                  const std::string& inputText,
                                  const std::string& statusText,
                                  bool searching,
                                  int focusedIdx,
                                  std::vector<UiButton>& outButtons) {
  outButtons.clear();
  const float sw = static_cast<float>(gl.width());
  const float sh = static_cast<float>(gl.height());
  gl.drawSolidRect(0.0f, 0.0f, sw, sh, 0.02f, 0.04f, 0.08f, 0.96f);

  float cardW = 780.0f;
  float cardH = 620.0f;
  float cx = (sw - cardW) * 0.5f;
  float cy = (sh - cardH) * 0.5f;
  gl.drawSolidRect(cx, cy, cardW, cardH, 0.07f, 0.09f, 0.15f, 1.0f);

  std::string title = "Kết nối Raspberry Pi Server";
  drawText(gl, title, cx + 44.0f, cy + 30.0f, 1.05f, 0.98f, 0.98f, 0.99f);
  drawText(gl, statusText, cx + 44.0f, cy + 84.0f, 0.65f, 0.65f, 0.74f, 0.85f);

  // Input box
  float ix = cx + 44.0f;
  float iy = cy + 128.0f;
  float iw = cardW - 88.0f;
  float ih = 64.0f;
  gl.drawSolidRect(ix, iy, iw, ih, 0.03f, 0.05f, 0.10f, 1.0f);
  std::string shown = inputText.empty() ? "192.168.1.x:3456" : inputText + "_";
  drawText(gl, shown, ix + 20.0f, iy + 15.0f, 0.85f,
           inputText.empty() ? 0.45f : 0.98f,
           inputText.empty() ? 0.50f : 0.98f,
           inputText.empty() ? 0.58f : 0.99f);

  if (searching) {
    drawText(gl, "Đang tự dò tìm trong mạng LAN...", ix, iy + 86.0f, 0.72f, 0.38f, 0.65f, 0.98f);
  }

  // Keypad grid (4 cols x 4 rows)
  const char* keys[16] = {
      "1", "2", "3", "Xoá",
      "4", "5", "6", ".",
      "7", "8", "9", ":",
      "0", "Dò LAN", "Xoá hết", "Kết nối"};
  const float gridY = cy + 236.0f;
  const float kw = (iw - 3.0f * 14.0f) / 4.0f;
  const float kh = 70.0f;
  for (int i = 0; i < 16; ++i) {
    int row = i / 4;
    int col = i % 4;
    float kx = ix + static_cast<float>(col) * (kw + 14.0f);
    float ky = gridY + static_cast<float>(row) * (kh + 14.0f);
    bool f = (i == focusedIdx);
    bool primary = (i == 15);
    if (f) {
      gl.drawSolidRect(kx - 3.0f, ky - 3.0f, kw + 6.0f, kh + 6.0f, 0.38f, 0.65f, 0.98f, 1.0f);
    }
    gl.drawSolidRect(kx, ky, kw, kh,
                     primary ? 0.15f : (f ? 0.14f : 0.12f),
                     primary ? 0.39f : (f ? 0.28f : 0.16f),
                     primary ? 0.92f : (f ? 0.52f : 0.22f),
                     1.0f);
    float lw = measureText(keys[i], 0.72f);
    drawText(gl, keys[i], kx + (kw - lw) * 0.5f, ky + 19.0f, 0.72f, 1.0f, 1.0f, 1.0f);
    outButtons.push_back({keys[i], keys[i], {kx, ky, kw, kh}, primary});
  }
}

void TextRenderer::drawEmptyState(GlRenderer& gl,
                                  const std::string& title,
                                  const std::string& subtitle) {
  const float sw = static_cast<float>(gl.width());
  const float sh = static_cast<float>(gl.height());
  gl.drawSolidRect(0.0f, 0.0f, sw, sh, 0.04f, 0.07f, 0.13f, 1.0f);
  float tw = measureText(title, 1.15f);
  drawText(gl, title, (sw - tw) * 0.5f, sh * 0.42f, 1.15f, 0.96f, 0.97f, 0.99f);
  float subw = measureText(subtitle, 0.75f);
  drawText(gl, subtitle, (sw - subw) * 0.5f, sh * 0.50f, 0.75f, 0.75f, 0.80f, 0.88f);
}

GLuint TextRenderer::buildQrTexture(const std::string& url, int scale) {
  uint8_t tempBuf[qrcodegen_BUFFER_LEN_MAX];
  uint8_t qrBuf[qrcodegen_BUFFER_LEN_MAX];
  if (!qrcodegen_encodeText(url.c_str(), tempBuf, qrBuf, qrcodegen_Ecc_LOW,
                            qrcodegen_VERSION_MIN, qrcodegen_VERSION_MAX,
                            qrcodegen_Mask_AUTO, true)) {
    return 0;
  }
  int size = qrcodegen_getSize(qrBuf);
  int dim = size * scale;
  std::vector<uint8_t> rgba(static_cast<size_t>(dim) * static_cast<size_t>(dim) * 4u, 255);
  for (int y = 0; y < size; ++y) {
    for (int x = 0; x < size; ++x) {
      bool dark = qrcodegen_getModule(qrBuf, x, y);
      uint8_t v = dark ? 15 : 255;
      for (int sy = 0; sy < scale; ++sy) {
        for (int sx = 0; sx < scale; ++sx) {
          size_t idx = (static_cast<size_t>(y * scale + sy) * static_cast<size_t>(dim) +
                        static_cast<size_t>(x * scale + sx)) * 4u;
          rgba[idx + 0] = v;
          rgba[idx + 1] = v;
          rgba[idx + 2] = v;
          rgba[idx + 3] = 255;
        }
      }
    }
  }
  GLuint tex = 0;
  glGenTextures(1, &tex);
  glBindTexture(GL_TEXTURE_2D, tex);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MIN_FILTER, GL_NEAREST);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_MAG_FILTER, GL_NEAREST);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_S, GL_CLAMP_TO_EDGE);
  glTexParameteri(GL_TEXTURE_2D, GL_TEXTURE_WRAP_T, GL_CLAMP_TO_EDGE);
  glPixelStorei(GL_UNPACK_ALIGNMENT, 1);
  glTexImage2D(GL_TEXTURE_2D, 0, GL_RGBA, dim, dim, 0, GL_RGBA, GL_UNSIGNED_BYTE, rgba.data());
  return tex;
}

}  // namespace lgs

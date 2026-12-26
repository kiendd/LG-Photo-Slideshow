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
  // Common punctuation & UI icons used in overlay / settings modal
  cps.push_back(0x2013);  // –
  cps.push_back(0x2014);  // —
  cps.push_back(0x2022);  // •
  cps.push_back(0x2026);  // …
  cps.push_back(0x2190);  // ←
  cps.push_back(0x2192);  // →
  cps.push_back(0x25B2);  // ▲
  cps.push_back(0x25B6);  // ▶
  cps.push_back(0x25B8);  // ▸
  cps.push_back(0x25BC);  // ▼
  cps.push_back(0x25C0);  // ◀
  cps.push_back(0x2713);  // ✓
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
  const float margin = 18.0f;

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
  float y = sh - 8.0f;
  gl.drawSolidRect(0.0f, y - 1.0f, sw, 1.0f, 0.0f, 0.0f, 0.0f, 0.45f);
  gl.drawSolidRect(0.0f, y, sw, 6.0f, 1.0f, 1.0f, 1.0f, 0.18f);
  gl.drawSolidRect(0.0f, y, sw * clamped, 6.0f, 0.38f, 0.65f, 0.98f, 0.96f);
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
  const std::string labels[2] = {"Cài đặt", "Điều khiển"};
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

void TextRenderer::drawResetConfirmModal(GlRenderer& gl,
                                         int focusedIdx,
                                         std::vector<UiButton>& outButtons) {
  outButtons.clear();
  const float sw = static_cast<float>(gl.width());
  const float sh = static_cast<float>(gl.height());
  gl.drawSolidRect(0.0f, 0.0f, sw, sh, 0.0f, 0.0f, 0.0f, 0.84f);

  float cardW = 740.0f;
  float cardH = 290.0f;
  float cx = (sw - cardW) * 0.5f;
  float cy = (sh - cardH) * 0.5f;
  gl.drawSolidRect(cx, cy, cardW, cardH, 0.07f, 0.09f, 0.15f, 0.98f);

  std::string title = "Khôi phục cấu hình mặc định?";
  float tw = measureText(title, 0.98f);
  drawText(gl, title, cx + (cardW - tw) * 0.5f, cy + 38.0f, 0.98f, 0.98f, 0.98f, 0.99f);

  std::string sub = "Đưa mọi tuỳ chọn về mặc định gốc. Giữ nguyên địa chỉ Pi Server.";
  float subw = measureText(sub, 0.62f);
  drawText(gl, sub, cx + (cardW - subw) * 0.5f, cy + 104.0f, 0.62f, 0.82f, 0.86f, 0.94f);

  const std::string lbls[2] = {"Huỷ", "Khôi phục mặc định"};
  const float bws[2] = {160.0f, 290.0f};
  float gap = 28.0f;
  float totalW = bws[0] + bws[1] + gap;
  float x = cx + (cardW - totalW) * 0.5f;
  float bh = 58.0f;
  float by = cy + 186.0f;
  for (int i = 0; i < 2; ++i) {
    bool f = (i == focusedIdx);
    if (f) {
      gl.drawSolidRect(x - 4.0f, by - 4.0f, bws[i] + 8.0f, bh + 8.0f, 0.95f, 0.97f, 1.0f, 0.9f);
    }
    if (i == 0) {
      gl.drawSolidRect(x, by, bws[i], bh, f ? 0.18f : 0.14f, f ? 0.42f : 0.18f, f ? 0.92f : 0.25f,
                       1.0f);
    } else {
      gl.drawSolidRect(x, by, bws[i], bh, f ? 0.82f : 0.62f, f ? 0.20f : 0.16f, f ? 0.20f : 0.16f,
                       1.0f);
    }
    float lw = measureText(lbls[i], 0.72f);
    drawText(gl, lbls[i], x + (bws[i] - lw) * 0.5f, by + 14.0f, 0.72f, 1.0f, 1.0f, 1.0f);
    outButtons.push_back({i == 0 ? "cancel" : "confirm", lbls[i], {x, by, bws[i], bh}, f});
    x += bws[i] + gap;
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

std::string TextRenderer::truncateText(const std::string& utf8, float scale, float maxWidth) const {
  if (measureText(utf8, scale) <= maxWidth) return utf8;
  const std::string ell = "...";
  float ellW = measureText(ell, scale);
  std::string out;
  size_t i = 0;
  while (i < utf8.size()) {
    unsigned char c = static_cast<unsigned char>(utf8[i]);
    size_t len = (c < 0x80) ? 1 : (c < 0xE0) ? 2 : (c < 0xF0) ? 3 : 4;
    if (i + len > utf8.size()) len = utf8.size() - i;
    std::string candidate = out + utf8.substr(i, len);
    if (measureText(candidate, scale) + ellW > maxWidth) break;
    out = std::move(candidate);
    i += len;
  }
  return out + ell;
}

void TextRenderer::drawSettingsModal(GlRenderer& gl,
                                     const SettingsPanelState& panel,
                                     const Settings& settings,
                                     const std::vector<FolderInfo>& folders,
                                     SettingsHitTargets& outHits) {
  outHits = SettingsHitTargets{};
  const float sw = static_cast<float>(gl.width());
  const float sh = static_cast<float>(gl.height());
  gl.drawSolidRect(0.0f, 0.0f, sw, sh, 0.0f, 0.0f, 0.0f, 0.78f);

  const float cardW = std::min(1360.0f, sw - 80.0f);
  const float cardH = std::min(880.0f, sh - 70.0f);
  const float cx = (sw - cardW) * 0.5f;
  const float cy = (sh - cardH) * 0.5f;
  const float padX = 40.0f;
  gl.drawSolidRect(cx - 2.0f, cy - 2.0f, cardW + 4.0f, cardH + 4.0f, 0.22f, 0.30f, 0.45f, 0.85f);
  gl.drawSolidRect(cx, cy, cardW, cardH, 0.06f, 0.08f, 0.14f, 0.97f);

  // Header
  const bool inHub = (panel.view() == SettingsView::ModeHub);
  drawText(gl, inHub ? "Chế độ trình chiếu" : "Tuỳ chỉnh chi tiết",
           cx + padX, cy + 24.0f, 1.05f, 0.98f, 0.98f, 0.99f);
  drawText(gl,
           inHub ? "Chọn nhanh chế độ bằng OK  •  Back đóng"
                 : "◀ ▶ chỉnh trực tiếp  •  OK chọn  •  Back về Chọn chế độ",
           cx + padX, cy + 72.0f, 0.58f, 0.65f, 0.74f, 0.86f);

  // Top-right Close button
  const float closeW = 136.0f;
  const float closeH = 50.0f;
  const float closeX = cx + cardW - padX - closeW;
  const float closeY = cy + 28.0f;
  const bool closeFocused =
      (panel.headerFocus() == SettingsHeaderFocus::Close) && !panel.transitionGridOpen();
  if (closeFocused) {
    gl.drawSolidRect(closeX - 4.0f, closeY - 4.0f, closeW + 8.0f, closeH + 8.0f,
                     0.38f, 0.68f, 1.0f, 1.0f);
  }
  gl.drawSolidRect(closeX, closeY, closeW, closeH,
                   closeFocused ? 0.15f : 0.15f,
                   closeFocused ? 0.39f : 0.20f,
                   closeFocused ? 0.92f : 0.30f, 1.0f);
  float clw = measureText("Đóng", 0.66f);
  drawText(gl, "Đóng", closeX + (closeW - clw) * 0.5f, closeY + 11.0f, 0.66f, 0.98f, 0.98f, 0.99f);
  outHits.closeBtn = {"close", "Đóng", {closeX, closeY, closeW, closeH}, closeFocused};

  if (inHub) {
    const auto& cards = SettingsPanelState::hubCards();
    const DisplayPreset activePreset = detectDisplayPreset(settings);
    const float gridY = cy + 132.0f;
    const float gap = 22.0f;
    const float bodyW = cardW - 2.0f * padX;
    const float kw = (bodyW - gap) * 0.5f;
    const float kh = 218.0f;

    for (int i = 0; i < 4; ++i) {
      const auto& card = cards[static_cast<size_t>(i)];
      int row = i / 2;
      int col = i % 2;
      float kx = cx + padX + static_cast<float>(col) * (kw + gap);
      float ky = gridY + static_cast<float>(row) * (kh + gap);
      bool focused =
          (panel.headerFocus() == SettingsHeaderFocus::None) && (panel.hubFocusIndex() == i);
      bool active = (card.preset == activePreset);
      bool isCustomCard = (i == 3);

      if (focused) {
        gl.drawSolidRect(kx - 4.0f, ky - 4.0f, kw + 8.0f, kh + 8.0f, 0.38f, 0.68f, 1.0f, 1.0f);
      }
      if (active) {
        gl.drawSolidRect(kx, ky, kw, kh,
                         isCustomCard ? 0.30f : 0.08f,
                         isCustomCard ? 0.22f : 0.27f,
                         isCustomCard ? 0.12f : 0.45f,
                         1.0f);
      } else {
        gl.drawSolidRect(kx, ky, kw, kh,
                         focused ? 0.14f : 0.09f,
                         focused ? 0.20f : 0.12f,
                         focused ? 0.32f : 0.19f,
                         1.0f);
      }

      // Badge top-right
      std::string badge = isCustomCard
                              ? (active ? "✓ Đang tuỳ chỉnh" : "Mở bảng 4 thẻ ▸")
                              : (active ? "✓ Đang dùng" : "Chọn chế độ");
      float bw = std::max(146.0f, measureText(badge, 0.56f) + 28.0f);
      float bx = kx + kw - bw - 24.0f;
      float by = ky + 24.0f;
      float bh = 40.0f;
      gl.drawSolidRect(bx, by, bw, bh,
                       active ? (isCustomCard ? 0.72f : 0.11f) : 0.16f,
                       active ? (isCustomCard ? 0.42f : 0.54f) : 0.21f,
                       active ? (isCustomCard ? 0.12f : 0.38f) : 0.30f,
                       1.0f);
      float btw = measureText(badge, 0.56f);
      drawText(gl, badge, bx + (bw - btw) * 0.5f, by + 7.0f, 0.56f, 1.0f, 1.0f, 1.0f);

      drawText(gl, truncateText(card.title, 0.88f, kw - 48.0f),
               kx + 28.0f, ky + 84.0f, 0.88f, 0.98f, 0.99f, 1.0f);
      drawText(gl, truncateText(card.subtitle, 0.60f, kw - 56.0f),
               kx + 28.0f, ky + 142.0f, 0.60f,
               active ? 0.86f : 0.72f, active ? 0.94f : 0.78f, active ? 1.0f : 0.88f);
      outHits.hubCards.push_back({card.id, card.title, {kx, ky, kw, kh}, active});
    }

    // Shortcut strip for preset-independent items (Folders, Music, Volume)
    const float scLabelY = gridY + 2.0f * (kh + gap) + 18.0f;
    drawText(gl, "Tiện ích nhanh (giữ nguyên khi đổi chế độ):",
             cx + padX, scLabelY, 0.60f, 0.70f, 0.78f, 0.89f);

    const float scY = scLabelY + 46.0f;
    const float scGap = 18.0f;
    const float scW = (bodyW - 2.0f * scGap) / 3.0f;
    const float scH = 88.0f;

    std::string folderDesc = settings.folders.empty()
                                 ? "Tất cả"
                                 : std::to_string(settings.folders.size()) + " đã chọn";
    std::string labels[3] = {
        "Thư mục ảnh: " + folderDesc + " ▸",
        std::string("Nhạc nền: ") + (settings.music.enabled ? "✓ Bật" : "Tắt"),
        "Âm lượng nhạc: " + std::to_string(settings.music.volume) + "%"};
    for (int i = 0; i < 3; ++i) {
      int hubIdx = 4 + i;
      float sx = cx + padX + static_cast<float>(i) * (scW + scGap);
      bool focused =
          (panel.headerFocus() == SettingsHeaderFocus::None) && (panel.hubFocusIndex() == hubIdx);
      if (focused) {
        gl.drawSolidRect(sx - 3.0f, scY - 3.0f, scW + 6.0f, scH + 6.0f, 0.38f, 0.68f, 1.0f, 1.0f);
      }
      gl.drawSolidRect(sx, scY, scW, scH,
                       focused ? 0.14f : 0.10f,
                       focused ? 0.24f : 0.14f,
                       focused ? 0.40f : 0.22f,
                       1.0f);
      std::string txt = truncateText(labels[i], 0.64f, scW - 28.0f);
      float lw = measureText(txt, 0.64f);
      drawText(gl, txt, sx + (scW - lw) * 0.5f, scY + 28.0f, 0.64f, 0.96f, 0.98f, 1.0f);
      outHits.hubShortcuts.push_back({"sc_" + std::to_string(i), labels[i], {sx, scY, scW, scH}, focused});
    }
    return;
  }

  // Back-to-ModeHub button in DetailedTabs header
  const float backW = 168.0f;
  const float backH = 50.0f;
  const float backX = closeX - 14.0f - backW;
  const float backY = closeY;
  const bool backFocused =
      (panel.headerFocus() == SettingsHeaderFocus::BackToHub) && !panel.transitionGridOpen();
  if (backFocused) {
    gl.drawSolidRect(backX - 4.0f, backY - 4.0f, backW + 8.0f, backH + 8.0f,
                     0.38f, 0.68f, 1.0f, 1.0f);
  }
  gl.drawSolidRect(backX, backY, backW, backH,
                   backFocused ? 0.15f : 0.13f,
                   backFocused ? 0.39f : 0.25f,
                   backFocused ? 0.92f : 0.45f, 1.0f);
  float bwTxt = measureText("← Chế độ", 0.64f);
  drawText(gl, "← Chế độ", backX + (backW - bwTxt) * 0.5f, backY + 12.0f, 0.64f, 0.98f, 0.98f, 0.99f);
  outHits.backToHubBtn = {"back_hub", "← Chế độ", {backX, backY, backW, backH}, backFocused};

  // 4 Tabs
  const auto& tabs = SettingsPanelState::tabTitles();
  const float tabY = cy + 116.0f;
  const float tabH = 58.0f;
  const float tabGap = 12.0f;
  const float tabW = (cardW - 2.0f * padX - tabGap * 3.0f) / 4.0f;
  for (int i = 0; i < 4; ++i) {
    float tx = cx + padX + static_cast<float>(i) * (tabW + tabGap);
    bool active = (i == panel.activeTab());
    bool focused = active && (panel.headerFocus() == SettingsHeaderFocus::None) &&
                   panel.focusOnTabBar() && !panel.transitionGridOpen();
    if (focused) {
      gl.drawSolidRect(tx - 3.0f, tabY - 3.0f, tabW + 6.0f, tabH + 6.0f, 0.38f, 0.65f, 0.98f, 1.0f);
    }
    gl.drawSolidRect(tx, tabY, tabW, tabH,
                     active ? 0.13f : 0.10f,
                     active ? 0.31f : 0.13f,
                     active ? 0.72f : 0.20f,
                     1.0f);
    if (active) {
      gl.drawSolidRect(tx, tabY + tabH - 4.0f, tabW, 4.0f, 0.38f, 0.68f, 1.0f, 1.0f);
    }
    float tw = measureText(tabs[static_cast<size_t>(i)], 0.66f);
    drawText(gl, tabs[static_cast<size_t>(i)], tx + (tabW - tw) * 0.5f, tabY + 15.0f, 0.66f,
             active ? 1.0f : 0.78f, active ? 1.0f : 0.83f, active ? 1.0f : 0.90f);
    outHits.tabs.push_back({std::to_string(i), tabs[static_cast<size_t>(i)],
                            {tx, tabY, tabW, tabH}, active});
  }

  const float bodyY = tabY + tabH + 28.0f;
  const float bodyW = cardW - 2.0f * padX;

  if (panel.transitionGridOpen()) {
    drawText(gl, "Chọn kiểu chuyển cảnh (bấm OK xác nhận, Back quay lại):",
             cx + padX, bodyY, 0.66f, 0.80f, 0.87f, 0.95f);
    const auto& grid = SettingsPanelState::gridTransitions();
    const int gridCount = static_cast<int>(grid.size());
    const float gTop = bodyY + 46.0f;
    const float gap = 12.0f;
    const float gw = (bodyW - 3.0f * gap) / 4.0f;
    const float gh = 94.0f;
    for (int i = 0; i < gridCount; ++i) {
      int r = i / 4;
      int c = i % 4;
      float gx = cx + padX + static_cast<float>(c) * (gw + gap);
      float gy = gTop + static_cast<float>(r) * (gh + gap);
      bool focused = (i == panel.gridFocusIndex());
      bool selected = (grid[static_cast<size_t>(i)] == settings.transitionType);
      if (focused) {
        gl.drawSolidRect(gx - 4.0f, gy - 4.0f, gw + 8.0f, gh + 8.0f, 0.38f, 0.65f, 0.98f, 1.0f);
      }
      gl.drawSolidRect(gx, gy, gw, gh,
                       selected ? 0.12f : (focused ? 0.16f : 0.10f),
                       selected ? 0.42f : (focused ? 0.24f : 0.14f),
                       selected ? 0.82f : (focused ? 0.38f : 0.21f),
                       1.0f);
      std::string lbl = (selected ? "✓ " : "") + transitionTypeToLabel(grid[static_cast<size_t>(i)]);
      lbl = truncateText(lbl, 0.62f, gw - 22.0f);
      float lw = measureText(lbl, 0.62f);
      drawText(gl, lbl, gx + (gw - lw) * 0.5f, gy + 32.0f, 0.62f, 0.98f, 0.98f, 0.99f);
      outHits.gridCells.push_back({std::to_string(i), lbl, {gx, gy, gw, gh}, selected});
    }
    return;
  }

  // Row list (max 8 visible rows + scroll arrows when needed)
  const auto rows = panel.buildRows(settings, folders);
  const int total = static_cast<int>(rows.size());
  const int start = std::max(0, panel.scrollOffset());
  const int end = std::min(total, start + SettingsPanelState::kVisibleRows);
  const float rowH = 68.0f;
  const float rowGap = 10.0f;
  const bool needScroll = total > SettingsPanelState::kVisibleRows;
  const float rowW = needScroll ? (bodyW - 70.0f) : bodyW;

  for (int i = start; i < end; ++i) {
    const auto& row = rows[static_cast<size_t>(i)];
    float ry = bodyY + static_cast<float>(i - start) * (rowH + rowGap);
    bool focused = (panel.headerFocus() == SettingsHeaderFocus::None) &&
                   !panel.focusOnTabBar() && (i == panel.rowIndex());
    if (focused) {
      gl.drawSolidRect(cx + padX - 3.0f, ry - 3.0f, rowW + 6.0f, rowH + 6.0f,
                       0.38f, 0.65f, 0.98f, 1.0f);
    }
    const bool isPerfNotice = (row.id == "perf_notice");
    if (isPerfNotice) {
      gl.drawSolidRect(cx + padX, ry, rowW, rowH, 0.42f, 0.25f, 0.06f, 0.95f);
      std::string shownLabel = truncateText(row.label, 0.56f, rowW - 44.0f);
      drawText(gl, shownLabel, cx + padX + 22.0f, ry + 22.0f, 0.56f, 0.99f, 0.88f, 0.52f);
      outHits.rows.push_back({row.id, row.label, {cx + padX, ry, rowW, rowH}, focused});
      continue;
    }
    gl.drawSolidRect(cx + padX, ry, rowW, rowH,
                     focused ? 0.14f : 0.09f,
                     focused ? 0.23f : 0.12f,
                     focused ? 0.39f : 0.19f,
                     1.0f);

    std::string shownLabel = truncateText(row.label, 0.68f, rowW * 0.56f);
    drawText(gl, shownLabel, cx + padX + 24.0f, ry + 19.0f, 0.68f, 0.97f, 0.98f, 0.99f);

    if (row.kind == SettingsRowKind::Toggle || row.kind == SettingsRowKind::Folder) {
      std::string badge = row.kind == SettingsRowKind::Folder
                              ? (row.checked ? "✓ " + row.valueText : row.valueText)
                              : (row.checked ? "✓ Bật" : "Tắt");
      float bw = std::max(118.0f, measureText(badge, 0.62f) + 32.0f);
      float bx = cx + padX + rowW - bw - 20.0f;
      float by = ry + 12.0f;
      float bh = rowH - 24.0f;
      gl.drawSolidRect(bx, by, bw, bh,
                       row.checked ? 0.11f : 0.18f,
                       row.checked ? 0.54f : 0.21f,
                       row.checked ? 0.36f : 0.28f,
                       1.0f);
      float tw = measureText(badge, 0.62f);
      drawText(gl, badge, bx + (bw - tw) * 0.5f, by + 9.0f, 0.62f, 1.0f, 1.0f, 1.0f);
    } else if (row.kind == SettingsRowKind::Stepper) {
      std::string val = "◀  " + row.valueText + "  ▶";
      float vw = measureText(val, 0.66f);
      drawText(gl, val, cx + padX + rowW - vw - 26.0f, ry + 19.0f, 0.66f, 0.58f, 0.80f, 1.0f);
    } else if (row.kind == SettingsRowKind::TransitionPicker) {
      std::string val = row.valueText + "  [Lưới 4×4 ▸]";
      float vw = measureText(val, 0.66f);
      drawText(gl, val, cx + padX + rowW - vw - 26.0f, ry + 19.0f, 0.66f, 0.58f, 0.80f, 1.0f);
    } else if (row.kind == SettingsRowKind::Action) {
      float bw = std::max(150.0f, measureText(row.valueText, 0.62f) + 36.0f);
      float bx = cx + padX + rowW - bw - 20.0f;
      float by = ry + 12.0f;
      float bh = rowH - 24.0f;
      if (row.id == "reset_defaults") {
        gl.drawSolidRect(bx, by, bw, bh, 0.72f, 0.18f, 0.18f, 1.0f);
      } else {
        gl.drawSolidRect(bx, by, bw, bh, 0.15f, 0.39f, 0.92f, 1.0f);
      }
      float tw = measureText(row.valueText, 0.62f);
      drawText(gl, row.valueText, bx + (bw - tw) * 0.5f, by + 9.0f, 0.62f, 1.0f, 1.0f, 1.0f);
    }
    outHits.rows.push_back({row.id, row.label, {cx + padX, ry, rowW, rowH}, focused});
  }

  if (needScroll) {
    float sx = cx + padX + rowW + 16.0f;
    float swBtn = 52.0f;
    float shBtn = 54.0f;
    float listH = static_cast<float>(SettingsPanelState::kVisibleRows) * rowH +
                  static_cast<float>(SettingsPanelState::kVisibleRows - 1) * rowGap;
    gl.drawSolidRect(sx, bodyY, swBtn, shBtn, 0.14f, 0.19f, 0.29f, 1.0f);
    drawText(gl, "▲", sx + 15.0f, bodyY + 12.0f, 0.68f, 0.95f, 0.97f, 1.0f);
    outHits.scrollUp = {"scroll_up", "▲", {sx, bodyY, swBtn, shBtn}, false};

    std::string counter = std::to_string(start + 1) + "-" + std::to_string(end) + "/" +
                          std::to_string(total);
    float cw = measureText(counter, 0.50f);
    drawText(gl, counter, sx + (swBtn - cw) * 0.5f, bodyY + listH * 0.5f - 12.0f,
             0.50f, 0.72f, 0.79f, 0.90f);

    float dy = bodyY + listH - shBtn;
    gl.drawSolidRect(sx, dy, swBtn, shBtn, 0.14f, 0.19f, 0.29f, 1.0f);
    drawText(gl, "▼", sx + 15.0f, dy + 12.0f, 0.68f, 0.95f, 0.97f, 1.0f);
    outHits.scrollDown = {"scroll_down", "▼", {sx, dy, swBtn, shBtn}, false};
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

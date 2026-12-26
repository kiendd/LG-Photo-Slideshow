#pragma once

#include "gl_compat.hpp"
#include <cstdint>
#include <string>
#include <unordered_map>
#include <vector>

#include "gl_renderer.hpp"
#include "models.hpp"
#include "settings_panel.hpp"

namespace lgs {

struct GlyphInfo {
  int w = 0;
  int h = 0;
  int xoff = 0;
  int yoff = 0;
  float advance = 0.0f;
  float u0 = 0.0f;
  float v0 = 0.0f;
  float u1 = 0.0f;
  float v1 = 0.0f;
};

struct UiButton {
  std::string id;
  std::string label;
  Rect rect;
  bool primary = false;
};

struct SettingsHitTargets {
  std::vector<UiButton> hubCards;
  std::vector<UiButton> hubShortcuts;
  UiButton backToHubBtn;
  std::vector<UiButton> tabs;
  std::vector<UiButton> rows;
  std::vector<UiButton> gridCells;
  UiButton scrollUp;
  UiButton scrollDown;
  UiButton closeBtn;
};

class TextRenderer {
 public:
  TextRenderer();
  ~TextRenderer();

  bool init(const std::string& fontPath, float pixelHeight = 32.0f);
  void shutdown();

  float measureText(const std::string& utf8, float scale = 1.0f) const;
  void drawText(GlRenderer& gl,
                const std::string& utf8,
                float x,
                float y,
                float scale,
                float r,
                float g,
                float b,
                float a = 1.0f);

  void drawPillText(GlRenderer& gl,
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
                    float fgR = 0.98f,
                    float fgG = 0.98f,
                    float fgB = 0.99f);

  void drawSplitOverlay(GlRenderer& gl,
                        const OverlayData& data,
                        const PixelShiftPosition& shift);

  void drawProgressBar(GlRenderer& gl, float progressRatio);
  void drawToast(GlRenderer& gl, const std::string& text, bool warning);
  void drawLoadingPill(GlRenderer& gl, const std::string& text, float spinnerAngle);
  void drawFloatingButtons(GlRenderer& gl, int hoverIdx, std::vector<UiButton>& outButtons);
  void drawQuickBar(GlRenderer& gl,
                    const std::vector<std::string>& labels,
                    int focusedIdx,
                    std::vector<UiButton>& outButtons);
  void drawQrModal(GlRenderer& gl, const std::string& configUrl, GLuint qrTex, UiButton& outClose);
  void drawExitModal(GlRenderer& gl, int focusedIdx, std::vector<UiButton>& outButtons);
  void drawResetConfirmModal(GlRenderer& gl, int focusedIdx, std::vector<UiButton>& outButtons);
  void drawSetupModal(GlRenderer& gl,
                      const std::string& inputText,
                      const std::string& statusText,
                      bool searching,
                      int focusedIdx,
                      std::vector<UiButton>& outButtons);
  void drawSettingsModal(GlRenderer& gl,
                         const SettingsPanelState& panel,
                         const Settings& settings,
                         const std::vector<FolderInfo>& folders,
                         SettingsHitTargets& outHits);
  void drawEmptyState(GlRenderer& gl, const std::string& title, const std::string& subtitle);

  std::string truncateText(const std::string& utf8, float scale, float maxWidth) const;
  static GLuint buildQrTexture(const std::string& url, int scale = 8);

 private:
  GLuint atlasTex_ = 0;
  int atlasW_ = 1024;
  int atlasH_ = 1024;
  float basePx_ = 32.0f;
  float ascent_ = 26.0f;
  float lineHeight_ = 38.0f;
  std::unordered_map<uint32_t, GlyphInfo> glyphs_;
};

}  // namespace lgs

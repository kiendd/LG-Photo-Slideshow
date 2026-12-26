#pragma once

#include <string>
#include <vector>

#include "models.hpp"

namespace lgs {

enum class NavKey { Up, Down, Left, Right, Ok, Back };

enum class SettingsView { ModeHub, DetailedTabs };

enum class SettingsHeaderFocus { None, BackToHub, Close };

enum class SettingsRowKind { Toggle, Stepper, TransitionPicker, Action, Folder, Info };

struct ModeHubCard {
  std::string id;
  std::string title;
  std::string subtitle;
  DisplayPreset preset = DisplayPreset::Slideshow;
};

struct SettingsRow {
  std::string id;
  std::string label;
  std::string valueText;
  SettingsRowKind kind = SettingsRowKind::Info;
  bool checked = false;
};

struct SettingsAction {
  bool settingsChanged = false;
  bool requiresSlidesReload = false;
  bool closePanel = false;
  bool openQr = false;
  bool openServerSetup = false;
  bool requestResetDefaults = false;
  std::string musicCommand;  // "next" | "prev" | ""
};

class SettingsPanelState {
 public:
  static constexpr int kTabCount = 4;
  static constexpr int kVisibleRows = 8;
  static constexpr int kHubCardCount = 4;
  static constexpr int kHubShortcutCount = 3;
  static constexpr int kHubItemCount = kHubCardCount + kHubShortcutCount;

  static const std::vector<std::string>& tabTitles();
  static const std::vector<ModeHubCard>& hubCards();
  static const std::vector<TransitionType>& gridTransitions();

  void open();
  void clamp(const Settings& settings, const std::vector<FolderInfo>& folders);

  SettingsView view() const { return view_; }
  SettingsHeaderFocus headerFocus() const { return headerFocus_; }
  int hubFocusIndex() const { return hubFocusIndex_; }
  int activeTab() const { return activeTab_; }
  int rowIndex() const { return rowIndex_; }
  int scrollOffset() const { return scrollOffset_; }
  bool focusOnTabBar() const { return focusOnTabBar_; }
  bool transitionGridOpen() const { return transitionGridOpen_; }
  int gridFocusIndex() const { return gridFocusIndex_; }

  void openDetailedTabs(int tabIdx,
                        const Settings& settings,
                        const std::vector<FolderInfo>& folders);
  void backToModeHub();
  SettingsAction activateHubItem(int idx,
                                 Settings& settings,
                                 const std::vector<FolderInfo>& folders);

  std::vector<SettingsRow> buildRows(const Settings& settings,
                                     const std::vector<FolderInfo>& folders) const;

  void selectTab(int tabIdx, const Settings& settings, const std::vector<FolderInfo>& folders);
  void scrollBy(int delta, const Settings& settings, const std::vector<FolderInfo>& folders);
  SettingsAction adjustRow(int rowIdx,
                           int dir,
                           Settings& settings,
                           const std::vector<FolderInfo>& folders);
  SettingsAction activateRow(int rowIdx,
                             Settings& settings,
                             const std::vector<FolderInfo>& folders);
  SettingsAction selectTransitionGrid(int cellIdx, Settings& settings);
  SettingsAction handleKey(NavKey key,
                           Settings& settings,
                           const std::vector<FolderInfo>& folders);

 private:
  void ensureRowVisible(int totalRows);
  void openTransitionGrid(TransitionType current);

  SettingsView view_ = SettingsView::ModeHub;
  SettingsHeaderFocus headerFocus_ = SettingsHeaderFocus::None;
  int hubFocusIndex_ = 0;
  int activeTab_ = 0;
  int rowIndex_ = 0;
  int scrollOffset_ = 0;
  bool focusOnTabBar_ = false;
  bool transitionGridOpen_ = false;
  int gridFocusIndex_ = 0;
};

}  // namespace lgs

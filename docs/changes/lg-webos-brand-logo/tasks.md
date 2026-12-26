---
change: lg-webos-brand-logo
---

# Tasks — lg-webos-brand-logo

## File Map

| File | Responsibility |
|---|---|
| `scripts/generate-brand-assets.py` | Sinh deterministic 8× supersampled PNG (`80×80`, `130×130`, `1920×1080`), SVG (`logo.svg`, `favicon.svg`) và ảnh xem trước composite |
| `assets/brand/logo.svg` | Biểu tượng vector màu trắng (khung ảnh ghép xếp lớp + nút Play khoét trong suốt) trên nền trong suốt |
| `assets/brand/favicon.svg` | Favicon vuông bo góc đỏ LG `#A50034` chứa biểu tượng trắng cho tab trình duyệt `/config` |
| `assets/brand/icon.png` | Biểu tượng `80×80` RGBA nền trong suốt cho LG webOS Home Launcher |
| `assets/brand/largeIcon.png` | Biểu tượng lớn `130×130` RGBA nền trong suốt cho LG webOS Home Launcher |
| `assets/brand/splashBackground.png` | Màn hình chờ khởi động `1920×1080` nền tối chuyển sắc nhẹ với logo đỏ LG và chữ `LG Slideshow` |
| `tv-native/webos/appinfo.json` | Khai báo `iconColor: "#A50034"` và `splashBackground: "splashBackground.png"` cho bản Native |
| `tv-app/webos/appinfo.json` | Khai báo `iconColor: "#A50034"` và `splashBackground: "splashBackground.png"` cho bản Web |
| `scripts/package-native-ipk.mjs` | Đọc PNG thật từ `assets/brand/` (bỏ hàm vẽ pixel cũ) và đóng gói `splashBackground.png` vào Native IPK |
| `scripts/package-ipk.mjs` | Đọc PNG thật từ `assets/brand/` (bỏ hàm vẽ pixel cũ) và đóng gói `splashBackground.png` vào Web IPK |
| `scripts/build.mjs` | Sao chép `assets/brand/favicon.svg` và `assets/brand/logo.svg` vào `dist/mobile-ui/` |
| `mobile-ui/public/index.html` | Gắn `<link rel="icon">` và khối logo thương hiệu trong header trang `/config` |
| `mobile-ui/public/styles.css` | Định kiểu `.brand-lockup` và `.brand-mark` nền đỏ LG `#A50034` cho header `/config` |
| `tests/packaging/ipk-chrome68.test.ts` | Kiểm chứng `iconColor`, `splashBackground`, kích thước/RGBA alpha của PNG và `/config` SVG |
| `tests/packaging/native-ipk.test.ts` | Kiểm chứng `iconColor`, `splashBackground`, kích thước/RGBA alpha của PNG và giữ nguyên phụ thuộc `.so` |

## 1. Thiết kế & sinh bộ tài nguyên nhận diện

- [x] 1.1 Tạo script sinh tài nguyên `scripts/generate-brand-assets.py`, xuất bộ SVG/PNG trong `assets/brand/` và kiểm tra mắt ảnh preview — verify: `python3 -c "from PIL import Image; import xml.etree.ElementTree as ET; [(im := Image.open(f'assets/brand/{n}'), assert_ := (im.size == s and (not rgba or (im.mode == 'RGBA' and all(im.getpixel(p)[3] == 0 for p in [(0,0),(s[0]-1,0),(0,s[1]-1),(s[0]-1,s[1]-1)])))), assert_ or (_ for _ in ()).throw(AssertionError(f'{n}: {im.size} {im.mode}'))) for n,s,rgba in [('icon.png',(80,80),True),('largeIcon.png',(130,130),True),('splashBackground.png',(1920,1080),False)]]; [ET.parse(f'assets/brand/{f}') for f in ('logo.svg','favicon.svg')]; print('Brand assets OK')"`
  - Requirements: REQ-TV-SLIDESHOW-057
  - Files: create `scripts/generate-brand-assets.py`, create `assets/brand/logo.svg`, create `assets/brand/favicon.svg`, create `assets/brand/icon.png`, create `assets/brand/largeIcon.png`, create `assets/brand/splashBackground.png`
  - Steps: viết script Pillow supersample 8× với cutout Play trong suốt + xuất SVG + splash `1920×1080` + flag `--preview` → chạy sinh tài nguyên và ảnh preview → kiểm tra ảnh preview bằng `read_file` và tinh chỉnh nếu cần → chạy lệnh verify → commit

## 2. Đóng gói IPK, trang cấu hình & kiểm thử tự động

- [x] 2.1 Cập nhật `appinfo.json`, script đóng gói IPK, build script, giao diện `/config` và test đóng gói (TDD) — verify: `npm run build && npm run package:ipk && npm run build:native && npm run package:ipk:native && npx vitest run tests/packaging/ipk-chrome68.test.ts tests/packaging/native-ipk.test.ts`
  - Requirements: REQ-TV-SLIDESHOW-057
  - Files: modify `tv-native/webos/appinfo.json`, modify `tv-app/webos/appinfo.json`, modify `scripts/package-native-ipk.mjs`, modify `scripts/package-ipk.mjs`, modify `scripts/build.mjs`, modify `mobile-ui/public/index.html`, modify `mobile-ui/public/styles.css`, modify `tests/packaging/ipk-chrome68.test.ts`, modify `tests/packaging/native-ipk.test.ts`
  - Steps: bổ sung kiểm thử đỏ cho `iconColor`, `splashBackground`, kích thước PNG, RGBA alpha góc và `/config` SVG → chạy vitest thấy fail → cập nhật code & đóng gói → build + package + chạy vitest xanh → commit

## 3. Xác minh toàn bộ build & test

- [ ] 3.1 Chạy full build, simulator, native ARMv7, typecheck, test suite, CTest và ProductFlow validation — verify: `npm run build && npm run package:ipk && npm run build:sim && npm run build:native && npm run package:ipk:native && npm run typecheck && npm test && ctest --test-dir tv-native/build-mac --output-on-failure`
  - Requirements: REQ-TV-SLIDESHOW-057
  - Files: modify `docs/changes/lg-webos-brand-logo/change.md`, modify `docs/changes/lg-webos-brand-logo/tasks.md`
  - Steps: chạy toàn bộ chuỗi build & test → đọc output xác nhận xanh → cập nhật `status: implemented` → chạy `pf-index` và `pf-validate` đạt `0 error(s)` → commit và ghi ledger

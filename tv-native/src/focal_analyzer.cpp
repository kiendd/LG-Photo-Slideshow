#include "focal_analyzer.hpp"

#include <algorithm>
#include <cmath>
#include <vector>

#include "facedetectcnn.h"

namespace lgs {
namespace {

float clampF(float v, float lo, float hi) {
  return std::max(lo, std::min(hi, v));
}

struct FaceBox {
  float x0 = 0.0f;
  float y0 = 0.0f;
  float x1 = 0.0f;
  float y1 = 0.0f;
  float area = 0.0f;
  int score = 0;
};

void downsampleRgbaToBgr(const uint8_t* rgba,
                         int srcW,
                         int srcH,
                         int dstW,
                         int dstH,
                         std::vector<unsigned char>& outBgr) {
  outBgr.resize(static_cast<size_t>(dstW) * static_cast<size_t>(dstH) * 3u);
  const float scaleX = static_cast<float>(srcW) / static_cast<float>(dstW);
  const float scaleY = static_cast<float>(srcH) / static_cast<float>(dstH);

  for (int y = 0; y < dstH; ++y) {
    int sy0 = static_cast<int>(std::floor(y * scaleY));
    int sy1 = std::min(srcH, std::max(sy0 + 1, static_cast<int>(std::floor((y + 1) * scaleY))));
    for (int x = 0; x < dstW; ++x) {
      int sx0 = static_cast<int>(std::floor(x * scaleX));
      int sx1 = std::min(srcW, std::max(sx0 + 1, static_cast<int>(std::floor((x + 1) * scaleX))));
      uint32_t sumR = 0, sumG = 0, sumB = 0, count = 0;
      for (int sy = sy0; sy < sy1; ++sy) {
        const size_t rowBase = static_cast<size_t>(sy) * static_cast<size_t>(srcW) * 4u;
        for (int sx = sx0; sx < sx1; ++sx) {
          const size_t p = rowBase + static_cast<size_t>(sx) * 4u;
          sumR += rgba[p + 0];
          sumG += rgba[p + 1];
          sumB += rgba[p + 2];
          ++count;
        }
      }
      if (count == 0) count = 1;
      const size_t dp = (static_cast<size_t>(y) * static_cast<size_t>(dstW) +
                         static_cast<size_t>(x)) * 3u;
      // libfacedetection expects BGR byte order
      outBgr[dp + 0] = static_cast<unsigned char>(sumB / count);
      outBgr[dp + 1] = static_cast<unsigned char>(sumG / count);
      outBgr[dp + 2] = static_cast<unsigned char>(sumR / count);
    }
  }
}

}  // namespace

FocalPoint computeSaliencyFocalPoint(const uint8_t* rgba, int w, int h) {
  FocalPoint out;
  out.x = 0.5f;
  out.y = 0.5f;
  out.topY = 0.5f;
  out.bottomY = 0.5f;
  out.hasFaces = false;
  out.valid = true;

  if (!rgba || w < 8 || h < 8) return out;

  const int maxSide = 96;
  const float scale = static_cast<float>(maxSide) / static_cast<float>(std::max(w, h));
  const int sw = std::max(8, std::min(w, static_cast<int>(std::round(w * scale))));
  const int sh = std::max(8, std::min(h, static_cast<int>(std::round(h * scale))));

  std::vector<unsigned char> bgr;
  downsampleRgbaToBgr(rgba, w, h, sw, sh, bgr);

  std::vector<float> luma(static_cast<size_t>(sw) * static_cast<size_t>(sh), 0.0f);
  for (int i = 0; i < sw * sh; ++i) {
    const size_t p = static_cast<size_t>(i) * 3u;
    luma[static_cast<size_t>(i)] = 0.114f * bgr[p + 0] + 0.587f * bgr[p + 1] + 0.299f * bgr[p + 2];
  }

  const int mx = std::max(1, static_cast<int>(sw * 0.04f));
  const int my = std::max(1, static_cast<int>(sh * 0.04f));
  double sumW = 0.0;
  double sumX = 0.0;
  double sumY = 0.0;
  float maxEnergy = 0.0f;

  for (int y = my; y < sh - my; ++y) {
    for (int x = mx; x < sw - mx; ++x) {
      const size_t idx = static_cast<size_t>(y) * static_cast<size_t>(sw) + static_cast<size_t>(x);
      float gx = std::fabs(luma[idx + 1] - luma[idx - 1]);
      float gy = std::fabs(luma[idx + sw] - luma[idx - sw]);
      const size_t p = idx * 3u;
      float b = bgr[p + 0];
      float g = bgr[p + 1];
      float r = bgr[p + 2];
      float maxC = std::max(r, std::max(g, b));
      float minC = std::min(r, std::min(g, b));
      float sat = maxC > 0.0f ? (maxC - minC) / 255.0f : 0.0f;
      bool warmSkin = (r > 90.0f && g > 40.0f && b > 20.0f && r > g && r > b && (r - g) >= 12.0f);
      float energy = gx + gy + sat * 40.0f + (warmSkin ? 35.0f : 0.0f);
      if (energy > maxEnergy) maxEnergy = energy;
      if (energy > 12.0f) {
        double weight = static_cast<double>(energy) * static_cast<double>(energy);
        sumW += weight;
        sumX += weight * ((static_cast<double>(x) + 0.5) / static_cast<double>(sw));
        sumY += weight * ((static_cast<double>(y) + 0.5) / static_cast<double>(sh));
      }
    }
  }

  if (sumW <= 1e-3 || maxEnergy < 18.0f) return out;

  float cx = static_cast<float>(sumX / sumW);
  float cy = static_cast<float>(sumY / sumW);
  float conf = clampF((maxEnergy - 18.0f) / 140.0f, 0.25f, 1.0f);
  out.x = clampF(0.5f + (cx - 0.5f) * conf, 0.05f, 0.95f);
  out.y = clampF(0.5f + (cy - 0.5f) * conf, 0.05f, 0.95f);
  out.topY = out.y;
  out.bottomY = out.y;
  return out;
}

FocalPoint analyzeFocalPoint(const uint8_t* rgba, int w, int h) {
  if (!rgba || w < 32 || h < 32) {
    return computeSaliencyFocalPoint(rgba, w, h);
  }

  constexpr int kMaxSide = 320;
  float scale = (std::max(w, h) > kMaxSide)
                    ? static_cast<float>(kMaxSide) / static_cast<float>(std::max(w, h))
                    : 1.0f;
  int sw = std::max(32, static_cast<int>(std::round(w * scale)));
  int sh = std::max(32, static_cast<int>(std::round(h * scale)));

  std::vector<unsigned char> bgr;
  downsampleRgbaToBgr(rgba, w, h, sw, sh, bgr);

  std::vector<unsigned char> resultBuf(FACEDETECTION_RESULT_BUFFER_SIZE, 0);
  int* results = facedetect_cnn(resultBuf.data(), bgr.data(), sw, sh, sw * 3);

  std::vector<FaceBox> faces;
  float maxArea = 0.0f;
  if (results && results[0] > 0) {
    int count = std::min(results[0], FACEDETECTION_RESULT_MAX_FACES);
    for (int i = 0; i < count; ++i) {
      short* p = reinterpret_cast<short*>(results + 1) + FACEDETECTION_RESULT_STRIDE_SHORTS * i;
      int confidence = p[0];
      int fx = p[1];
      int fy = p[2];
      int fw = p[3];
      int fh = p[4];
      if (confidence < 60 || fw < 10 || fh < 10) continue;
      FaceBox b;
      b.x0 = clampF(static_cast<float>(fx) / static_cast<float>(sw), 0.0f, 1.0f);
      b.y0 = clampF(static_cast<float>(fy) / static_cast<float>(sh), 0.0f, 1.0f);
      b.x1 = clampF(static_cast<float>(fx + fw) / static_cast<float>(sw), 0.0f, 1.0f);
      b.y1 = clampF(static_cast<float>(fy + fh) / static_cast<float>(sh), 0.0f, 1.0f);
      b.area = std::max(0.0f, (b.x1 - b.x0) * (b.y1 - b.y0));
      b.score = confidence;
      if (b.area > maxArea) maxArea = b.area;
      faces.push_back(b);
    }
  }

  // Keep primary subjects; ignore tiny background bystanders (< 20% of primary face area)
  bool anyKept = false;
  float minX = 1.0f, minY = 1.0f, maxX = 0.0f, maxY = 0.0f;
  for (const auto& f : faces) {
    if (f.area < maxArea * 0.20f) continue;
    minX = std::min(minX, f.x0);
    minY = std::min(minY, f.y0);
    maxX = std::max(maxX, f.x1);
    maxY = std::max(maxY, f.y1);
    anyKept = true;
  }

  if (anyKept) {
    FocalPoint out;
    out.x = clampF(0.5f * (minX + maxX), 0.0f, 1.0f);
    out.y = clampF(0.5f * (minY + maxY), 0.0f, 1.0f);
    out.topY = clampF(minY, 0.0f, 1.0f);
    out.bottomY = clampF(maxY, 0.0f, 1.0f);
    out.hasFaces = true;
    out.valid = true;
    return out;
  }

  return computeSaliencyFocalPoint(rgba, w, h);
}

UvRect computeFillCropUv(int imgW, int imgH, float cellW, float cellH, const FocalPoint& focal) {
  UvRect uv;
  if (imgW <= 0 || imgH <= 0 || cellW <= 0.0f || cellH <= 0.0f) return uv;

  const float cellAr = cellW / cellH;
  const float imgAr = static_cast<float>(imgW) / static_cast<float>(imgH);

  if (imgAr > cellAr) {
    // Horizontal crop: keep full height, pan u-window around focal.x
    const float cropW = clampF(cellAr / imgAr, 0.05f, 1.0f);
    const float fx = focal.valid ? clampF(focal.x, 0.0f, 1.0f) : 0.5f;
    uv.u0 = clampF(fx - 0.5f * cropW, 0.0f, 1.0f - cropW);
    uv.u1 = uv.u0 + cropW;
    uv.v0 = 0.0f;
    uv.v1 = 1.0f;
  } else {
    // Vertical crop (e.g. portrait photo on 16:9 TV): rule-of-thirds + headroom for faces
    const float cropH = clampF(imgAr / cellAr, 0.05f, 1.0f);
    if (focal.valid && focal.hasFaces) {
      const float faceH = std::max(0.05f, focal.bottomY - focal.topY);
      const float targetV0 = focal.y - 0.33f * cropH;
      const float headroomV0 = focal.topY - std::max(0.06f * cropH, faceH * 0.45f);
      const float desiredV0 = std::min(targetV0, headroomV0);
      uv.v0 = clampF(desiredV0, 0.0f, 1.0f - cropH);
    } else if (focal.valid) {
      uv.v0 = clampF(focal.y - 0.5f * cropH, 0.0f, 1.0f - cropH);
    } else {
      uv.v0 = (1.0f - cropH) * 0.5f;
    }
    uv.v1 = uv.v0 + cropH;
    uv.u0 = 0.0f;
    uv.u1 = 1.0f;
  }
  return uv;
}

}  // namespace lgs

#pragma once

#include <cstdint>

#include "models.hpp"

namespace lgs {

struct UvRect {
  float u0 = 0.0f;
  float v0 = 0.0f;
  float u1 = 1.0f;
  float v1 = 1.0f;
};

FocalPoint computeSaliencyFocalPoint(const uint8_t* rgba, int w, int h);
FocalPoint analyzeFocalPoint(const uint8_t* rgba, int w, int h);
UvRect computeFillCropUv(int imgW, int imgH, float cellW, float cellH, const FocalPoint& focal);

}  // namespace lgs

cmake_minimum_required(VERSION 3.14)
project(lg_slideshow_native LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_C_STANDARD 99)

option(BUILD_TV_APP "Build SDL2/OpenGL TV executable" ON)

add_library(qrcodegen STATIC
  third_party/qrcodegen.c
)
target_include_directories(qrcodegen PUBLIC third_party)

add_library(facedetection STATIC
  third_party/libfacedetection/facedetectcnn.cpp
  third_party/libfacedetection/facedetectcnn-data.cpp
  third_party/libfacedetection/facedetectcnn-model.cpp
)
target_include_directories(facedetection PUBLIC third_party/libfacedetection)
target_compile_options(facedetection PRIVATE -O2)

add_library(slideshow_core STATIC
  src/models.cpp
  src/settings_panel.cpp
  src/config_store.cpp
  src/net.cpp
  src/focal_analyzer.cpp
)
target_include_directories(slideshow_core PUBLIC src third_party third_party/libfacedetection)
find_package(Threads REQUIRED)
target_link_libraries(slideshow_core PUBLIC qrcodegen facedetection Threads::Threads)

enable_testing()
add_executable(core_tests tests/core_tests.cpp)
target_link_libraries(core_tests PRIVATE slideshow_core)
add_test(NAME core_tests COMMAND core_tests)

if(BUILD_TV_APP)
  find_package(PkgConfig QUIET)
  find_path(SDL2_INCLUDE_DIR SDL.h
    HINTS /opt/homebrew/include /usr/local/include
    PATH_SUFFIXES SDL2
  )
  find_library(SDL2_LIB NAMES SDL2
    HINTS /opt/homebrew/lib /usr/local/lib
  )

  if(NOT SDL2_INCLUDE_DIR OR NOT SDL2_LIB)
    message(FATAL_ERROR "SDL2 headers/library not found. Install via 'brew install sdl2' or pass -DBUILD_TV_APP=OFF.")
  endif()

  add_executable(lg-slideshow
    src/main.cpp
    src/audio_player.cpp
    src/image_loader.cpp
    src/gl_renderer.cpp
    src/text_renderer.cpp
  )
  target_compile_definitions(lg-slideshow PRIVATE LGS_HAS_SDL2=1)
  target_include_directories(lg-slideshow PRIVATE src third_party ${SDL2_INCLUDE_DIR})

  if(APPLE)
    target_link_libraries(lg-slideshow PRIVATE
      slideshow_core
      ${SDL2_LIB}
      "-framework OpenGL"
      Threads::Threads
      m
      dl
    )
  else()
    find_library(GLESV2_LIB NAMES GLESv2)
    find_library(EGL_LIB NAMES EGL)
    target_link_libraries(lg-slideshow PRIVATE
      slideshow_core
      ${SDL2_LIB}
      ${GLESV2_LIB}
      ${EGL_LIB}
      Threads::Threads
      m
      dl
    )
    target_link_options(lg-slideshow PRIVATE
      -static-libstdc++
      -static-libgcc
      "-Wl,-rpath,\$ORIGIN/lib"
    )
  endif()
endif()

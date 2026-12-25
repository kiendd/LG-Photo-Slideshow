FROM ubuntu:24.04

ENV DEBIAN_FRONTEND=noninteractive

RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    curl \
    bzip2 \
    xz-utils \
    tar \
    cmake \
    make \
    file \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /opt

# Official webosbrew ARMv7 cross-compilation toolchain (host: linux-aarch64)
RUN curl -fsSL -o /tmp/toolchain.tar.bz2 \
    https://github.com/webosbrew/native-toolchain/releases/download/webos-d7ed7ee.6/arm-webos-linux-gnueabi_sdk-buildroot_linux-aarch64.tar.bz2 \
    && mkdir -p /opt/webos-sdk \
    && tar -xjf /tmp/toolchain.tar.bz2 -C /opt/webos-sdk --strip-components=1 \
    && rm -f /tmp/toolchain.tar.bz2 \
    && /opt/webos-sdk/relocate-sdk.sh

# Official webosbrew SDL-webOS prebuilt ARMv7 SDK
RUN curl -fsSL -o /tmp/sdl2.tar.gz \
    https://github.com/webosbrew/SDL-webOS/releases/download/release-2.30.12-webos.5/SDL2-2.30.12-webos.tar.gz \
    && mkdir -p /opt/sdl2 \
    && tar -xzf /tmp/sdl2.tar.gz -C /opt/sdl2 \
    && rm -f /tmp/sdl2.tar.gz \
    && cp -P /opt/sdl2/lib/libSDL2* /opt/webos-sdk/arm-webos-linux-gnueabi/sysroot/usr/lib/ \
    && cp -r /opt/sdl2/include/SDL2 /opt/webos-sdk/arm-webos-linux-gnueabi/sysroot/usr/include/

ENV LD_LIBRARY_PATH=/opt/webos-sdk/lib
RUN apt-get update && apt-get install -y --no-install-recommends \
    libisl23 libmpfr6 libmpc3 libgmp10 \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /src
COPY . /src

RUN cmake -S /src -B /tmp/build-webos \
    -DCMAKE_TOOLCHAIN_FILE=/opt/webos-sdk/share/buildroot/toolchainfile.cmake \
    -DCMAKE_BUILD_TYPE=Release \
    -DBUILD_TV_APP=ON \
    -DSDL2_INCLUDE_DIR=/opt/sdl2/include/SDL2 \
    -DSDL2_LIB=/opt/sdl2/lib/libSDL2.so \
    && cmake --build /tmp/build-webos --target lg-slideshow -j$(nproc) \
    && mkdir -p /out/lib \
    && cp /tmp/build-webos/lg-slideshow /out/lg-slideshow \
    && /opt/webos-sdk/bin/arm-webos-linux-gnueabi-strip /out/lg-slideshow \
    && cp -L /opt/sdl2/lib/libSDL2-2.0.so.0 /out/lib/libSDL2-2.0.so.0 \
    && echo "=== ELF Header ===" \
    && file /out/lg-slideshow \
    && echo "=== NEEDED libs ===" \
    && /opt/webos-sdk/bin/arm-webos-linux-gnueabi-readelf -d /out/lg-slideshow | grep -E "NEEDED|RPATH|RUNPATH"

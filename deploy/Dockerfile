FROM node:20-bookworm-slim

# Install lightweight image processors (vipsthumbnail preferred on ARMv7 Pi 2, ffmpeg fallback)
RUN apt-get update \
  && apt-get install -y --no-install-recommends libvips-tools ffmpeg \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY dist ./dist

ENV USB_ROOT=/usb
ENV DATA_DIR=/data
ENV PORT=3456
ENV CACHE_MAX_MB=512
ENV MAX_CONCURRENCY=1

EXPOSE 3456

VOLUME ["/usb", "/data"]

CMD ["node", "dist/server/index.js"]

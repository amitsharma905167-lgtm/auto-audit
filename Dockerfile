FROM node:24-bookworm-slim

ENV NEXT_TELEMETRY_DISABLED=1
ENV PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1

WORKDIR /app

# Install lightweight system Chromium for PDF generation only (no 400MB Playwright download)
RUN apt-get update && apt-get install -y --no-install-recommends \
    ca-certificates \
    chromium \
    fonts-liberation \
    && rm -rf /var/lib/apt/lists/*

ENV CHROME_PATH=/usr/bin/chromium

COPY package.json package-lock.json ./
RUN npm ci --include=dev

COPY . .

RUN mkdir -p public/fonts && cp /usr/share/fonts/truetype/liberation/*.ttf public/fonts/ 2>/dev/null || true

RUN npm run build

ENV NODE_ENV=production
ENV DISABLE_BROWSER_CRAWL=true
ENV NODE_OPTIONS="--max-old-space-size=160"

EXPOSE 3000

CMD ["sh", "-c", "exec node ./node_modules/next/dist/bin/next start -H 0.0.0.0 -p ${PORT:-3000}"]

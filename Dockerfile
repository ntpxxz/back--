# ============================================================
#  Backup Monitor API — Dockerfile
#  Node.js 22 Alpine (lightweight)
# ============================================================
FROM node:22-alpine

WORKDIR /app

# Install dependencies first (cache layer)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Copy application code
COPY . .

# Expose API port
EXPOSE 3001

# Health check
HEALTHCHECK --interval=30s --timeout=5s --retries=3 \
  CMD wget -qO- http://localhost:3001/api/health || exit 1

ENV API_PORT=3001
CMD ["node", "server.js"]

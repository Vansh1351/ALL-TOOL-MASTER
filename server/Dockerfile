FROM node:22-bookworm-slim

# Install system dependencies (FFmpeg, Python3 for yt-dlp, git for PO token provider, qpdf, archives, curl)
RUN apt-get update && apt-get install -y \
    ffmpeg \
    python3 \
    python3-pip \
    git \
    ca-certificates \
    curl \
    p7zip-full \
    unrar-free \
    qpdf \
    && rm -rf /var/lib/apt/lists/*

# Install latest yt-dlp with curl-cffi + bgutil-ytdlp-pot-provider plugin (PO Token bypass for YouTube)
RUN pip3 install --no-cache-dir --break-system-packages -U pip && \
    pip3 install --no-cache-dir --break-system-packages -U "yt-dlp[default,curl-cffi]" bgutil-ytdlp-pot-provider

# Create app directory
WORKDIR /app

# Build bgutil-ytdlp-pot-provider HTTP server (generates YouTube PO tokens on 127.0.0.1:4416)
RUN git clone --depth 1 https://github.com/Brainicism/bgutil-ytdlp-pot-provider.git /app/pot-provider && \
    cd /app/pot-provider/server && \
    npm ci --no-audit --no-fund && \
    npx tsc

# Pre-create writable directories
RUN mkdir -p /app/uploads /app/bin

# Install app dependencies (as root for native builds like sharp)
COPY package*.json ./
RUN npm install --production

# Copy application files
COPY . .

# Fix ALL ownership AFTER npm install & copy — ensures node_modules,
# uploads, bin, pot-provider, and all app files are writable by UID 1000 ('node').
RUN chown -R node:node /app

# Switch to non-root user
USER node

# Hugging Face Spaces run on port 7860
EXPOSE 7860
ENV PORT=7860
ENV NODE_ENV=production

# Start PO Token server on 127.0.0.1:4416 in background, then start Express server
CMD ["sh", "-c", "node /app/pot-provider/server/build/main.js --host 127.0.0.1 --port 4416 & exec node --expose-gc --max-old-space-size=4096 server.js"]

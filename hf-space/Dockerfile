# Hugging Face Space for Karobar: pulls the latest game code from GitHub and runs it.
FROM node:20-slim
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /app
# Re-download the code whenever the GitHub repo changes (this line's content changes with each new commit).
ADD https://api.github.com/repos/hanansajid-alt/karobar/commits/main /tmp/latest-commit.json
RUN git clone --depth 1 https://github.com/hanansajid-alt/karobar.git . && npm ci --omit=dev
ENV PORT=7860
EXPOSE 7860
CMD ["node", "server.js"]

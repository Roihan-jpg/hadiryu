FROM node:24.15.0-bookworm-slim@sha256:4e6b70dd6cbfc88c8157ba19aa3d9f9cce6ba4703576d55459e45efcbc9c5f5d
WORKDIR /workspace
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/contracts/package.json packages/contracts/package.json
RUN npm ci --omit=dev --ignore-scripts --workspace @absensi/api --workspace @absensi/contracts --no-audit --no-fund
COPY apps/api/dist apps/api/dist
COPY packages/contracts/dist packages/contracts/dist
COPY apps/web/dist/web/browser apps/web/dist/web/browser
COPY scripts/face-load scripts/face-load
CMD ["node", "scripts/face-load/backend.mjs"]

// Copyright (c) 2026 techhack.nl
// SPDX-License-Identifier: AGPL-3.0-only

/** @type {import('next').NextConfig} */
const nextConfig = {
  // Static HTML export — Caddy serves these files directly from
  // /usr/share/sharvara/web, no Node.js runtime on the NAS itself.
  output: 'export',

  // Each route gets its own directory + index.html (e.g. storage/index.html)
  // rather than storage.html. Matches the Caddyfile's
  // `try_files {path} {path}/index.html /index.html`.
  trailingSlash: true,

  // next/image's default loader needs a Node.js image-optimization server,
  // which does not exist in a static export. Ship images as-is.
  images: {
    unoptimized: true,
  },

  // The API and WebSocket are same-origin (Caddy proxies /api/* on the
  // same :443 the UI is served from), so no rewrites/CORS config needed
  // here — see lib/api.ts.

  reactStrictMode: true,
};

module.exports = nextConfig;

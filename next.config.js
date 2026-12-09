/* eslint-env node */
const webpack = require('webpack');
const path = require('path');

// https://github.com/vercel/next.js/blob/master/packages/next/next-server/server/config.ts
const nextConfig = {
  webpack: config => {
    const oneOfRule = config.module.rules.find(rule => rule.oneOf);

    // Next 12 has multiple TS loaders, and we need to update all of them.
    const tsRules = oneOfRule.oneOf.filter(rule => rule.test && rule.test.toString().includes('tsx|ts'));

    tsRules.forEach(rule => {
      // eslint-disable-next-line no-param-reassign
      rule.include = undefined;
    });

    return config;
  },
  experimental: {
    serverComponentsExternalPackages: ['@vercel/blob', 'undici', 'mammoth', 'pdf-lib'],
  },
  compress: true,
  generateEtags: true,
  pageExtensions: ['tsx', 'mdx', 'ts'],
  poweredByHeader: false,
  productionBrowserSourceMaps: false,
  reactStrictMode: true,
  swcMinify: true,
  transpilePackages: ['@vercel/blob'],
  trailingSlash: false,
  images: {
    domains: ['images.unsplash.com', 'source.unsplash.com', 'ui-avatars.com'],
  },
  async headers() {
    // Security headers on every response. The CSP keeps 'unsafe-inline' for
    // scripts/styles because Next.js emits inline runtime code; it still
    // blocks framing, plug-ins and off-origin connections. Tighten further
    // (remove 'unsafe-inline', add nonces) only after checking the browser
    // console for violations on the pages you actually use.
    // NOTE: the old wildcard CORS block for /api was removed on purpose —
    // this app is same-origin, and Access-Control-Allow-Origin: * must never
    // be combined with Access-Control-Allow-Credentials: true. If a
    // cross-origin web client is ever needed, allow-list its exact origin.
    const csp = [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https:",
      "font-src 'self' data:",
      "connect-src 'self' https://generativelanguage.googleapis.com https://*.googleapis.com https://*.google.com",
      "frame-src 'self' https://*.google.com",
      "frame-ancestors 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "object-src 'none'",
    ].join('; ');
    return [
      {
        source: '/:path*',
        headers: [
          {key: 'Content-Security-Policy', value: csp},
          {key: 'X-Frame-Options', value: 'DENY'},
          {key: 'X-Content-Type-Options', value: 'nosniff'},
          {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
          {key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()'},
          {key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains; preload'},
        ],
      },
    ];
  },
  async rewrites() {
    return [];
  },
};

module.exports = nextConfig;

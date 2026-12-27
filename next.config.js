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

    // The note editor's code blocks come with a library that colours code in 16 languages. Nothing here uses it, and
    // it made up a fifth of what a note needs before it opens. See the stub for how to bring it back.
    Object.assign(config.resolve.alias, {prismjs$: path.resolve(__dirname, 'src/lib/notes/noPrism.js'), 'prismjs/components': false});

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
    // Security headers on every response.
    // The CSP is deliberately narrow: it stops other sites from framing this app
    // (clickjacking) and blocks <base> hijacking, without restricting the many
    // outside scripts, fonts, workers, iframes and APIs the app relies on
    // (pdf.js from unpkg, Google Fonts, the in-app browser, OpenAI, Oracle
    // storage...). Widen it to script/connect rules only after checking the
    // browser console on every page.
    // NOTE: the old wildcard CORS block for /api was removed on purpose —
    // this app is same-origin, and Access-Control-Allow-Origin: * must never
    // be combined with Access-Control-Allow-Credentials: true.
    const csp = ["frame-ancestors 'self'", "base-uri 'self'"].join('; ');
    return [
      {
        source: '/:path*',
        headers: [
          {key: 'Content-Security-Policy', value: csp},
          // SAMEORIGIN, not DENY: the app frames its own pages (Drive file viewer, scroll captures)
          {key: 'X-Frame-Options', value: 'SAMEORIGIN'},
          {key: 'X-Content-Type-Options', value: 'nosniff'},
          {key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin'},
          {key: 'Permissions-Policy', value: 'camera=(self), microphone=(self), geolocation=(), payment=()'},
          {key: 'Strict-Transport-Security', value: 'max-age=63072000'},
        ],
      },
    ];
  },
  async rewrites() {
    // OAuth discovery for AI connectors (Gemini, Claude): see src/app/api/oauth
    return [
      {source: '/.well-known/oauth-protected-resource', destination: '/api/oauth/protected-resource'},
      {source: '/.well-known/oauth-protected-resource/:path*', destination: '/api/oauth/protected-resource'},
      {source: '/.well-known/oauth-authorization-server', destination: '/api/oauth/authorization-server'},
      {source: '/.well-known/oauth-authorization-server/:path*', destination: '/api/oauth/authorization-server'},
      {source: '/.well-known/openid-configuration', destination: '/api/oauth/authorization-server'},
    ];
  },
};

module.exports = nextConfig;

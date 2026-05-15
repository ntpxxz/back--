import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Performance & Build
  output: 'standalone',
  compress: true,
  poweredByHeader: false,

  // Images
  images: {
    formats: ['image/avif', 'image/webp'],
    remotePatterns: [],
  },

  // Experimental optimizations
  experimental: {
    optimizePackageImports: ['lucide-react'],
  },

  // Dev origins
  allowedDevOrigins: ['192.168.101.225', 'localhost', '127.0.0.1'],

  // Headers for performance
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'X-Frame-Options', value: 'SAMEORIGIN' },
          { key: 'X-XSS-Protection', value: '1; mode=block' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
        ],
      },
    ];
  },
};

export default nextConfig;

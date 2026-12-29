import type { NextConfig } from 'next';
import path from 'node:path';

const apiInternalUrl = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:3140';

const nextConfig: NextConfig = {
  output: 'standalone',
  outputFileTracingRoot: path.join(__dirname, '../../'),
  poweredByHeader: false,
  async rewrites() {
    return [
      {
        source: '/api/:path*',
        destination: `${apiInternalUrl}/api/:path*`,
      },
    ];
  },
};

export default nextConfig;

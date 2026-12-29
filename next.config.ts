import type {NextConfig} from 'next';

// Build Cloudflare memakai ekspor statis. File `route.api.ts` hanya dikenali di
// build biasa; di Cloudflare tugasnya diambil alih oleh worker/index.ts.
const isCloudflareBuild = process.env.BUILD_TARGET === 'cloudflare';

const nextConfig: NextConfig = {
  pageExtensions: isCloudflareBuild ? ['tsx', 'ts'] : ['tsx', 'ts', 'api.ts'],
  reactStrictMode: true,
  // Selalu diisi supaya sambungan ke emulator (lib/firebase.ts) terbuang dari build biasa
  env: {NEXT_PUBLIC_FIREBASE_EMULATOR: process.env.NEXT_PUBLIC_FIREBASE_EMULATOR ?? ''},
  eslint: {
    ignoreDuringBuilds: true,
  },
  typescript: {
    ignoreBuildErrors: false,
  },
  // Allow access to remote image placeholder.
  images: {
    unoptimized: isCloudflareBuild,
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'picsum.photos',
        port: '',
        pathname: '/**', // This allows any path under the hostname
      },
    ],
  },
  output: isCloudflareBuild ? 'export' : 'standalone',
  transpilePackages: ['motion'],
  webpack: (config, {dev}) => {
    // HMR is disabled in AI Studio via DISABLE_HMR env var.
    // Do not modify—file watching is disabled to prevent flickering during agent edits.
    if (dev && process.env.DISABLE_HMR === 'true') {
      config.watchOptions = {
        ignored: /.*/,
      };
    }
    return config;
  },
};

export default nextConfig;

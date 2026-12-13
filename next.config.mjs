/** @type {import('next').NextConfig} */
const nextConfig = {
    reactStrictMode: true,
    // Bundle server dependencies into the build. Otherwise Turbopack links them
    // via hashed symlinks in .next/node_modules, which the Firebase deploy drops.
    bundlePagesRouterDependencies: true,
};

export default nextConfig;

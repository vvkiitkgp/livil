const {getDefaultConfig, mergeConfig} = require('@react-native/metro-config');

/**
 * Metro configuration
 * https://reactnative.dev/docs/metro
 *
 * @type {import('@react-native/metro-config').MetroConfig}
 */
const defaultConfig = getDefaultConfig(__dirname);

// Keep Metro out of native build outputs (android/app/build had grown huge).
const existingBlockList = defaultConfig.resolver.blockList;
const existingBlockArr = Array.isArray(existingBlockList)
  ? existingBlockList
  : existingBlockList
  ? [existingBlockList]
  : [];

// `npm run start:prod`: resolve lib/devTarget.prod.ts in place of lib/devTarget.ts, so a dev
// build talks to production (ADR-0038). Release bundles use production either way.
const sourceExts =
  process.env.LIVIL_ENV === 'prod'
    ? ['prod.ts', ...defaultConfig.resolver.sourceExts]
    : defaultConfig.resolver.sourceExts;

const config = {
  resolver: {
    sourceExts,
    // watchman on this machine hangs while crawling the project, which makes
    // `createBundleReleaseJsAndAssets` stall at 0% forever. Metro's built-in
    // node crawler handles these exact files in ~35s, and a release bundle is
    // a one-shot build that never needs a file watcher. So bypass watchman.
    useWatchman: false,
    blockList: [
      ...existingBlockArr,
      /.*\/android\/build\/.*/,
      /.*\/android\/app\/build\/.*/,
      /.*\/android\/\.gradle\/.*/,
      /.*\/ios\/build\/.*/,
      /.*\/ios\/Pods\/.*/,
      /.*\/web\/node_modules\/.*/,
    ],
  },
};

module.exports = mergeConfig(defaultConfig, config);

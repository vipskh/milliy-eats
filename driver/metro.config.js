const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// node_modules (and so Metro's transform cache) is shared with the passenger and owner apps; expo-router's route context is
// transformed with this app's src/app baked in, so each app keeps its own cache key.
config.cacheVersion = 'milliy-driver';

// Ignore editor/sed temp files (e.g. `.!12345!file.tsx`) so they never reach Expo Router's route context.
const tempFiles = /[/\\]\.![^/\\]*$/;
const existing = config.resolver.blockList;
config.resolver.blockList = existing
  ? [...(Array.isArray(existing) ? existing : [existing]), tempFiles]
  : [tempFiles];

module.exports = withNativeWind(config, { input: './src/global.css' });

const { getDefaultConfig } = require('expo/metro-config');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(__dirname);

// node_modules is shared with the passenger and driver apps (a junction), and so is Metro's transform cache. expo-router's route
// context is transformed with this app's src/app baked in, so a cached copy from another app made this one bundle the driver's
// screens. Our own cache key keeps the apps apart.
config.cacheVersion = 'milliy-owner';

// Ignore editor/sed temp files (e.g. `.!12345!file.tsx`) so they never reach Expo Router's route context.
const tempFiles = /[/\\]\.![^/\\]*$/;
const existing = config.resolver.blockList;
config.resolver.blockList = existing
  ? [...(Array.isArray(existing) ? existing : [existing]), tempFiles]
  : [tempFiles];

module.exports = withNativeWind(config, { input: './src/global.css' });

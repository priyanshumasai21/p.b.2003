// Expo SDK 52+ detects npm-workspace monorepos automatically (watchFolders + nodeModulesPaths),
// so @pb2003/shared in ../../packages/shared resolves without manual overrides.
const { getDefaultConfig } = require("expo/metro-config");

module.exports = getDefaultConfig(__dirname);

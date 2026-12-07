module.exports = function (api) {
  api.cache(true);
  return {
    presets: ["babel-preset-expo"],
    // reanimated plugin is added automatically by babel-preset-expo on SDK 50+
  };
};

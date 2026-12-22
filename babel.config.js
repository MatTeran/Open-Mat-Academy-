module.exports = function (api) {
  api.cache(true);
  return {
    // NativeWind used to be wired in here. The app has no className styles, and
    // NativeWind silently dropped `style={({ pressed }) => …}` on every button,
    // so labels and layouts disappeared on phones. Keep it out.
    // babel-preset-expo already registers the Reanimated/Worklets plugin.
    presets: ['babel-preset-expo'],
  };
};

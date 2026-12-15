// Native Android settings of the driver app's build (applied by `expo prebuild`):
// - the taxi server is reached over plain http on the LAN while testing (EXPO_PUBLIC_TAXI_URL=http://10.x...), which a release build
//   refuses unless cleartext traffic is allowed;
// - Yandex MapKit wants Android 8.0 (API 26) or newer.
const { withAndroidManifest, withGradleProperties } = require('expo/config-plugins');

function setProp(props, key, value) {
  const found = props.find((p) => p.type === 'property' && p.key === key);
  if (found) found.value = value;
  else props.push({ type: 'property', key, value });
  return props;
}

module.exports = function withAndroidBuild(config, { cleartext = true, minSdk = 26 } = {}) {
  config = withGradleProperties(config, (mod) => {
    mod.modResults = setProp(mod.modResults, 'android.minSdkVersion', String(minSdk));
    return mod;
  });
  config = withAndroidManifest(config, (mod) => {
    const app = mod.modResults.manifest.application?.[0];
    if (app && cleartext) app.$['android:usesCleartextTraffic'] = 'true';
    return mod;
  });
  return config;
};

// Expo config plugin: registers the V2Ray VpnService and lets Gradle pick up libs/*.aar
// (the Xray core, libv2ray.aar, is downloaded by the GitHub Actions workflow).
const { withAndroidManifest, withAppBuildGradle } = require('expo/config-plugins');

module.exports = function withV2Ray(config) {
  const pkg = config.android && config.android.package;
  if (!pkg) throw new Error('withV2Ray: expo.android.package is missing (run node apply.js)');

  config = withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application[0];
    app.service = app.service || [];
    const name = `${pkg}.V2RayVpnService`;
    if (!app.service.some((s) => s.$['android:name'] === name)) {
      app.service.push({
        $: {
          'android:name': name,
          'android:permission': 'android.permission.BIND_VPN_SERVICE',
          'android:exported': 'false',
        },
        'intent-filter': [{ action: [{ $: { 'android:name': 'android.net.VpnService' } }] }],
      });
    }
    return cfg;
  });

  config = withAppBuildGradle(config, (c) => {
    let g = c.modResults.contents;
    if (!g.includes("fileTree(dir: 'libs'")) {
      g = g.replace(/dependencies\s*\{/, (m) => `${m}\n    implementation fileTree(dir: 'libs', include: ['*.aar'])`);
    }
    if (!g.includes('abiFilters')) {
      g = g.replace(/defaultConfig\s*\{/, (m) => `${m}\n        ndk { abiFilters "arm64-v8a" }`);
    }
    c.modResults.contents = g;
    return c;
  });

  return config;
};

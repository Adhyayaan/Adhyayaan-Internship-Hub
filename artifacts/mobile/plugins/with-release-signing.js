// Signs Android release builds with the private upload key, so `prebuild --clean` keeps it.
// The key and its passwords live outside the repo in ~/.gradle/gradle.properties (ADHYAYAAN_UPLOAD_*); never the public debug key.
const { withAppBuildGradle } = require('expo/config-plugins');

const RELEASE_CONFIG = `
        release {
            if (findProperty('ADHYAYAAN_UPLOAD_STORE_FILE')) {
                storeFile file(ADHYAYAAN_UPLOAD_STORE_FILE)
                storePassword ADHYAYAAN_UPLOAD_STORE_PASSWORD
                keyAlias ADHYAYAAN_UPLOAD_KEY_ALIAS
                keyPassword ADHYAYAAN_UPLOAD_KEY_PASSWORD
            }
        }`;

module.exports = (config) => withAppBuildGradle(config, (cfg) => {
  let gradle = cfg.modResults.contents;
  if (gradle.includes('ADHYAYAAN_UPLOAD_STORE_FILE')) return cfg;
  // After the template's debug signing config: `keyPassword 'android'` closes it.
  const debugEnd = /(signingConfigs\s*\{\s*debug\s*\{[^}]*\})/;
  // The template's release build type signs with the debug key; point it at the release config instead.
  const releaseType = /(buildTypes\s*\{[\s\S]*?release\s*\{[\s\S]*?)signingConfig signingConfigs\.debug/;
  if (!debugEnd.test(gradle) || !releaseType.test(gradle)) {
    throw new Error('with-release-signing: app/build.gradle no longer matches the expected template; update the plugin.');
  }
  gradle = gradle.replace(debugEnd, `$1${RELEASE_CONFIG}`).replace(releaseType, '$1signingConfig signingConfigs.release');
  cfg.modResults.contents = gradle;
  return cfg;
});

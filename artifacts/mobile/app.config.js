// app.json is the config; this only adds Firebase (push notifications) when google-services.json is present.
// That file comes from the Firebase console for package com.adhyayaan.app and is kept out of git (.gitignore).
const fs = require('fs');
const path = require('path');

module.exports = ({ config }) => (fs.existsSync(path.join(__dirname, 'google-services.json'))
  ? { ...config, android: { ...config.android, googleServicesFile: './google-services.json' } }
  : config);

// Production-only installations do not include Karma or its compatibility patch.
const fs = require('node:fs');
if (fs.existsSync('node_modules/karma/package.json')) {
  process.argv.push('--error-on-fail');
  require('patch-package');
}

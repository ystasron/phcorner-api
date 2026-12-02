const path = require('path');
require('dotenv').config({ quiet: true });

const root = path.join(__dirname, '..');

module.exports = {
  root,
  baseUrl: (process.env.BASE_URL || 'https://phcorner.org').replace(/\/+$/, ''),
  sessionFile: path.resolve(root, process.env.SESSION_FILE || 'session.json'),
  browser: process.env.BROWSER || 'chrome',
  requestDelay: Number(process.env.REQUEST_DELAY || 0),
  credentials: {
    login: process.env.PHC_LOGIN || '',
    password: process.env.PHC_PASSWORD || '',
  },
};

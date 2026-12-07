const { PhCornerClient } = require('./src/client');

let singleton = null;

function getClient(options) {
  if (!singleton) singleton = new PhCornerClient(options);
  return singleton;
}

function createClient(options) {
  return new PhCornerClient(options);
}

function login(credentials, options, callback) {
  if (typeof credentials === 'function') {
    callback = credentials;
    credentials = {};
    options = {};
  } else if (typeof options === 'function') {
    callback = options;
    options = {};
  }
  options = options || {};

  const client = getClient(options);
  const promise = client.login(credentials || {}, options);

  if (typeof callback === 'function') {
    promise.then((api) => callback(null, api), (err) => callback(err));
    return undefined;
  }
  return promise;
}

const METHODS = [
  'isLoggedIn',
  'logout',
  'clearSession',
  'saveSession',
  'getCookies',
  'getProfile',
  'updateAccountDetails',
  'setBio',
  'setLocation',
  'setOccupation',
  'setHowDidYouFindUs',
  'setGender',
  'setDateOfBirth',
  'setStatus',
  'updateStatus',
  'deleteStatus',
  'uploadMusic',
  'deleteMusic',
  'setAvatar',
  'deleteAvatar',
  'updatePreferences',
  'setStyle',
  'setTimezone',
  'updatePrivacy',
  'getForums',
  'resolveForum',
  'getNewThreads',
  'getLatestThreads',
  'createThread',
  'postThread',
  'replyToThread',
  'reply',
  'editPost',
  'sendReaction',
  'react',
  'sendShout',
  'shout',
  'resolveMember',
  'sendMessage',
  'sendDM',
  'startConversation',
  'editMessage',
  'editDM',
  'get',
  'request',
  'disconnect',
  'close',
  'quit',
];

const api = { login, createClient, PhCornerClient, client: () => getClient() };

for (const method of METHODS) {
  api[method] = (...args) => getClient()[method](...args);
}

module.exports = api;
module.exports.default = api;

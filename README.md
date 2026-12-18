# Unofficial PHCorner.org API

A pure Node.js HTTP client for PHCorner (phcorner.org). No Chrome, no Puppeteer,
no headless browser. It talks to the site directly with cookies, CSRF tokens,
and HTML form parsing. You can import it as a library (Facebook-chat-api style)
or drive it from small CLI wrappers.

- No browser required, only Node.js and npm
- Browser TLS/HTTP2 fingerprint emulation through impit, so Cloudflare lets
  the requests through
- Login with .env credentials and a persistent cookie session (session.json)
- Profile editing: avatar, bio, location, occupation, gender, preferences,
  privacy, status updates, and profile music (track name, artist, album, cover
  art)
- Posting automation: reply to threads, start threads, react to posts, edit
  posts and DMs, send direct messages, and run bulk queues with a delay

Note: PHCorner permanently locks the date of birth after it is first saved.
Only a forum administrator can correct it, so setting it is guarded.

See [CHANGELOG.md](./CHANGELOG.md) for updates.

## Requirements

- Node.js 20+ (tested on Node 24)
- npm

## Install

    npm install

## Configure

Copy .env.example to .env and fill in your credentials:

    PHC_LOGIN=your_username_or_email
    PHC_PASSWORD=your_password

Optional environment variables:

    BASE_URL        default: https://phcorner.org   Forum base URL
    SESSION_FILE    default: session.json           Where cookies are saved
    REQUEST_DELAY   default: 0                      Milliseconds to wait before each request
    BROWSER         default: chrome                 impit fingerprint profile (chrome, firefox, ...)

## Quick start (library)

The singleton loads saved cookies, or logs in from .env, on the first call.

### Find a thread and react to it

    const phc = require('./index');

    (async () => {
      try {
        // Get the newest threads in a board (id, URL, or name all work)
        const threads = await phc.getNewThreads({ forum: 'Chitchat', limit: 20 });

        // "Search" by filtering the results
        const match = threads.find((t) => /giveaway/i.test(t.title));
        if (!match) return console.log('No matching thread found.');

        console.log('Found:', match.title, match.url);

        // React to the latest post of that thread
        // reactions: like, love, haha, wow, sad, angry (or id 1-6)
        // sending the same reaction again removes it
        const result = await phc.sendReaction(match.lastPostId, 'love');

        if (result.ok) {
          console.log(`Reaction ${result.action} on post ${result.postId}`);
        } else {
          console.error('Failed to react:', result.error);
        }
      } catch (err) {
        console.error('Unexpected error:', err.message);
      } finally {
        await phc.disconnect();
      }
    })();

### Post a thread in a forum

    const phc = require('./index');

    (async () => {
      try {
        // forum can be a board id (509), a board URL, or a board name ("Chitchat")
        const result = await phc.createThread(
          'Chitchat',
          'My new thread title',
          'Body of the post',
          { tags: ['news', 'tech'] }
        );

        if (result.ok) {
          console.log('Thread created:', result.redirect);
        } else {
          console.error('Failed to create thread:', result.error || result.flash);
        }
      } catch (err) {
        console.error('Unexpected error:', err.message);
      } finally {
        await phc.disconnect();
      }
    })();

To post the body from a text file instead of a string:

    await phc.createThread(509, 'My new thread title', '', { file: './body.txt' });

### Other ways to use it

Callback style:

    const { login } = require('./index');

    login({ login: 'user', password: 'pass' }, (err, api) => {
      if (err) return console.error(err);
      api.setBio('hello').then(() => api.disconnect());
    });

Multiple clients:

    const { createClient } = require('./index');

    const client = await createClient().login({ login: 'u', password: 'p' });
    await client.setLocation('Cebu');
    await client.disconnect();

## CLI

Account and profile:

    npm run login                       # log in (or reuse saved cookies)
    npm run login -- --force            # clear cookies, log in fresh
    npm run profile -- show
    npm run profile -- bio "Hello PHCorner"
    npm run profile -- status "Hello PHCorner"
    npm run profile -- music ./song.mp3 --title "Song name" --artist "Artist" --cover ./poster.jpg
    npm run profile -- avatar ./photo.jpg
    npm run profile -- details --bio "Hi" --location "Manila" --gender male
    npm run profile -- style dark
    npm run profile -- timezone Asia/Manila

The dob command is permanent and requires an extra flag:

    npm run profile -- dob 1995-06-15 --yes-i-understand

Posting:

    npm run post -- boards                              # list boards and ids
    npm run post -- new-threads Chitchat --limit 5      # newest threads in a board
    npm run post -- react https://phcorner.org/posts/32194106/ love
    npm run post -- thread Chitchat "My new thread title" "Body of the post"
    npm run post -- thread 509 "My new thread title" --file ./body.txt --tags "news, tech"
    npm run post -- reply <thread> "Hello PHCorner" --quote 32194106
    npm run post -- dm getFUKed "Subject" "Hello there"
    npm run post -- edit https://phcorner.org/posts/32194106/ "Updated text"
    npm run post -- bulk ./posts.json --delay 8000

Notes:

- <thread> accepts a numeric id or a full PHCorner URL.
- Messages are plain text by default. Add --html to send raw HTML.
- Thread titles must be more than 3 words (at least 4 words).
- Use --file <path> to read the body from a UTF-8 text file.
- Use --dry-run with bulk to print what would be posted without sending.
- Editing is only allowed for a few minutes after posting. After that, the
  client throws a "can no longer edit" error.
- Starting direct messages depends on your account's permissions.

Bulk file format (posts.json):

    [
      { "type": "reply", "thread": "https://phcorner.org/threads/slug.123/", "message": "First" },
      { "type": "reply", "thread": "123", "quote": "32194106", "message": "Quoted reply" },
      { "type": "thread", "forum": "Chitchat", "title": "My new thread title", "message": "Body", "tags": ["news"] }
    ]

## API reference

All async write methods return { ok, flash, error, url }. Reads return plain
data. See [DOCS.md](./DOCS.md) for every function with its description and a
runnable example.

Main groups:

- Session: login, isLoggedIn, logout / clearSession, saveSession, getCookies,
  disconnect
- Profile: getProfile, updateAccountDetails, setBio, setLocation,
  setOccupation, setHowDidYouFindUs, setGender, setDateOfBirth,
  setStatus / updateStatus, deleteStatus, uploadMusic, deleteMusic, setAvatar,
  deleteAvatar
- Preferences and privacy: updatePreferences, setStyle, setTimezone,
  updatePrivacy
- Forums and threads: getForums, resolveForum, getNewThreads / getLatestThreads,
  createThread / postThread, replyToThread / reply
- Posts and reactions: editPost, sendReaction / react
- Shoutbox: sendShout / shout
- Direct messages: resolveMember, sendMessage / sendDM / startConversation,
  editMessage / editDM
- Raw requests: get, request

Preference and privacy keys are the site's native field names:

    await phc.updatePreferences({
      'user[style_variation]': 'alternate',
      'option[content_show_signature]': true,
    });

    await phc.updatePrivacy({
      'privacy[allow_post_profile]': 'none',
    });

## How it works

1. impit fetches pages with a Chrome-like TLS/HTTP2 fingerprint (Cloudflare
   rejects a plain fetch() with "403 Just a moment...").
2. cheerio parses the XenForo form, its _xfToken CSRF value, and every current
   field.
3. The form is re-submitted with only the requested fields changed, so
   unrelated values (including the rich-text bio) are preserved.
4. Set-Cookie headers are stored in session.json and reused on later runs.

## Session persistence

session.json holds the PHCorner cookies (xf_session, xf_csrf, and any
Cloudflare clearance). It is reused automatically. session.json and .env are
git-ignored.

## Troubleshooting

- Cloudflare 403 / "Just a moment...": try a different BROWSER profile (for
  example firefox), or check whether your IP is being challenged.
- Date of birth is permanent. Contact an admin to correct it.
- Login blocked or captcha: retry, slow down with REQUEST_DELAY, and avoid
  rapid repeated requests.
- Bio gets reset: only setBio or updateAccountDetails({ bio }) changes it;
  other updates preserve it.

Use responsibly and follow PHCorner's rules.

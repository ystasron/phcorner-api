# Unofficial PHCorner.org API

A **pure Node.js HTTP client** for PHCorner (`phcorner.org`) — no Chrome, no
Puppeteer, no headless browser. It talks to the site directly with cookies,
CSRF tokens, and HTML form parsing, and can be imported like a library
(Facebook-chat-api-style) or driven from small CLI wrappers.

- No browser required — Node.js + npm only
- Browser TLS/HTTP2 fingerprint emulation through [`impit`](https://www.npmjs.com/package/impit), so Cloudflare lets the requests through
- Login with `.env` credentials and persistent cookie session (`session.json`)
- Profile editing: avatar, bio ("About you"), location, occupation, gender,
  "How did you find us", date of birth*, preferences and privacy
- Posting automation: reply to threads (optionally quoting a post), start new
  threads, edit posts and direct messages, and run bulk posting queues with a
  configurable delay

> \* PHCorner permanently locks the date of birth after it is first saved. It can
> only be corrected by a forum administrator. Setting it is guarded.

## Requirements

- Node.js 20+ (tested on Node 24)
- npm

## Install

```bash
npm install
```

## Configure

Copy `.env.example` to `.env` and fill in your credentials:

```ini
PHC_LOGIN=your_username_or_email
PHC_PASSWORD=your_password
```

Optional environment variables:

| Variable        | Default                 | Description                                            |
| --------------- | ----------------------- | ------------------------------------------------------ |
| `BASE_URL`      | `https://phcorner.org`  | Forum base URL                                         |
| `SESSION_FILE`  | `session.json`          | Where cookies are saved between runs                   |
| `REQUEST_DELAY` | `0`                     | Milliseconds to wait before each request               |
| `BROWSER`       | `chrome`                | `impit` fingerprint profile (`chrome`, `firefox`, ...) |

## CLI

```bash
npm run login                                  # log in (or reuse saved cookies)
npm run login -- --force                       # clear cookies, log in fresh

npm run profile -- show
npm run profile -- bio "Hello PHCorner"
npm run profile -- location "Manila"
npm run profile -- occupation "Engineer"
npm run profile -- findus "Google"
npm run profile -- gender male|female|none
npm run profile -- avatar ./photo.jpg
npm run profile -- avatar --delete
npm run profile -- details --bio "Hi" --location "Manila" --gender male
npm run profile -- style system|light|dark
npm run profile -- timezone Asia/Manila
npm run profile -- prefs '{"option[content_show_signature]":true}'
npm run profile -- privacy '{"privacy[allow_post_profile]":"none"}'
```

`dob` additionally requires `--yes-i-understand` because it is permanent.

```bash
npm run profile -- dob 1995-06-15 --yes-i-understand
```

## Posting CLI

Reply to a thread, start a thread, or run a queue of posts:

```bash
npm run post -- boards                              # list boards and their ids
npm run post -- boards --json                       # same, as JSON
npm run post -- new-threads                         # newest threads, site-wide
npm run post -- new-threads Chitchat --limit 5      # newest threads in a board
npm run post -- react https://phcorner.org/posts/32194106/ love
npm run post -- thread Chitchat "My thread title" "Body of the post"
npm run post -- thread 509 "My new thread title" "Body of the post"
npm run post -- thread https://phcorner.org/forums/509/ "My title" "Body"
npm run post -- reply <thread> "Hello PHCorner"
npm run post -- reply https://phcorner.org/threads/some-slug.123/ "Nice thread" --quote 32194106
npm run post -- thread 509 "My title" "Body" --tags "news, tech" --prefix 149
npm run post -- thread 509 "My title" --file ./body.txt
npm run post -- reply 2648780 --file ./reply.txt
npm run post -- dm https://phcorner.org/members/1603870/ "Subject" "Hello there"
npm run post -- dm getFUKed "Subject" --file ./dm.txt
npm run post -- edit https://phcorner.org/posts/32194106/ "Updated text"
npm run post -- edit https://phcorner.org/direct-messages/replies/7786860/ "Updated text" --dm
npm run post -- bulk ./posts.json --delay 8000
```

### Direct messages

`npm run post -- dm` (or `phc.sendMessage()`) starts a direct message. The
recipient can be a member id, member URL, or username:

```bash
npm run post -- dm https://phcorner.org/members/1603870/ "Subject" "Hello there"
npm run post -- dm 1603870 "Subject" --file ./dm.txt
npm run post -- dm getFUKed "Subject" "Hello there" --open-invite
```

Starting direct messages depends on your account's permissions on PHCorner; if
the account is not allowed, it fails with a clear permission error.

### Editing posts and messages

Edit a thread post with `editPost()` (or `npm run post -- edit`). Pass the message
as a post URL, post id, or a URL containing `#post-<id>`. Add `--dm` (or pass a
direct-message URL) to edit a direct-message message instead:

```bash
npm run post -- edit https://phcorner.org/posts/32194106/ "Updated text"
npm run post -- edit 32194106 --file ./updated.txt
npm run post -- edit https://phcorner.org/direct-messages/replies/7786860/ "Updated text" --dm
```

PHCorner enforces an edit time limit (a few minutes after posting). After that
window, the edit page returns HTTP 403 and the client throws a clear "can no longer
edit" error.

### Posting a text file as the body

Use `--file <path>` (alias `--message-file`) to read the thread or reply body from
a `.txt` file instead of passing it on the command line:

```bash
npm run post -- thread 509 "My title" --file ./body.txt
npm run post -- reply 2648780 --file ./reply.txt --quote 32194106
```

The file is read as UTF-8 plain text (same escaping/newline handling as an inline
message); add `--html` if the file already contains HTML. In bulk mode, `--file`
is used as the fallback body for actions that have no `message`, and an action can
set its own `"messageFile": "./body.txt"`.

From the library, pass a `file` option (or make the message an object):

```js
await phc.postThread(509, 'My new thread title', { file: './body.txt' });
await phc.replyToThread(2648780, { file: './reply.txt' });

// Same thing with an explicit options argument:
await phc.createThread(509, 'My new thread title', '', { file: './body.txt' });
await phc.replyToThread(2648780, '', { file: './reply.txt' });
```

> `body.txt` on its own is not a string in JavaScript. Use `'./body.txt'` as a
> string, or `{ file: './body.txt' }` as shown above.

### Choosing the board

`createThread` (and `npm run post -- thread`) picks the board from the `forum`
argument, which can be any of:

- a numeric board id — `509`
- a board URL — `https://phcorner.org/forums/509/`
- a board name — `"Chitchat"`, `"Android Applications"`, `"Crypto, Earn, & Referrals"`

Run `npm run post -- boards` (or `await phc.getForums()`) to see every board and
its id. Names are matched case-insensitively and ignore emoji; an ambiguous name
throws with the matching boards listed.

`<thread>` accepts a numeric id or a full PHCorner URL. Messages are plain text
by default (`--html` treats them as raw HTML).

`posts.json` is an array of actions run sequentially with a delay between them:

```json
[
  { "type": "reply", "thread": "https://phcorner.org/threads/slug.123/", "message": "First" },
  { "type": "reply", "thread": "123", "quote": "32194106", "message": "Quoted reply" },
  { "type": "thread", "forum": "Chitchat", "title": "My title", "message": "Body", "tags": ["news"] }
]
```

Use `--dry-run` to print what would be posted without sending anything.

## Library usage

### Singleton (simplest)

Import once and call functions. It loads saved cookies (or logs in from `.env`)
on the first call.

```js
const phc = require('./index');

const profile = await phc.getProfile();
console.log(profile);

await phc.setBio('Hello from the API');
await phc.setLocation('Manila');
await phc.setAvatar('./photo.jpg');
await phc.setStyle('dark');

await phc.replyToThread('https://phcorner.org/threads/slug.123/', 'Thanks for sharing!');
await phc.createThread(509, 'My thread title', 'Hello world', { tags: ['news'] });

const boards = await phc.getForums();
console.log(boards);
await phc.createThread('Chitchat', 'My chitchat thread', 'Hello world');
```

### Callback style (facebook-chat-api-like)

```js
const { login } = require('./index');

login({ login: 'user', password: 'pass' }, (err, api) => {
  if (err) return console.error(err);
  api.setBio('hello').then(() => api.disconnect());
});
```

### Multiple clients

```js
const { createClient } = require('./index');

const client = await createClient().login({ login: 'u', password: 'p' });
await client.setLocation('Cebu');
await client.disconnect();
```

## API reference

All async write methods return `{ ok, flash, error, url }`; reads return plain
data.

> See [DOCS.md](./DOCS.md) for every function with its description and a runnable
> example.

| Method | Description |
| --- | --- |
| `login(credentials?, options?)` | Load saved cookies or log in. `options.force` clears cookies first. |
| `isLoggedIn()` | `true`/`false` for the current session. |
| `logout()` / `clearSession()` | Clear cookies and delete the saved session. |
| `getProfile()` | Current account details (username, bio, location, occupation, gender, DOB). |
| `updateAccountDetails(fields)` | Update any of `bio`, `location`, `occupation`, `findus`, `gender`, `dob`. |
| `setBio(text)` | Set "About you" (rich text). |
| `setLocation(text)` | Set location. |
| `setOccupation(text)` | Set occupation. |
| `setHowDidYouFindUs(text)` | Set the custom field. |
| `setGender(value)` | `male`, `female`, or `none`. |
| `setDateOfBirth(dob)` | `YYYY-MM-DD` or `none`. **Permanent once set.** |
| `setAvatar(filePath)` | Upload a new profile picture. |
| `deleteAvatar()` | Remove the current avatar. |
| `updatePreferences(values)` | Generic map of preference field -> value. |
| `setStyle(variation)` | `system`, `light`, or `dark`. |
| `setTimezone(zone)` | e.g. `Asia/Manila`. |
| `updatePrivacy(values)` | Generic map of privacy field -> value. |
| `getForums()` | List boards: `{ id, title, url }[]`. Use it to choose where to post. |
| `resolveForum(input)` | Resolve an id, URL, or board name to `{ id, title, url }`. |
| `getNewThreads(options?)` | Newest threads. Site-wide by default; pass `forum` (id, URL, or name) to scope it to one board. Options: `forum`, `page`, `limit`, `includeSticky`. Returns `{ id, title, url, author, authorId, authorUrl, createdAt, createdTimestamp, replies, views, lastPostAt, lastPostTimestamp, lastPostId, lastPoster, forum, isSticky }[]`. |
| `getLatestThreads(options?)` | Alias of `getNewThreads`. |
| `createThread(forum, title, message, options?)` | Start a thread. `forum` is a board id, URL, or name (e.g. `"Chitchat"`). Options: `prefixId`, `tags`, `type` (`discussion`/`question`), `html`, `watch`, `file` (read body from a text file). |
| `replyToThread(thread, message, options?)` | Reply to a thread. Options: `quotePostId`, `html`, `watch`, `file` (read body from a text file). |
| `postThread(...)` / `reply(...)` | Aliases for the two methods above. |
| `editPost(post, message, options?)` | Edit a thread post. `post` is a post id, post URL, or `#post-<id>` URL. Options: `html`, `file`/`messageFile`. |
| `sendReaction(post, reaction?)` | React to a post. `post` is a post id or URL (including `#post-<id>`). `reaction` is `like`, `love`/`heart`, `haha`, `wow`, `sad`, `angry`, or an id (1–6); send the same reaction again to remove it. Returns `{ ok, postId, reactionId, action, removed, error, url }`. |
| `react(post, reaction?)` | Alias of `sendReaction`. |
| `resolveMember(input)` | Resolve a member id, URL, or username to `{ id, username, url }`. |
| `sendMessage(recipient, title, message, options?)` | Start a direct message. `recipient` is an id, URL, or username. Options: `html`, `file`/`messageFile`, `openInvite`, `lock`. Requires DM permission. |
| `sendDM(...)` / `startConversation(...)` | Aliases for `sendMessage`. |
| `editMessage(target, message, options?)` | Edit a direct-message message. `target` is a direct-message URL or message id. Options: `html`, `file`/`messageFile`. Alias: `editDM`. |
| `saveSession()` | Write cookies to `SESSION_FILE`. |
| `getCookies()` | Return cookies for the current session. |
| `get(path, options?)` | Raw GET request through the authenticated client. |
| `request(method, path, options?)` | Raw request (`GET`, `POST`, ...). |
| `disconnect()` / `close()` / `quit()` | No-ops kept for API compatibility. |

Preference/privacy keys are the site's native field names, for example:

```js
await phc.updatePreferences({
  'user[style_variation]': 'alternate',
  'option[content_show_signature]': true,
  'alert[post_quote]': true,
});

await phc.updatePrivacy({
  'privacy[allow_post_profile]': 'none',
  'privacy[allow_send_personal_conversation]': 'members',
});
```

### Method examples

Every example uses the singleton and loads `session.json` or logs in from `.env`
automatically. Write methods resolve to `{ ok, flash, error, url }`; reads resolve
to plain data.

#### `login(credentials?, options?)`

```js
const phc = require('./index');

(async () => {
  try {
    const api = await phc.login({ login: 'your_username', password: 'your_password' });

    if (await api.isLoggedIn()) {
      console.log('Logged in successfully!');
    } else {
      console.error('Login was not confirmed.');
    }
  } catch (err) {
    console.error('Login failed:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

Pass `{ force: true }` as the second argument to clear saved cookies first:

```js
await phc.login({ login: 'your_username', password: 'your_password' }, { force: true });
```

#### `createClient(options?)`

```js
const { createClient } = require('./index');

(async () => {
  let client;
  try {
    client = createClient();
    await client.login({ login: 'your_username', password: 'your_password' });

    const profile = await client.getProfile();
    console.log('Logged in as:', profile.username);
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    if (client) await client.disconnect();
  }
})();
```

#### `client()`

```js
const phc = require('./index');

(async () => {
  try {
    const client = phc.client();
    console.log('Using the same client:', client === phc.client());
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `isLoggedIn()`

```js
const phc = require('./index');

(async () => {
  try {
    const loggedIn = await phc.isLoggedIn();
    console.log(loggedIn ? 'Session is active.' : 'Not logged in.');
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `logout()` / `clearSession()`

```js
const phc = require('./index');

(async () => {
  try {
    await phc.logout(); // clearSession() is an alias
    console.log('Cookies and saved session cleared.');
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `getProfile()`

```js
const phc = require('./index');

(async () => {
  try {
    const profile = await phc.getProfile();
    console.log(profile);
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `updateAccountDetails(fields)`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.updateAccountDetails({
      bio: 'Hello PHCorner',
      location: 'Manila',
      occupation: 'Engineer',
      findus: 'Google',
      gender: 'male',
    });

    if (result.ok) {
      console.log('Account details saved!', result.profile);
    } else {
      console.error('Failed to update account:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `setBio(text)`

```js
const phc = require('./index');

(async () => {
  try {
    // Automatically loads session.json or logs in using your .env credentials
    const result = await phc.setBio('How are you?');

    if (result.ok) {
      console.log('Bio updated successfully!');
    } else {
      console.error('Failed to update bio:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `setLocation(text)`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.setLocation('Manila');

    if (result.ok) {
      console.log('Location updated successfully!');
    } else {
      console.error('Failed to update location:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `setOccupation(text)`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.setOccupation('Engineer');

    if (result.ok) {
      console.log('Occupation updated successfully!');
    } else {
      console.error('Failed to update occupation:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `setHowDidYouFindUs(text)`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.setHowDidYouFindUs('Google');

    if (result.ok) {
      console.log('"How did you find us" updated successfully!');
    } else {
      console.error('Failed to update field:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `setGender(value)`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.setGender('male'); // 'male', 'female', or 'none'

    if (result.ok) {
      console.log('Gender updated successfully!');
    } else {
      console.error('Failed to update gender:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `setDateOfBirth(dob)`

```js
const phc = require('./index');

(async () => {
  try {
    // WARNING: PHCorner permanently locks the date of birth after the first save.
    const result = await phc.setDateOfBirth('1995-06-15'); // YYYY-MM-DD or 'none'

    if (result.ok) {
      console.log('Date of birth updated successfully!');
    } else {
      console.error('Failed to update date of birth:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `setAvatar(filePath)`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.setAvatar('./photo.jpg');

    if (result.ok) {
      console.log('Avatar updated successfully!', result.avatar);
    } else {
      console.error('Failed to update avatar:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `deleteAvatar()`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.deleteAvatar();

    if (result.ok) {
      console.log('Avatar deleted successfully!');
    } else {
      console.error('Failed to delete avatar:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `updatePreferences(values)`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.updatePreferences({
      'option[content_show_signature]': true,
      'alert[post_quote]': true,
    });

    if (result.ok) {
      console.log('Preferences updated successfully!');
    } else {
      console.error('Failed to update preferences:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `setStyle(variation)`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.setStyle('dark'); // 'system', 'light', or 'dark'

    if (result.ok) {
      console.log('Style updated successfully!');
    } else {
      console.error('Failed to update style:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `setTimezone(zone)`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.setTimezone('Asia/Manila');

    if (result.ok) {
      console.log('Timezone updated successfully!');
    } else {
      console.error('Failed to update timezone:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `updatePrivacy(values)`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.updatePrivacy({
      'privacy[allow_post_profile]': 'none',
      'privacy[allow_send_personal_conversation]': 'members',
    });

    if (result.ok) {
      console.log('Privacy updated successfully!');
    } else {
      console.error('Failed to update privacy:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `getForums()`

```js
const phc = require('./index');

(async () => {
  try {
    const boards = await phc.getForums();
    for (const board of boards) console.log(board.id, board.title);
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `resolveForum(input)`

```js
const phc = require('./index');

(async () => {
  try {
    const board = await phc.resolveForum('Chitchat');
    console.log(board); // { id: '18', title: '💬 Chitchat', url: '...' }
  } catch (err) {
    console.error('Board not found:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `createThread(forum, title, message, options?)`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.createThread(
      'Chitchat',
      'My new thread title',
      'Body of the post',
      { tags: ['news', 'tech'] }
    );

    if (result.ok) {
      console.log('Thread created successfully!', result.redirect);
    } else {
      console.error('Failed to create thread:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

To post the body from a `.txt` file instead of a string:

```js
const result = await phc.createThread(509, 'My new thread title', '', { file: './body.txt' });
```

#### `postThread(forum, title, message, options?)`

Alias of `createThread`.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.postThread(509, 'My new thread title', 'Body of the post');

    if (result.ok) {
      console.log('Thread created successfully!', result.redirect);
    } else {
      console.error('Failed to create thread:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

To post the body from a `.txt` file instead of a string:

```js
const result = await phc.postThread(509, 'My new thread title', { file: './body.txt' });
```

#### `replyToThread(thread, message, options?)`

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.replyToThread(
      'https://phcorner.org/threads/some-slug.123/',
      'Thanks for sharing!',
      { quotePostId: '32194106' }
    );

    if (result.ok) {
      console.log('Reply posted successfully!', result.redirect);
    } else {
      console.error('Failed to reply:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

To reply with the body from a `.txt` file instead of a string:

```js
const result = await phc.replyToThread(2648780, { file: './reply.txt' });
```

#### `reply(thread, message, options?)`

Alias of `replyToThread`.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.reply(123, 'Thanks for sharing!');

    if (result.ok) {
      console.log('Reply posted successfully!', result.redirect);
    } else {
      console.error('Failed to reply:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `editPost(post, message, options?)`

Edits one of your thread posts. `post` can be a post id, a `/posts/<id>/` URL, or a
URL with `#post-<id>`.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.editPost(
      'https://phcorner.org/posts/32194106/',
      'Updated text'
    );

    if (result.ok) {
      console.log('Post updated!', result.redirect);
    } else {
      console.error('Failed to edit post:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `resolveMember(input)`

```js
const phc = require('./index');

(async () => {
  try {
    const member = await phc.resolveMember('https://phcorner.org/members/1603870/');
    console.log(member); // { id: '1603870', username: 'getFUKed', url: '...' }
  } catch (err) {
    console.error('Member not found:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `sendMessage(recipient, title, message, options?)`

Starts a direct message. Requires your account to have permission to start DMs.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.sendMessage(
      'https://phcorner.org/members/1603870/',
      'Subject',
      'Hello there!'
    );

    if (result.ok) {
      console.log('Direct message sent successfully!', result.redirect);
    } else {
      console.error('Failed to send direct message:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

Send the body from a file: `await phc.sendMessage(1603870, 'Subject', { file: './dm.txt' });`

`sendDM(...)` and `startConversation(...)` are aliases of `sendMessage(...)`.

#### `editMessage(target, message, options?)`

Edits a direct-message message. `target` can be a direct-message URL (such as
`/direct-messages/replies/<id>/`) or a message id. `editDM(...)` is an alias.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.editMessage(
      'https://phcorner.org/direct-messages/replies/7786860/',
      'Updated text'
    );

    if (result.ok) {
      console.log('Direct message updated!', result.redirect);
    } else {
      console.error('Failed to edit message:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `saveSession()`

```js
const phc = require('./index');

(async () => {
  try {
    const session = await phc.saveSession();
    console.log('Session saved:', session.savedAt, `(${session.cookies.length} cookies)`);
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `getCookies()`

```js
const phc = require('./index');

(async () => {
  try {
    const cookies = await phc.getCookies();
    console.log(cookies.map((cookie) => cookie.name).join(', '));
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `get(path, options?)`

```js
const phc = require('./index');

(async () => {
  try {
    const page = await phc.get('/forums/');
    console.log(page.status, page.url, page.body.length);
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `request(method, path, options?)`

```js
const phc = require('./index');

(async () => {
  try {
    const page = await phc.request('GET', '/forums/', {
      headers: { 'accept-language': 'en-US' },
    });

    console.log(page.status, page.url);
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

#### `disconnect()` / `close()` / `quit()`

```js
const phc = require('./index');

(async () => {
  try {
    await phc.disconnect(); // close() and quit() are aliases
    console.log('Client disconnected.');
  } catch (err) {
    console.error('Unexpected error:', err.message);
  }
})();
```

## How it works

1. `impit` fetches pages with a Chrome-like TLS/HTTP2 fingerprint (Cloudflare
   rejects a plain `fetch()` with `403 Just a moment...`).
2. `cheerio` parses the XenForo form, its `_xfToken` CSRF value, and every
   current field.
3. The form is re-submitted with only the requested fields changed, so unrelated
   values (including the rich-text bio) are preserved.
4. `Set-Cookie` headers are stored in `session.json` and reused on later runs.

## What a user can edit

- **Account details:** avatar, bio, location, occupation, gender, "How did you
  find us", date of birth, birthday privacy
- **Preferences:** style (light/dark/system), timezone, email/layout/content
  options, alert toggles
- **Privacy:** profile posts and direct messages permissions, DOB visibility
- **Security/email:** password, change email, connected accounts
- **Other:** following/ignoring, alerts, bookmarks, reactions

## Session persistence

`session.json` holds the PHCorner cookies (`xf_session`, `xf_csrf`, and any
Cloudflare clearance). It is reused automatically. `session.json` and `.env`
are git-ignored.

## Notes & troubleshooting

- **Cloudflare `403 / "Just a moment..."`:** this is why `impit` is used instead
  of `fetch`. If it still happens, try a different `BROWSER` profile (e.g.
  `firefox`), or check whether your IP is being challenged.
- **Date of birth is permanent.** PHCorner shows "Once your birthday has been
  entered, it cannot be changed." Contact an admin to correct it.
- **Login blocked / captcha:** retry, slow down with `REQUEST_DELAY`, and avoid
  rapid repeated requests.
- **Bio gets reset:** the client re-submits the bio parsed from the page. Only
  `setBio`/`updateAccountDetails({ bio })` changes it; other updates preserve it.
- Use responsibly and follow PHCorner's rules.

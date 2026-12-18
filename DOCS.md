# Unofficial PHCorner API — Function Documentation

Complete reference for every function exported by `index.js` and every method on
`PhCornerClient`. Examples use the singleton (`require('./index')`), which loads
`session.json` or logs in from `.env` automatically.

- **Write methods** return `{ ok, flash, error, url, ... }`.
- **Read methods** return plain data (objects, arrays, booleans).
- **Throws** on network/auth errors; write failures are reported via `ok: false`.

See the [README](./README.md) for install, configuration, and CLI usage.

## Contents

- [Client functions](#client-functions): `login`, `createClient`, `client`, `PhCornerClient`
- [Session functions](#session-functions): `isLoggedIn`, `logout`, `clearSession`, `saveSession`, `getCookies`, `disconnect`, `close`, `quit`
- [Account functions](#account-functions): `getProfile`, `updateAccountDetails`, `setBio`, `setLocation`, `setOccupation`, `setHowDidYouFindUs`, `setGender`, `setDateOfBirth`, `setStatus`, `updateStatus`, `deleteStatus`, `uploadMusic`, `deleteMusic`, `setAvatar`, `deleteAvatar`, `updatePreferences`, `setStyle`, `setTimezone`, `updatePrivacy`
- [Board and posting functions](#board-and-posting-functions): `getForums`, `resolveForum`, `getNewThreads`, `getLatestThreads`, `createThread`, `postThread`, `replyToThread`, `reply`, `editPost`, `sendReaction`, `react`, `sendShout`, `shout`
- [Direct message functions](#direct-message-functions): `resolveMember`, `sendMessage`, `sendDM`, `startConversation`, `editMessage`, `editDM`
- [Raw request functions](#raw-request-functions): `get`, `request`

---

## Client functions

### `login(credentials?, options?, callback?)`

Loads saved cookies from `SESSION_FILE`; if they are still valid it reuses the
session. Otherwise it logs in with the supplied credentials or `PHC_LOGIN` /
`PHC_PASSWORD`. `options.force` clears saved cookies first. Returns the client.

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

Force a fresh login (ignore saved cookies):

```js
await phc.login({ login: 'your_username', password: 'your_password' }, { force: true });
```

Callback style:

```js
const { login } = require('./index');

login({ login: 'your_username', password: 'your_password' }, (err, api) => {
  if (err) return console.error(err.message);
  api.setBio('Hello').then(() => api.disconnect());
});
```

### `createClient(options?)`

Creates a new independent client with its own cookie jar and session. Use this
when you need more than one account at the same time. Options can override
`baseUrl`, `sessionFile`, `browser`, `requestDelay`, `credentials`, `login`, and
`password`.

```js
const { createClient } = require('./index');

(async () => {
  let client;
  try {
    client = createClient({ requestDelay: 1000 });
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

### `client()`

Returns the shared singleton used by all top-level functions. It creates the
singleton on first call but does not log in by itself.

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

### `new PhCornerClient(options?)`

The underlying class. Equivalent to `createClient()` but constructed directly.
Every instance method below is also available on the singleton.

```js
const { PhCornerClient } = require('./index');

(async () => {
  const client = new PhCornerClient({ requestDelay: 500 });
  try {
    await client.login({ login: 'your_username', password: 'your_password' });
    console.log(await client.getProfile());
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await client.disconnect();
  }
})();
```

---

## Session functions

### `isLoggedIn()`

Checks whether the current session is authenticated. Returns `true` or `false`.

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

### `logout()`

Clears the in-memory cookies and deletes the saved session file. Returns the
client.

```js
const phc = require('./index');

(async () => {
  try {
    await phc.logout();
    console.log('Cookies and saved session cleared.');
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

### `clearSession()`

Alias of `logout()`.

```js
const phc = require('./index');

(async () => {
  try {
    await phc.clearSession();
    console.log('Session cleared.');
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

### `saveSession()`

Writes the current cookies to `SESSION_FILE`. Returns
`{ savedAt, url, cookies }`.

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

### `getCookies()`

Returns the current cookies as an array of
`{ name, value, domain, path, expires, secure, httpOnly }`.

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

### `disconnect()`

No-op kept for API compatibility (the HTTP client keeps no open sockets). Returns
the client.

```js
const phc = require('./index');

(async () => {
  try {
    await phc.disconnect();
    console.log('Client disconnected.');
  } catch (err) {
    console.error('Unexpected error:', err.message);
  }
})();
```

### `close()`

Alias of `disconnect()`.

```js
const phc = require('./index');

(async () => {
  try {
    await phc.close();
    console.log('Client closed.');
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

### `quit()`

Alias of `disconnect()`.

```js
const phc = require('./index');

(async () => {
  try {
    await phc.quit();
    console.log('Client quit.');
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

---

## Account functions

### `getProfile()`

Returns the current account details:
`{ username, bio, location, occupation, howDidYouFindUs, gender, dateOfBirth }`.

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

### `updateAccountDetails(fields)`

Updates any combination of `bio`, `location`, `occupation`, `findus`, `gender`,
and `dob`. Other fields are preserved. Returns `{ ok, flash, error, url, profile }`.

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

### `setBio(text)`

Sets the "About you" field (rich text). Returns `{ ok, flash, error, url, profile }`.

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

### `setLocation(text)`

Sets the profile location. Returns a write result.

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

### `setOccupation(text)`

Sets the occupation custom field. Returns a write result.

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

### `setHowDidYouFindUs(text)`

Sets the "How did you find us" custom field. Returns a write result.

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

### `setGender(value)`

Sets gender to `male`, `female`, or `none`. Returns a write result.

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

### `setDateOfBirth(dob)`

Sets the date of birth as `YYYY-MM-DD` (or `none`). **PHCorner permanently locks
it after the first save — only an admin can change it later.** Returns a write
result.

```js
const phc = require('./index');

(async () => {
  try {
    // WARNING: this is permanent after the first save.
    const result = await phc.setDateOfBirth('1995-06-15');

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

### `setStatus(message, options?)`

Posts a status update on your own profile (a profile post on your member page).
Options: `html` (treat the message as raw HTML), `file`/`messageFile` (read the
message from a text file). Returns `{ ok, flash, error, url, redirect, userId,
profilePostId? }`. `updateStatus()` is an alias.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.setStatus('Listening to Bow Bow Bow 🎵');

    if (result.ok) {
      console.log('Status posted!', result.profilePostId || result.redirect);
    } else {
      console.error('Failed to update status:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

### `uploadMusic(file, options?)`

Uploads an MP3 to your profile music player and then saves the track details.
Options:

- `title` (alias `name`) — track name shown in the player
- `artist` — artist name
- `album` — album name
- `cover` (alias `poster`) — cover/poster image (`png`, `jpg`, `gif`, or `webp`)

Metadata is only changed for the options you pass; anything omitted keeps the
ID3 data the site extracts from the file. Returns `{ ok, flash, error, url,
redirect, trackId, trackUrl, profileUrl, title, artist, album }`.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.uploadMusic('./song.mp3', {
      title: 'Bow Bow Bow',
      artist: 'Artist name',
      cover: './poster.webp',
    });

    if (result.ok) {
      console.log('Music uploaded!', result.trackUrl);
    } else {
      console.error('Failed to upload music:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

### `deleteStatus(options?)`

Deletes a status from your profile. With no arguments it removes your newest
status; pass a profile-post id (or `{ profilePostId }`) to remove a specific
one. Options: `reason` (shown in the moderation note) and `hard` (permanently
delete instead of soft-delete). Returns `{ ok, flash, error, url, redirect,
profilePostId, deleted }`.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.deleteStatus();

    if (result.ok) {
      console.log('Status deleted:', result.profilePostId);
    } else {
      console.error('Failed to delete status:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

### `deleteMusic(options?)`

Deletes a track from your profile music player. With no arguments it removes
the newest track; pass a track id (or `{ trackId }`) to remove a specific one.
Options: `reason` and `hard`. Returns
`{ ok, flash, error, url, redirect, trackId, trackUrl, deleted }`.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.deleteMusic();

    if (result.ok) {
      console.log('Track deleted:', result.trackId);
    } else {
      console.error('Failed to delete track:', result.error || result.flash);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

### `setAvatar(filePath)`

Uploads a new profile picture. Returns
`{ ok, flash, error, url, avatar, changed }`.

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

### `deleteAvatar()`

Removes the current profile picture. Returns a write result.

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

### `updatePreferences(values)`

Updates preferences using the site's native field names (partial updates are
merged into the existing form). Returns a write result.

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

### `setStyle(variation)`

Sets the theme: `system`, `light`, or `dark`. Returns a write result.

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

### `setTimezone(zone)`

Sets the account timezone, e.g. `Asia/Manila`. Returns a write result.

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

### `updatePrivacy(values)`

Updates privacy settings using the site's native field names. Returns a write
result.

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

---

## Board and posting functions

### `getForums()`

Lists boards as `{ id, title, url }[]`. Use it to choose where to post.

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

### `resolveForum(input)`

Resolves a board id, forum URL, or board name (e.g. `"Chitchat"`) to
`{ id, title, url }`. Throws when the name is missing or ambiguous.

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

### `getNewThreads(options?)`

Returns the newest threads. With no options it reads the site-wide new-topics list;
pass `forum` (board id, URL, or name) to list that board's newest threads instead.

Options:

- `forum` — board id, URL, or name (omit for the whole site)
- `page` — page number (default `1`)
- `limit` — keep only the first N threads
- `includeSticky` — keep pinned threads (skipped by default)

Each thread is `{ id, title, url, author, authorId, authorUrl, createdAt,
createdTimestamp, replies, views, lastPostAt, lastPostTimestamp, lastPostId,
lastPoster, forum, isSticky }`. `forum` is `{ id, title, url }`.

```js
const phc = require('./index');

(async () => {
  try {
    const newest = await phc.getNewThreads({ limit: 5 });
    for (const thread of newest) console.log(thread.id, thread.title);

    const chitchat = await phc.getNewThreads({ forum: 'Chitchat', limit: 5 });
    console.log(chitchat.map((thread) => thread.title));
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

### `getLatestThreads(options?)`

Alias of `getNewThreads()`.

```js
const threads = await phc.getLatestThreads({ forum: 509, limit: 10 });
```

### `createThread(forum, title, message, options?)`

Starts a new thread. `forum` is a board id, URL, or name. The `title` must be more than 3 words (at least 4 words); PHCorner rejects shorter titles. Options:

- `prefixId` — thread prefix id (forum default when omitted)
- `tags` — array or comma-separated string
- `type` — `discussion` (default) or `question`
- `html` — treat the message as raw HTML
- `watch` — `true`/`false` to watch/unwatch the thread
- `file` / `messageFile` — read the body from a text file

Returns `{ ok, flash, error, url, redirect, threadId, forumId, forumTitle? }`.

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

Post the body from a `.txt` file:

```js
const result = await phc.createThread(509, 'My new thread title', '', { file: './body.txt' });
```

### `postThread(forum, title, message, options?)`

Alias of `createThread()`. The same title requirement applies: more than 3 words (at least 4 words).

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

Post the body from a `.txt` file:

```js
const result = await phc.postThread(509, 'My new thread title', { file: './body.txt' });
```

### `replyToThread(thread, message, options?)`

Replies to a thread. `thread` is a thread id or URL. Options:

- `quotePostId` — quote an existing post (pre-fills the editor)
- `html` — treat the message as raw HTML
- `watch` — `true`/`false` to watch/unwatch the thread
- `file` / `messageFile` — read the body from a text file

Returns `{ ok, flash, error, url, redirect, threadId, postId? }`.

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

Reply with the body from a `.txt` file:

```js
const result = await phc.replyToThread(2648780, { file: './reply.txt' });
```

### `reply(thread, message, options?)`

Alias of `replyToThread()`.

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

### `editPost(post, message, options?)`

Edits one of your thread posts. `post` can be a post id, a `/posts/<id>/` URL, or a
URL containing `#post-<id>`. Options: `html`, `file`/`messageFile`.

PHCorner enforces an edit time limit. Once it expires, the edit page returns HTTP
403 and this method throws a clear "can no longer edit" error.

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

### `sendReaction(post, reaction?)`

Reacts to a post. `post` can be a post id, a `/posts/<id>/` URL, or a thread URL
ending in `#post-<id>`. `reaction` is `like` (default), `love` (alias `heart`),
`haha`, `wow`, `sad`, `angry`, or a numeric reaction id (`1`–`6`). Sending the same reaction
again removes it.

Returns `{ ok, postId, reactionId, action, removed, error, url }`, where `action`
is `"insert"` or `"delete"` when the site reports it.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.sendReaction(
      'https://phcorner.org/threads/some-slug.123/#post-32194106',
      'love'
    );

    if (result.ok) {
      console.log(result.removed ? 'Reaction removed.' : 'Reaction added!');
    } else {
      console.error('Failed to react:', result.error);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

### `react(post, reaction?)`

Alias of `sendReaction()`. `await phc.react(32194106, 'like');`

### `sendShout(message, options?)`

Posts a message to the shoutbox on the PHCorner home page. Options:
`file`/`messageFile` (read the message from a text file) and `lastId` (the
shout id the client has seen; defaults to the newest one on the page).
Messages are plain text/BB code and limited by the site (currently 280
characters). Returns `{ ok, flash, error, url, redirect, shoutId, time? }`.
`shout()` is an alias.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.sendShout('Good morning, PHCorner!');

    if (result.ok) {
      console.log('Shout posted!', result.shoutId);
    } else {
      console.error('Failed to shout:', result.error);
    }
  } catch (err) {
    console.error('Unexpected error:', err.message);
  } finally {
    await phc.disconnect();
  }
})();
```

---

## Direct message functions

> Starting direct messages depends on your PHCorner account group/permissions.
> If the account is not allowed, `sendMessage()` throws a permission error.

### `resolveMember(input)`

Resolves a member id, member URL, or username to `{ id, username, url }`. Numeric
ids and URLs fetch the member page to read the exact username.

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

### `sendMessage(recipient, title, message, options?)`

Starts a new direct message (XenForo conversation). `recipient` is a member id,
member URL, or username. Options:

- `html` — treat the message as raw HTML
- `file` / `messageFile` — read the body from a text file
- `openInvite` — allow recipients to invite others
- `lock` — lock the conversation

Returns `{ ok, flash, error, url, redirect, conversationId?, recipient, title }`.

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

Send the body from a `.txt` file:

```js
const result = await phc.sendMessage(1603870, 'Subject', { file: './dm.txt' });
```

### `sendDM(recipient, title, message, options?)`

Alias of `sendMessage()`.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.sendDM(1603870, 'Subject', 'Hello there!');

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

### `startConversation(recipient, title, message, options?)`

Alias of `sendMessage()`.

```js
const phc = require('./index');

(async () => {
  try {
    const result = await phc.startConversation(1603870, 'Subject', 'Hello there!');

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

### `editMessage(target, message, options?)`

Edits a direct-message message. `target` can be a direct-message URL (such as
`/direct-messages/replies/<id>/`) or a message id. Options: `html`,
`file`/`messageFile`.

The same edit time limit applies: after the window closes, the edit page returns
HTTP 403 and the client throws a "can no longer edit" error.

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

### `editDM(target, message, options?)`

Alias of `editMessage()`.

```js
const result = await phc.editDM(7786860, 'Updated text');
```

---

## Raw request functions

### `get(path, options?)`

Sends an authenticated GET and returns `{ status, url, headers, body }`.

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

### `request(method, path, options?)`

Sends an arbitrary authenticated request. Options: `headers`, `body`, `referer`,
`origin`, `timeout`. Returns `{ status, url, headers, body }`.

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

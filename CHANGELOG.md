# Changelog

All notable changes to the unofficial PHCorner.org API are documented here.
The project follows [Semantic Versioning](https://semver.org/).

## [1.4.2] - 2026-12-18

### Fixed

- **Shoutbox:** `sendShout(message, options?)` now supports the USS Accelerator
  shoutbox on the home page. It reads the widget config, posts JSON to
  `/shouts/post` with a nonce and CSRF token, and falls back to the legacy
  siropu shoutbox when present.

### Documentation

- **Thread titles:** Documented that `createThread()` / `postThread()` titles
  must be more than 3 words (at least 4 words); PHCorner rejects shorter titles.

## [1.4.1] - 2026-12-12

### Fixed

- **Bot check:** Requests now detect the site's Anubis proof-of-work challenge
  (HTTP 429/503 "Making sure you're not a bot!"), solve the SHA-256 challenge,
  and retry automatically. This fixes the misleading "Login form not found"
  error during login and other operations.

## [1.4.0] - 2026-12-07

### Added

- **Shoutbox:** `sendShout(message, options?)` posts a message to the shoutbox
  on the PHCorner home page. Supports `file`/`messageFile` and `lastId`.
  Returns `shoutId` and `time` when the site reports them. `shout` is an alias.
- **CLI:** `npm run post -- shout "<message>" [--file <message.txt>]`.

## [1.3.0] - 2026-12-07

### Added

- **Delete status:** `deleteStatus(options?)` removes your newest profile
  status, or a specific one by `profilePostId`. Supports `reason` and `hard`.
  Returns `profilePostId` and `deleted`.
- **Delete profile music:** `deleteMusic(options?)` removes your newest profile
  track, or a specific one by `trackId`. Supports `reason` and `hard`. Returns
  `trackId` and `deleted`.
- **CLI:** `npm run profile -- status --delete [id]` and
  `npm run profile -- music --delete [id]`.

## [1.2.0] - 2026-12-07

### Added

- **Status updates:** `setStatus(message, options?)` posts a status on your own
  profile (the member page). Supports raw HTML or a text file and returns
  `profilePostId` when the site reports it. `updateStatus` is an alias.
- **Profile music:** `uploadMusic(file, options?)` uploads an MP3 to the profile
  music player and sets the track `title` (name), `artist`, `album`, and `cover`
  (poster image). Returns the new `trackId` and `trackUrl`.
- **CLI:** `npm run profile -- status "<text>"` and
  `npm run profile -- music <file> --title "<name>" --cover <image>`.

## [1.1.0] - 2026-12-02

### Added

- **Newest threads:** `getNewThreads(options?)` returns the newest threads,
  site-wide by default or scoped to one board with `forum` (board id, URL, or
  name). Supports `page`, `limit`, and `includeSticky`. `getLatestThreads` is an
  alias. Each thread includes `id`, `title`, `url`, `author`, `authorId`,
  `authorUrl`, `createdAt`, `createdTimestamp`, `replies`, `views`, `lastPostAt`,
  `lastPostTimestamp`, `lastPostId`, `lastPoster`, `forum`, and `isSticky`.
- **Reactions:** `sendReaction(post, reaction?)` reacts to a post by id or URL
  (including `#post-<id>`), with reaction names `like`, `love`/`heart`, `haha`,
  `wow`, `sad`, `angry`, or a numeric reaction id (1–6). Sending the same
  reaction again removes it. `react` is an alias. Results report `ok`,
  `postId`, `reactionId`, `action`, `removed`, and `error`.
- **CLI:** `npm run post -- new-threads [forum] [--limit <n>] [--page <n>]
  [--include-sticky] [--json]` lists newest threads, and
  `npm run post -- react <post> [reaction]` sends a reaction.
- **Parsing:** abbreviated reply/view counts such as `1K` are converted to
  numbers, and pinned threads are excluded from newest-thread results unless
  requested.

## [1.0.0] - 2026-12-02

### Added

- Pure Node.js PHCorner client with `impit` browser fingerprinting, cookie
  sessions, login, and CSRF form handling.
- Profile editing: avatar, bio, location, occupation, gender, "How did you find
  us", date of birth, preferences, privacy, style, and timezone.
- Forum and posting automation: board listing, resolving boards, starting threads,
  replying (including quotes), editing posts, and bulk posting queues.
- Direct messages: starting conversations, resolving members, and editing
  messages.
- CLI wrappers for login, profile, and posting under `npm run login`,
  `npm run profile`, and `npm run post`.

const fs = require('fs');
const path = require('path');
const { PhCornerClient } = require('./client');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function usage() {
  console.log(`PHCorner posting automation (HTTP only)

Usage:
  node src/post.js boards [--json]
  node src/post.js new-threads [forum] [--limit <n>] [--page <n>] [--include-sticky] [--json]
  node src/post.js react <post> [reaction]
  node src/post.js shout "<message>" [--file <message.txt>] [--dry-run]
  node src/post.js reply <thread> [--file <message.txt>] "<message>" [--quote <postId>] [--html] [--watch|--no-watch]
  node src/post.js thread <forum> "<title>" [--file <message.txt>] "<message>" [--prefix <id>] [--tags "a, b"] [--type discussion|question] [--html]
  node src/post.js dm <recipient> "<title>" [--file <message.txt>] "<message>" [--html] [--open-invite] [--lock]
  node src/post.js edit <message-or-post> [--file <message.txt>] "<message>" [--html] [--dm]
  node src/post.js bulk <file.json> [--delay <ms>] [--file <message.txt>]

<thread> accepts a numeric id or a full PHCorner URL.
<forum> chooses the board: numeric id, forum URL, or board name (e.g. "Chitchat").
<recipient> accepts a member id, member URL, or username.
<message-or-post> accepts a post/message URL or numeric id (see --dm).

bulk file format (array of actions):
  [
    { "type": "reply", "thread": "https://phcorner.org/threads/slug.123/", "message": "Hello" },
    { "type": "thread", "forum": "509", "title": "My title", "message": "Body", "tags": ["news"] },
    { "type": "reply", "thread": "https://phcorner.org/threads/slug.123/", "quote": "32194106", "message": "+1" },
    { "type": "thread", "forum": "Chitchat", "title": "From a file", "messageFile": "./body.txt" }
  ]

Options:
  --file <path>      Read the post body from a text file (alias: --message-file).
                     In bulk mode it is the fallback body for actions without a message.
  --quote <postId>   Quote that post when replying (pre-fills the editor).
  --html             Treat the message as raw HTML instead of plain text.
  --prefix <id>      Thread prefix id (uses the forum default when omitted).
  --tags "a, b"      Comma-separated thread tags.
  --type <type>      discussion (default) or question.
  --watch/--no-watch Watch or unwatch the thread after posting.
  --open-invite      Allow recipients to invite others (direct messages).
  --lock             Lock the direct message conversation.
  --dm               Treat the edit target as a direct-message message (not a thread post).
  --delay <ms>       Delay between bulk actions (default 5000).

new-threads without a forum lists the newest threads from the whole site;
pass a board id, URL, or name to list that board's newest threads.
react reaction may be like, love/heart, haha, wow, sad, angry, or a reaction id (1-6).`);
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) {
      positionals.push(arg);
      continue;
    }
    if (arg === '--html') flags.html = true;
    else if (arg === '--watch') flags.watch = true;
    else if (arg === '--no-watch') flags.watch = false;
    else if (arg === '--dry-run') flags.dryRun = true;
    else if (arg === '--json') flags.json = true;
    else if (arg === '--open-invite') flags.openInvite = true;
    else if (arg === '--lock') flags.lock = true;
    else if (arg === '--dm') flags.dm = true;
    else if (arg === '--include-sticky') flags.includeSticky = true;
    else {
      const eq = arg.indexOf('=');
      if (eq > 0) {
        flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      } else {
        flags[arg.slice(2)] = argv[i + 1];
        i += 1;
      }
    }
  }
  return { positionals, flags };
}

function optionsFrom(flags, extra = {}) {
  const opts = { ...extra };
  if (flags.html) opts.html = true;
  if (flags.watch !== undefined) opts.watch = flags.watch;
  if (flags.prefix !== undefined) opts.prefixId = flags.prefix;
  if (flags.tags !== undefined) opts.tags = flags.tags;
  if (flags.type !== undefined) opts.type = flags.type;
  if (flags.openInvite !== undefined) opts.openInvite = flags.openInvite;
  if (flags.lock !== undefined) opts.lock = flags.lock;
  return opts;
}

function report(result, label) {
  if (!result.ok) {
    console.error(`FAILED ${label}: ${result.error}`);
    return false;
  }
  const parts = [result.flash || 'Posted'];
  if (result.postId) parts.push(`post ${result.postId}`);
  if (result.messageId) parts.push(`message ${result.messageId}`);
  if (result.redirect) parts.push(result.redirect);
  console.log(`OK ${label}: ${parts.join(' | ')}`);
  return true;
}

function loadBulk(file) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
  const data = JSON.parse(fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, ''));
  const list = Array.isArray(data) ? data : data.actions || data.posts;
  if (!Array.isArray(list) || !list.length) {
    throw new Error('Bulk file must be an array of actions (or { "actions": [...] }).');
  }
  return list;
}

function readMessageFile(file) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) throw new Error(`Message file not found: ${abs}`);
  return fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
}

function fileFlag(flags) {
  return flags.file || flags['message-file'];
}

function messageFrom(action, flags) {
  const file = action.messageFile || action.message_file || action.file || fileFlag(flags);
  return file ? readMessageFile(file) : action.message;
}

async function runBulk(client, file, flags) {
  const list = loadBulk(file);
  const delay = Number(
    flags.delay !== undefined ? flags.delay : process.env.REQUEST_DELAY || 5000
  );
  let failures = 0;

  for (let i = 0; i < list.length; i += 1) {
    const action = list[i] || {};
    const label = `[${i + 1}/${list.length}] ${action.type || (action.thread ? 'reply' : 'thread')}`;

    if (flags.dryRun) {
      console.log(`${label}: ${JSON.stringify(action)}`);
      continue;
    }

    try {
      let result;
      if (action.type === 'thread' || action.forum) {
        result = await client.createThread(
          action.forum,
          action.title,
          messageFrom(action, flags),
          optionsFrom(flags, {
            prefixId: action.prefixId !== undefined ? action.prefixId : flags.prefix,
            tags: action.tags !== undefined ? action.tags : flags.tags,
            type: action.type === 'thread' ? action.discussionType || action.threadType : undefined,
            html: Boolean(action.html),
            watch: action.watch,
          })
        );
      } else if (action.type === 'reply' || action.thread) {
        result = await client.replyToThread(
          action.thread,
          messageFrom(action, flags),
          optionsFrom(flags, {
            quotePostId: action.quote,
            html: Boolean(action.html),
            watch: action.watch,
          })
        );
      } else {
        throw new Error('Unknown action type. Use "reply" or "thread".');
      }
      if (!report(result, label)) failures += 1;
    } catch (err) {
      failures += 1;
      console.error(`FAILED ${label}: ${err.message}`);
    }

    if (i < list.length - 1 && delay > 0) await sleep(delay);
  }

  return failures;
}

async function main() {
  const { positionals, flags } = parseArgs(process.argv.slice(2));
  const [cmd, ...rest] = positionals;

  if (!cmd || ['-h', '--help', 'help'].includes(cmd)) {
    usage();
    return;
  }

  const client = new PhCornerClient();
  let failures = 0;

  try {
    switch (cmd) {
      case 'boards': {
        const forums = await client.getForums();
        if (flags.json) {
          console.log(JSON.stringify(forums, null, 2));
        } else {
          for (const forum of forums) console.log(`${forum.id}\t${forum.title}`);
        }
        break;
      }
      case 'new-threads': {
        const options = {};
        if (rest[0]) options.forum = rest[0];
        if (flags.limit !== undefined) options.limit = Number(flags.limit);
        if (flags.page !== undefined) options.page = Number(flags.page);
        if (flags.includeSticky) options.includeSticky = true;

        const threads = await client.getNewThreads(options);
        if (flags.json) {
          console.log(JSON.stringify(threads, null, 2));
        } else {
          for (const thread of threads) {
            const forum = thread.forum && thread.forum.title ? ` [${thread.forum.title}]` : '';
            console.log(
              `${thread.id}\t${thread.createdAt}\t${thread.title} — ${thread.author}${forum}`
            );
          }
        }
        break;
      }
      case 'react': {
        if (!rest[0])
          throw new Error('Usage: react <post> [like|love|heart|haha|wow|sad|angry|<id>]');
        const result = await client.sendReaction(rest[0], rest[1] || 'like');
        if (!result.ok) {
          failures += 1;
          console.error(`FAILED react: ${result.error}`);
        } else {
          console.log(
            `OK react: ${result.removed ? 'removed' : 'added'} reaction ${result.reactionId} on post ${result.postId}`
          );
        }
        break;
      }
      case 'shout': {
        const file = fileFlag(flags);
        const message = file ? readMessageFile(file) : rest.join(' ');
        if (!message.trim()) throw new Error('Usage: shout "<message>" [--file <message.txt>]');
        if (flags.dryRun) {
          console.log(`shout: ${file ? `[file ${file}] ` : ''}${message}`);
          break;
        }
        const result = await client.sendShout(message);
        if (!result.ok) {
          failures += 1;
          console.error(`FAILED shout: ${result.error}`);
        } else {
          console.log(
            `OK shout: ${result.flash}${result.shoutId ? ` | shout ${result.shoutId}` : ''}`
          );
        }
        break;
      }
      case 'reply': {
        if (!rest[0]) throw new Error('Usage: reply <thread> [--file <message.txt>] "<message>"');
        const file = fileFlag(flags);
        const message = file ? readMessageFile(file) : rest.slice(1).join(' ');
        if (flags.dryRun) {
          console.log(`reply ${rest[0]}: ${file ? `[file ${file}] ` : ''}${message}`);
          break;
        }
        const result = await client.replyToThread(
          rest[0],
          message,
          optionsFrom(flags, { quotePostId: flags.quote })
        );
        if (!report(result, 'reply')) failures += 1;
        break;
      }
      case 'thread': {
        if (!rest[0] || !rest[1])
          throw new Error('Usage: thread <forum> "<title>" [--file <message.txt>] "<message>"');
        const file = fileFlag(flags);
        const message = file ? readMessageFile(file) : rest.slice(2).join(' ');
        if (flags.dryRun) {
          console.log(`thread ${rest[0]}: ${rest[1]} | ${file ? `[file ${file}] ` : ''}${message}`);
          break;
        }
        const result = await client.createThread(
          rest[0],
          rest[1],
          message,
          optionsFrom(flags)
        );
        if (!report(result, 'thread')) failures += 1;
        break;
      }
      case 'dm': {
        if (!rest[0] || !rest[1])
          throw new Error('Usage: dm <recipient> "<title>" [--file <message.txt>] "<message>"');
        const file = fileFlag(flags);
        const message = file ? readMessageFile(file) : rest.slice(2).join(' ');
        if (flags.dryRun) {
          console.log(`dm ${rest[0]}: ${rest[1]} | ${file ? `[file ${file}] ` : ''}${message}`);
          break;
        }
        const result = await client.sendMessage(
          rest[0],
          rest[1],
          message,
          optionsFrom(flags)
        );
        if (!report(result, 'dm')) failures += 1;
        break;
      }
      case 'edit': {
        if (!rest[0])
          throw new Error('Usage: edit <message-or-post> [--file <message.txt>] "<message>" [--dm]');
        const file = fileFlag(flags);
        const message = file ? readMessageFile(file) : rest.slice(1).join(' ');
        if (flags.dryRun) {
          console.log(
            `edit ${rest[0]}: ${file ? `[file ${file}] ` : ''}${message}${flags.dm ? ' [dm]' : ''}`
          );
          break;
        }
        const result =
          flags.dm || /direct-messages/i.test(rest[0])
            ? await client.editMessage(rest[0], message, optionsFrom(flags))
            : await client.editPost(rest[0], message, optionsFrom(flags));
        if (!report(result, 'edit')) failures += 1;
        break;
      }
      case 'bulk': {
        if (!rest[0]) throw new Error('Usage: bulk <file.json>');
        failures = await runBulk(client, rest[0], flags);
        break;
      }
      default:
        throw new Error(`Unknown command "${cmd}". Run with --help.`);
    }
  } finally {
    client.disconnect();
  }

  if (failures) process.exitCode = 1;
  process.exit(process.exitCode || 0);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

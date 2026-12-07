const { PhCornerClient } = require('./client');

function parseJsonArg(arg) {
  if (!arg) throw new Error('Expected a JSON object argument.');
  try {
    return JSON.parse(arg);
  } catch {
    throw new Error(`Invalid JSON: ${arg}`);
  }
}

function parseFlags(args) {
  const flags = {};
  for (let i = 0; i < args.length; i += 1) {
    const arg = args[i];
    if (!arg.startsWith('--')) continue;
    const eq = arg.indexOf('=');
    if (eq > 0) {
      flags[arg.slice(2, eq)] = arg.slice(eq + 1);
      continue;
    }
    const key = arg.slice(2);
    const next = args[i + 1];
    if (next !== undefined && !next.startsWith('--')) {
      flags[key] = next;
      i += 1;
    } else {
      flags[key] = true;
    }
  }
  return flags;
}

function usage() {
  console.log(`PHCorner profile automation (HTTP only)

Usage:
  node src/profile.js show
  node src/profile.js bio "<text>"
  node src/profile.js location "<text>"
  node src/profile.js occupation "<text>"
  node src/profile.js findus "<text>"
  node src/profile.js gender <male|female|none>
  node src/profile.js dob <YYYY-MM-DD>        (permanent; needs --yes-i-understand)
  node src/profile.js status "<text>"
  node src/profile.js status --delete [profilePostId]
  node src/profile.js music <audioPath> [--title "Name"] [--artist "Name"] [--album "Name"] [--cover <imagePath>]
  node src/profile.js music --delete [trackId]
  node src/profile.js avatar <imagePath>
  node src/profile.js avatar --delete
  node src/profile.js details --bio "<text>" --location "<text>" --occupation "<text>" --gender male --findus "<text>"
  node src/profile.js style <system|light|dark>
  node src/profile.js timezone <Area/City>
  node src/profile.js prefs '{"option[content_show_signature]":true}'
  node src/profile.js privacy '{"privacy[allow_post_profile]":"none"}'

WARNING: PHCorner locks the date of birth once set — it cannot be changed
by you afterwards (admin only). The dob command requires --yes-i-understand.`);
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  if (!cmd || ['-h', '--help', 'help'].includes(cmd)) {
    usage();
    return;
  }

  const client = new PhCornerClient();
  let result;

  try {
    switch (cmd) {
      case 'show':
        console.log(JSON.stringify(await client.getProfile(), null, 2));
        break;
      case 'bio':
        result = await client.setBio(rest.join(' '));
        break;
      case 'location':
        result = await client.setLocation(rest.join(' '));
        break;
      case 'occupation':
        result = await client.setOccupation(rest.join(' '));
        break;
      case 'findus':
        result = await client.setHowDidYouFindUs(rest.join(' '));
        break;
      case 'gender':
        if (!['male', 'female', 'none'].includes(rest[0]))
          throw new Error('gender must be male, female, or none');
        result = await client.setGender(rest[0]);
        break;
      case 'dob':
        if (!rest.includes('--yes-i-understand'))
          throw new Error(
            'Date of birth is permanent once saved and cannot be changed by you (admin only). ' +
              'Re-run with --yes-i-understand if you are sure.'
          );
        result = await client.setDateOfBirth(rest.find((a) => a !== '--yes-i-understand'));
        break;
      case 'status':
        result =
          rest[0] === '--delete'
            ? await client.deleteStatus(rest[1])
            : await client.setStatus(rest.join(' '));
        break;
      case 'music': {
        if (rest[0] === '--delete') {
          result = await client.deleteMusic(rest[1]);
          break;
        }
        const flags = parseFlags(rest.slice(1));
        result = await client.uploadMusic(rest[0], {
          title: flags.title,
          artist: flags.artist,
          album: flags.album,
          cover: flags.cover,
        });
        break;
      }
      case 'avatar':
        result =
          rest[0] === '--delete' ? await client.deleteAvatar() : await client.setAvatar(rest[0]);
        break;
      case 'details': {
        const opts = {};
        for (let i = 0; i < rest.length; i += 2) {
          const key = rest[i].replace(/^--/, '');
          opts[key] = rest[i + 1];
        }
        if (opts.dob && opts.dob !== 'none' && !rest.includes('--yes-i-understand'))
          throw new Error(
            'Date of birth is permanent once saved and cannot be changed by you (admin only). ' +
              'Add --yes-i-understand if you are sure.'
          );
        result = await client.updateAccountDetails(opts);
        break;
      }
      case 'style':
        result = await client.setStyle(rest[0]);
        break;
      case 'timezone':
        result = await client.setTimezone(rest[0]);
        break;
      case 'prefs':
        result = await client.updatePreferences(parseJsonArg(rest[0]));
        break;
      case 'privacy':
        result = await client.updatePrivacy(parseJsonArg(rest[0]));
        break;
      default:
        throw new Error(`Unknown command "${cmd}". Run with --help.`);
    }

    if (result) {
      if (!result.ok) {
        console.error(`Failed: ${result.error}`);
        process.exitCode = 1;
      } else if (result.deleted) {
        const what = result.profilePostId ? `status #${result.profilePostId}` : `track #${result.trackId}`;
        console.log(`Deleted ${what}${result.flash ? `: ${result.flash}` : '.'}`);
      } else if (result.trackUrl) {
        console.log(`Music uploaded: ${result.title || result.trackId} -> ${result.trackUrl}`);
      } else {
        console.log(`Saved${result.flash ? `: ${result.flash}` : '.'} (${result.url})`);
      }
    }
  } finally {
    client.disconnect();
  }

  process.exit(process.exitCode || 0);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

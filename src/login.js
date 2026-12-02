const { PhCornerClient } = require('./client');
const config = require('./config');

(async () => {
  const force = process.argv.includes('--force');
  const client = new PhCornerClient();

  try {
    await client.login({}, { force });
    console.log('Login successful.');
    console.log(`Session saved to ${config.sessionFile}`);
    const profile = await client.getProfile().catch(() => null);
    if (profile && profile.username) console.log(`Account: ${profile.username}`);
  } finally {
    client.disconnect();
  }

  process.exit(0);
})().catch((err) => {
  console.error(err.message);
  process.exit(1);
});

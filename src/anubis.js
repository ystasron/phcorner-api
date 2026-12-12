const crypto = require('crypto');

function parseJsonScript(html, id) {
  const re = new RegExp(`<script id="${id}" type="application/json">([\\s\\S]*?)</script>`);
  const match = re.exec(html || '');
  if (!match) return null;
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function isAnubisChallenge(body) {
  return typeof body === 'string' && body.includes('id="anubis_challenge"');
}

function solveProofOfWork(randomData, difficulty) {
  const fullBytes = Math.floor(difficulty / 2);
  const oddNibble = difficulty % 2 !== 0;
  for (let nonce = 0; ; nonce += 1) {
    const hash = crypto.createHash('sha256').update(randomData + nonce, 'utf8').digest();
    let ok = true;
    for (let i = 0; i < fullBytes; i += 1) {
      if (hash[i] !== 0) {
        ok = false;
        break;
      }
    }
    if (ok && oddNibble && hash[fullBytes] >> 4 !== 0) ok = false;
    if (ok) return { hash: hash.toString('hex'), nonce };
  }
}

async function solveChallenge(html, targetUrl, fetchRaw) {
  const payload = parseJsonScript(html, 'anubis_challenge');
  if (!payload || !payload.challenge || !payload.rules) return false;

  const prefix = parseJsonScript(html, 'anubis_base_prefix') || '';
  const difficulty = Number(payload.rules.difficulty);
  const startedAt = Date.now();
  const { hash, nonce } = solveProofOfWork(payload.challenge.randomData, difficulty);

  const params = new URLSearchParams();
  params.set('id', payload.challenge.id);
  params.set('response', hash);
  params.set('nonce', String(nonce));
  params.set('redir', targetUrl);
  params.set('elapsedTime', String(Date.now() - startedAt));

  const res = await fetchRaw(
    `${prefix}/.within.website/x/cmd/anubis/api/pass-challenge?${params.toString()}`
  );
  return Boolean(res && res.status < 400);
}

module.exports = { isAnubisChallenge, solveChallenge, solveProofOfWork, parseJsonScript };

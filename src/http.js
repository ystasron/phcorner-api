const { Impit } = require('impit');
const { isAnubisChallenge, solveChallenge } = require('./anubis');

const sleepDefault = (ms) => new Promise((r) => setTimeout(r, ms));

function defaultPath(pathname) {
  const i = pathname.lastIndexOf('/');
  return i <= 0 ? '/' : pathname.slice(0, i);
}

function domainMatches(host, domain) {
  const h = host.toLowerCase();
  const d = domain.toLowerCase().replace(/^\./, '');
  return h === d || h.endsWith(`.${d}`);
}

function pathMatches(requestPath, cookiePath) {
  if (!cookiePath || cookiePath === '/') return true;
  if (requestPath === cookiePath) return true;
  const prefix = cookiePath.endsWith('/') ? cookiePath : `${cookiePath}/`;
  return requestPath.startsWith(prefix);
}

class CookieJar {
  constructor(cookies = []) {
    this.cookies = new Map();
    this.load(cookies);
  }

  static parseSetCookie(line, sourceUrl) {
    const url = new URL(sourceUrl);
    const parts = line.split(';').map((p) => p.trim());
    const first = parts.shift();
    if (!first) return null;
    const eq = first.indexOf('=');
    if (eq < 0) return null;

    const name = first.slice(0, eq).trim();
    let value = first.slice(eq + 1);
    if (value.startsWith('"') && value.endsWith('"')) value = value.slice(1, -1);
    if (!name) return null;

    const cookie = {
      name,
      value,
      domain: url.hostname,
      path: defaultPath(url.pathname),
      expires: null,
      secure: false,
      httpOnly: false,
    };

    for (const attr of parts) {
      const idx = attr.indexOf('=');
      const key = (idx < 0 ? attr : attr.slice(0, idx)).trim().toLowerCase();
      const val = idx < 0 ? '' : attr.slice(idx + 1).trim();
      if (key === 'domain' && val) cookie.domain = val.replace(/^\./, '');
      else if (key === 'path' && val) cookie.path = val;
      else if (key === 'expires') {
        const t = Date.parse(val);
        if (!Number.isNaN(t)) cookie.expires = t;
      } else if (key === 'max-age') {
        const secs = Number(val);
        if (!Number.isNaN(secs)) cookie.expires = Date.now() + secs * 1000;
      } else if (key === 'secure') cookie.secure = true;
      else if (key === 'httponly') cookie.httpOnly = true;
    }

    return cookie;
  }

  _key(cookie) {
    return `${cookie.domain}|${cookie.path}|${cookie.name}`;
  }

  add(setCookieLine, sourceUrl) {
    const cookie = CookieJar.parseSetCookie(setCookieLine, sourceUrl);
    if (!cookie) return;
    if (cookie.expires && cookie.expires <= Date.now()) {
      this.cookies.delete(this._key(cookie));
      return;
    }
    this.cookies.set(this._key(cookie), cookie);
  }

  load(cookies = []) {
    for (const c of cookies) {
      if (!c || !c.name) continue;
      let expires = c.expires ?? null;
      if (expires === null && c.expirationDate) {
        expires = Math.round(c.expirationDate * 1000);
      }
      const cookie = {
        name: c.name,
        value: c.value ?? '',
        domain: c.domain || 'phcorner.org',
        path: c.path || '/',
        expires,
        secure: Boolean(c.secure),
        httpOnly: Boolean(c.httpOnly),
      };
      this.cookies.set(this._key(cookie), cookie);
    }
  }

  clear() {
    this.cookies.clear();
  }

  setCookie(cookieString, url) {
    for (const line of String(cookieString).split('\n')) {
      if (line.trim()) this.add(line.trim(), url);
    }
  }

  getCookieString(url) {
    return this.header(url);
  }

  has(name) {
    const now = Date.now();
    for (const c of this.cookies.values()) {
      if (c.name === name && (!c.expires || c.expires > now)) return true;
    }
    return false;
  }

  header(urlString) {
    const url = new URL(urlString);
    const now = Date.now();
    const matched = [];
    for (const [key, c] of this.cookies) {
      if (c.expires && c.expires <= now) {
        this.cookies.delete(key);
        continue;
      }
      if (c.secure && url.protocol !== 'https:') continue;
      if (!domainMatches(url.hostname, c.domain)) continue;
      if (!pathMatches(url.pathname, c.path)) continue;
      matched.push(c);
    }
    matched.sort((a, b) => b.path.length - a.path.length);
    return matched.map((c) => `${c.name}=${c.value}`).join('; ');
  }

  serialize() {
    return [...this.cookies.values()].map((c) => ({
      name: c.name,
      value: c.value,
      domain: c.domain,
      path: c.path,
      expires: c.expires,
      secure: c.secure,
      httpOnly: c.httpOnly,
    }));
  }
}

class HttpClient {
  constructor({ baseUrl, jar, requestDelay = 0, browser = 'chrome', timeout = 30000 } = {}) {
    this.baseUrl = (baseUrl || 'https://phcorner.org').replace(/\/+$/, '');
    this.jar = jar || new CookieJar();
    this.requestDelay = requestDelay;
    this.impit = new Impit({
      browser,
      timeout,
      followRedirects: true,
      cookieJar: {
        setCookie: (cookie, url) => this.jar.setCookie(cookie, url),
        getCookieString: (url) => this.jar.header(url),
      },
    });
  }

  resolve(pathOrUrl) {
    return /^https?:\/\//i.test(pathOrUrl) ? pathOrUrl : this.baseUrl + pathOrUrl;
  }

  async _fetch(url, method, headers, body, timeout) {
    const response = await this.impit.fetch(url, {
      method: method.toUpperCase(),
      headers,
      body,
      redirect: 'follow',
      timeout: timeout === undefined ? undefined : timeout,
    });

    const text = await response.text();
    return {
      status: response.status,
      url: response.url || url,
      headers: response.headers,
      body: text,
    };
  }

  async request(method, pathOrUrl, options = {}) {
    const { headers: extraHeaders = {}, body, referer, origin, timeout } = options;

    const url = this.resolve(pathOrUrl);
    const headers = { ...extraHeaders };
    if (referer) headers.referer = referer;
    if (origin) headers.origin = origin;

    const hasContentType = Object.keys(headers).some((key) => key.toLowerCase() === 'content-type');
    if (body !== undefined && typeof body === 'string' && !hasContentType) {
      headers['content-type'] = 'application/x-www-form-urlencoded';
    }

    if (this.requestDelay) await sleepDefault(this.requestDelay);

    for (let attempt = 0; ; attempt += 1) {
      const result = await this._fetch(url, method, headers, body, timeout);
      if (attempt >= 2 || !isAnubisChallenge(result.body)) return result;

      const solved = await solveChallenge(result.body, url, (challengeUrl) =>
        this._fetch(this.resolve(challengeUrl), 'GET', {}, undefined, timeout)
      );
      if (!solved) return result;
    }
  }

  get(pathOrUrl, options = {}) {
    return this.request('GET', pathOrUrl, options);
  }

  postForm(pathOrUrl, params, options = {}) {
    const body = params instanceof URLSearchParams ? params.toString() : String(params);
    const url = this.resolve(pathOrUrl);
    return this.request('POST', pathOrUrl, {
      ...options,
      body,
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        origin: options.origin || this.baseUrl,
        referer: options.referer || url,
        ...(options.headers || {}),
      },
    });
  }

  postMultipart(pathOrUrl, formData, options = {}) {
    const url = this.resolve(pathOrUrl);
    return this.request('POST', pathOrUrl, {
      ...options,
      body: formData,
      headers: {
        origin: options.origin || this.baseUrl,
        referer: options.referer || url,
        ...(options.headers || {}),
      },
    });
  }
}

module.exports = { CookieJar, HttpClient };

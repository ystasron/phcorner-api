const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const config = require('./config');
const { CookieJar, HttpClient } = require('./http');
const {
  isLoggedIn,
  getCsrf,
  parseForm,
  setField,
  extractFlash,
  extractError,
  stripTags,
  load,
} = require('./form');
const {
  textToHtml,
  parseThreadId,
  parseForumId,
  parsePostId,
  parseMessageId,
} = require('./content');

const AJAX_HEADERS = {
  accept: 'application/json, text/javascript, */*; q=0.01',
  'x-requested-with': 'XMLHttpRequest',
};

function normalizeForumName(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

const REACTION_IDS = {
  like: '1',
  love: '2',
  heart: '2',
  haha: '3',
  wow: '4',
  sad: '5',
  angry: '6',
};

function parseCount(value) {
  const text = String(value == null ? '' : value).trim().replace(/,/g, '');
  const match = /^(\d+(?:\.\d+)?)\s*([KMB])?$/i.exec(text);
  if (!match) return 0;
  const scale = { K: 1e3, M: 1e6, B: 1e9 }[(match[2] || '').toUpperCase()] || 1;
  return Math.round(Number(match[1]) * scale);
}

function normalizeReaction(value) {
  const raw = String(value == null ? '' : value).trim().toLowerCase();
  if (/^\d+$/.test(raw)) return raw;
  if (REACTION_IDS[raw]) return REACTION_IDS[raw];
  throw new Error(
    `Unknown reaction "${value}". Use a reaction id (1-6) or one of: ${Object.keys(REACTION_IDS).join(', ')}.`
  );
}

const MIME = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.bmp': 'image/bmp',
};

const AUDIO_MIME = {
  '.mp3': 'audio/mpeg',
  '.m4a': 'audio/mp4',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.flac': 'audio/flac',
};

function mimeType(file) {
  return MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

function audioMimeType(file) {
  return AUDIO_MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
}

function normalizeCredentials(input = {}) {
  return {
    login: input.login || input.email || input.username || '',
    password: input.password || '',
  };
}

class PhCornerClient {
  constructor(options = {}) {
    this.config = { ...config, ...options };
    this.credentials = normalizeCredentials({
      ...config.credentials,
      ...(options.credentials || {}),
      ...(options.login || options.email ? options : {}),
    });
    this.jar = new CookieJar();
    this.http = new HttpClient({
      baseUrl: this.config.baseUrl,
      jar: this.jar,
      browser: this.config.browser,
      requestDelay: this.config.requestDelay,
    });
    this._sessionLoaded = false;
    this._authenticated = false;
    this._userId = '';
  }

  async _loadSession() {
    if (this._sessionLoaded) return this;
    this._sessionLoaded = true;
    try {
      if (fs.existsSync(this.config.sessionFile)) {
        const data = JSON.parse(fs.readFileSync(this.config.sessionFile, 'utf8'));
        if (Array.isArray(data.cookies)) this.jar.load(data.cookies);
      }
    } catch {
      /* ignore corrupt session */
    }
    return this;
  }

  async saveSession() {
    await this._loadSession();
    const payload = {
      savedAt: new Date().toISOString(),
      url: this.config.baseUrl,
      cookies: this.jar.serialize(),
    };
    fs.writeFileSync(this.config.sessionFile, JSON.stringify(payload, null, 2));
    return payload;
  }

  async getCookies() {
    await this._loadSession();
    return this.jar.serialize();
  }

  async login(credentials = {}, options = {}) {
    if (typeof credentials === 'string') credentials = { login: credentials };
    await this._loadSession();

    const creds = normalizeCredentials({
      ...this.credentials,
      ...credentials,
    });

    if (options.force) {
      this.jar.clear();
      this._authenticated = false;
      this._userId = '';
    }

    if (!options.force && this.jar.has('xf_user')) {
      const check = await this.http.get('/account/');
      if (isLoggedIn(check.body)) {
        this._authenticated = true;
        await this.saveSession();
        return this;
      }
    }

    if (!creds.login || !creds.password) {
      throw new Error(
        'Missing credentials. Pass { login, password } or set PHC_LOGIN / PHC_PASSWORD.'
      );
    }

    const loginPage = await this.http.get('/login/', {
      referer: `${this.config.baseUrl}/`,
    });
    const form = parseForm(loginPage.body, '/login/login');
    if (!form) {
      throw new Error('Login form not found. The site layout changed or the request was blocked.');
    }

    const token = getCsrf(loginPage.body);
    if (!form.params.has('_xfToken') && token) form.params.set('_xfToken', token);
    form.params.set('login', creds.login);
    form.params.set('password', creds.password);
    form.params.set('remember', '1');
    if (!form.params.has('_xfRedirect')) form.params.set('_xfRedirect', `${this.config.baseUrl}/`);

    await this.http.postForm('/login/login', form.params, {
      referer: `${this.config.baseUrl}/login/`,
    });

    const account = await this.http.get('/account/');
    if (!isLoggedIn(account.body)) {
      const error = extractError(account.body);
      throw new Error(`Login failed${error ? `: ${error}` : '.'}`);
    }

    this.credentials = creds;
    this._authenticated = true;
    await this.saveSession();
    return this;
  }

  async isLoggedIn() {
    await this._loadSession();
    const account = await this.http.get('/account/');
    const ok = isLoggedIn(account.body);
    if (ok) this._authenticated = true;
    return ok;
  }

  async logout() {
    await this._loadSession();
    this.jar.clear();
    this._authenticated = false;
    try {
      fs.unlinkSync(this.config.sessionFile);
    } catch {
      /* no session file */
    }
    return this;
  }

  clearSession() {
    return this.logout();
  }

  async _ensureAuth() {
    await this._loadSession();
    if (this._authenticated) return this;

    if (this.jar.has('xf_user')) {
      const account = await this.http.get('/account/');
      if (isLoggedIn(account.body)) {
        this._authenticated = true;
        return this;
      }
    }

    if (this.credentials.login && this.credentials.password) {
      return this.login(this.credentials);
    }

    throw new Error(
      'Not logged in. Call await client.login({ login, password }) first, or set PHC_LOGIN / PHC_PASSWORD.'
    );
  }

  _profileFromHtml(html) {
    const form = parseForm(html, '/account/account-details');
    if (!form) throw new Error('Account details form not found. Are you logged in?');

    const $ = form.$;
    const input = (name) => form.form.find(`input[name="${name}"]`).attr('value') || '';
    const gender = form.form.find('input[name="custom_fields[gender]"]:checked').attr('value') || '';
    const bio = form.form.find('textarea[name="about_html"]').text() || '';

    const usernameRow = $('.formRow')
      .filter((_, el) => $(el).find('.formRow-label').first().text().trim() === 'Username')
      .first();
    const username = usernameRow.find('dd').first().text().trim().replace(/\s+/g, ' ');

    let dateOfBirth = '';
    const dobRow = $('.formRow')
      .filter((_, el) => $(el).find('.formRow-label').first().text().trim() === 'Date of birth')
      .first();
    if (dobRow.length && !dobRow.find('select[name="dob_month"]').length) {
      const dd = dobRow.find('dd').first().clone();
      dd.find('.formRow-explain').remove();
      dateOfBirth = dd.text().trim().replace(/\s+/g, ' ');
    }

    return {
      username,
      bio,
      location: input('profile[location]'),
      occupation: input('custom_fields[occupation]'),
      howDidYouFindUs: input('custom_fields[howdidyoufindus]'),
      gender,
      dateOfBirth,
      _form: form,
    };
  }

  async getProfile() {
    await this._ensureAuth();
    const page = await this.http.get('/account/account-details');
    const profile = this._profileFromHtml(page.body);
    delete profile._form;
    return profile;
  }

  _setDateOfBirth(form, dob) {
    const hasMonth = form.fields.find((f) => f.name === 'dob_month');
    if (!hasMonth) {
      throw new Error(
        'Date of birth can no longer be changed here (already set). PHCorner locks it after the first save — contact an admin.'
      );
    }
    if (!dob || dob === 'none') {
      setField(form, 'dob_month', '0');
      setField(form, 'dob_day', '');
      setField(form, 'dob_year', '');
      return;
    }
    const m = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(dob);
    if (!m) throw new Error('dob must be YYYY-MM-DD (or "none")');
    setField(form, 'dob_month', String(Number(m[2])));
    setField(form, 'dob_day', Number(m[3]));
    setField(form, 'dob_year', m[1]);
  }

  async updateAccountDetails(fields = {}) {
    await this._ensureAuth();
    const page = await this.http.get('/account/account-details');
    const form = parseForm(page.body, '/account/account-details');
    if (!form) throw new Error('Account details form not found.');

    const bioValue = fields.bio !== undefined ? fields.bio : fields.about;

    if (bioValue !== undefined) setField(form, 'about_html', bioValue);
    if (fields.location !== undefined) setField(form, 'profile[location]', fields.location);
    if (fields.occupation !== undefined)
      setField(form, 'custom_fields[occupation]', fields.occupation);
    if (fields.findus !== undefined)
      setField(form, 'custom_fields[howdidyoufindus]', fields.findus);
    if (fields.gender !== undefined) setField(form, 'custom_fields[gender]', fields.gender);
    if (fields.dob !== undefined) this._setDateOfBirth(form, fields.dob);

    const res = await this.http.postForm('/account/account-details', form.params, {
      referer: `${this.config.baseUrl}/account/account-details`,
    });

    const check = await this.http.get('/account/account-details');
    const after = this._profileFromHtml(check.body);

    const failed = [];
    if (bioValue !== undefined && stripTags(after.bio) !== stripTags(bioValue)) failed.push('bio');
    if (fields.location !== undefined && after.location !== fields.location) failed.push('location');
    if (fields.occupation !== undefined && after.occupation !== fields.occupation)
      failed.push('occupation');
    if (fields.findus !== undefined && after.howDidYouFindUs !== fields.findus)
      failed.push('howDidYouFindUs');
    if (fields.gender !== undefined) {
      const expected = fields.gender === 'none' ? '' : fields.gender;
      if (after.gender !== expected) failed.push('gender');
    }

    return this._result(res, failed, { profile: after });
  }

  setBio(text) {
    return this.updateAccountDetails({ bio: text });
  }
  setLocation(text) {
    return this.updateAccountDetails({ location: text });
  }
  setOccupation(text) {
    return this.updateAccountDetails({ occupation: text });
  }
  setHowDidYouFindUs(text) {
    return this.updateAccountDetails({ findus: text });
  }
  setGender(gender) {
    return this.updateAccountDetails({ gender });
  }
  setDateOfBirth(dob) {
    return this.updateAccountDetails({ dob });
  }

  async _currentUserId() {
    if (this._userId) return this._userId;
    const page = await this.http.get('/account/');
    const $ = load(page.body);

    let id = '';
    $('a[href]').each((_, el) => {
      if (id) return;
      const href = $(el).attr('href') || '';
      const match = /^\/members\/(\d+)\/?$/.exec(href);
      if (match && /your profile/i.test($(el).text())) id = match[1];
    });
    if (!id) {
      const href = $('a[href*="/members/"][data-user-id]').first().attr('href') || '';
      const match = /\/members\/(\d+)/.exec(href);
      if (match) id = match[1];
    }
    if (!id) {
      throw new Error('Could not find your member id on the account page. Are you logged in?');
    }

    this._userId = id;
    return id;
  }

  async setStatus(message = '', options = {}) {
    ({ message, options } = this._prepareMessage(message, options));
    await this._ensureAuth();

    const statusHtml = options.html ? String(message || '') : textToHtml(message);
    if (!statusHtml.trim()) throw new Error('Status is empty.');

    const userId = await this._currentUserId();
    const pagePath = `/members/${userId}/`;
    const action = `/members/${userId}/post`;
    const page = await this.http.get(pagePath);
    const form = parseForm(page.body, action);
    if (!form) {
      throw new Error(
        'Status form not found. You may not have permission to post a status on this profile.'
      );
    }

    setField(form, 'message_html', statusHtml);
    this._ajaxForm(form);
    const res = await this.http.postForm(action, form.params, {
      referer: this._abs(pagePath),
      headers: AJAX_HEADERS,
    });

    const result = this._postResult(res, { userId });
    const match = /\/profile-posts\/(\d+)/i.exec(result.redirect || '');
    return { ...result, ...(match ? { profilePostId: match[1] } : {}) };
  }

  updateStatus(message, options) {
    return this.setStatus(message, options);
  }

  async _latestMusicId() {
    const page = await this.http.get('/account/profile-music');
    const $ = load(page.body);
    let latest = 0;
    $('a[href*="/user-profile-music/"]').each((_, el) => {
      const match = /\/user-profile-music\/(\d+)\//.exec($(el).attr('href') || '');
      if (match) latest = Math.max(latest, Number(match[1]));
    });
    return latest ? String(latest) : '';
  }

  async uploadMusic(file, options = {}) {
    if (file && typeof file === 'object' && !Buffer.isBuffer(file)) {
      options = { ...file, ...options };
      file = options.file || options.path;
    }
    await this._ensureAuth();

    if (!file) throw new Error('Music file is required.');
    const abs = path.resolve(file);
    if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);

    const cover = options.cover || options.poster || options.coverArt;
    const coverAbs = cover ? path.resolve(cover) : '';
    if (coverAbs && !fs.existsSync(coverAbs)) throw new Error(`File not found: ${coverAbs}`);

    const pagePath = '/account/profile-music/upload';
    const page = await this.http.get(pagePath);
    if (page.status === 403) {
      throw new Error('You do not have permission to upload profile music (HTTP 403).');
    }
    const form = parseForm(page.body, pagePath);
    if (!form) {
      throw new Error(
        'Profile music upload form not found. Your account may not have permission, or the add-on is disabled.'
      );
    }

    const uploadUrl = form.form.attr('data-manage-url');
    if (!uploadUrl) throw new Error('Profile music attachment upload URL not found.');

    const token = form.params.get('_xfToken') || getCsrf(page.body);
    const audio = new FormData();
    audio.append('_xfToken', token);
    audio.append('_xfResponseType', 'json');
    audio.append('_xfWithData', '1');
    audio.append('upload', new Blob([fs.readFileSync(abs)], { type: audioMimeType(abs) }), path.basename(abs));

    const uploaded = await this.http.postMultipart(uploadUrl, audio, {
      referer: this._abs(pagePath),
      headers: AJAX_HEADERS,
    });

    let uploadJson = null;
    try {
      uploadJson = JSON.parse(uploaded.body);
    } catch {
      /* not a JSON response */
    }
    if (!uploadJson || uploadJson.status === 'error' || !uploadJson.attachment) {
      const errors = uploadJson && uploadJson.errors;
      const message = errors && typeof errors === 'object' ? Object.values(errors).join('; ') : '';
      throw new Error(
        `Music upload failed${message ? `: ${message}` : ` (HTTP ${uploaded.status})`}.`
      );
    }

    this._ajaxForm(form);
    const created = await this.http.postForm(pagePath, form.params, {
      referer: this._abs(pagePath),
      headers: AJAX_HEADERS,
    });
    const result = this._postResult(created);
    if (!result.ok) return result;

    let trackId = '';
    const redirectMatch = /\/user-profile-music\/(\d+)/i.exec(result.redirect || '');
    if (redirectMatch) trackId = redirectMatch[1];
    if (!trackId) trackId = await this._latestMusicId();
    if (!trackId) throw new Error('Music was uploaded, but the new track could not be found.');

    const title = options.title ?? options.name ?? '';
    const artist = options.artist ?? '';
    const album = options.album ?? '';

    if (title || artist || album || coverAbs) {
      const editPath = `/user-profile-music/${trackId}/edit`;
      const editPage = await this.http.get(editPath);
      const editForm = parseForm(editPage.body, editPath);
      if (!editForm) throw new Error('Music edit form not found after upload.');

      if (title) setField(editForm, 'title', title);
      if (artist) setField(editForm, 'artist', artist);
      if (album) setField(editForm, 'album', album);

      const details = new FormData();
      for (const [key, value] of editForm.params) details.append(key, value);
      details.append('_xfResponseType', 'json');
      details.append('_xfWithData', '1');
      if (coverAbs) {
        details.append(
          'cover_art',
          new Blob([fs.readFileSync(coverAbs)], { type: mimeType(coverAbs) }),
          path.basename(coverAbs)
        );
      }

      const edited = await this.http.postMultipart(editPath, details, {
        referer: this._abs(editPath),
        headers: AJAX_HEADERS,
      });
      const editResult = this._postResult(edited, { trackId });
      if (!editResult.ok) return { ...result, ...editResult, ok: false, trackId };
    }

    return {
      ...result,
      trackId,
      trackUrl: this._abs(`/user-profile-music/${trackId}/`),
      profileUrl: this._abs(`/members/${await this._currentUserId()}/`),
      title: title || '',
      artist: artist || '',
      album: album || '',
    };
  }

  async deleteStatus(options = {}) {
    if (typeof options === 'string' || typeof options === 'number') {
      options = { profilePostId: options };
    }
    await this._ensureAuth();

    const userId = await this._currentUserId();
    let profilePostId = options.profilePostId || options.postId || '';

    if (!profilePostId) {
      const page = await this.http.get(`/members/${userId}/`);
      const $ = load(page.body);
      $('article[data-author-id]').each((_, el) => {
        if (profilePostId) return;
        if ($(el).attr('data-author-id') !== String(userId)) return;
        const href =
          $(el).find('a[href*="/profile-posts/"][href$="/delete"]').last().attr('href') || '';
        const match = /\/profile-posts\/(\d+)\/delete/.exec(href);
        if (match) profilePostId = match[1];
      });
      if (!profilePostId) throw new Error('No status found on your profile to delete.');
    }

    const deletePath = `/profile-posts/${profilePostId}/delete`;
    const page = await this.http.get(deletePath);
    if (page.status === 403) {
      throw new Error(`You do not have permission to delete status ${profilePostId} (HTTP 403).`);
    }
    const form = parseForm(page.body, deletePath);
    if (!form) throw new Error(`Delete form not found for status ${profilePostId}.`);

    if (options.reason) setField(form, 'reason', options.reason);
    if (options.hard) setField(form, 'hard_delete', true);
    this._ajaxForm(form);
    const res = await this.http.postForm(deletePath, form.params, {
      referer: this._abs(deletePath),
      headers: AJAX_HEADERS,
    });

    return { ...this._postResult(res), profilePostId, deleted: true };
  }

  async deleteMusic(options = {}) {
    if (typeof options === 'string' || typeof options === 'number') {
      options = { trackId: options };
    }
    await this._ensureAuth();

    let trackId = options.trackId || options.id || '';
    if (!trackId) trackId = await this._latestMusicId();
    if (!trackId) throw new Error('No profile music track found to delete.');

    const deletePath = `/user-profile-music/${trackId}/delete`;
    const page = await this.http.get(deletePath);
    if (page.status === 403) {
      throw new Error(`You do not have permission to delete track ${trackId} (HTTP 403).`);
    }
    const form = parseForm(page.body, deletePath);
    if (!form) throw new Error(`Delete form not found for track ${trackId}.`);

    if (options.reason) setField(form, 'reason', options.reason);
    if (options.hard) setField(form, 'hard_delete', true);
    this._ajaxForm(form);
    const res = await this.http.postForm(deletePath, form.params, {
      referer: this._abs(deletePath),
      headers: AJAX_HEADERS,
    });

    return {
      ...this._postResult(res),
      trackId,
      trackUrl: this._abs(`/user-profile-music/${trackId}/`),
      deleted: true,
    };
  }

  async sendShout(message = '', options = {}) {
    ({ message, options } = this._prepareMessage(message, options));
    await this._ensureAuth();

    const text = String(message || '').trim();
    if (!text) throw new Error('Shout is empty.');

    const page = await this.http.get('/');
    const $ = load(page.body);
    const csrf = getCsrf(page.body) || $('html').attr('data-csrf') || '';
    if (!csrf) throw new Error('Could not find the CSRF token for the shoutbox.');

    const box = $('.siropuShoutbox').first();
    if (!box.length) {
      const app = $('.ussAccShout[data-uss-shout]').first();
      if (!app.length) {
        throw new Error(
          'Shoutbox not found on the home page. Your account may not have shoutbox access.'
        );
      }

      let cfg = {};
      try {
        cfg = JSON.parse(app.attr('data-uss-shout') || '{}');
      } catch {
        cfg = {};
      }
      if (cfg.banned) throw new Error('Your account is banned from the shoutbox.');

      const postPath =
        cfg.postUrl || $('form.js-ussShoutForm').first().attr('action') || '/shouts/post';
      const payload = {
        message: text,
        nonce: crypto.randomBytes(16).toString('base64url'),
        _xfResponseType: 'json',
        _xfWithData: 1,
        _xfRequestUri: '/',
        _xfToken: csrf,
      };
      const res = await this.http.request('POST', postPath, {
        body: JSON.stringify(payload),
        referer: this._abs('/'),
        headers: {
          accept: 'application/json',
          'content-type': 'application/json',
          'x-requested-with': 'XMLHttpRequest',
        },
      });

      let json = null;
      try {
        json = JSON.parse(res.body);
      } catch {
        json = null;
      }

      if (!json || typeof json !== 'object') {
        const error = extractError(res.body);
        return {
          ok: !error,
          flash: error ? '' : extractFlash(res.body) || 'Shout posted.',
          error,
          errors: {},
          url: res.url,
          redirect: '',
          shoutId: '',
        };
      }

      const rawErrors =
        json.errors && typeof json.errors === 'object' && !Array.isArray(json.errors)
          ? json.errors
          : {};
      const errorList = Array.isArray(json.errors)
        ? json.errors
        : json.errors && !Array.isArray(json.errors)
          ? []
          : [];
      const messages = [
        ...new Set(
          [...errorList, ...Object.values(rawErrors)]
            .map((v) => String(v || '').trim())
            .filter(Boolean)
        ),
      ];
      const notices = Array.isArray(json.message)
        ? json.message.map((v) => String(v || '').trim()).filter(Boolean)
        : typeof json.message === 'string' && json.message.trim()
          ? [json.message.trim()]
          : [];

      if (json.status !== 'ok' || messages.length) {
        let error = messages.concat(notices).join('; ');
        if (!error && json.banned) error = 'Your account is banned from the shoutbox.';
        if (!error && res.status === 429) {
          error = 'Shoutbox is rate limiting requests. Try again later.';
        }
        if (!error) error = 'Shout failed.';
        return {
          ok: false,
          flash: '',
          error,
          errors: rawErrors,
          url: res.url,
          redirect: '',
          shoutId: '',
        };
      }

      const win =
        json.ussShout && Array.isArray(json.ussShout.win) && json.ussShout.win.length
          ? json.ussShout.win
          : [];
      const winIds = win
        .map((entry) => Number(Array.isArray(entry) ? entry[0] : entry))
        .filter((id) => Number.isFinite(id) && id > 0);
      let shoutId = '';
      if (typeof json.posted === 'number' || typeof json.posted === 'string') {
        shoutId = String(json.posted);
      }
      if (!shoutId && winIds.length) shoutId = String(Math.max(...winIds));

      return {
        ok: true,
        flash:
          (typeof json.message === 'string' && json.message) ||
          notices[0] ||
          'Shout posted.',
        error: '',
        errors: {},
        url: res.url,
        redirect: '',
        shoutId,
        ...(json.time !== undefined ? { time: json.time } : {}),
      };
    }
    const lastId = options.lastId ?? box.attr('data-last-id') ?? '0';

    const params = new URLSearchParams();
    params.set('shout', text);
    params.set('last_id', String(lastId));
    params.set('is_own_page', '0');
    params.set('_xfToken', csrf);
    params.set('_xfResponseType', 'json');
    params.set('_xfWithData', '1');

    const res = await this.http.postForm('/shoutbox/submit', params, {
      referer: this._abs('/'),
      headers: { ...AJAX_HEADERS, 'x-csrf-token': csrf },
    });

    let json = null;
    try {
      json = JSON.parse(res.body);
    } catch {
      /* not a JSON response */
    }

    if (!json || typeof json !== 'object') {
      const error = extractError(res.body);
      return {
        ok: !error,
        flash: error ? '' : extractFlash(res.body) || 'Shout posted.',
        error,
        errors: {},
        url: res.url,
        redirect: '',
        shoutId: '',
      };
    }

    const errors = json.errors && typeof json.errors === 'object' ? json.errors : {};
    const messages = [
      ...new Set(
        Object.values(errors)
          .map((v) => String(v || '').trim())
          .filter(Boolean)
      ),
    ];
    const notices = Array.isArray(json.message)
      ? json.message.map((v) => String(v || '').trim()).filter(Boolean)
      : [];

    if (json.status === 'error' || messages.length || (notices.length && !json.html)) {
      return {
        ok: false,
        flash: '',
        error: messages.concat(notices).join('; ') || 'Shout failed.',
        errors,
        url: res.url,
        redirect: '',
        shoutId: '',
      };
    }

    return {
      ok: true,
      flash:
        (typeof json.message === 'string' && json.message) ||
        (notices[0] ?? '') ||
        'Shout posted.',
      error: '',
      errors: {},
      url: res.url,
      redirect: '',
      shoutId: json.lastId ? String(json.lastId) : '',
      ...(json.time !== undefined ? { time: json.time } : {}),
    };
  }

  shout(message, options) {
    return this.sendShout(message, options);
  }

  _abs(pathOrUrl) {
    if (!pathOrUrl) return '';
    return /^https?:\/\//i.test(pathOrUrl)
      ? pathOrUrl
      : `${this.config.baseUrl}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}`;
  }

  _readTextFile(file) {
    const abs = path.resolve(file);
    if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);
    return fs.readFileSync(abs, 'utf8').replace(/^\uFEFF/, '');
  }

  _prepareMessage(message, options = {}) {
    if (message && typeof message === 'object' && !Buffer.isBuffer(message)) {
      options = { ...message, ...options };
      message = '';
    }
    const file = options.file || options.messageFile;
    if (file) message = this._readTextFile(file);
    return { message, options };
  }

  async _loadEditForm(pagePath, label) {
    const page = await this.http.get(pagePath);
    if (page.status === 403 || page.status === 404) {
      throw new Error(
        `You can no longer edit this ${label} (HTTP ${page.status}). The edit time limit may have expired, or you do not have permission.`
      );
    }
    const form = parseForm(page.body, pagePath);
    if (!form) {
      throw new Error(`Edit form not found. You may not have permission to edit this ${label}.`);
    }
    return form;
  }

  async getForums() {
    await this._ensureAuth();
    const page = await this.http.get('/forums/');
    const $ = load(page.body);
    const seen = new Set();
    const forums = [];

    $('a[href*="/forums/"]').each((_, el) => {
      const href = ($(el).attr('href') || '').replace(/^https?:\/\/[^/]+/i, '');
      const title = $(el).text().trim().replace(/\s+/g, ' ');
      const match = /^\/forums\/(?:[^/?#]+\.)?(\d+)\/?$/.exec(href);
      if (!match || !title) return;
      const id = match[1];
      if (seen.has(id)) return;
      seen.add(id);
      forums.push({ id, title, url: this._abs(`/forums/${id}/`) });
    });

    return forums;
  }

  async resolveForum(input) {
    const value = String(input == null ? '' : input).trim();
    if (!value) throw new Error('Forum is required. Pass a board id, URL, or name.');

    if (/^\d+$/.test(value) || /\/forums\//i.test(value)) {
      const id = parseForumId(value);
      return { id, title: '', url: this._abs(`/forums/${id}/`) };
    }

    const forums = await this.getForums();
    const target = normalizeForumName(value);
    const targetCompact = target.replace(/\s+/g, '');
    const compact = (text) => normalizeForumName(text).replace(/\s+/g, '');

    let matches = forums.filter(
      (forum) =>
        normalizeForumName(forum.title) === target || compact(forum.title) === targetCompact
    );

    if (!matches.length) {
      matches = forums.filter((forum) => {
        const name = normalizeForumName(forum.title);
        const nameCompact = compact(forum.title);
        return (
          (name && (name.includes(target) || target.includes(name))) ||
          (nameCompact &&
            (nameCompact.includes(targetCompact) || targetCompact.includes(nameCompact)))
        );
      });
    }

    if (matches.length === 1) return matches[0];
    if (matches.length > 1) {
      throw new Error(
        `Ambiguous board "${input}". Matches: ${matches.map((f) => f.title).join(', ')}. Use a more specific name or the numeric id.`
      );
    }
    throw new Error(
      `Board not found: "${input}". Call getForums() to list ids, or pass a numeric id.`
    );
  }

  _ajaxForm(form) {
    form.params.set('_xfResponseType', 'json');
    form.params.set('_xfWithData', '1');
    return form;
  }

  _postResult(res, extra = {}) {
    let json = null;
    try {
      json = JSON.parse(res.body);
    } catch {
      /* not a JSON response */
    }

    if (json && typeof json === 'object' && !Array.isArray(json)) {
      const flash = typeof json.message === 'string' ? json.message : '';
      const errors = json.errors && typeof json.errors === 'object' ? json.errors : {};
      const messages = [...new Set(Object.values(errors).map((v) => String(v || '').trim()).filter(Boolean))];

      if (json.status === 'error' || messages.length) {
        return {
          ok: false,
          flash: '',
          error: messages.length ? messages.join('; ') : flash || 'Posting failed.',
          errors,
          url: res.url,
          redirect: '',
          ...extra,
        };
      }

      const redirect = json.redirect ? this._abs(json.redirect) : '';
      let threadId = extra.threadId || '';
      if (redirect) {
        try {
          threadId = parseThreadId(redirect) || threadId;
        } catch {
          /* redirect points at a direct message or another resource */
        }
      }
      const postId = redirect ? parsePostId(redirect) : '';
      const conversationMatch =
        /\/direct-messages\/(?:[^/?#]+\.)?(\d+)/i.exec(redirect) ||
        /\/conversations\/(?:[^/?#]+\.)?(\d+)/i.exec(redirect);
      const conversationId = conversationMatch ? conversationMatch[1] : '';

      return {
        ok: true,
        flash,
        error: '',
        errors: {},
        url: res.url,
        redirect,
        ...(threadId ? { threadId } : {}),
        ...(postId ? { postId } : {}),
        ...(conversationId ? { conversationId } : {}),
        ...extra,
      };
    }

    const error = extractError(res.body);
    const flash = extractFlash(res.body);
    const ok = !error;
    return {
      ok,
      flash,
      error: ok ? '' : error,
      errors: {},
      url: res.url,
      redirect: ok ? res.url : '',
      ...extra,
    };
  }

  _parseThreadItems(html, fallbackForum = null) {
    const $ = load(html);
    const threads = [];

    $('.structItem--thread').each((_, el) => {
      const item = $(el);
      const link = item.find('.structItem-title a[href*="/threads/"]').last();
      const href = link.attr('href') || '';
      const match = /^\/threads\/(?:[^/?#]+\.)?(\d+)/.exec(href);
      if (!link.length || !match) return;

      const id = match[1];
      const author = item.find('.structItem-parts a.username').first();
      const authorId = author.attr('data-user-id') || '';
      const created = item.find('.structItem-startDate time').first();

      const meta = {};
      item.find('.structItem-cell--meta dl').each((__, dl) => {
        const label = $(dl).find('dt').first().text().trim().toLowerCase();
        const value = $(dl).find('dd').first().text().trim();
        if (label) meta[label] = value;
      });

      const latest = item.find('.structItem-cell--latest');
      const latestTime = item.find('.structItem-latestDate').first();
      const latestPoster = latest.find('a.username').first();

      let forum = fallbackForum ? { ...fallbackForum } : null;
      if (!forum) {
        const forumLink = item.find('.structItem-parts a[href*="/forums/"]').last();
        const forumMatch = /^\/forums\/(?:[^/?#]+\.)?(\d+)/.exec(forumLink.attr('href') || '');
        if (forumMatch) {
          forum = {
            id: forumMatch[1],
            title: forumLink.text().replace(/\s+/g, ' ').trim(),
            url: this._abs(`/forums/${forumMatch[1]}/`),
          };
        }
      }

      threads.push({
        id,
        title: link.text().replace(/\s+/g, ' ').trim(),
        url: this._abs(`/threads/${id}/`),
        author: author.text().replace(/\s+/g, ' ').trim(),
        authorId,
        authorUrl: authorId ? this._abs(`/members/${authorId}/`) : '',
        createdAt: created.attr('datetime') || '',
        createdTimestamp: Number(created.attr('data-timestamp')) || null,
        replies: parseCount(meta.replies),
        views: parseCount(meta.views),
        lastPostAt: latestTime.attr('datetime') || '',
        lastPostTimestamp: Number(latestTime.attr('data-timestamp')) || null,
        lastPostId: parsePostId(latest.find('a[href*="#post-"]').first().attr('href') || ''),
        lastPoster: latestPoster.text().replace(/\s+/g, ' ').trim(),
        forum,
        isSticky: item.find('.structItem-status--sticky').length > 0,
      });
    });

    return threads;
  }

  async getNewThreads(options = {}) {
    await this._ensureAuth();
    if (typeof options === 'string' || typeof options === 'number') options = { forum: options };

    const page = Math.max(1, Number(options.page) || 1);
    let forum = null;
    let path;

    if (options.forum) {
      forum = await this.resolveForum(options.forum);
      path = `/forums/${forum.id}/?order=post_date&direction=desc`;
      if (page > 1) path += `&page=${page}`;
    } else {
      path = page > 1 ? `/new-topics/page-${page}` : '/new-topics/';
    }

    const res = await this.http.get(path);
    if (res.status === 403 || res.status === 404) {
      throw new Error(
        `Could not load newest threads (HTTP ${res.status}). You may not have permission to view them.`
      );
    }

    const fallback = forum
      ? { id: forum.id, title: forum.title, url: forum.url }
      : null;
    let threads = this._parseThreadItems(res.body, fallback);
    if (!options.includeSticky) threads = threads.filter((thread) => !thread.isSticky);

    const limit = Number(options.limit);
    return Number.isFinite(limit) && limit > 0 ? threads.slice(0, limit) : threads;
  }

  getLatestThreads(options) {
    return this.getNewThreads(options);
  }

  async replyToThread(thread, message = '', options = {}) {
    ({ message, options } = this._prepareMessage(message, options));
    await this._ensureAuth();
    const threadId = parseThreadId(thread);

    const pagePath = options.quotePostId
      ? `/threads/${threadId}/reply?quote=${encodeURIComponent(options.quotePostId)}`
      : `/threads/${threadId}/reply`;
    const page = await this.http.get(pagePath);
    const form = parseForm(page.body, `/threads/${threadId}/add-reply`);
    if (!form) {
      throw new Error(
        'Reply form not found. The thread may be locked, or you may not have permission to reply.'
      );
    }

    const newHtml = options.html ? String(message || '') : textToHtml(message);
    if (!newHtml.trim() && !options.quotePostId) {
      throw new Error('Message is empty.');
    }

    const current = form.fields.find((f) => f.name === 'message_html');
    const currentHtml = current ? current.value : '';
    let value = newHtml;
    if (currentHtml) {
      if (/<p><\/p>\s*$/.test(currentHtml)) {
        value = currentHtml.replace(/<p><\/p>\s*$/, newHtml);
      } else {
        value = currentHtml + newHtml;
      }
    }
    setField(form, 'message_html', value);
    if (options.watch !== undefined) setField(form, 'watch_thread', options.watch);

    this._ajaxForm(form);
    const res = await this.http.postForm(form.action || `/threads/${threadId}/add-reply`, form.params, {
      referer: this._abs(pagePath),
      headers: AJAX_HEADERS,
    });

    return this._postResult(res, { threadId });
  }

  reply(thread, message, options) {
    return this.replyToThread(thread, message, options);
  }

  async editPost(post, message = '', options = {}) {
    ({ message, options } = this._prepareMessage(message, options));
    await this._ensureAuth();
    const postId = parsePostId(post);
    if (!postId) {
      throw new Error(`Cannot find a post id in "${post}". Pass a post URL or numeric id.`);
    }

    const pagePath = `/posts/${postId}/edit`;
    const form = await this._loadEditForm(pagePath, 'post');
    const messageHtml = options.html ? String(message || '') : textToHtml(message);
    if (!messageHtml.trim()) throw new Error('Message is empty.');

    setField(form, 'message_html', messageHtml);
    this._ajaxForm(form);
    const res = await this.http.postForm(form.action || pagePath, form.params, {
      referer: this._abs(pagePath),
      headers: AJAX_HEADERS,
    });

    return this._postResult(res, { postId });
  }

  async sendReaction(post, reaction = 'like') {
    await this._ensureAuth();
    const postId = parsePostId(post);
    if (!postId) {
      throw new Error(
        `Cannot find a post id in "${post}". Pass a post URL (with #post-<id>) or numeric post id.`
      );
    }
    const reactionId = normalizeReaction(reaction);

    const pagePath = `/posts/${postId}/`;
    const page = await this.http.get(pagePath);
    if (page.status === 403 || page.status === 404) {
      throw new Error(
        `Post not found or you do not have permission to view it (HTTP ${page.status}).`
      );
    }

    const token = getCsrf(page.body);
    if (!token) throw new Error('Could not read the CSRF token to send a reaction.');

    const params = new URLSearchParams();
    params.set('reaction_id', reactionId);
    params.set('_xfToken', token);
    params.set('_xfResponseType', 'json');
    params.set('_xfWithData', '1');

    const res = await this.http.postForm(
      `/posts/${postId}/react?reaction_id=${encodeURIComponent(reactionId)}`,
      params,
      { referer: this._abs(pagePath), headers: AJAX_HEADERS }
    );

    let json = null;
    try {
      json = JSON.parse(res.body);
    } catch {
      /* not a JSON response */
    }

    const rawErrors = json && json.errors;
    const errors = Array.isArray(rawErrors)
      ? rawErrors
      : rawErrors && typeof rawErrors === 'object'
        ? Object.values(rawErrors)
        : [];
    let error = errors.map((value) => String(value || '').trim()).filter(Boolean).join('; ');
    if (!error && json && json.status === 'error') {
      error = typeof json.message === 'string' ? json.message : 'Sending the reaction failed.';
    }
    if (!error && res.status >= 400) error = `HTTP ${res.status}`;
    if (!error && !json) error = extractError(res.body);

    const action = json && typeof json.action === 'string' ? json.action : '';
    const ok = !error;
    const siteReactionId = json ? Number(json.reactionId) : NaN;
    const removed =
      ok &&
      (action === 'delete' ||
        (!action &&
          Boolean(json) &&
          !(siteReactionId > 0) &&
          (json.html !== undefined || json.linkReactionId !== undefined)));

    return {
      ok,
      error: ok ? '' : error,
      postId,
      reactionId,
      action,
      removed,
      url: res.url,
    };
  }

  react(post, reaction) {
    return this.sendReaction(post, reaction);
  }

  async createThread(forum, title = '', message = '', options = {}) {
    ({ message, options } = this._prepareMessage(message, options));
    await this._ensureAuth();
    const resolvedForum = await this.resolveForum(forum);
    const forumId = resolvedForum.id;

    if (!String(title || '').trim()) throw new Error('Thread title is required.');
    const messageHtml = options.html ? String(message || '') : textToHtml(message);
    if (!messageHtml.trim()) throw new Error('Message is empty.');

    const pagePath = `/forums/${forumId}/post-thread`;
    const page = await this.http.get(pagePath);
    const form = parseForm(page.body, pagePath);
    if (!form) {
      throw new Error(
        'New thread form not found. The forum may be read-only, or you may not have permission to post.'
      );
    }

    const discussionType = options.type || 'discussion';
    if (discussionType === 'poll') {
      throw new Error('Poll threads are not supported by this client. Use "discussion" or "question".');
    }

    for (const key of [...form.params.keys()]) {
      if (key.startsWith('poll[')) form.params.delete(key);
    }

    setField(form, 'title', title);
    setField(form, 'message_html', messageHtml);
    setField(form, 'discussion_type', discussionType);
    if (options.prefixId !== undefined) setField(form, 'prefix_id', options.prefixId);
    if (options.tags !== undefined) {
      const tags = Array.isArray(options.tags) ? options.tags.join(', ') : options.tags;
      setField(form, 'tags', tags);
    }
    if (options.watch !== undefined) setField(form, 'watch_thread', options.watch);

    this._ajaxForm(form);
    const res = await this.http.postForm(form.action || pagePath, form.params, {
      referer: this._abs(pagePath),
      headers: AJAX_HEADERS,
    });

    return this._postResult(res, {
      forumId,
      ...(resolvedForum.title ? { forumTitle: resolvedForum.title } : {}),
    });
  }

  postThread(forum, title, message, options) {
    return this.createThread(forum, title, message, options);
  }

  async resolveMember(member) {
    const value = String(member == null ? '' : member).trim();
    if (!value) throw new Error('Recipient is required (member id, URL, or username).');

    const match = /\/members\/(?:[^/?#]+\.)?(\d+)/i.exec(value);
    if (/^\d+$/.test(value) || match) {
      const id = match ? match[1] : value;
      const page = await this.http.get(`/members/${id}/`);
      if (page.status === 403 || page.status === 404) {
        throw new Error(`Member not found: ${value}`);
      }
      const $ = load(page.body);
      const username = $('.memberHeader-name, h1.p-title-value')
        .first()
        .text()
        .trim()
        .replace(/\s+/g, ' ');
      if (!username) throw new Error(`Could not read the username for member ${id}.`);
      return { id, username, url: this._abs(`/members/${id}/`) };
    }

    return { id: '', username: value.replace(/^@/, ''), url: '' };
  }

  async sendMessage(recipient, title = '', message = '', options = {}) {
    ({ message, options } = this._prepareMessage(message, options));
    await this._ensureAuth();

    if (!String(title || '').trim()) throw new Error('Direct message title is required.');
    const member = await this.resolveMember(recipient);
    const messageHtml = options.html ? String(message || '') : textToHtml(message);
    if (!messageHtml.trim()) throw new Error('Message is empty.');

    const page = await this.http.get('/direct-messages/add');
    if (page.status === 403 || page.status === 404) {
      throw new Error(
        `You do not have permission to start direct messages on this account (HTTP ${page.status}).`
      );
    }

    const form = parseForm(page.body, '/direct-messages/add');
    if (!form) {
      throw new Error(
        'Direct message form not found. You may not have permission to start direct messages.'
      );
    }

    if (form.fields.some((f) => f.name === 'recipients')) {
      setField(form, 'recipients', member.username);
    } else if (member.id && form.fields.some((f) => f.name === 'recipient_id')) {
      setField(form, 'recipient_id', member.id);
    } else {
      throw new Error('Recipient field not found in the direct message form.');
    }

    setField(form, 'title', title);
    setField(form, 'message_html', messageHtml);
    if (options.openInvite !== undefined) setField(form, 'open_invite', options.openInvite);
    if (options.lock !== undefined) setField(form, 'conversation_locked', options.lock);

    this._ajaxForm(form);
    const res = await this.http.postForm(form.action || '/direct-messages/add', form.params, {
      referer: this._abs('/direct-messages/add'),
      headers: AJAX_HEADERS,
    });

    return this._postResult(res, { recipient: member.username, title });
  }

  sendDM(recipient, title, message, options) {
    return this.sendMessage(recipient, title, message, options);
  }

  startConversation(recipient, title, message, options) {
    return this.sendMessage(recipient, title, message, options);
  }

  async editMessage(messageInput, message = '', options = {}) {
    ({ message, options } = this._prepareMessage(message, options));
    await this._ensureAuth();
    const messageId = parseMessageId(messageInput);

    const pagePath = `/direct-messages/replies/${messageId}/edit`;
    const form = await this._loadEditForm(pagePath, 'direct message');
    const messageHtml = options.html ? String(message || '') : textToHtml(message);
    if (!messageHtml.trim()) throw new Error('Message is empty.');

    setField(form, 'message_html', messageHtml);
    this._ajaxForm(form);
    const res = await this.http.postForm(form.action || pagePath, form.params, {
      referer: this._abs(pagePath),
      headers: AJAX_HEADERS,
    });

    return this._postResult(res, { messageId });
  }

  editDM(messageInput, message, options) {
    return this.editMessage(messageInput, message, options);
  }

  _avatarUrl(html) {
    const { load } = require('./form');
    const $ = load(html);
    return (
      $('img')
        .map((_, el) => $(el).attr('src'))
        .get()
        .find((src) => src && /\/avatars\//.test(src)) || ''
    );
  }

  async setAvatar(file) {
    await this._ensureAuth();
    const abs = path.resolve(file);
    if (!fs.existsSync(abs)) throw new Error(`File not found: ${abs}`);

    const page = await this.http.get('/account/avatar');
    const { load } = require('./form');
    const $ = load(page.body);
    const form = $('form[action="/account/avatar"]').first();
    if (!form.length) throw new Error('Avatar form not found.');
    const token = form.find('input[name="_xfToken"]').attr('value') || getCsrf(page.body);
    const before = this._avatarUrl(page.body);

    const data = new FormData();
    data.append('_xfToken', token);
    data.append('avatar_crop_x', form.find('input[name="avatar_crop_x"]').attr('value') || '0');
    data.append('avatar_crop_y', form.find('input[name="avatar_crop_y"]').attr('value') || '0');
    data.append('use_custom', '1');
    const buffer = fs.readFileSync(abs);
    data.append('upload', new Blob([buffer], { type: mimeType(abs) }), path.basename(abs));

    const res = await this.http.postMultipart('/account/avatar', data, {
      referer: `${this.config.baseUrl}/account/avatar`,
    });

    const check = await this.http.get('/account/avatar');
    const avatar = this._avatarUrl(check.body);
    const error = extractError(res.body);
    const ok = !error && Boolean(avatar);

    return {
      ok,
      flash: extractFlash(res.body),
      error: ok ? '' : error || 'Avatar update was not confirmed.',
      url: res.url,
      avatar,
      changed: Boolean(avatar) && avatar !== before,
    };
  }

  async deleteAvatar() {
    await this._ensureAuth();
    const page = await this.http.get('/account/avatar');
    const { load } = require('./form');
    const $ = load(page.body);
    const form = $('form[action="/account/avatar"]').first();
    if (!form.length) throw new Error('Avatar form not found.');
    const token = form.find('input[name="_xfToken"]').attr('value') || getCsrf(page.body);

    const data = new FormData();
    data.append('_xfToken', token);
    data.append('delete_avatar', '1');

    const res = await this.http.postMultipart('/account/avatar', data, {
      referer: `${this.config.baseUrl}/account/avatar`,
    });
    const error = extractError(res.body);
    return { ok: !error, flash: extractFlash(res.body), error, url: res.url };
  }

  async updatePreferences(values = {}) {
    return this._updateForm('/account/preferences', '/account/preferences', values);
  }

  async setStyle(variation) {
    const map = { system: '', light: 'default', dark: 'alternate' };
    const value = map[variation] !== undefined ? map[variation] : variation;
    return this.updatePreferences({ 'user[style_variation]': value });
  }

  async setTimezone(timezone) {
    return this.updatePreferences({ 'user[timezone]': timezone });
  }

  async updatePrivacy(values = {}) {
    return this._updateForm('/account/privacy', '/account/privacy', values);
  }

  async _updateForm(pagePath, action, values) {
    await this._ensureAuth();
    const page = await this.http.get(pagePath);
    const form = parseForm(page.body, action);
    if (!form) throw new Error(`Form not found: ${action}`);
    for (const [name, value] of Object.entries(values)) setField(form, name, value);
    const res = await this.http.postForm(action, form.params, {
      referer: `${this.config.baseUrl}${pagePath}`,
    });
    return this._result(res, []);
  }

  _result(res, failedFields, extra = {}) {
    const flash = extractFlash(res.body);
    const error = extractError(res.body);
    const ok = !error && failedFields.length === 0;
    let message = error;
    if (!message && failedFields.length) {
      message = `Update not saved: ${failedFields.join(', ')}`;
    }
    return { ok, flash, error: message, url: res.url, ...extra };
  }

  get(pathOrUrl, options) {
    return this.http.get(pathOrUrl, options);
  }

  request(method, pathOrUrl, options) {
    return this.http.request(method, pathOrUrl, options);
  }

  disconnect() {
    return this;
  }

  close() {
    return this;
  }

  async quit() {
    return this;
  }
}

module.exports = { PhCornerClient, normalizeCredentials };

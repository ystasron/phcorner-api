const cheerio = require('cheerio');

function load(html) {
  return cheerio.load(html || '');
}

function isLoggedIn(html) {
  return load(html)('html').attr('data-logged-in') === 'true';
}

function getCsrf(html) {
  const $ = load(html);
  return (
    $('input[name="_xfToken"]').first().attr('value') ||
    $('html').attr('data-csrf') ||
    ''
  );
}

function parseForm(html, action) {
  const $ = load(html);
  const form = $(`form[action="${action}"]`).first();
  if (!form.length) return null;

  const params = new URLSearchParams();
  const fields = [];

  form.find('input').each((_, el) => {
    const name = el.attribs.name;
    if (!name) return;
    const type = (el.attribs.type || 'text').toLowerCase();
    const value = el.attribs.value !== undefined ? el.attribs.value : '';

    if (['submit', 'button', 'reset', 'image', 'file'].includes(type)) return;
    if (type === 'checkbox' || type === 'radio') {
      fields.push({ name, type, value: value || 'on', checked: el.attribs.checked !== undefined });
      if (el.attribs.checked !== undefined) params.append(name, value || 'on');
      return;
    }
    fields.push({ name, type, value });
    params.append(name, value);
  });

  form.find('textarea').each((_, el) => {
    const name = el.attribs.name;
    if (!name) return;
    const value = $(el).text();
    fields.push({ name, type: 'textarea', value });
    params.append(name, value);
  });

  form.find('select').each((_, el) => {
    const name = el.attribs.name;
    if (!name) return;
    const multiple = el.attribs.multiple !== undefined;
    const options = $(el).find('option');
    const selected = options.filter((__, opt) => opt.attribs.selected !== undefined);
    const chosen = selected.length ? selected : options.slice(0, 1);
    const values = chosen
      .map((__, opt) => (opt.attribs.value !== undefined ? opt.attribs.value : $(opt).text()))
      .get();
    fields.push({ name, type: 'select', value: values[0], values, multiple });
    for (const v of values) params.append(name, v);
  });

  return {
    action: form.attr('action'),
    method: (form.attr('method') || 'post').toLowerCase(),
    enctype: form.attr('enctype') || 'application/x-www-form-urlencoded',
    params,
    fields,
    $,
    form,
  };
}

function setField(form, name, value) {
  const meta = form.fields.filter((f) => f.name === name);
  if (!meta.length) throw new Error(`Field not found: ${name}`);
  const types = new Set(meta.map((m) => m.type));
  const params = form.params;

  if (types.has('checkbox')) {
    params.delete(name);
    if (value) {
      const chosen = meta.find((m) => m.value && m.value !== 'on') || meta[0];
      params.append(name, chosen.value || '1');
    }
    return;
  }

  if (types.has('radio')) {
    params.delete(name);
    if (value !== undefined && value !== null && value !== '' && value !== 'none') {
      const match = meta.find((m) => m.value === String(value));
      if (!match) throw new Error(`No radio "${name}" with value "${value}"`);
      params.append(name, match.value);
    }
    return;
  }

  params.delete(name);
  if (value !== undefined && value !== null) params.append(name, String(value));
}

function extractFlash(html) {
  const $ = load(html);
  const el = $('.js-flashMessage, .blockMessage--success').first();
  return el.length ? el.text().trim().replace(/\s+/g, ' ') : '';
}

function extractError(html) {
  const $ = load(html);
  const el = $('.blockMessage--error, .formRow-error, .input-error').first();
  return el.length ? el.text().trim().replace(/\s+/g, ' ') : '';
}

function rowValue(htmlOr$, labelText) {
  const $ = typeof htmlOr$ === 'string' ? load(htmlOr$) : htmlOr$;
  const row = $('.formRow')
    .filter((_, el) => $(el).find('.formRow-label').first().text().trim() === labelText)
    .first();
  if (!row.length) return '';
  const dd = row.find('dd').first().clone();
  dd.find('.formRow-explain').remove();
  return dd.text().trim().replace(/\s+/g, ' ');
}

function stripTags(value) {
  return String(value || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

module.exports = {
  load,
  isLoggedIn,
  getCsrf,
  parseForm,
  setField,
  extractFlash,
  extractError,
  rowValue,
  stripTags,
};

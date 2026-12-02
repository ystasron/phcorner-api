function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function textToHtml(text) {
  const value = String(text == null ? '' : text).replace(/\r\n?/g, '\n');
  if (!value.trim()) return '';
  return value
    .split(/\n{2,}/)
    .map((paragraph) => `<p>${paragraph.split('\n').map(escapeHtml).join('<br>')}</p>`)
    .join('');
}

function parseThreadId(input) {
  const value = String(input == null ? '' : input).trim();
  if (/^\d+$/.test(value)) return value;
  const match = /\/threads\/(?:[^/?#]+\.)?(\d+)/i.exec(value);
  if (match) return match[1];
  throw new Error(`Cannot find a thread id in "${input}". Pass a thread URL or numeric id.`);
}

function parseForumId(input) {
  const value = String(input == null ? '' : input).trim();
  if (/^\d+$/.test(value)) return value;
  const match = /\/forums\/(?:[^/?#]+\.)?(\d+)/i.exec(value);
  if (match) return match[1];
  throw new Error(`Cannot find a forum id in "${input}". Pass a forum URL or numeric id.`);
}

function parsePostId(input) {
  const value = String(input == null ? '' : input).trim();
  if (/^\d+$/.test(value)) return value;
  const match =
    /\/posts?\/(\d+)/i.exec(value) ||
    /\/post-(\d+)/i.exec(value) ||
    /#post-?(\d+)/i.exec(value) ||
    /[?&]p=(\d+)/i.exec(value);
  if (match) return match[1];
  const source = /data-source="post:\s*(\d+)"/i.exec(value);
  if (source) return source[1];
  return '';
}

function parseMessageId(input) {
  const value = String(input == null ? '' : input).trim();
  if (/^\d+$/.test(value)) return value;
  const match =
    /\/direct-messages\/(?:replies|messages|message)\/(?:[^/?#]+\.)?(\d+)/i.exec(value) ||
    /\/(?:conversations|conversation)\/(?:replies|messages|message)\/(?:[^/?#]+\.)?(\d+)/i.exec(
      value
    ) ||
    /#(?:conv)?[Mm]essage-?(\d+)/i.exec(value);
  if (match) return match[1];
  throw new Error(
    `Cannot find a message id in "${input}". Pass a direct-message URL or numeric id.`
  );
}

module.exports = {
  escapeHtml,
  textToHtml,
  parseThreadId,
  parseForumId,
  parsePostId,
  parseMessageId,
};

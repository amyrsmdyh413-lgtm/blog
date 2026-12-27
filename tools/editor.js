/**
 * ویرایشگر سایت مشقِ من
 * فقط با API محلی tools/editor.mjs کار می‌کند؛ جز marked (که خود پروژه دارد) کتابخانهٔ بیرونی ندارد.
 */

import { marked } from '/vendor/marked.esm.js';

const API_HEADERS = {
  'Content-Type': 'application/json',
  'X-Mashq-Editor': '1',
};

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const EDITOR_VIEWS = ['split', 'edit', 'preview'];
const CALLOUT_LABELS = {
  summary: 'خلاصه',
  tip: 'نکته',
  warning: 'هشدار',
  important: 'مهم',
  question: 'پرسش',
  example: 'مثال',
  quote: 'نقل‌قول',
  note: 'یادداشت',
};
const CALLOUT_DEFAULT = 'متن کادر را این‌جا بنویس';
const CODE_DEFAULT = '// کد را این‌جا بنویس';
const TABLE_BLOCK = '| ستون اول | ستون دوم | ستون سوم |\n| --- | --- | --- |\n|  |  |  |\n|  |  |  |';

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

const els = {
  app: $('#app'),
  connectionBadge: $('#connection-badge'),
  connectionText: $('#connection-text'),
  newPostBtn: $('#new-post-btn'),
  postSearch: $('#post-search'),
  postCount: $('#post-count'),
  postList: $('#post-list'),
  homeTab: $('#home-tab'),
  quitBtn: $('#quit-btn'),
  main: $('#main'),

  feedback: $('#feedback'),
  feedbackText: $('#feedback-text'),
  feedbackActions: $('#feedback-actions'),
  feedbackClose: $('#feedback-close'),

  loadingView: $('#loading-view'),
  postView: $('#post-view'),
  homeView: $('#home-view'),

  postForm: $('#post-form'),
  postEyebrow: $('#post-eyebrow'),
  postHeading: $('#post-heading'),
  dirtyBadge: $('#dirty-badge'),
  postTitle: $('#post-title'),
  postDescription: $('#post-description'),
  postTags: $('#post-tags'),
  postDraft: $('#post-draft'),
  postFeatured: $('#post-featured'),
  postComments: $('#post-comments'),
  postDetails: $('#post-details'),
  postDetailsSummary: $('#post-details-summary'),
  postBody: $('#post-body'),
  editorWorkspace: $('#editor-workspace'),
  editorBody: $('#editor-body'),
  dropOverlay: $('#drop-overlay'),
  formatToolbar: $('#format-toolbar'),
  insertImageBtn: $('#insert-image-btn'),
  imageInput: $('#image-input'),
  previewPane: $('#preview-pane'),
  previewTitle: $('#preview-title'),
  previewContent: $('#preview-content'),
  editorStats: $('#editor-stats'),
  uploadStatus: $('#upload-status'),
  savePostBtn: $('#save-post-btn'),
  savePostBtnTop: $('#save-post-btn-top'),
  postMeta: $('#post-meta'),

  homeForm: $('#home-form'),
  homeDirtyBadge: $('#home-dirty-badge'),
  homeBody: $('#home-body'),
  saveHomeBtn: $('#save-home-btn'),
  saveHomeBtnTop: $('#save-home-btn-top'),
  homeMeta: $('#home-meta'),

  acMenu: $('#autocomplete-menu'),
  acMenuHead: $('#ac-menu-head'),
  acMenuList: $('#ac-menu-list'),

  byeOverlay: $('#bye-overlay'),
};

const state = {
  posts: [],
  home: { body: '' },
  siteUrl: 'https://mashqeman.ir',
  actionsUrl: 'https://github.com/amyrsmdyh413-lgtm/blog/actions',
  view: 'loading',
  editorView: 'split',
  selectedId: null,
  dirty: false,
  saving: false,
  ready: false,
};

/* -------------------------------------------------------------------------- */
/*  Helpers                                                                    */
/* -------------------------------------------------------------------------- */

function toPersianDigits(value) {
  return String(value).replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function faFold(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[\u200c\u200d]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function normalizeWikiKey(value) {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/[\s\u200c\u200d\u200e\u200f_-]+/g, '')
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک');
}

function slugifyHeading(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-');
}

function formatDate(value) {
  if (!value) return '';
  const match = String(value).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return String(value);
  const date = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  if (Number.isNaN(date.getTime())) return String(value);
  try {
    return new Intl.DateTimeFormat('fa-IR', {
      calendar: 'persian',
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    }).format(date);
  } catch {
    return String(value);
  }
}

function prettyPath(url) {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}

function isPostEditor() {
  return state.view === 'post' || state.view === 'new';
}

function setConnection(kind, text) {
  els.connectionBadge.dataset.state = kind;
  els.connectionText.textContent = text;
}

function setDirty(value) {
  state.dirty = Boolean(value);
  els.dirtyBadge.hidden = !(state.dirty && isPostEditor());
  els.homeDirtyBadge.hidden = !(state.dirty && state.view === 'home');
}

function hideFeedback() {
  els.feedback.hidden = true;
  els.feedbackActions.replaceChildren();
}

function showFeedback(kind, text, actions = []) {
  els.feedback.dataset.kind = kind;
  els.feedbackText.textContent = text;
  els.feedbackActions.replaceChildren();
  for (const action of actions) {
    const link = document.createElement('a');
    link.href = action.href;
    link.textContent = action.label;
    if (/^https?:/i.test(action.href)) {
      link.target = '_blank';
      link.rel = 'noopener';
    }
    els.feedbackActions.append(link);
  }
  els.feedback.hidden = false;
  try {
    els.main.scrollTo({ top: 0, behavior: 'smooth' });
  } catch {
    els.main.scrollTop = 0;
  }
}

function confirmDiscard() {
  if (!state.dirty) return true;
  return window.confirm('تغییرات ذخیره‌نشده از بین می‌رود. مطمئنی می‌خواهی ادامه بدهی؟');
}

async function request(path, { method = 'GET', body } = {}) {
  const hasBody = body !== undefined;
  let response;
  try {
    response = await fetch(path, {
      method,
      headers: method === 'GET' && !hasBody ? undefined : API_HEADERS,
      body: hasBody ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    });
  } catch {
    const error = new Error(
      'ارتباط با ویرایشگر برقرار نشد. مطمئن شو پنجرهٔ مشکی ویرایشگر باز است و دوباره تلاش کن.',
    );
    error.network = true;
    throw error;
  }

  let data = null;
  try {
    data = await response.json();
  } catch {
    // پاسخ JSON نبود.
  }

  if (!response.ok || !data || data.ok !== true) {
    const error = new Error(data?.error || `خطای غیرمنتظره در ویرایشگر (کد ${response.status})`);
    error.status = response.status;
    error.savedId = data?.savedId || null;
    error.savedUrl = data?.savedUrl || null;
    throw error;
  }
  return data;
}

function applyState(data) {
  if (Array.isArray(data.posts)) state.posts = data.posts;
  if (data.home && typeof data.home.body === 'string') state.home = { body: data.home.body };
  if (typeof data.siteUrl === 'string' && data.siteUrl) state.siteUrl = data.siteUrl;
  if (typeof data.actionsUrl === 'string' && data.actionsUrl) state.actionsUrl = data.actionsUrl;
}

async function refreshStateOnly() {
  return request('/api/state');
}

/* -------------------------------------------------------------------------- */
/*  Sidebar & search                                                           */
/* -------------------------------------------------------------------------- */

function filteredPosts() {
  const query = faFold(els.postSearch.value);
  if (!query) return state.posts;
  const tokens = query.split(' ').filter(Boolean);
  return state.posts.filter((post) => {
    const haystack = faFold(
      [post.title, post.description, post.id, (post.tags || []).join(' '), post.body].join(' '),
    );
    return tokens.every((token) => haystack.includes(token));
  });
}

function makeBadge(label, className) {
  const badge = document.createElement('span');
  badge.className = `badge ${className}`;
  badge.textContent = label;
  return badge;
}

function renderSidebar() {
  const filtering = els.postSearch.value.trim() !== '';
  const posts = filteredPosts();
  els.postCount.textContent = filtering
    ? `${toPersianDigits(posts.length)} از ${toPersianDigits(state.posts.length)}`
    : toPersianDigits(state.posts.length);

  const fragment = document.createDocumentFragment();
  if (posts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'post-list__empty';
    empty.textContent = filtering
      ? 'یادداشتی با این جست‌وجو پیدا نشد.'
      : 'هنوز یادداشتی نداری. اولین یادداشت را بنویس!';
    fragment.append(empty);
  }

  for (const post of posts) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'post-item';
    button.dataset.id = post.id;
    const isActive = state.view === 'post' && state.selectedId === post.id;
    if (isActive) {
      button.classList.add('is-active');
      button.setAttribute('aria-current', 'page');
    }

    const title = document.createElement('span');
    title.className = 'post-item__title';
    title.textContent = post.title || post.id;
    button.append(title);

    const meta = document.createElement('span');
    meta.className = 'post-item__meta';
    const dateText = formatDate(post.pubDate);
    if (dateText) {
      const date = document.createElement('span');
      date.textContent = dateText;
      meta.append(date);
    }
    if (post.draft) meta.append(makeBadge('پیش‌نویس', 'badge--draft'));
    if (post.featured) meta.append(makeBadge('ویژه', 'badge--featured'));
    if (post.comments === false) meta.append(makeBadge('بدون دیدگاه', 'badge--comments-off'));
    button.append(meta);

    fragment.append(button);
  }

  els.postList.replaceChildren(fragment);
  els.homeTab.classList.toggle('is-active', state.view === 'home');
  if (state.view === 'home') els.homeTab.setAttribute('aria-current', 'page');
  else els.homeTab.removeAttribute('aria-current');
}

/* -------------------------------------------------------------------------- */
/*  Live preview (marked + Obsidian syntax + sanitizer)                        */
/* -------------------------------------------------------------------------- */

const CALLOUT_KINDS = [
  ['summary', /(خلاصه|چکیده|summary|abstract|tldr)/i],
  ['tip', /(نکته|راهنما|tip|hint)/i],
  ['warning', /(هشدار|اخطار|warning|caution)/i],
  ['important', /(مهم|important)/i],
  ['question', /(سوال|پرسش|question|faq)/i],
  ['example', /(مثال|example)/i],
  ['quote', /(نقل|گفتاورد|quote|cite)/i],
  ['note', /(یادداشت|توجه|note|info)/i],
];

function detectCalloutKind(raw) {
  return CALLOUT_KINDS.find(([, re]) => re.test(raw))?.[0] || 'note';
}

function calloutTitle(raw, kind) {
  if (/[\u0600-\u06FF]/.test(raw)) return raw;
  return CALLOUT_LABELS[kind] || raw;
}

function resolvePostByTarget(target) {
  const key = normalizeWikiKey(target);
  if (!key) return null;
  return (
    state.posts.find((post) => normalizeWikiKey(post.id) === key) ||
    state.posts.find((post) => normalizeWikiKey(post.title) === key) ||
    null
  );
}

function parseWikiInner(inner) {
  const [targetAndHeading, ...aliasParts] = inner.split('|');
  const alias = aliasParts.join('|').trim();
  const [target, ...headingParts] = targetAndHeading.split('#');
  return { target: target.trim(), heading: headingParts.join('#').trim(), alias };
}

const calloutExt = {
  name: 'callout',
  level: 'block',
  start(src) {
    const m = src.match(/^> \[![^\]]+\]/m);
    return m ? m.index : undefined;
  },
  tokenizer(src) {
    const first = /^> \[!([^\]\n]+)\][+-]?[ \t]*([^\n]*)(?:\n|$)/.exec(src);
    if (!first) return undefined;
    let raw = first[0];
    let rest = src.slice(raw.length);
    const innerLines = [];
    if (first[2]) innerLines.push(first[2]);
    while (true) {
      const m = /^> ?([^\n]*)(?:\n|$)/.exec(rest);
      if (!m) break;
      raw += m[0];
      rest = rest.slice(m[0].length);
      innerLines.push(m[1]);
    }
    return { type: 'callout', raw, rawType: first[1].trim(), inner: innerLines.join('\n') };
  },
  renderer(token) {
    const kind = detectCalloutKind(token.rawType);
    const title = calloutTitle(token.rawType, kind);
    const inner = token.inner.trim() ? marked.parse(token.inner) : '<p></p>';
    return `<blockquote class="callout callout--${kind}" data-callout-title="${escapeHtml(title)}">${inner}</blockquote>`;
  },
};

const highlightExt = {
  name: 'highlight',
  level: 'inline',
  start(src) {
    const i = src.indexOf('==');
    return i < 0 ? undefined : i;
  },
  tokenizer(src) {
    const m = /^==([^=\n](?:[^\n]*?[^=\n])?)==/.exec(src);
    if (m) return { type: 'highlight', raw: m[0], text: m[1] };
    return undefined;
  },
  renderer(token) {
    return `<mark>${escapeHtml(token.text)}</mark>`;
  },
};

const wikilinkExt = {
  name: 'wikilink',
  level: 'inline',
  start(src) {
    const open = src.indexOf('[[');
    const embed = src.indexOf('![[');
    if (embed !== -1 && (open === -1 || embed < open)) return embed;
    return open === -1 ? undefined : open;
  },
  tokenizer(src) {
    const m = /^(!?)\[\[([^\]\n]+)\]\]/.exec(src);
    if (!m) return undefined;
    return { type: 'wikilink', raw: m[0], embed: m[1] === '!', inner: m[2] };
  },
  renderer(token) {
    const { target, heading, alias } = parseWikiInner(token.inner);
    const label = alias || [target, heading].filter(Boolean).join(' › ') || 'یادداشت';
    const display = toPersianDigits(label);
    if (!target && heading) {
      return `<a class="wikilink" href="#${encodeURIComponent(slugifyHeading(heading))}">${escapeHtml(display)}</a>`;
    }
    const post = target ? resolvePostByTarget(target) : null;
    if (!post) {
      return `<span class="wikilink wikilink--missing" title="یادداشت «${escapeHtml(target)}» هنوز نوشته نشده است">${escapeHtml(display)}</span>`;
    }
    const hash = heading ? `#${encodeURIComponent(slugifyHeading(heading))}` : '';
    const cls = token.embed ? 'wikilink wikilink--embed' : 'wikilink';
    return `<a class="${cls}" href="${escapeHtml(post.url + hash)}" data-post-id="${escapeHtml(post.id)}">${escapeHtml(display)}</a>`;
  },
};

marked.use({ gfm: true, breaks: true, extensions: [calloutExt, highlightExt, wikilinkExt] });

const ALLOWED_TAGS = new Set([
  'p', 'br', 'hr', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'strong', 'b', 'em', 'i', 'del', 's', 'mark',
  'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'a', 'img', 'table', 'thead', 'tbody', 'tr', 'th', 'td',
  'input', 'span', 'div', 'sup', 'sub', 'figure', 'figcaption', 'kbd', 'details', 'summary',
]);
const DROP_TAGS = new Set([
  'script', 'style', 'iframe', 'object', 'embed', 'template', 'textarea', 'select', 'option', 'svg',
  'math', 'link', 'meta', 'base', 'form', 'button', 'audio', 'video', 'source', 'canvas', 'noscript',
]);
const ALLOWED_ATTRS = new Set([
  'class', 'href', 'src', 'alt', 'title', 'target', 'rel', 'type', 'checked', 'disabled', 'colspan',
  'rowspan', 'align', 'start', 'open', 'data-callout-title', 'data-post-id',
]);

function isSafePreviewUrl(raw) {
  const compact = String(raw ?? '').replace(/[\u0000-\u0020\u007F]+/g, '');
  if (!compact) return false;
  const match = compact.match(/^([a-z][a-z0-9+.-]*):/i);
  if (!match) return true;
  const scheme = match[1].toLowerCase();
  return scheme === 'http' || scheme === 'https' || scheme === 'mailto' || scheme === 'tel';
}

function sanitizePreviewHtml(html) {
  const doc = new DOMParser().parseFromString(`<div id="__preview_root">${html}</div>`, 'text/html');
  const root = doc.getElementById('__preview_root');
  if (!root) return '';

  const walk = (parent) => {
    for (const node of Array.from(parent.childNodes)) {
      if (node.nodeType === Node.TEXT_NODE) continue;
      if (node.nodeType !== Node.ELEMENT_NODE) {
        node.remove();
        continue;
      }
      const tag = node.tagName.toLowerCase();
      if (DROP_TAGS.has(tag)) {
        node.remove();
        continue;
      }
      if (!ALLOWED_TAGS.has(tag)) {
        walk(node);
        node.replaceWith(...Array.from(node.childNodes));
        continue;
      }

      for (const attr of Array.from(node.attributes)) {
        const name = attr.name.toLowerCase();
        if (!ALLOWED_ATTRS.has(name) || name.startsWith('on')) {
          node.removeAttribute(attr.name);
          continue;
        }
        if ((name === 'href' || name === 'src') && !isSafePreviewUrl(attr.value)) {
          node.removeAttribute(attr.name);
        }
      }

      if (tag === 'input') {
        if ((node.getAttribute('type') || '').toLowerCase() !== 'checkbox') {
          node.remove();
          continue;
        }
        node.setAttribute('type', 'checkbox');
        node.setAttribute('disabled', '');
        node.removeAttribute('name');
        node.removeAttribute('value');
      }

      if (tag === 'a') {
        const href = (node.getAttribute('href') || '').trim();
        if (href.startsWith('/') && !href.startsWith('//')) {
          node.setAttribute('href', state.siteUrl + href);
        }
        const finalHref = node.getAttribute('href') || '';
        const isWikiPost = node.hasAttribute('data-post-id');
        if (isWikiPost) {
          node.removeAttribute('target');
          node.removeAttribute('rel');
        } else if (/^https?:\/\//i.test(finalHref)) {
          node.setAttribute('target', '_blank');
          node.setAttribute('rel', 'noopener noreferrer');
        } else {
          node.removeAttribute('target');
          node.removeAttribute('rel');
        }
      }

      if (tag === 'img') {
        if (!node.getAttribute('src')) {
          node.remove();
          continue;
        }
        node.setAttribute('loading', 'lazy');
      }

      walk(node);
    }
  };

  walk(root);
  return root.innerHTML;
}

function renderPreview() {
  const title = els.postTitle.value.trim();
  const body = els.postBody.value;
  els.previewTitle.textContent = title;

  let html = '';
  if (body.trim()) {
    try {
      html = sanitizePreviewHtml(marked.parse(body));
    } catch {
      html = '';
    }
  }

  if (html.trim()) {
    els.previewContent.innerHTML = html;
  } else {
    const empty = document.createElement('div');
    empty.className = 'preview-empty';
    empty.textContent = 'هنوز چیزی ننوشته‌ای؛ همین‌جا که تایپ کنی یا از منوی / یک تیتر یا کادر اضافه کنی، پیش‌نمایش زنده ساخته می‌شود.';
    els.previewContent.replaceChildren(empty);
  }

  renderEditorStats();
  renderDetailsSummary();
}

function countWords(markdown) {
  const text = String(markdown ?? '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/`[^`\n]*`/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_match, target, alias) => alias || target)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}(?:#{1,6}|>|[-*+]|\d+[.)])\s+/gm, ' ')
    .replace(/[*_~=`|]/g, ' ')
    .trim();
  return text ? text.split(/\s+/).filter(Boolean).length : 0;
}

function renderEditorStats() {
  const words = countWords(els.postBody.value);
  if (words === 0) {
    els.editorStats.textContent = 'هنوز متنی نیست؛ با نوشتن یا زدن / شروع کن';
    return;
  }
  const minutes = Math.max(1, Math.ceil(words / 200));
  els.editorStats.textContent = `${toPersianDigits(words)} واژه · حدود ${toPersianDigits(minutes)} دقیقه مطالعه`;
}

function readTags() {
  return [
    ...new Set(
      els.postTags.value
        .split(/[،,]/)
        .map((tag) => tag.trim().replace(/^#+/, '').trim())
        .filter(Boolean),
    ),
  ].slice(0, 12);
}

function renderDetailsSummary() {
  const parts = [els.postDescription.value.trim() ? 'خلاصه دارد' : 'بدون خلاصه'];
  const tags = readTags();
  parts.push(tags.length ? `${toPersianDigits(tags.length)} موضوع` : 'بدون موضوع');
  if (els.postDraft.checked) parts.push('پیش‌نویس');
  if (els.postFeatured.checked) parts.push('ویژه');
  if (!els.postComments.checked) parts.push('بدون دیدگاه');
  els.postDetailsSummary.textContent = parts.join(' · ');
}

/* -------------------------------------------------------------------------- */
/*  Views & forms                                                              */
/* -------------------------------------------------------------------------- */

function clearInvalid() {
  for (const field of [els.postTitle, els.postBody, els.homeBody]) {
    field.classList.remove('is-invalid');
    field.removeAttribute('aria-invalid');
  }
}

function markInvalid(field) {
  field.classList.add('is-invalid');
  field.setAttribute('aria-invalid', 'true');
  field.focus();
}

function showPostView() {
  els.loadingView.hidden = true;
  els.homeView.hidden = true;
  els.postView.hidden = false;
}

function showHomeView() {
  els.loadingView.hidden = true;
  els.postView.hidden = true;
  els.homeView.hidden = false;
}

function setEditorView(view, { persist = true } = {}) {
  const next = EDITOR_VIEWS.includes(view) ? view : 'split';
  state.editorView = next;
  els.editorWorkspace.dataset.view = next;
  for (const btn of $$('[data-view-btn]')) {
    btn.setAttribute('aria-pressed', btn.dataset.viewBtn === next ? 'true' : 'false');
  }
  if (persist) {
    try {
      localStorage.setItem('mashq-editor-view', next);
    } catch {
      // حالت ذخیره‌سازی محلی در دسترس نیست؛ فقط برای همین نشست اعمال می‌شود.
    }
  }
  closeAutocomplete();
  if (next !== 'edit') renderPreview();
}

function fillPostForm(post) {
  els.postForm.reset();
  clearInvalid();
  closeAutocomplete();
  closeToolMenus();

  if (post) {
    els.postTitle.value = post.title || '';
    els.postDescription.value = post.description || '';
    els.postTags.value = (post.tags || []).join('، ');
    els.postDraft.checked = Boolean(post.draft);
    els.postFeatured.checked = Boolean(post.featured);
    els.postComments.checked = post.comments !== false;
    els.postBody.value = post.body || '';

    els.postEyebrow.textContent = `یادداشت${post.draft ? ' · پیش‌نویس' : ''}`;
    els.postHeading.textContent = post.title || 'یادداشت بی‌عنوان';

    const parts = [];
    if (post.pubDate) parts.push(`انتشار: ${formatDate(post.pubDate)}`);
    if (post.updatedDate) parts.push(`بازبینی: ${formatDate(post.updatedDate)}`);
    if (!post.draft) parts.push(`نشانی: ${prettyPath(post.url)}`);
    els.postMeta.textContent = parts.join(' · ');
  } else {
    els.postDraft.checked = false;
    els.postFeatured.checked = false;
    els.postComments.checked = true;
    els.postEyebrow.textContent = 'یادداشت تازه';
    els.postHeading.textContent = 'یادداشت تازه';
    els.postMeta.textContent = 'هنوز ذخیره نشده؛ نشانی یادداشت از روی عنوانش ساخته می‌شود.';
  }

  els.postBody.scrollTop = 0;
  els.postBody.scrollLeft = 0;
  hideUploadStatus();
  setDirty(false);
  renderPreview();
}

function openPost(id, { force = false, keepFeedback = false } = {}) {
  if (pendingUploads > 0) {
    showFeedback('info', 'عکس هنوز در حال آپلود است؛ چند لحظه صبر کن و بعد یادداشت را عوض کن.');
    return false;
  }
  const post = state.posts.find((item) => item.id === id);
  if (!post) return false;
  if (!force && !confirmDiscard()) return false;
  state.view = 'post';
  state.selectedId = id;
  if (!keepFeedback) hideFeedback();
  fillPostForm(post);
  showPostView();
  renderSidebar();
  return true;
}

function openNewPost({ force = false } = {}) {
  if (pendingUploads > 0) {
    showFeedback('info', 'عکس هنوز در حال آپلود است؛ چند لحظه صبر کن و بعد یادداشت تازه بساز.');
    return;
  }
  if (state.view === 'new' && !state.dirty) {
    els.postTitle.focus();
    return;
  }
  if (!force && !confirmDiscard()) return;
  state.view = 'new';
  state.selectedId = null;
  hideFeedback();
  fillPostForm(null);
  showPostView();
  renderSidebar();
  els.postTitle.focus();
}

function openHome({ force = false } = {}) {
  if (pendingUploads > 0) {
    showFeedback('info', 'عکس هنوز در حال آپلود است؛ چند لحظه صبر کن و بعد صفحهٔ اصلی را ویرایش کن.');
    return;
  }
  if (!force && !confirmDiscard()) return;
  state.view = 'home';
  state.selectedId = null;
  hideFeedback();
  clearInvalid();
  hideUploadStatus();
  els.homeBody.value = state.home.body || '';
  els.homeBody.scrollTop = 0;
  els.homeMeta.textContent = '';
  setDirty(false);
  showHomeView();
  renderSidebar();
}

function readPostForm() {
  return {
    title: els.postTitle.value.replace(/\s+/g, ' ').trim(),
    description: els.postDescription.value.replace(/\s+/g, ' ').trim(),
    tags: readTags(),
    draft: els.postDraft.checked,
    featured: els.postFeatured.checked,
    comments: els.postComments.checked,
    body: els.postBody.value,
  };
}

function setSaving(saving) {
  state.saving = saving;
  els.savePostBtn.disabled = saving;
  els.savePostBtnTop.disabled = saving;
  els.saveHomeBtn.disabled = saving;
  els.saveHomeBtnTop.disabled = saving;
  els.newPostBtn.disabled = saving;
  els.homeTab.disabled = saving;
  const postLabel = saving && state.view !== 'home' ? 'در حال انتشار…' : 'ذخیره و انتشار';
  const homeLabel = saving && state.view === 'home' ? 'در حال انتشار…' : 'ذخیره و انتشار';
  els.savePostBtn.textContent = postLabel;
  els.savePostBtnTop.textContent = postLabel;
  els.saveHomeBtn.textContent = homeLabel;
  els.saveHomeBtnTop.textContent = homeLabel;
  els.app.setAttribute('aria-busy', saving ? 'true' : 'false');
}

function successActionsForPost(data) {
  const actions = [];
  if (!data.draft) {
    actions.push({ label: 'دیدن یادداشت در سایت ↗', href: `${state.siteUrl}${data.url}` });
  }
  actions.push({ label: 'پیگیری انتشار در گیت‌هاب ↗', href: state.actionsUrl });
  return actions;
}

function failPostValidation(field, message) {
  if (state.saving) setSaving(false);
  markInvalid(field);
  showFeedback('error', message);
}

async function savePost(event) {
  event?.preventDefault();
  if (state.saving) return;

  clearInvalid();

  // اگر عکسی در حال آپلود است، اول صبر می‌کنیم تا نشانهٔ آن در متن بنشیند و بعد یادداشت ذخیره شود.
  if (pendingUploads > 0) {
    setSaving(true);
    await waitForUploads();
  }

  const payload = readPostForm();
  if (!payload.title) {
    failPostValidation(els.postTitle, 'عنوان یادداشت را بنویس.');
    return;
  }
  if (!payload.body.trim()) {
    failPostValidation(els.postBody, 'متن یادداشت را بنویس.');
    return;
  }

  if (!state.saving) setSaving(true);
  const wasNew = state.view === 'new';
  const targetId = state.selectedId;
  try {
    const data = wasNew
      ? await request('/api/posts', { method: 'POST', body: payload })
      : await request(`/api/posts/${encodeURIComponent(targetId)}`, { method: 'PUT', body: payload });

    applyState(data.state);
    state.view = 'post';
    state.selectedId = data.id;
    const savedPost = state.posts.find((post) => post.id === data.id) || null;
    fillPostForm(savedPost);
    showPostView();
    renderSidebar();
    setConnection('ok', 'آماده');

    const title = savedPost?.title || payload.title;
    const actions = successActionsForPost(data);

    if (!wasNew && data.changed === false) {
      showFeedback('info', 'تغییری برای ذخیره نبود؛ همه‌چیز به‌روز است.', actions);
    } else if (data.draft) {
      showFeedback(
        'success',
        `«${title}» به‌عنوان پیش‌نویس ذخیره شد و در سایت نمایش داده نمی‌شود.`,
        actions,
      );
    } else {
      showFeedback(
        'success',
        `«${title}» ذخیره و برای انتشار فرستاده شد. حدود یک دقیقه دیگر در سایت می‌آید.`,
        actions,
      );
    }
  } catch (error) {
    if (error.network) {
      setConnection('err', 'ارتباط قطع شد');
    } else {
      setConnection('ok', 'آماده');
    }

    let message = error.message;
    if (error.savedId) {
      // فایل در کامپیوتر ساخته شد ولی push به گیت‌هاب ناموفق بود؛ فرم را روی همان یادداشت تازه می‌بریم
      // تا دکمهٔ ذخیره دوباره یادداشت تکراری نسازد.
      state.view = 'post';
      state.selectedId = error.savedId;
      setDirty(false);
      try {
        applyState(await refreshStateOnly());
      } catch {
        // اگر دریافت وضعیت هم نشد، فرم دست‌نخورده می‌ماند ولی تابع ذخیره دیگر یادداشت تکراری نمی‌سازد.
      }
      const savedPost = state.posts.find((post) => post.id === error.savedId) || null;
      if (savedPost) fillPostForm(savedPost);
      showPostView();
      renderSidebar();
      message =
        'یادداشت در کامپیوتر ذخیره شد، ولی برای انتشار به گیت‌هاب نرسید. اینترنت را بررسی کن و دوباره «ذخیره و انتشار» را بزن.';
    } else {
      try {
        applyState(await refreshStateOnly());
        renderSidebar();
      } catch {
        // وضعیت فعلی فرم دست‌نخورده می‌ماند تا کاربر دوباره تلاش کند.
      }
    }

    const actions = [];
    if (!wasNew || error.savedId) actions.push({ label: 'پیگیری انتشار در گیت‌هاب ↗', href: state.actionsUrl });
    showFeedback('error', message, actions);
  } finally {
    setSaving(false);
  }
}

async function saveHome(event) {
  event?.preventDefault();
  if (state.saving) return;

  clearInvalid();
  const body = els.homeBody.value;
  if (!body.trim()) {
    markInvalid(els.homeBody);
    showFeedback('error', 'متن صفحهٔ اصلی نمی‌تواند خالی باشد.');
    return;
  }

  setSaving(true);
  try {
    const data = await request('/api/home', { method: 'PUT', body: { body } });
    applyState(data.state);
    els.homeBody.value = state.home.body || '';
    setDirty(false);
    els.homeMeta.textContent = `آخرین ذخیره: ${new Date().toLocaleTimeString('fa-IR', {
      hour: '2-digit',
      minute: '2-digit',
    })}`;
    setConnection('ok', 'آماده');

    const actions = [
      { label: 'دیدن صفحهٔ اصلی ↗', href: state.siteUrl },
      { label: 'پیگیری انتشار در گیت‌هاب ↗', href: state.actionsUrl },
    ];
    if (data.changed === false) {
      showFeedback('info', 'تغییری برای ذخیره نبود؛ همه‌چیز به‌روز است.', actions);
    } else {
      showFeedback(
        'success',
        'متن صفحهٔ اصلی ذخیره و برای انتشار فرستاده شد. حدود یک دقیقه دیگر در سایت می‌آید.',
        actions,
      );
    }
  } catch (error) {
    if (error.network) {
      setConnection('err', 'ارتباط قطع شد');
    } else {
      setConnection('ok', 'آماده');
    }
    try {
      applyState(await refreshStateOnly());
      renderSidebar();
    } catch {
      // فرم دست‌نخورده می‌ماند.
    }
    showFeedback('error', error.message, [
      { label: 'پیگیری انتشار در گیت‌هاب ↗', href: state.actionsUrl },
    ]);
  } finally {
    setSaving(false);
  }
}

/* -------------------------------------------------------------------------- */
/*  Markdown editing primitives                                                */
/* -------------------------------------------------------------------------- */

function closeToolMenus() {
  for (const details of $$('details.tool-menu[open]')) details.open = false;
}

function markBodyChanged() {
  els.postBody.dispatchEvent(new Event('input', { bubbles: true }));
}

function selectedLineRange(textarea) {
  const value = textarea.value;
  const start = textarea.selectionStart;
  let end = textarea.selectionEnd;
  if (end > start && value[end - 1] === '\n') end -= 1;
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  let lineEnd = value.indexOf('\n', end);
  if (lineEnd === -1) lineEnd = value.length;
  return { value, start, end, lineStart, lineEnd, block: value.slice(lineStart, lineEnd) };
}

function replaceRange(textarea, start, end, text, selStart, selEnd) {
  const value = textarea.value;
  const expected = value.slice(0, start) + text + value.slice(end);
  textarea.focus();
  textarea.setSelectionRange(start, end);
  let inserted = false;
  try {
    inserted = document.execCommand('insertText', false, text);
  } catch {
    inserted = false;
  }
  if (!inserted || textarea.value !== expected) {
    textarea.value = expected;
  }
  const length = textarea.value.length;
  const rawStart = typeof selStart === 'number' ? selStart : start + text.length;
  const rawEnd = typeof selEnd === 'number' ? selEnd : rawStart;
  const safeStart = Math.max(0, Math.min(rawStart, length));
  const safeEnd = Math.max(safeStart, Math.min(rawEnd, length));
  textarea.setSelectionRange(safeStart, safeEnd);
  markBodyChanged();
}

function lineRangeFor(value, lineStart, lineEnd) {
  return { value, lineStart, lineEnd, block: value.slice(lineStart, lineEnd) };
}

/**
 * جایگذاری یک بلوک (کادر، جدول، خط جداکننده، کد، عکس) با فاصله‌های خالی مناسب.
 * اگر خط فعلی خالی باشد همان خط را جایگزین می‌کند؛ وگرنه بلوک را بعد از خط فعلی می‌گذارد.
 */
function insertBlockSmart(textarea, block, { placeholder = null, caretNextLine = false } = {}) {
  const r = selectedLineRange(textarea);
  const blank = r.block.trim() === '';
  let start;
  let end;
  let lead = '';
  let trail = '';

  if (blank) {
    start = r.lineStart;
    end = r.lineEnd;
    const before = r.value.slice(0, start);
    const after = r.value.slice(end);
    if (before && !before.endsWith('\n\n')) lead = '\n';
    if (after && !after.startsWith('\n\n')) trail = '\n';
  } else {
    start = r.lineEnd;
    end = r.lineEnd;
    const after = r.value.slice(start);
    lead = '\n\n';
    if (after && !after.startsWith('\n\n')) trail = '\n';
  }

  if (!placeholder && caretNextLine && !trail) trail = '\n';

  const text = lead + block + trail;
  let selStart;
  let selEnd;
  if (placeholder) {
    const index = block.indexOf(placeholder);
    const base = start + lead.length + (index >= 0 ? index : 0);
    selStart = base;
    selEnd = base + (index >= 0 ? placeholder.length : block.length);
  } else {
    selStart = selEnd = start + lead.length + block.length + (caretNextLine ? trail.length : 0);
  }
  replaceRange(textarea, start, end, text, selStart, selEnd);
}

function expandQuoteRange(textarea) {
  const r = selectedLineRange(textarea);
  if (r.block.trim() === '') return r;
  const isQuoteLine = (line) => /^\s*>/.test(line);
  let start = r.lineStart;
  let end = r.lineEnd;
  let changed = false;

  while (start > 0) {
    const prevEnd = start - 1;
    const prevStart = r.value.lastIndexOf('\n', prevEnd - 1) + 1;
    if (!isQuoteLine(r.value.slice(prevStart, prevEnd))) break;
    start = prevStart;
    changed = true;
  }
  while (end < r.value.length) {
    const nextEnd = r.value.indexOf('\n', end + 1);
    const lineEnd = nextEnd === -1 ? r.value.length : nextEnd;
    if (!isQuoteLine(r.value.slice(end + 1, lineEnd))) break;
    end = lineEnd;
    changed = true;
  }
  return changed ? lineRangeFor(r.value, start, end) : r;
}

function caretAfterReplacement(ta, range, replacement) {
  const endPos = range.lineStart + replacement.length;
  replaceRange(ta, range.lineStart, range.lineEnd, replacement, endPos, endPos);
}

function toggleHeading(textarea, level) {
  const r = selectedLineRange(textarea);
  const lines = r.block.split('\n');
  const prefix = `${'#'.repeat(level)} `;
  const targetRe = new RegExp(`^\\s*${'#'.repeat(level)}\\s+`);
  const nonEmpty = lines.filter((line) => line.trim() !== '');
  const allTarget = nonEmpty.length > 0 && nonEmpty.every((line) => targetRe.test(line));

  const out = lines.map((line) => {
    if (line.trim() === '') return nonEmpty.length === 0 ? prefix : line;
    if (allTarget) return line.replace(/^(\s*)#{1,6}\s+/, '$1');
    return line.replace(/^(\s*)(?:#{1,6}\s+)?/, (_match, indent) => indent + prefix);
  });
  caretAfterReplacement(textarea, r, out.join('\n'));
}

function toggleWrap(textarea, before, after, placeholder) {
  const value = textarea.value;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;

  if (start === end) {
    const inner = placeholder;
    const text = before + inner + after;
    replaceRange(textarea, start, end, text, start + before.length, start + before.length + inner.length);
    return;
  }

  const selected = value.slice(start, end);
  // اگر خود نشانه‌ها داخل انتخاب باشند، برداشته می‌شوند.
  if (
    selected.length >= before.length + after.length &&
    selected.startsWith(before) &&
    selected.endsWith(after) &&
    selected.length > before.length + after.length - 1
  ) {
    const inner = selected.slice(before.length, selected.length - after.length);
    replaceRange(textarea, start, end, inner, start, start + inner.length);
    return;
  }
  // اگر نشانه‌ها دقیقاً دور انتخاب باشند، برداشته می‌شوند.
  if (
    start >= before.length &&
    value.slice(start - before.length, start) === before &&
    value.slice(end, end + after.length) === after
  ) {
    const inner = selected;
    replaceRange(
      textarea,
      start - before.length,
      end + after.length,
      inner,
      start - before.length,
      start - before.length + inner.length,
    );
    return;
  }
  const text = before + selected + after;
  replaceRange(textarea, start, end, text, start + before.length, end + before.length);
}

function toggleQuote(textarea) {
  const r = selectedLineRange(textarea);
  const lines = r.block.split('\n');
  const nonEmpty = lines.filter((line) => line.trim() !== '');
  const quoteRe = /^(\s*)>\s?/;
  const allQuoted = nonEmpty.length > 0 && nonEmpty.every((line) => quoteRe.test(line));

  let out;
  if (nonEmpty.length === 0) {
    out = lines.map(() => '> ');
  } else if (allQuoted) {
    out = lines.map((line) => line.replace(quoteRe, '$1'));
  } else {
    out = lines.map((line) => {
      if (quoteRe.test(line)) return line;
      return line.trim() === '' ? '>' : `> ${line}`;
    });
  }
  caretAfterReplacement(textarea, r, out.join('\n'));
}

function toggleList(textarea, kind) {
  const r = selectedLineRange(textarea);
  const lines = r.block.split('\n');
  const nonEmpty = lines.filter((line) => line.trim() !== '');
  const stripRe = /^(\s*)(?:- \[[ xX]\] |[-*+] |\d+[.)] )/;
  const targetRe = {
    ul: /^\s*[-*+] (?!\[[ xX]\] )/,
    ol: /^\s*\d+[.)] /,
    task: /^\s*- \[[ xX]\] /,
  }[kind];
  const allTarget = nonEmpty.length > 0 && nonEmpty.every((line) => targetRe.test(line));
  const defaultMarker = kind === 'ol' ? '1. ' : kind === 'task' ? '- [ ] ' : '- ';
  let counter = 1;

  const out = lines.map((line) => {
    if (line.trim() === '') {
      return nonEmpty.length === 0 ? defaultMarker : line;
    }
    if (allTarget) return line.replace(stripRe, '$1');
    const indent = (line.match(/^\s*/) || [''])[0];
    const body = line.slice(indent.length).replace(/^(?:- \[[ xX]\] |[-*+] |\d+[.)] )/, '');
    let marker;
    if (kind === 'ol') {
      marker = `${counter}. `;
      counter += 1;
    } else if (kind === 'task') {
      marker = '- [ ] ';
    } else {
      marker = '- ';
    }
    return indent + marker + body;
  });
  caretAfterReplacement(textarea, r, out.join('\n'));
}

function applyCallout(kind) {
  const label = CALLOUT_LABELS[kind] || CALLOUT_LABELS.note;
  const textarea = els.postBody;
  const r = expandQuoteRange(textarea);
  let lines = r.block.split('\n');
  if (lines.length && /^\s*>\s*\[![^\]]+\]\s*$/.test(lines[0])) lines = lines.slice(1);
  lines = lines.map((line) => line.replace(/^(\s*)>\s?/, '$1'));
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();
  while (lines.length && lines[0].trim() === '') lines.shift();

  const header = `> [!${label}]`;
  const hasContent = lines.some((line) => line.trim() !== '');

  if (!hasContent) {
    insertBlockSmart(textarea, `${header}\n> ${CALLOUT_DEFAULT}`, { placeholder: CALLOUT_DEFAULT });
    return;
  }

  const content = lines.map((line) => (line.trim() === '' ? '>' : `> ${line}`)).join('\n');
  const block = `${header}\n${content}`;
  const before = r.value.slice(0, r.lineStart);
  const after = r.value.slice(r.lineEnd);
  const lead = before && !before.endsWith('\n\n') ? '\n' : '';
  const trail = after && !after.startsWith('\n\n') ? '\n' : '';
  const text = lead + block + trail;
  const base = r.lineStart + lead.length;
  const caret = base + block.length;
  replaceRange(textarea, r.lineStart, r.lineEnd, text, caret, caret);
}

function applyCode() {
  const textarea = els.postBody;
  const value = textarea.value;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selected = value.slice(start, end);

  if (selected.trim()) {
    const before = value.slice(0, start);
    const after = value.slice(end);
    const lead = before ? (before.endsWith('\n\n') ? '' : before.endsWith('\n') ? '\n' : '\n\n') : '';
    const trail = after ? (after.startsWith('\n\n') ? '' : after.startsWith('\n') ? '\n' : '\n\n') : '\n';
    const fence = `\`\`\`\n${selected.replace(/\n+$/, '')}\n\`\`\``;
    const text = lead + fence + trail;
    const caret = start + lead.length + fence.length + trail.length;
    replaceRange(textarea, start, end, text, caret, caret);
    return;
  }

  insertBlockSmart(textarea, `\`\`\`js\n${CODE_DEFAULT}\n\`\`\``, { placeholder: CODE_DEFAULT });
}

function applyLink() {
  const textarea = els.postBody;
  const value = textarea.value;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selected = value.slice(start, end);

  if (selected) {
    const text = `[${selected}](https://)`;
    const urlStart = start + 1 + selected.length + 2;
    replaceRange(textarea, start, end, text, urlStart, urlStart + 'https://'.length);
    return;
  }
  const label = 'متن پیوند';
  const text = `[${label}](https://)`;
  replaceRange(textarea, start, start, text, start + 1, start + 1 + label.length);
}

function applyWikilinkTemplate() {
  const textarea = els.postBody;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selected = textarea.value.slice(start, end).trim();
  const inner = selected || 'نام یادداشت';
  const text = `[[${inner}]]`;
  const innerStart = start + 2;
  const innerEnd = innerStart + inner.length;
  replaceRange(textarea, start, end, text, innerStart, selected ? innerEnd : innerEnd);
}

function applyFormat(kind) {
  const textarea = els.postBody;
  if (kind === 'image') {
    els.imageInput.click();
  } else if (kind === 'h2') {
    toggleHeading(textarea, 2);
  } else if (kind === 'h3') {
    toggleHeading(textarea, 3);
  } else if (kind === 'bold') {
    toggleWrap(textarea, '**', '**', 'متن درشت');
  } else if (kind === 'italic') {
    toggleWrap(textarea, '*', '*', 'متن کج');
  } else if (kind === 'highlight') {
    toggleWrap(textarea, '==', '==', 'متن مهم');
  } else if (kind === 'quote') {
    toggleQuote(textarea);
  } else if (kind === 'ul' || kind === 'ol' || kind === 'task') {
    toggleList(textarea, kind);
  } else if (kind.startsWith('callout:')) {
    applyCallout(kind.slice('callout:'.length));
  } else if (kind === 'table') {
    insertBlockSmart(textarea, TABLE_BLOCK, { placeholder: 'ستون اول' });
  } else if (kind === 'code') {
    applyCode();
  } else if (kind === 'hr') {
    insertBlockSmart(textarea, '---', { caretNextLine: true });
  } else if (kind === 'link') {
    applyLink();
  } else if (kind === 'wikilink') {
    applyWikilinkTemplate();
  }
}

/* -------------------------------------------------------------------------- */
/*  Slash commands & [[wikilink]] autocomplete                                 */
/* -------------------------------------------------------------------------- */

const ac = { open: false, kind: null, triggerStart: 0, items: [], activeIndex: 0 };
let mirrorEl = null;

function slashCommands() {
  const calloutCommand = (id, label, desc, keywords) => ({
    id: `callout:${id}`,
    icon: '▣',
    title: `کادر ${label}`,
    desc,
    keywords: `${keywords} callout کادر`,
    run: () => applyFormat(`callout:${id}`),
  });
  return [
    { id: 'h2', icon: 'H2', title: 'تیتر اصلی بخش', desc: 'تیتر درشت برای شروع بخش تازه', keywords: 'تیتر عنوان heading h2', run: () => applyFormat('h2') },
    { id: 'h3', icon: 'H3', title: 'تیتر کوچک‌تر', desc: 'تیتر فرعی داخل بخش', keywords: 'تیتر عنوان heading h3', run: () => applyFormat('h3') },
    calloutCommand('summary', 'خلاصه', 'جمع‌بندی کوتاه مطلب', 'summary خلاصه چکیده'),
    calloutCommand('tip', 'نکته', 'نکته یا راهنمای مفید', 'tip نکته راهنما'),
    calloutCommand('warning', 'هشدار', 'نکته‌ای که باید مراقبش بود', 'warning هشدار اخطار'),
    calloutCommand('important', 'مهم', 'موضوعی که نباید از قلم بیفتد', 'important مهم'),
    calloutCommand('question', 'پرسش', 'سوال یا پرسشی برای فکر کردن', 'question پرسش سوال'),
    calloutCommand('example', 'مثال', 'نمونه یا مثال روشن‌کننده', 'example مثال نمونه'),
    { id: 'quote', icon: '❝', title: 'نقل‌قول', desc: 'نقل قول یا جمله‌ای که برجسته دیده شود', keywords: 'نقل قول quote بلاک‌کوت', run: () => applyFormat('quote') },
    { id: 'ul', icon: '•', title: 'فهرست نقطه‌ای', desc: 'چند مورد ساده پشت سر هم', keywords: 'فهرست لیست نقطه‌ای bullet ul', run: () => applyFormat('ul') },
    { id: 'ol', icon: '1.', title: 'فهرست شماره‌دار', desc: 'فهرست مرحله‌به‌مرحله', keywords: 'فهرست لیست شماره‌دار عددی ol', run: () => applyFormat('ol') },
    { id: 'task', icon: '☑', title: 'چک‌لیست', desc: 'فهرست کارها با مربع تیک', keywords: 'چک لیست کارها task todo', run: () => applyFormat('task') },
    { id: 'table', icon: '▦', title: 'جدول سه‌ستونه', desc: 'جدول آماده برای مقایسه یا دسته‌بندی', keywords: 'جدول table', run: () => applyFormat('table') },
    { id: 'code', icon: '</>', title: 'بلوک کد', desc: 'کد یا متن انگلیسی با قالب تک‌عرض', keywords: 'کد code برنامه', run: () => applyFormat('code') },
    { id: 'link', icon: '↗', title: 'پیوند به سایت', desc: 'لینک به یک صفحهٔ اینترنتی', keywords: 'پیوند لینک link url', run: () => applyFormat('link') },
    { id: 'wikilink', icon: '[[ ]]', title: 'یادداشت مرتبط', desc: 'پیوند به یادداشت دیگر همین سایت', keywords: 'ویکی لینک یادداشت مرتبط wikilink', run: () => applyFormat('wikilink') },
    { id: 'image', icon: '🖼', title: 'افزودن عکس', desc: 'انتخاب عکس از کامپیوتر (یا کشیدن و چسباندن)', keywords: 'عکس تصویر آپلود image upload', run: () => els.imageInput.click() },
    { id: 'hr', icon: '—', title: 'خط جداکننده', desc: 'فاصله‌ای روشن بین دو بخش', keywords: 'خط جداکننده divider hr', run: () => applyFormat('hr') },
  ];
}

function filterSlashCommands(query) {
  const tokens = faFold(query).split(' ').filter(Boolean);
  return slashCommands().filter((cmd) => {
    const haystack = faFold([cmd.id, cmd.title, cmd.desc, cmd.keywords].join(' '));
    return tokens.every((token) => haystack.includes(token));
  });
}

function getWikiItems(query) {
  const tokens = faFold(query).split(' ').filter(Boolean);
  return state.posts
    .filter((post) => !(state.view === 'post' && post.id === state.selectedId))
    .filter((post) => {
      if (tokens.length === 0) return true;
      const haystack = faFold([post.title, post.id, post.description, (post.tags || []).join(' ')].join(' '));
      return tokens.every((token) => haystack.includes(token));
    })
    .map((post) => ({
      id: `wiki:${post.id}`,
      icon: '[[ ]]',
      title: post.title || post.id,
      desc: post.draft ? `${post.id} · پیش‌نویس` : post.id,
      wikiId: post.id,
    }));
}

function closeAutocomplete() {
  if (!ac.open && els.acMenu.hidden) return;
  ac.open = false;
  ac.kind = null;
  ac.items = [];
  ac.activeIndex = 0;
  els.acMenu.hidden = true;
  els.acMenuList.replaceChildren();
  els.acMenuList.removeAttribute('aria-activedescendant');
}

function caretPoint(textarea, position) {
  if (!mirrorEl) {
    mirrorEl = document.createElement('div');
    mirrorEl.id = 'ac-mirror';
    mirrorEl.className = 'ac-mirror';
    mirrorEl.setAttribute('aria-hidden', 'true');
    document.body.append(mirrorEl);
  }
  const cs = getComputedStyle(textarea);
  mirrorEl.style.fontFamily = cs.fontFamily;
  mirrorEl.style.fontSize = cs.fontSize;
  mirrorEl.style.fontWeight = cs.fontWeight;
  mirrorEl.style.lineHeight = cs.lineHeight;
  mirrorEl.style.letterSpacing = cs.letterSpacing;
  mirrorEl.style.padding = cs.padding;
  mirrorEl.style.border = '0';
  mirrorEl.style.boxSizing = 'border-box';
  mirrorEl.style.width = `${textarea.clientWidth}px`;
  mirrorEl.style.tabSize = cs.tabSize;
  mirrorEl.style.direction = cs.direction;
  mirrorEl.style.textAlign = cs.textAlign;
  mirrorEl.style.whiteSpace = 'pre-wrap';
  mirrorEl.style.overflowWrap = 'break-word';
  mirrorEl.textContent = textarea.value.slice(0, position);
  const marker = document.createElement('span');
  marker.textContent = textarea.value.slice(position) || '\u200b';
  mirrorEl.append(marker);

  const mirrorRect = mirrorEl.getBoundingClientRect();
  const markerRect = marker.getBoundingClientRect();
  const textareaRect = textarea.getBoundingClientRect();
  return {
    left: textareaRect.left + textarea.clientLeft - textarea.scrollLeft + (markerRect.left - mirrorRect.left),
    top: textareaRect.top + textarea.clientTop - textarea.scrollTop + (markerRect.top - mirrorRect.top),
    bottom: textareaRect.top + textarea.clientTop - textarea.scrollTop + (markerRect.bottom - mirrorRect.top),
  };
}

function positionAutocomplete() {
  const menu = els.acMenu;
  menu.hidden = false;
  menu.style.visibility = 'hidden';
  menu.style.left = '0px';
  menu.style.top = '0px';
  const point = caretPoint(els.postBody, els.postBody.selectionStart);
  const width = menu.offsetWidth;
  const height = menu.offsetHeight;
  const margin = 8;
  let left = point.left - width + 28;
  left = Math.max(margin, Math.min(left, window.innerWidth - width - margin));
  let top = point.bottom + 6;
  if (top + height > window.innerHeight - margin) {
    const above = point.top - height - 6;
    top = above >= margin ? above : Math.max(margin, window.innerHeight - height - margin);
  }
  menu.style.left = `${Math.round(left)}px`;
  menu.style.top = `${Math.round(top)}px`;
  menu.style.visibility = '';
}

function setActiveAcItem() {
  let activeId = '';
  for (const item of Array.from(els.acMenuList.querySelectorAll('.ac-item'))) {
    const active = Number(item.dataset.index) === ac.activeIndex;
    item.classList.toggle('is-active', active);
    item.setAttribute('aria-selected', active ? 'true' : 'false');
    if (active) {
      activeId = item.id;
      try {
        item.scrollIntoView({ block: 'nearest' });
      } catch {
        // اسکرول اختیاری است.
      }
    }
  }
  if (activeId) els.acMenuList.setAttribute('aria-activedescendant', activeId);
  else els.acMenuList.removeAttribute('aria-activedescendant');
}

function showAutocomplete(kind, triggerStart, items, headText) {
  ac.open = true;
  ac.kind = kind;
  ac.triggerStart = triggerStart;
  ac.items = items;
  ac.activeIndex = 0;

  els.acMenu.dataset.kind = kind;
  els.acMenuHead.textContent = headText;
  els.acMenuList.replaceChildren();

  if (items.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'ac-empty';
    empty.textContent = kind === 'wiki' ? 'یادداشت دیگری با این نام پیدا نشد.' : 'فرمانی با این نام پیدا نشد.';
    els.acMenuList.append(empty);
  } else {
    items.forEach((item, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'ac-item';
      button.id = `ac-item-${index}`;
      button.dataset.index = String(index);
      button.setAttribute('role', 'option');
      button.setAttribute('aria-selected', index === 0 ? 'true' : 'false');

      const icon = document.createElement('span');
      icon.className = 'ac-item__icon';
      icon.setAttribute('aria-hidden', 'true');
      icon.textContent = item.icon;

      const text = document.createElement('span');
      text.className = 'ac-item__text';
      const title = document.createElement('strong');
      title.textContent = item.title;
      const desc = document.createElement('small');
      desc.textContent = item.desc;
      text.append(title, desc);
      button.append(icon, text);
      els.acMenuList.append(button);
    });
  }

  setActiveAcItem();
  positionAutocomplete();
}

function updateAutocomplete() {
  if (!isPostEditor() || document.activeElement !== els.postBody) {
    closeAutocomplete();
    return;
  }
  const textarea = els.postBody;
  if (textarea.selectionStart !== textarea.selectionEnd) {
    closeAutocomplete();
    return;
  }
  const caret = textarea.selectionStart;
  const value = textarea.value;
  const before = value.slice(Math.max(0, caret - 240), caret);

  const wikiMatch = /\[\[([^\[\]\n|]*)$/.exec(before);
  if (wikiMatch) {
    const triggerStart = caret - wikiMatch[0].length;
    showAutocomplete('wiki', triggerStart, getWikiItems(wikiMatch[1]), 'پیوند به یادداشت دیگر');
    return;
  }

  const lineStart = value.lastIndexOf('\n', caret - 1) + 1;
  const lineBefore = value.slice(lineStart, caret);
  const slashMatch = /(?:^|[\s\u00a0])\/([^\s/]*)$/.exec(lineBefore);
  if (slashMatch) {
    const triggerStart = lineStart + lineBefore.lastIndexOf('/');
    showAutocomplete('slash', triggerStart, filterSlashCommands(slashMatch[1]), 'فرمان‌های سریع');
    return;
  }

  closeAutocomplete();
}

function moveAcActive(delta) {
  if (!ac.open || ac.items.length === 0) return;
  ac.activeIndex = (ac.activeIndex + delta + ac.items.length) % ac.items.length;
  setActiveAcItem();
}

function runAcItem(item) {
  if (!item) return;
  const textarea = els.postBody;
  const triggerStart = ac.triggerStart;
  const caret = textarea.selectionStart;
  const kind = ac.kind;
  const wikiId = item.wikiId;
  closeAutocomplete();

  if (kind === 'wiki' && wikiId) {
    const text = `[[${wikiId}]]`;
    const pos = triggerStart + text.length;
    replaceRange(textarea, triggerStart, caret, text, pos, pos);
    return;
  }

  // متن فرمان ( /query ) را پاک می‌کنیم و بعد فرمان را روی جای خالی اجرا می‌کنیم.
  replaceRange(textarea, triggerStart, caret, '', triggerStart, triggerStart);
  item.run();
}

/* -------------------------------------------------------------------------- */
/*  Image uploads                                                              */
/* -------------------------------------------------------------------------- */

let pendingUploads = 0;
let uploadTail = Promise.resolve();

async function waitForUploads() {
  while (pendingUploads > 0) {
    const tail = uploadTail;
    try {
      await tail;
    } catch {
      // خطای هر عکس در همان‌جا به کاربر نشان داده شده است.
    }
  }
}

function setUploadStatus(kind, text) {
  els.uploadStatus.hidden = false;
  els.uploadStatus.dataset.kind = kind;
  els.uploadStatus.textContent = text;
}

function hideUploadStatus() {
  if (pendingUploads > 0) return;
  els.uploadStatus.hidden = true;
  els.uploadStatus.removeAttribute('data-kind');
  els.uploadStatus.textContent = '';
}

function fileLooksLikeImage(file) {
  const type = String(file?.type || '').toLowerCase();
  if (type) {
    return type === 'image/png' || type === 'image/jpeg' || type === 'image/jpg' || type === 'image/webp' || type === 'image/gif';
  }
  return /\.(png|jpe?g|webp|gif)$/i.test(String(file?.name || ''));
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('خواندن فایل عکس از کامپیوتر ممکن نشد.'));
    reader.readAsDataURL(file);
  });
}

async function uploadImageFile(file) {
  if (!fileLooksLikeImage(file)) {
    throw new Error('فقط عکس‌های PNG، JPG، WebP یا GIF پذیرفته می‌شوند.');
  }
  if (!file.size) throw new Error('فایل عکس خالی است.');
  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('حجم عکس بیش از ۸ مگابایت است. عکس کوچک‌تری انتخاب کن.');
  }
  const data = await readFileAsDataUrl(file);
  if (!/^data:image\/[a-z0-9.+-]+;base64,/i.test(data)) {
    throw new Error('فقط عکس‌های PNG، JPG، WebP یا GIF پذیرفته می‌شوند.');
  }
  return request('/api/uploads', {
    method: 'POST',
    body: { name: String(file.name || 'image'), data },
  });
}

function altFromFile(name) {
  const base = String(name || '')
    .replace(/\.[^.]+$/, '')
    .replace(/[\[\]\r\n]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return base || 'عکس';
}

function insertMarkdownImage(url, alt) {
  const textarea = els.postBody;
  const value = textarea.value;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const before = value.slice(0, start);
  const after = value.slice(end);

  let lead = '';
  if (before && !before.endsWith('\n\n')) lead = before.endsWith('\n') ? '\n' : '\n\n';
  let trail = '';
  if (after && !after.startsWith('\n\n')) trail = after.startsWith('\n') ? '\n' : '\n\n';
  else if (!after) trail = '\n';

  const markdown = `![${alt}](${url})`;
  const text = lead + markdown + trail;
  const caret = start + text.length;
  replaceRange(textarea, start, end, text, caret, caret);
}

function queueImageFiles(fileList) {
  const files = Array.from(fileList || []).filter(Boolean);
  if (files.length === 0) return;
  const images = files.filter(fileLooksLikeImage);
  if (images.length === 0) {
    setUploadStatus('error', 'فقط عکس‌های PNG، JPG، WebP یا GIF را می‌توانی اضافه کنی.');
    return;
  }

  const total = images.length;
  let batchIssue = false;
  pendingUploads += total;

  images.forEach((file, index) => {
    uploadTail = uploadTail.then(async () => {
      if (total > 1) {
        setUploadStatus('loading', `در حال آپلود عکس ${toPersianDigits(index + 1)} از ${toPersianDigits(total)}…`);
      } else {
        setUploadStatus('loading', 'در حال آپلود عکس…');
      }
      try {
        const data = await uploadImageFile(file);
        insertMarkdownImage(data.url, altFromFile(file.name));
        setConnection('ok', 'آماده');
        if (pendingUploads === 1 && !batchIssue) {
          setUploadStatus('success', 'عکس اضافه شد و برای انتشار فرستاده شد.');
        }
      } catch (error) {
        batchIssue = true;
        if (error?.savedUrl) {
          // عکس در کامپیوتر کامیت شد ولی هنوز به گیت‌هاب نرسیده؛ نشانه‌اش را می‌گذاریم تا با ذخیرهٔ بعدی برود.
          insertMarkdownImage(error.savedUrl, altFromFile(file.name));
          setUploadStatus(
            'warning',
            'عکس در کامپیوتر ذخیره شد، ولی ارسالش به گیت‌هاب انجام نشد. با ذخیرهٔ یادداشت دوباره فرستاده می‌شود.',
          );
        } else {
          setUploadStatus('error', error?.message || 'آپلود عکس انجام نشد. دوباره تلاش کن.');
          if (error?.network) setConnection('err', 'ارتباط قطع شد');
        }
      } finally {
        pendingUploads -= 1;
      }
    });
  });
}

/* -------------------------------------------------------------------------- */
/*  Keyboard helpers inside the textarea                                       */
/* -------------------------------------------------------------------------- */

function handleAcKeydown(event) {
  if (!ac.open) return false;
  if (event.key === 'ArrowDown') {
    event.preventDefault();
    moveAcActive(1);
    return true;
  }
  if (event.key === 'ArrowUp') {
    event.preventDefault();
    moveAcActive(-1);
    return true;
  }
  if (event.key === 'Escape') {
    event.preventDefault();
    closeAutocomplete();
    return true;
  }
  if (
    (event.key === 'Enter' || event.key === 'Tab') &&
    !event.shiftKey &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey
  ) {
    if (ac.items.length > 0) {
      event.preventDefault();
      runAcItem(ac.items[ac.activeIndex]);
      return true;
    }
    if (event.key === 'Enter') {
      closeAutocomplete();
      return false;
    }
  }
  return false;
}

function handleListIndent(event) {
  const textarea = els.postBody;
  const r = selectedLineRange(textarea);
  const lines = r.block.split('\n');
  const nonEmpty = lines.filter((line) => line.trim() !== '');
  const isBlockLine = (line) => /^\s*(?:[-*+] |\d+[.)] |- \[[ xX]\] |> ?)/.test(line);
  if (nonEmpty.length === 0 || !nonEmpty.every(isBlockLine)) return false;

  event.preventDefault();
  const lineOffsets = [];
  let offset = 0;
  for (const line of lines) {
    lineOffsets.push(offset);
    offset += line.length + 1;
  }
  const deltas = [];
  const out = lines.map((line, index) => {
    if (event.shiftKey) {
      const removed = (/^ {1,2}/.exec(line) || [''])[0].length;
      deltas[index] = -removed;
      return line.slice(removed);
    }
    const added = line.trim() === '' ? 0 : 2;
    deltas[index] = added;
    return added ? `  ${line}` : line;
  });
  const replacement = out.join('\n');
  const newLineStarts = [];
  let newOffset = 0;
  for (const line of out) {
    newLineStarts.push(newOffset);
    newOffset += line.length + 1;
  }
  // انتخاب (یا نشانگر) را روی همان بخش از متن نگه می‌داریم تا Tab/Shift+Tab پشت‌سرهم کار کند.
  const mapOffset = (absolute) => {
    const rel = Math.max(0, Math.min(absolute - r.lineStart, r.block.length));
    let index = 0;
    for (let i = 0; i < lines.length; i += 1) {
      if (rel <= lineOffsets[i] + lines[i].length || i === lines.length - 1) {
        index = i;
        break;
      }
    }
    const within = rel - lineOffsets[index];
    const delta = deltas[index];
    let mappedWithin;
    if (delta > 0) mappedWithin = within === 0 ? 0 : within + delta;
    else if (delta < 0) mappedWithin = Math.max(0, within + delta);
    else mappedWithin = within;
    mappedWithin = Math.max(0, Math.min(mappedWithin, out[index].length));
    return newLineStarts[index] + mappedWithin;
  };
  const selStart = mapOffset(r.start);
  const selEnd = mapOffset(r.end);
  replaceRange(textarea, r.lineStart, r.lineEnd, replacement, selStart, selEnd);
  return true;
}

function continueMarkdownBlock(event) {
  const textarea = els.postBody;
  const value = textarea.value;
  const start = textarea.selectionStart;
  if (start !== textarea.selectionEnd) return false;
  const lineStart = value.lastIndexOf('\n', start - 1) + 1;
  let lineEnd = value.indexOf('\n', start);
  if (lineEnd === -1) lineEnd = value.length;
  const line = value.slice(lineStart, lineEnd);
  const caretInLine = start - lineStart;

  const listMatch = /^(\s*)(- \[[ xX]\] |[-*+] |(\d+)([.)]) )(.*)$/.exec(line);
  if (listMatch) {
    const [, indent, marker, numStr, delim, rest] = listMatch;
    if (caretInLine < indent.length + marker.length) return false;
    event.preventDefault();
    if (rest.trim() === '') {
      const pos = lineStart + indent.length;
      replaceRange(textarea, lineStart, lineEnd, indent, pos, pos);
      return true;
    }
    let nextMarker = marker;
    if (numStr) nextMarker = `${Number(numStr) + 1}${delim} `;
    else if (marker.startsWith('- [')) nextMarker = '- [ ] ';
    const insert = `\n${indent}${nextMarker}`;
    const pos = start + insert.length;
    replaceRange(textarea, start, start, insert, pos, pos);
    return true;
  }

  const quoteMatch = /^(\s*)(>\s?)(.*)$/.exec(line);
  if (quoteMatch) {
    const [, indent, quoteMarker, rest] = quoteMatch;
    if (caretInLine < indent.length + quoteMarker.length) return false;
    event.preventDefault();
    if (rest.trim() === '') {
      const pos = lineStart + indent.length;
      replaceRange(textarea, lineStart, lineEnd, indent, pos, pos);
      return true;
    }
    const insert = `\n${indent}> `;
    const pos = start + insert.length;
    replaceRange(textarea, start, start, insert, pos, pos);
    return true;
  }

  return false;
}

function handleBodyKeydown(event) {
  if (event.isComposing || event.keyCode === 229) return;
  if (handleAcKeydown(event)) return;
  if (event.key === 'Tab') {
    if (handleListIndent(event)) return;
  }
  if (event.key === 'Enter' && !event.shiftKey && !event.ctrlKey && !event.altKey && !event.metaKey) {
    continueMarkdownBlock(event);
  }
}

/* -------------------------------------------------------------------------- */
/*  Drag & drop helpers                                                        */
/* -------------------------------------------------------------------------- */

function hasFileDrag(event) {
  const dt = event.dataTransfer;
  if (!dt) return false;
  if (dt.types) {
    for (let i = 0; i < dt.types.length; i += 1) {
      if (dt.types[i] === 'Files') return true;
    }
  }
  return Array.from(dt.files || []).length > 0;
}

function showDropOverlay() {
  if (isPostEditor()) els.dropOverlay.hidden = false;
}

function hideDropOverlay() {
  els.dropOverlay.hidden = true;
}

/* -------------------------------------------------------------------------- */
/*  Events                                                                     */
/* -------------------------------------------------------------------------- */

function isWritingBody() {
  return isPostEditor() && !state.saving && document.activeElement === els.postBody;
}

function bindEvents() {
  els.newPostBtn.addEventListener('click', () => {
    if (state.saving) return;
    openNewPost();
  });

  els.homeTab.addEventListener('click', () => {
    if (state.saving) return;
    openHome();
  });

  els.postList.addEventListener('click', (event) => {
    if (state.saving) return;
    const button = event.target instanceof Element ? event.target.closest('.post-item') : null;
    if (!button?.dataset.id) return;
    if (button.classList.contains('is-active')) return;
    openPost(button.dataset.id);
  });

  els.postSearch.addEventListener('input', renderSidebar);
  els.postSearch.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      if (els.postSearch.value) {
        els.postSearch.value = '';
        renderSidebar();
      } else {
        els.postSearch.blur();
      }
    } else if (event.key === 'Enter') {
      const first = filteredPosts()[0];
      if (!first) return;
      event.preventDefault();
      if (openPost(first.id)) {
        els.postSearch.value = '';
        renderSidebar();
        els.postSearch.blur();
      }
    }
  });

  els.postForm.addEventListener('submit', savePost);
  els.homeForm.addEventListener('submit', saveHome);

  els.postForm.addEventListener('input', (event) => {
    const target = event.target;
    setDirty(true);
    if (target.classList?.contains('is-invalid')) {
      target.classList.remove('is-invalid');
      target.removeAttribute('aria-invalid');
    }
    if (target === els.postTitle) {
      const value = els.postTitle.value.trim();
      els.postHeading.textContent = value || 'یادداشت بی‌عنوان';
      renderPreview();
      return;
    }
    if (target === els.postBody) {
      renderPreview();
      updateAutocomplete();
      return;
    }
    if (
      target === els.postDescription ||
      target === els.postTags ||
      target === els.postDraft ||
      target === els.postFeatured ||
      target === els.postComments
    ) {
      renderDetailsSummary();
    }
  });

  els.postForm.addEventListener('change', (event) => {
    const target = event.target;
    if (
      target === els.postDraft ||
      target === els.postFeatured ||
      target === els.postComments ||
      target === els.postDescription ||
      target === els.postTags
    ) {
      renderDetailsSummary();
    }
  });

  els.homeForm.addEventListener('input', (event) => {
    const target = event.target;
    setDirty(true);
    if (target.classList?.contains('is-invalid')) {
      target.classList.remove('is-invalid');
      target.removeAttribute('aria-invalid');
    }
  });

  for (const button of $$('[data-view-btn]')) {
    button.addEventListener('click', () => setEditorView(button.dataset.viewBtn));
  }

  els.postView.addEventListener('click', (event) => {
    const tool = event.target instanceof Element ? event.target.closest('[data-format]') : null;
    if (!tool) return;
    if (state.saving) return;
    const format = tool.dataset.format;
    closeToolMenus();
    if (format === 'image') {
      els.imageInput.click();
      return;
    }
    applyFormat(format);
  });

  els.postView.addEventListener(
    'toggle',
    (event) => {
      const details = event.target;
      if (!(details instanceof HTMLDetailsElement) || !details.classList.contains('tool-menu') || !details.open) return;
      for (const other of $$('details.tool-menu[open]')) {
        if (other !== details) other.open = false;
      }
    },
    true,
  );

  document.addEventListener('click', (event) => {
    for (const details of $$('details.tool-menu[open]')) {
      if (!(event.target instanceof Node) || !details.contains(event.target)) details.open = false;
    }
  });

  els.postBody.addEventListener('keydown', handleBodyKeydown);
  els.postBody.addEventListener('click', updateAutocomplete);
  els.postBody.addEventListener('keyup', (event) => {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Home' || event.key === 'End') {
      updateAutocomplete();
    }
  });
  els.postBody.addEventListener('blur', closeAutocomplete);

  els.acMenu.addEventListener('mousedown', (event) => event.preventDefault());
  els.acMenu.addEventListener('click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('.ac-item') : null;
    if (!button) return;
    const index = Number(button.dataset.index);
    runAcItem(ac.items[index]);
  });

  els.postBody.addEventListener('paste', (event) => {
    const clipboard = event.clipboardData;
    if (!clipboard) return;
    const files = [];
    if (clipboard.items) {
      for (const item of Array.from(clipboard.items)) {
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) files.push(file);
        }
      }
    }
    if (files.length === 0 && clipboard.files) files.push(...Array.from(clipboard.files));
    const images = files.filter(fileLooksLikeImage);
    if (images.length === 0) return;
    event.preventDefault();
    if (state.saving) return;
    queueImageFiles(images);
  });

  els.imageInput.addEventListener('change', () => {
    const files = Array.from(els.imageInput.files || []);
    els.imageInput.value = '';
    if (files.length && !state.saving) queueImageFiles(files);
  });

  els.editorBody.addEventListener('dragover', (event) => {
    if (!hasFileDrag(event) || state.saving) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    showDropOverlay();
  });
  els.editorBody.addEventListener('dragenter', (event) => {
    if (!hasFileDrag(event) || state.saving) return;
    event.preventDefault();
    showDropOverlay();
  });
  els.editorBody.addEventListener('dragleave', (event) => {
    if (!els.editorBody.contains(event.relatedTarget)) hideDropOverlay();
  });
  els.editorBody.addEventListener('drop', (event) => {
    hideDropOverlay();
    const files = event.dataTransfer?.files || [];
    if (!hasFileDrag(event) && files.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    if (state.saving) return;
    queueImageFiles(files);
  });

  window.addEventListener('dragover', (event) => {
    if (!hasFileDrag(event)) return;
    event.preventDefault();
  });
  window.addEventListener('drop', (event) => {
    if (!hasFileDrag(event)) return;
    event.preventDefault();
    hideDropOverlay();
    if (els.editorBody.contains(event.target)) return;
    if (state.saving || !isPostEditor()) return;
    queueImageFiles(event.dataTransfer?.files || []);
  });
  window.addEventListener('dragend', hideDropOverlay);

  els.previewContent.addEventListener('click', (event) => {
    const target = event.target instanceof Element ? event.target.closest('a[data-post-id]') : null;
    if (target) {
      event.preventDefault();
      if (state.saving) return;
      openPost(target.dataset.postId);
      return;
    }
    // لینک‌های #دار داخل پیش‌نمایش در همان صفحه می‌مانند.
  });

  els.feedbackClose.addEventListener('click', hideFeedback);

  els.quitBtn.addEventListener('click', async () => {
    if (state.saving) return;
    let question = state.dirty ? 'تغییرات ذخیره‌نشده از بین می‌رود. ویرایشگر بسته شود؟' : 'برنامهٔ ویرایشگر بسته شود؟';
    if (pendingUploads > 0) question = 'عکس هنوز در حال آپلود است. صبر کن تا آپلود تمام شود و بعد ویرایشگر بسته شود؟';
    if (!window.confirm(question)) return;
    if (pendingUploads > 0) await waitForUploads();
    try {
      await request('/api/quit', { method: 'POST', body: {} });
    } catch {
      // ممکن است سرور پیش از رسیدن پاسخ بسته شده باشد.
    }
    els.byeOverlay.hidden = false;
  });

  window.addEventListener('keydown', (event) => {
    const mod = event.ctrlKey || event.metaKey;
    const key = event.key.toLowerCase();
    if (mod && !event.altKey && key === 's') {
      event.preventDefault();
      if (state.saving || !state.ready) return;
      if (state.view === 'home') els.homeForm.requestSubmit();
      else if (isPostEditor()) els.postForm.requestSubmit();
      return;
    }
    if (mod && !event.altKey && key === 'k') {
      if (isWritingBody()) {
        event.preventDefault();
        applyFormat('link');
      } else if (state.ready && !state.saving) {
        event.preventDefault();
        els.postSearch.focus();
        els.postSearch.select();
      }
      return;
    }
    if (mod && !event.altKey && !event.shiftKey && key === 'b' && isWritingBody()) {
      event.preventDefault();
      applyFormat('bold');
      return;
    }
    if (mod && !event.altKey && !event.shiftKey && key === 'i' && isWritingBody()) {
      event.preventDefault();
      applyFormat('italic');
      return;
    }
    if (mod && !event.altKey && event.shiftKey && key === 'h' && isWritingBody()) {
      event.preventDefault();
      applyFormat('highlight');
      return;
    }
    if (event.key === 'Escape') {
      closeToolMenus();
      hideDropOverlay();
    }
  });

  window.addEventListener(
    'scroll',
    (event) => {
      if (!ac.open) return;
      const target = event.target;
      // اسکرول خود متن یا ظرف‌های بالادست (مثلاً وقتی کیبورد موبایل صفحه را جابه‌جا می‌کند)
      // فقط جای منو را تازه می‌کند؛ فقط اسکرول بخش‌های نامرتبط منو را می‌بندد.
      const containsEditor =
        target === document || (target instanceof Node && target.contains(els.postBody));
      if (containsEditor) {
        positionAutocomplete();
        return;
      }
      if (target instanceof Node && els.acMenu.contains(target)) return;
      closeAutocomplete();
    },
    true,
  );
  window.addEventListener('resize', () => {
    if (ac.open) closeAutocomplete();
    hideDropOverlay();
  });

  window.addEventListener('beforeunload', (event) => {
    if (state.dirty || pendingUploads > 0) event.preventDefault();
  });
}

/* -------------------------------------------------------------------------- */
/*  Boot                                                                       */
/* -------------------------------------------------------------------------- */

async function init() {
  let savedView = 'split';
  try {
    savedView = localStorage.getItem('mashq-editor-view') || 'split';
  } catch {
    savedView = 'split';
  }
  setEditorView(EDITOR_VIEWS.includes(savedView) ? savedView : 'split', { persist: false });
  bindEvents();

  try {
    const data = await request('/api/state');
    applyState(data);
    state.ready = true;
    setConnection('ok', 'آماده');
    els.loadingView.hidden = true;
    els.app.setAttribute('aria-busy', 'false');

    if (state.posts.length > 0) {
      openPost(state.posts[0].id, { force: true, keepFeedback: true });
    } else {
      openNewPost({ force: true });
    }
  } catch (error) {
    setConnection('err', 'اتصال برقرار نشد');
    els.loadingView.hidden = true;
    els.app.setAttribute('aria-busy', 'false');
    showFeedback('error', error.message, [{ label: 'تلاش دوباره', href: '/' }]);
  }
}

init();





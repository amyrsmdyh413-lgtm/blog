/**
 * ویرایشگر سادهٔ سایت مشقِ من
 * فقط با API محلی tools/editor.mjs کار می‌کند؛ هیچ کتابخانهٔ بیرونی ندارد.
 */

const API_HEADERS = {
  'Content-Type': 'application/json',
  'X-Mashq-Editor': '1',
};

const $ = (selector) => document.querySelector(selector);

const els = {
  app: $('#app'),
  connectionBadge: $('#connection-badge'),
  connectionText: $('#connection-text'),
  newPostBtn: $('#new-post-btn'),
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
  postBody: $('#post-body'),
  savePostBtn: $('#save-post-btn'),
  savePostBtnTop: $('#save-post-btn-top'),
  postMeta: $('#post-meta'),

  homeForm: $('#home-form'),
  homeDirtyBadge: $('#home-dirty-badge'),
  homeBody: $('#home-body'),
  saveHomeBtn: $('#save-home-btn'),
  saveHomeBtnTop: $('#save-home-btn-top'),
  homeMeta: $('#home-meta'),

  byeOverlay: $('#bye-overlay'),
};

const state = {
  posts: [],
  home: { body: '' },
  siteUrl: 'https://mashqeman.ir',
  actionsUrl: 'https://github.com/amyrsmdyh413-lgtm/blog/actions',
  view: 'loading',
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

function setConnection(kind, text) {
  els.connectionBadge.dataset.state = kind;
  els.connectionText.textContent = text;
}

function setDirty(value) {
  state.dirty = Boolean(value);
  const isPostView = state.view === 'post' || state.view === 'new';
  els.dirtyBadge.hidden = !(state.dirty && isPostView);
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

async function refreshState() {
  const data = await request('/api/state');
  applyState(data);
  renderSidebar();
  return data;
}

/* -------------------------------------------------------------------------- */
/*  Sidebar                                                                    */
/* -------------------------------------------------------------------------- */

function makeBadge(label, className) {
  const badge = document.createElement('span');
  badge.className = `badge ${className}`;
  badge.textContent = label;
  return badge;
}

function renderSidebar() {
  els.postCount.textContent = toPersianDigits(state.posts.length);

  const fragment = document.createDocumentFragment();
  if (state.posts.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'post-list__empty';
    empty.textContent = 'هنوز یادداشتی نداری. اولین یادداشت را بنویس!';
    fragment.append(empty);
  }

  for (const post of state.posts) {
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

function fillPostForm(post) {
  els.postForm.reset();
  clearInvalid();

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
  setDirty(false);
}

function openPost(id, { force = false, keepFeedback = false } = {}) {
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
  if (!force && !confirmDiscard()) return;
  state.view = 'home';
  state.selectedId = null;
  hideFeedback();
  clearInvalid();
  els.homeBody.value = state.home.body || '';
  els.homeBody.scrollTop = 0;
  els.homeMeta.textContent = '';
  setDirty(false);
  showHomeView();
  renderSidebar();
}

function readPostForm() {
  const tags = els.postTags.value
    .split(/[،,]/)
    .map((tag) => tag.trim().replace(/^#+/, '').trim())
    .filter(Boolean);

  return {
    title: els.postTitle.value.replace(/\s+/g, ' ').trim(),
    description: els.postDescription.value.replace(/\s+/g, ' ').trim(),
    tags: [...new Set(tags)].slice(0, 12),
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

async function savePost(event) {
  event?.preventDefault();
  if (state.saving) return;

  clearInvalid();
  const payload = readPostForm();
  if (!payload.title) {
    markInvalid(els.postTitle);
    showFeedback('error', 'عنوان یادداشت را بنویس.');
    return;
  }
  if (!payload.body.trim()) {
    markInvalid(els.postBody);
    showFeedback('error', 'متن یادداشت را بنویس.');
    return;
  }

  const wasNew = state.view === 'new';
  const targetId = state.selectedId;
  setSaving(true);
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

async function refreshStateOnly() {
  return request('/api/state');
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
/*  Formatting toolbar                                                         */
/* -------------------------------------------------------------------------- */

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
  return { value, lineStart, lineEnd, block: value.slice(lineStart, lineEnd) };
}

function replaceLineBlock(textarea, range, replacement, selectStart, selectEnd) {
  const before = range.value.slice(0, range.lineStart);
  const after = range.value.slice(range.lineEnd);
  textarea.value = before + replacement + after;
  const base = range.lineStart;
  textarea.focus();
  if (typeof selectStart === 'number') {
    textarea.setSelectionRange(base + selectStart, base + (typeof selectEnd === 'number' ? selectEnd : selectStart));
  } else {
    textarea.setSelectionRange(base + replacement.length, base + replacement.length);
  }
  markBodyChanged();
}

function prefixSelectedLines(textarea, prefix, { skipEmpty = true, skipExisting = true } = {}) {
  const range = selectedLineRange(textarea);
  const lines = range.block.split('\n');
  const nextLines = lines.map((line) => {
    if (skipEmpty && line.trim() === '') return line;
    if (skipExisting && line.startsWith(prefix)) return line;
    return prefix + line;
  });
  const replacement = nextLines.join('\n');
  replaceLineBlock(textarea, range, replacement);
}

function wrapSelection(textarea, before, after, placeholder) {
  const value = textarea.value;
  const start = textarea.selectionStart;
  const end = textarea.selectionEnd;
  const selected = value.slice(start, end);
  const inner = selected || placeholder;
  textarea.value = value.slice(0, start) + before + inner + after + value.slice(end);
  textarea.focus();
  textarea.setSelectionRange(start + before.length, start + before.length + inner.length);
  markBodyChanged();
}

function makeCallout(textarea) {
  const range = selectedLineRange(textarea);
  const lines = range.block.split('\n');
  const allEmpty = lines.every((line) => line.trim() === '');
  const quoted = allEmpty
    ? '> '
    : lines
        .map((line) => {
          if (line.trim() === '') return '>';
          return `> ${line.replace(/^>\s?/, '')}`;
        })
        .join('\n');
  const replacement = `> [!خلاصه]\n${quoted}`;
  replaceLineBlock(textarea, range, replacement);
}

function applyFormat(kind) {
  const textarea = els.postBody;
  if (kind === 'heading') {
    const range = selectedLineRange(textarea);
    if (range.block.startsWith('## ')) {
      textarea.focus();
      return;
    }
    prefixSelectedLines(textarea, '## ');
  } else if (kind === 'bold') {
    wrapSelection(textarea, '**', '**', 'متن درشت');
  } else if (kind === 'quote') {
    prefixSelectedLines(textarea, '> ');
  } else if (kind === 'list') {
    prefixSelectedLines(textarea, '- ');
  } else if (kind === 'callout') {
    makeCallout(textarea);
  }
}

/* -------------------------------------------------------------------------- */
/*  Events                                                                     */
/* -------------------------------------------------------------------------- */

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
    const button = event.target.closest('.post-item');
    if (!button?.dataset.id) return;
    if (button.classList.contains('is-active')) return;
    openPost(button.dataset.id);
  });

  els.postForm.addEventListener('submit', savePost);
  els.homeForm.addEventListener('submit', saveHome);

  els.postForm.addEventListener('input', (event) => {
    setDirty(true);
    if (event.target === els.postTitle) {
      const value = els.postTitle.value.trim();
      els.postHeading.textContent = value || 'یادداشت بی‌عنوان';
    }
    if (event.target.classList.contains('is-invalid')) {
      event.target.classList.remove('is-invalid');
      event.target.removeAttribute('aria-invalid');
    }
  });

  els.homeForm.addEventListener('input', (event) => {
    setDirty(true);
    if (event.target.classList.contains('is-invalid')) {
      event.target.classList.remove('is-invalid');
      event.target.removeAttribute('aria-invalid');
    }
  });

  els.postView.addEventListener('click', (event) => {
    const tool = event.target.closest('[data-format]');
    if (!tool) return;
    applyFormat(tool.dataset.format);
  });

  els.feedbackClose.addEventListener('click', hideFeedback);

  els.quitBtn.addEventListener('click', async () => {
    if (state.saving) return;
    const question = state.dirty
      ? 'تغییرات ذخیره‌نشده از بین می‌رود. ویرایشگر بسته شود؟'
      : 'برنامهٔ ویرایشگر بسته شود؟';
    if (!window.confirm(question)) return;
    try {
      await request('/api/quit', { method: 'POST', body: {} });
    } catch {
      // ممکن است سرور پیش از رسیدن پاسخ بسته شده باشد.
    }
    els.byeOverlay.hidden = false;
  });

  window.addEventListener('keydown', (event) => {
    if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 's') {
      event.preventDefault();
      if (state.saving || !state.ready) return;
      if (state.view === 'home') els.homeForm.requestSubmit();
      else if (state.view === 'post' || state.view === 'new') els.postForm.requestSubmit();
    }
  });

  window.addEventListener('beforeunload', (event) => {
    if (state.dirty) event.preventDefault();
  });
}

/* -------------------------------------------------------------------------- */
/*  Boot                                                                       */
/* -------------------------------------------------------------------------- */

async function init() {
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

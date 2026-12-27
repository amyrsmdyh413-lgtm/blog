/**
 * ویرایشگر سادهٔ سایت مشقِ من
 *
 * یک سرور کوچک و محلی که فقط روی همین کامپیوتر (127.0.0.1) اجرا می‌شود.
 * کاربر از یک صفحهٔ ساده یادداشت می‌نویسد؛ برنامه فایل Markdown را می‌سازد،
 * آن را در گیت کامیت می‌کند و روی شاخهٔ v4 به گیت‌هاب می‌فرستد تا سایت خودکار منتشر شود.
 *
 * اجرا:  npm run edit   یا دوبار کلیک روی «ویرایش-سایت.bat»
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ROOT = process.env.MASHQ_EDITOR_ROOT
  ? path.resolve(process.env.MASHQ_EDITOR_ROOT)
  : path.resolve(__dirname, '..');
const CONTENT_DIR = path.join(ROOT, 'content');
const POSTS_DIR = path.join(CONTENT_DIR, 'posts');
const HOME_FILE = path.join(CONTENT_DIR, 'index.md');
const UPLOADS_DIR = path.join(ROOT, 'public', 'uploads');
const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const REMOTE = process.env.MASHQ_EDITOR_REMOTE || 'origin';
const BRANCH = process.env.MASHQ_EDITOR_BRANCH || 'v4';
const DRY_RUN = process.env.MASHQ_EDITOR_DRY_RUN === '1';
const NO_OPEN = process.env.MASHQ_EDITOR_NO_OPEN === '1';
const START_PORT = Number(process.env.MASHQ_EDITOR_PORT || 4310);
const ACTIONS_URL = 'https://github.com/amyrsmdyh413-lgtm/blog/actions';
const SITE_URL = 'https://mashqeman.ir';

const APP_ROOT = path.resolve(__dirname, '..');
const FONT_DIR = path.join(APP_ROOT, 'node_modules', '@fontsource-variable', 'vazirmatn', 'files');
const MARKED_FILE = path.join(APP_ROOT, 'node_modules', 'marked', 'lib', 'marked.esm.js');
const STATIC_FILES = {
  '/': [path.join(__dirname, 'editor.html'), 'text/html; charset=utf-8'],
  '/editor.css': [path.join(__dirname, 'editor.css'), 'text/css; charset=utf-8'],
  '/editor.js': [path.join(__dirname, 'editor.js'), 'text/javascript; charset=utf-8'],
  '/vendor/marked.esm.js': [MARKED_FILE, 'text/javascript; charset=utf-8'],
  '/fonts/vazirmatn-arabic.woff2': [path.join(FONT_DIR, 'vazirmatn-arabic-wght-normal.woff2'), 'font/woff2'],
  '/fonts/vazirmatn-latin.woff2': [path.join(FONT_DIR, 'vazirmatn-latin-wght-normal.woff2'), 'font/woff2'],
};
const IMAGE_MIME_BY_EXT = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/* -------------------------------------------------------------------------- */
/*  Frontmatter helpers                                                        */
/* -------------------------------------------------------------------------- */

function unquoteYaml(value) {
  const v = String(value ?? '').trim();
  if (v.length >= 2 && v.startsWith('"') && v.endsWith('"')) {
    try {
      return JSON.parse(v);
    } catch {
      return v.slice(1, -1);
    }
  }
  if (v.length >= 2 && v.startsWith("'") && v.endsWith("'")) {
    return v.slice(1, -1).replace(/''/g, "'");
  }
  return v;
}

function parseInlineList(value) {
  let inner = String(value ?? '').trim();
  if (inner.startsWith('[') && inner.endsWith(']')) inner = inner.slice(1, -1);
  const items = [];
  let current = '';
  let quote = null;
  let escaped = false;
  for (const ch of inner) {
    if (escaped) {
      current += ch;
      escaped = false;
      continue;
    }
    if (ch === '\\' && quote === '"') {
      current += ch;
      escaped = true;
      continue;
    }
    if (quote) {
      current += ch;
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
      continue;
    }
    if (ch === ',') {
      if (current.trim()) items.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  if (current.trim()) items.push(current);
  return items.map(unquoteYaml).filter((item) => item !== '');
}

function parseFrontmatter(raw) {
  const text = String(raw ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)([\s\S]*)$/);
  const data = {
    title: '',
    description: '',
    pubDate: '',
    updatedDate: '',
    tags: [],
    draft: false,
    featured: false,
    comments: true,
  };
  const extra = [];
  if (!match) return { data, extra, body: text, hasFrontmatter: false };

  const lines = match[1].split('\n');
  let readingTags = false;

  for (const line of lines) {
    if (readingTags) {
      const item = line.match(/^\s+-\s*(.*)$/);
      if (item) {
        const tag = unquoteYaml(item[1]);
        if (tag) data.tags.push(tag);
        continue;
      }
      if (/^\s*$/.test(line)) {
        extra.push(line);
        continue;
      }
      readingTags = false;
    }

    const kv = line.match(/^([^\s:#][^:]*):(?:\s*(.*))?$/);
    if (!kv) {
      extra.push(line);
      continue;
    }
    const key = kv[1].trim();
    const value = (kv[2] ?? '').trim();

    if (key === 'tags') {
      if (value === '') {
        readingTags = true;
        data.tags = [];
      } else if (value.startsWith('[')) {
        data.tags = parseInlineList(value);
      } else {
        const tag = unquoteYaml(value);
        data.tags = tag ? [tag] : [];
      }
    } else if (key === 'title' || key === 'description') {
      data[key] = value ? unquoteYaml(value) : '';
    } else if (key === 'pubDate' || key === 'updatedDate') {
      data[key] = unquoteYaml(value);
    } else if (key === 'draft' || key === 'featured' || key === 'comments') {
      data[key] = value === 'true';
    } else {
      // فیلدهای قدیمی مثل تاریخ، نوع و شناسه دست‌نخورده می‌مانند.
      extra.push(line);
    }
  }

  return { data, extra, body: match[2], hasFrontmatter: true };
}

function yamlString(value) {
  return JSON.stringify(String(value ?? ''));
}

function normalizeBody(value) {
  return String(value ?? '')
    .replace(/\r\n?/g, '\n')
    .replace(/^\n+/, '')
    .replace(/\s+$/, '');
}

function serializePost(data, extra, body) {
  const lines = ['---', `title: ${yamlString(data.title)}`];
  if (data.description) lines.push(`description: ${yamlString(data.description)}`);
  if (data.pubDate) lines.push(`pubDate: ${data.pubDate}`);
  if (data.updatedDate) lines.push(`updatedDate: ${data.updatedDate}`);
  if (data.tags.length > 0) {
    lines.push('tags:');
    for (const tag of data.tags) lines.push(`  - ${yamlString(tag)}`);
  } else {
    lines.push('tags: []');
  }
  lines.push(`featured: ${data.featured ? 'true' : 'false'}`);
  lines.push(`draft: ${data.draft ? 'true' : 'false'}`);
  lines.push(`comments: ${data.comments === false ? 'false' : 'true'}`);
  for (const line of extra) {
    if (line.trim() !== '') lines.push(line);
  }
  lines.push('---');
  const cleanBody = normalizeBody(body);
  return `${lines.join('\n')}\n${cleanBody ? `\n${cleanBody}\n` : ''}`;
}

function replaceBodyPreservingFrontmatter(raw, body) {
  const text = String(raw ?? '').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const match = text.match(/^---\n[\s\S]*?\n---(?:\n|$)/);
  const head = match ? match[0].replace(/\n+$/, '') : '';
  const cleanBody = normalizeBody(body);
  return head ? `${head}\n\n${cleanBody}\n` : `${cleanBody}\n`;
}

/* -------------------------------------------------------------------------- */
/*  Post helpers                                                               */
/* -------------------------------------------------------------------------- */

function slugifyPostSlug(value) {
  // هم‌سان با src/lib/posts.ts تا نشانی پیش‌نمایش دقیقاً همان نشانی سایت باشد.
  return String(value)
    .split('/')
    .map((part) =>
      part
        .trim()
        .replace(/\s/g, '-')
        .replace(/&/g, '-and-')
        .replace(/%/g, '-percent')
        .replace(/\?/g, '')
        .replace(/#/g, ''),
    )
    .join('/');
}

function postPathFromId(id) {
  return `/${slugifyPostSlug(id)
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')}`;
}

function todayIso() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function listPostFiles() {
  if (!fs.existsSync(POSTS_DIR)) return [];
  return fs
    .readdirSync(POSTS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.md$/i.test(entry.name))
    .map((entry) => ({ id: entry.name.replace(/\.md$/i, ''), file: path.join(POSTS_DIR, entry.name) }));
}

function readPost(entry) {
  const raw = fs.readFileSync(entry.file, 'utf8');
  const parsed = parseFrontmatter(raw);
  return { id: entry.id, file: entry.file, raw, ...parsed };
}

function readPosts() {
  return listPostFiles()
    .map(readPost)
    .sort((a, b) => {
      const da = a.data.pubDate || '';
      const db = b.data.pubDate || '';
      if (da !== db) return db.localeCompare(da);
      return a.id.localeCompare(b.id, 'fa');
    });
}

function toPublicPost(post) {
  return {
    id: post.id,
    url: postPathFromId(post.id),
    title: post.data.title || post.id,
    description: post.data.description || '',
    pubDate: post.data.pubDate || '',
    updatedDate: post.data.updatedDate || '',
    tags: post.data.tags || [],
    draft: Boolean(post.data.draft),
    featured: Boolean(post.data.featured),
    comments: post.data.comments !== false,
    body: normalizeBody(post.body),
  };
}

function readHome() {
  if (!fs.existsSync(HOME_FILE)) {
    throw new HttpError(500, 'فایل content/index.md پیدا نشد.');
  }
  const raw = fs.readFileSync(HOME_FILE, 'utf8');
  const parsed = parseFrontmatter(raw);
  return { raw, body: normalizeBody(parsed.body) };
}

function sanitizeBaseName(title) {
  let base = String(title ?? '')
    .replace(/[\\/:*?"<>|#]/g, ' ')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/^\.+|\.+$/g, '')
    .trim();
  base = [...base].slice(0, 80).join('').trim();
  if (!base) base = `یادداشت ${todayIso()}`;
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i.test(base)) base = `یادداشت ${base}`;
  return base;
}

function makeUniqueId(title) {
  const existingIds = new Set(listPostFiles().map((entry) => entry.id.toLowerCase()));
  const existingUrls = new Set([...existingIds].map((id) => postPathFromId(id).toLowerCase()));
  const base = sanitizeBaseName(title);
  let candidate = base;
  let counter = 2;
  while (existingIds.has(candidate.toLowerCase()) || existingUrls.has(postPathFromId(candidate).toLowerCase())) {
    candidate = `${base} ${counter}`;
    counter += 1;
  }
  return candidate;
}

function normalizePostInput(input, existing) {
  const title = String(input.title ?? '').replace(/\s+/g, ' ').trim();
  const description = String(input.description ?? '').replace(/\s+/g, ' ').trim();
  const body = normalizeBody(input.body);
  if (!title) throw new HttpError(400, 'عنوان یادداشت را بنویس.');
  if (!body) throw new HttpError(400, 'متن یادداشت را بنویس.');
  if (title.length > 180) throw new HttpError(400, 'عنوان بیش از حد طولانی است.');

  const rawTags = Array.isArray(input.tags) ? input.tags : String(input.tags ?? '').split(/[،,]/);
  const tags = [];
  for (const rawTag of rawTags) {
    const tag = String(rawTag ?? '').trim().replace(/^#+/, '').trim();
    if (tag && !tags.includes(tag)) tags.push(tag);
    if (tags.length >= 12) break;
  }

  return {
    title,
    description,
    body,
    tags,
    draft: Boolean(input.draft),
    featured: input.featured === undefined ? Boolean(existing?.data.featured) : Boolean(input.featured),
    comments: existing ? existing.data.comments !== false : input.comments === undefined ? true : Boolean(input.comments),
  };
}

/* -------------------------------------------------------------------------- */
/*  Git                                                                        */
/* -------------------------------------------------------------------------- */

function git(args) {
  return spawnSync('git', args, {
    cwd: ROOT,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' },
    windowsHide: true,
  });
}

function compactError(result) {
  const raw = `${result?.stderr || ''}\n${result?.stdout || ''}`.replace(/\u001b\[[0-9;]*m/g, '').trim();
  const lines = raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  return lines.slice(-3).join(' | ').slice(0, 320);
}

function publish(relPaths, commitMessage) {
  if (DRY_RUN) return { committed: true, dryRun: true };

  const add = git(['add', '--', ...relPaths]);
  if (add.status !== 0) {
    throw new HttpError(500, `ثبت تغییر در گیت ناموفق بود: ${compactError(add)}`);
  }

  const diff = git(['diff', '--cached', '--quiet']);
  if (diff.status === 1) {
    const commit = git(['commit', '-m', commitMessage]);
    if (commit.status !== 0) {
      throw new HttpError(500, `کامیت تغییرات ناموفق بود: ${compactError(commit)}`);
    }
  } else if (diff.status !== 0) {
    throw new HttpError(500, `بررسی تغییرات گیت ناموفق بود: ${compactError(diff)}`);
  }

  const push = git(['push', REMOTE, `HEAD:refs/heads/${BRANCH}`]);
  if (push.status !== 0) {
    const error = new HttpError(
      502,
      `تغییرات در کامپیوتر ذخیره شد، ولی ارسال به گیت‌هاب انجام نشد. اینترنت را بررسی کن و دوباره دکمهٔ ذخیره را بزن. (${compactError(push) || 'خطای نامشخص'})`,
    );
    error.pushFailed = true;
    throw error;
  }
  return { committed: true, dryRun: false };
}

/* -------------------------------------------------------------------------- */
/*  API handlers                                                               */
/* -------------------------------------------------------------------------- */

function sendJson(res, status, payload) {
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(body);
}

function readJsonBody(req, maxBytes = 2_000_000) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        reject(new HttpError(413, 'حجم اطلاعات ارسالی بیش از حد مجاز است.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const raw = Buffer.concat(chunks).toString('utf8');
        resolve(raw ? JSON.parse(raw) : {});
      } catch {
        reject(new HttpError(400, 'درخواست نامعتبر است.'));
      }
    });
    req.on('error', () => reject(new HttpError(400, 'ارتباط قطع شد.')));
  });
}

function getApiState() {
  const posts = readPosts().map(toPublicPost);
  const home = readHome();
  return { ok: true, posts, home: { body: home.body }, siteUrl: SITE_URL, actionsUrl: ACTIONS_URL };
}

function createPost(input) {
  const normalized = normalizePostInput(input, null);
  if (!fs.existsSync(POSTS_DIR)) fs.mkdirSync(POSTS_DIR, { recursive: true });
  const id = makeUniqueId(normalized.title);
  const file = path.join(POSTS_DIR, `${id}.md`);
  const data = {
    title: normalized.title,
    description: normalized.description,
    pubDate: todayIso(),
    updatedDate: '',
    tags: normalized.tags,
    draft: normalized.draft,
    featured: normalized.featured,
    comments: normalized.comments,
  };
  fs.writeFileSync(file, serializePost(data, [], normalized.body), 'utf8');
  let publishResult;
  try {
    publishResult = publish([path.relative(ROOT, file).split(path.sep).join('/')], `Add post: ${normalized.title}`);
  } catch (error) {
    // فایل ساخته شده و ممکن است کامیت شده باشد؛ خطا را به کاربر نشان می‌دهیم تا دوباره تلاش کند.
    error.savedId = id;
    throw error;
  }
  return { ok: true, id, url: postPathFromId(id), draft: normalized.draft, publish: publishResult, state: getApiState() };
}

function updatePost(id, input) {
  const entry = listPostFiles().find((item) => item.id === id);
  if (!entry) throw new HttpError(404, 'این یادداشت پیدا نشد. ممکن است پوشهٔ محتوا عوض شده باشد.');
  const existing = readPost(entry);
  const normalized = normalizePostInput(input, existing);

  const bodyChanged = normalized.body !== normalizeBody(existing.body);
  const nextData = {
    ...existing.data,
    title: normalized.title,
    description: normalized.description,
    tags: normalized.tags,
    draft: normalized.draft,
    featured: normalized.featured,
    comments: normalized.comments,
    // اگر یادداشت قدیمی فقط تاریخ شمسی داشته باشد، pubDate خالی می‌ماند تا تاریخش عوض نشود.
    pubDate: existing.data.pubDate || '',
    updatedDate: existing.data.updatedDate || '',
  };
  const changed =
    nextData.title !== existing.data.title ||
    nextData.description !== existing.data.description ||
    nextData.tags.join('\u0000') !== existing.data.tags.join('\u0000') ||
    nextData.draft !== existing.data.draft ||
    nextData.featured !== existing.data.featured ||
    nextData.comments !== existing.data.comments ||
    bodyChanged;

  if (changed) {
    nextData.updatedDate = todayIso();
    fs.writeFileSync(entry.file, serializePost(nextData, existing.extra, normalized.body), 'utf8');
  }
  const publishResult = publish(
    [path.relative(ROOT, entry.file).split(path.sep).join('/')],
    `Update post: ${normalized.title}`,
  );
  return {
    ok: true,
    id,
    url: postPathFromId(id),
    draft: nextData.draft,
    changed,
    publish: publishResult,
    state: getApiState(),
  };
}

function updateHome(input) {
  const home = readHome();
  const nextBody = normalizeBody(input.body);
  if (!nextBody) throw new HttpError(400, 'متن صفحهٔ اصلی نمی‌تواند خالی باشد.');
  const changed = nextBody !== home.body;
  if (changed) {
    fs.writeFileSync(HOME_FILE, replaceBodyPreservingFrontmatter(home.raw, nextBody), 'utf8');
  }
  const publishResult = publish(
    [path.relative(ROOT, HOME_FILE).split(path.sep).join('/')],
    'Update home page note',
  );
  return { ok: true, changed, publish: publishResult, state: getApiState() };
}

/* -------------------------------------------------------------------------- */
/*  Image uploads                                                              */
/* -------------------------------------------------------------------------- */

function detectImageType(buffer) {
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { ext: 'png', type: 'image/png' };
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', type: 'image/jpeg' };
  }
  if (buffer.length >= 6) {
    const head6 = buffer.subarray(0, 6).toString('ascii');
    if (head6 === 'GIF87a' || head6 === 'GIF89a') return { ext: 'gif', type: 'image/gif' };
  }
  if (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', type: 'image/webp' };
  }
  return null;
}

function uploadStamp() {
  const now = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(
    now.getMinutes(),
  )}${pad(now.getSeconds())}`;
}

function createUpload(input) {
  const rawName = String(input?.name ?? '').replace(/[\r\n]/g, ' ').slice(0, 160);
  const dataUrl = String(input?.data ?? '');
  const match = dataUrl.match(/^data:image\/[a-z0-9.+-]+;base64,([\s\S]+)$/i);
  if (!match) throw new HttpError(400, 'فایل عکس نامعتبر است. دوباره عکس را انتخاب کن.');

  const base64 = match[1].replace(/\s+/g, '');
  if (!base64 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new HttpError(400, 'فایل عکس خراب یا ناقص است.');
  }
  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0) throw new HttpError(400, 'فایل عکس خالی است.');
  if (buffer.length > MAX_IMAGE_BYTES) {
    throw new HttpError(413, 'حجم عکس بیش از ۸ مگابایت است. عکس کوچک‌تری انتخاب کن.');
  }
  const detected = detectImageType(buffer);
  if (!detected) {
    throw new HttpError(400, 'فقط عکس‌های PNG، JPG، WebP یا GIF پذیرفته می‌شوند.');
  }

  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  let filename;
  do {
    filename = `image-${uploadStamp()}-${crypto.randomBytes(4).toString('hex')}.${detected.ext}`;
  } while (fs.existsSync(path.join(UPLOADS_DIR, filename)));

  const file = path.join(UPLOADS_DIR, filename);
  const relPath = path.relative(ROOT, file).split(path.sep).join('/');
  const url = `/uploads/${filename}`;
  fs.writeFileSync(file, buffer);

  let publishResult;
  try {
    publishResult = publish([relPath], `Add image: ${filename}`);
  } catch (error) {
    if (error?.pushFailed) {
      // عکس در کامپیوتر کامیت شده ولی هنوز به گیت‌هاب نرسیده؛ با ذخیرهٔ بعدی یادداشت همراه آن می‌رود.
      error.savedUrl = url;
    } else {
      // اگر مرحلهٔ گیت پیش از کامیت شکست خورد، فایل نیمه‌کاره را پاک کن تا عکس بی‌استفاده نماند.
      try {
        git(['reset', '--', relPath]);
      } catch {
        // نادیده گرفتن خطای پاک‌سازی
      }
      try {
        fs.rmSync(file, { force: true });
      } catch {
        // نادیده گرفتن خطای پاک‌سازی
      }
    }
    throw error;
  }

  return {
    ok: true,
    url,
    filename,
    originalName: rawName,
    size: buffer.length,
    type: detected.type,
    publish: publishResult,
  };
}

async function handleApi(req, res, pathname) {
  const segments = pathname.split('/').filter(Boolean);
  const method = req.method || 'GET';
  if (method !== 'GET' && method !== 'HEAD' && req.headers['x-mashq-editor'] !== '1') {
    throw new HttpError(403, 'درخواست نامعتبر است؛ صفحه را دوباره باز کن.');
  }

  if (method === 'GET' && pathname === '/api/state') {
    return sendJson(res, 200, getApiState());
  }
  if (method === 'POST' && pathname === '/api/posts') {
    const input = await readJsonBody(req);
    return sendJson(res, 200, createPost(input));
  }
  if (segments[0] === 'api' && segments[1] === 'posts' && segments.length === 3) {
    let id;
    try {
      id = decodeURIComponent(segments[2]);
    } catch {
      throw new HttpError(400, 'نام یادداشت نامعتبر است.');
    }
    if (method === 'PUT' || method === 'PATCH') {
      const input = await readJsonBody(req);
      return sendJson(res, 200, updatePost(id, input));
    }
  }
  if (method === 'PUT' && pathname === '/api/home') {
    const input = await readJsonBody(req);
    return sendJson(res, 200, updateHome(input));
  }
  if (method === 'POST' && pathname === '/api/uploads') {
    const input = await readJsonBody(req, 12 * 1024 * 1024);
    return sendJson(res, 200, createUpload(input));
  }
  if (method === 'POST' && pathname === '/api/quit') {
    sendJson(res, 200, { ok: true });
    setTimeout(() => {
      server.close(() => process.exit(0));
      setTimeout(() => process.exit(0), 500).unref();
    }, 120);
    return undefined;
  }
  throw new HttpError(404, 'این آدرس در ویرایشگر وجود ندارد.');
}

/* -------------------------------------------------------------------------- */
/*  Static files & server                                                      */
/* -------------------------------------------------------------------------- */

function serveStatic(req, res, pathname) {
  if (pathname === '/favicon.ico') {
    res.writeHead(204);
    res.end();
    return true;
  }
  const entry = STATIC_FILES[pathname];
  const file = entry ? entry[0] : '';
  if (!entry || !fs.existsSync(file)) return false;
  const type = entry[1];
  const content = fs.readFileSync(file);
  res.writeHead(200, {
    'Content-Type': type,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : content);
  return true;
}

function serveUpload(req, res, pathname) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  let name;
  try {
    name = decodeURIComponent(pathname.slice('/uploads/'.length));
  } catch {
    return false;
  }
  if (!name || name.includes('/') || name.includes('\\') || name.includes('\0') || name === '.' || name === '..') {
    return false;
  }
  const ext = path.extname(name).slice(1).toLowerCase();
  const type = IMAGE_MIME_BY_EXT[ext];
  if (!type) return false;
  const file = path.join(UPLOADS_DIR, name);
  if (path.dirname(file) !== UPLOADS_DIR || !fs.existsSync(file) || !fs.statSync(file).isFile()) return false;
  const content = fs.readFileSync(file);
  res.writeHead(200, {
    'Content-Type': type,
    'Content-Length': content.length,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
  });
  res.end(req.method === 'HEAD' ? undefined : content);
  return true;
}

const server = http.createServer(async (req, res) => {
  try {
    const host = String(req.headers.host || '');
    if (host && !/^(127\.0\.0\.1|localhost)(:\d+)?$/i.test(host)) {
      throw new HttpError(403, 'این ویرایشگر فقط روی همین کامپیوتر کار می‌کند.');
    }
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = url.pathname;

    if (pathname.startsWith('/api/')) {
      await handleApi(req, res, pathname);
      return;
    }

    if ((req.method === 'GET' || req.method === 'HEAD') && serveStatic(req, res, pathname)) return;
    if (pathname.startsWith('/uploads/') && serveUpload(req, res, pathname)) return;

    if (pathname === '/') {
      sendJson(res, 405, { ok: false, error: 'Method not allowed' });
      return;
    }
    throw new HttpError(404, 'پیدا نشد.');
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    const message = error instanceof HttpError ? error.message : 'خطای غیرمنتظره در ویرایشگر رخ داد. پنجره را ببند و دوباره باز کن.';
    if (!(error instanceof HttpError)) console.error(error);
    if (!res.headersSent) {
      const payload = { ok: false, error: message };
      if (error?.savedId) payload.savedId = error.savedId;
      if (error?.savedUrl) payload.savedUrl = error.savedUrl;
      sendJson(res, status, payload);
    } else {
      res.end();
    }
  }
});

function openBrowser(url) {
  if (NO_OPEN) return;
  try {
    let command;
    let args;
    if (process.platform === 'win32') {
      command = 'cmd';
      args = ['/c', 'start', '', url];
    } else if (process.platform === 'darwin') {
      command = 'open';
      args = [url];
    } else {
      command = 'xdg-open';
      args = [url];
    }
    const child = spawn(command, args, { stdio: 'ignore', detached: true, windowsHide: true });
    child.unref();
  } catch {
    /* اگر مرورگر خودکار باز نشد، نشانی را دستی در مرورگر باز کن. */
  }
}

function listen(port, attemptsLeft = 20) {
  server.once('error', (error) => {
    if (error.code === 'EADDRINUSE' && attemptsLeft > 0) {
      listen(port + 1, attemptsLeft - 1);
      return;
    }
    console.error('ویرایشگر اجرا نشد:', error.message);
    process.exit(1);
  });
  server.listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}`;
    console.log('');
    console.log('  ✍️  ویرایشگر مشقِ من آماده است:');
    console.log(`      ${url}`);
    console.log('');
    console.log('  این پنجره را نبند تا بتوانی ذخیره کنی. برای پایان، پنجره را ببند یا در صفحه دکمهٔ «بستن ویرایشگر» را بزن.');
    console.log('');
    openBrowser(url);
  });
}

if (!fs.existsSync(CONTENT_DIR)) {
  console.error(`پوشهٔ content پیدا نشد: ${CONTENT_DIR}`);
  process.exit(1);
}

if (DRY_RUN) {
  console.log('حالت آزمایشی: تغییرات در گیت ثبت و ارسال نمی‌شوند (MASHQ_EDITOR_DRY_RUN=1).');
}

listen(START_PORT);

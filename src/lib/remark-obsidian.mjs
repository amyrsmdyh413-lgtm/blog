import fs from 'node:fs';
import path from 'node:path';
import { visit } from 'unist-util-visit';

/**
 * سازگاری با مارک‌داون ابسیدین:
 *  - کالوت‌ها:  > [!نکته]
 *  - ویکی‌لینک‌ها: [[یادداشت]]، [[یادداشت|متن]]، [[یادداشت#تیتر]]
 *  - جاسازی‌ها: ![[یادداشت]] (به کارت ارجاع تبدیل می‌شوند)
 *  - هایلایت: ==متن مهم== (به <mark> تبدیل می‌شود)
 */

const CALLOUT_RE = /^\[!([^\]]+)\][+-]?\s*/;
const WIKI_RE = /(!?)\[\[([^\]]+)\]\]/g;
const HIGHLIGHT_RE = /==([^=\n](?:[^\n]*?[^=\n])?)==/g;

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

const DEFAULT_TITLES = {
  summary: 'خلاصه',
  tip: 'نکته',
  warning: 'هشدار',
  important: 'مهم',
  question: 'پرسش',
  example: 'مثال',
  quote: 'نقل‌قول',
  note: 'یادداشت',
};

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

function toPersianDigits(value) {
  return String(value).replace(/\d/g, (d) => PERSIAN_DIGITS[Number(d)]);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function normalizeKey(value) {
  return String(value)
    .trim()
    .toLowerCase()
    .replace(/[\s\u200c\u200d\u200e\u200f_\-]+/g, '')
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

function detectCalloutKind(rawType) {
  for (const [kind, pattern] of CALLOUT_KINDS) {
    if (pattern.test(rawType)) return kind;
  }
  return 'note';
}

function calloutTitle(rawType, kind) {
  // اگر عنوان فارسی بود، همان را نشان بده؛ اگر انگلیسی بود، معادل فارسی
  if (/[\u0600-\u06FF]/.test(rawType)) return rawType;
  return DEFAULT_TITLES[kind] ?? rawType;
}

function slugifyPostSlug(value) {
  // هم‌سان با slugifyPostSlug در src/lib/posts.ts و نشانی‌های نسخهٔ قبلی سایت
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

function getPostSlugs() {
  const dir = path.join(process.cwd(), 'content', 'posts');
  /** @type {Map<string, string>} */
  const map = new Map();
  try {
    for (const file of fs.readdirSync(dir)) {
      if (!/\.mdx?$/i.test(file)) continue;
      const slug = file.replace(/\.mdx?$/i, '');
      map.set(normalizeKey(slug), slugifyPostSlug(slug));
    }
  } catch {
    // پوشه هنوز ساخته نشده؛ ویکی‌لینک‌ها به‌صورت متن نمایش داده می‌شوند
  }
  return map;
}

function parseWiki(inner) {
  const [targetAndHeading, ...aliasParts] = inner.split('|');
  const alias = aliasParts.join('|').trim();
  const [target, ...headingParts] = targetAndHeading.split('#');
  return {
    target: target.trim(),
    heading: headingParts.join('#').trim(),
    alias,
  };
}

function wikiHref(slug, heading) {
  const hash = heading ? `#${slugifyHeading(heading)}` : '';
  if (!slug) return hash || '#';
  const encoded = slugifyPostSlug(slug)
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/');
  return `/${encoded}${hash}`;
}

function buildWikiNodes(isEmbed, inner, slugs) {
  const { target, heading, alias } = parseWiki(inner);
  const slug = target ? slugs.get(normalizeKey(target)) : null;
  const fallbackLabel = [target, heading].filter(Boolean).join(' › ') || 'یادداشت';
  const label = alias || fallbackLabel;
  const display = toPersianDigits(label);

  // لینک به تیترِ همین صفحه
  if (!target && heading) {
    return [
      {
        type: 'link',
        url: `#${slugifyHeading(heading)}`,
        children: [{ type: 'text', value: display }],
      },
    ];
  }

  // یادداشتی که هنوز نوشته نشده: به‌جای لینک شکسته، ارجاع متنی نشان بده
  if (!slug) {
    return [
      {
        type: 'html',
        value: `<span class="wikilink wikilink--missing" title="یادداشت «${escapeHtml(target)}» هنوز نوشته نشده است">${escapeHtml(display)}</span>`,
      },
    ];
  }

  const href = escapeHtml(wikiHref(slug, heading));

  if (isEmbed) {
    return [
      {
        type: 'html',
        value: `<a class="wikilink wikilink--embed" href="${href}"><span class="wikilink__label">${escapeHtml(display)}</span></a>`,
      },
    ];
  }

  return [
    {
      type: 'link',
      url: wikiHref(slug, heading),
      children: [{ type: 'text', value: display }],
    },
  ];
}

export function remarkObsidian() {
  return (tree) => {
    // ۱) کالوت‌های ابسیدین
    visit(tree, 'blockquote', (node) => {
      const first = node.children?.[0];
      if (!first || first.type !== 'paragraph') return;

      const textNodeIndex = first.children.findIndex((child) => child.type === 'text');
      if (textNodeIndex === -1) return;

      const textNode = first.children[textNodeIndex];
      const match = textNode.value.match(CALLOUT_RE);
      if (!match) return;

      const rawType = match[1].trim();
      const kind = detectCalloutKind(rawType);
      const rest = textNode.value.slice(match[0].length).replace(/^\s*\n?/, '');

      if (rest.trim().length > 0) {
        textNode.value = rest;
      } else {
        first.children.splice(textNodeIndex, 1);
      }

      if (first.children.length === 0 && node.children.length > 1) {
        node.children.shift();
      }

      node.data = node.data || {};
      node.data.hProperties = {
        ...(node.data.hProperties || {}),
        className: ['callout', `callout--${kind}`],
        'data-callout-title': calloutTitle(rawType, kind),
      };
    });

    // ۲) ویکی‌لینک‌ها، جاسازی‌ها و هایلایت‌های ==...==
    const slugs = getPostSlugs();

    visit(tree, 'text', (node, index, parent) => {
      if (!parent || typeof index !== 'number') return;
      if (!node.value.includes('[[') && !node.value.includes('==')) return;
      if (parent.type === 'link' || parent.type === 'linkReference') return;

      /** @type {any[]} */
      const replacement = [];
      let cursor = 0;

      while (cursor < node.value.length) {
        WIKI_RE.lastIndex = cursor;
        HIGHLIGHT_RE.lastIndex = cursor;
        const wikiMatch = WIKI_RE.exec(node.value);
        const highlightMatch = HIGHLIGHT_RE.exec(node.value);
        if (!wikiMatch && !highlightMatch) break;

        const useWiki = wikiMatch && (!highlightMatch || wikiMatch.index <= highlightMatch.index);
        const match = useWiki ? wikiMatch : highlightMatch;
        if (match.index > cursor) {
          replacement.push({ type: 'text', value: node.value.slice(cursor, match.index) });
        }

        if (useWiki) {
          replacement.push(...buildWikiNodes(wikiMatch[1] === '!', wikiMatch[2], slugs));
        } else {
          replacement.push({ type: 'html', value: `<mark>${escapeHtml(highlightMatch[1])}</mark>` });
        }

        cursor = match.index + match[0].length;
      }

      if (replacement.length === 0) return;

      if (cursor < node.value.length) {
        replacement.push({ type: 'text', value: node.value.slice(cursor) });
      }

      parent.children.splice(index, 1, ...replacement);
      return index + replacement.length;
    });
  };
}

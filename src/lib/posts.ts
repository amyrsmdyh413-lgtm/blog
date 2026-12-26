import { getCollection, type CollectionEntry } from 'astro:content';
import { toGregorian } from 'jalaali-js';
import { SITE } from '../config';
import { formatDate, toPersianDigits } from './format';

export type Post = CollectionEntry<'posts'>;

const FALLBACK_DATE = new Date('2026-01-01T00:00:00.000Z');
const WORDS_PER_MINUTE = 180;

function parseJalaliDate(value: string | undefined): Date | undefined {
  if (!value) return undefined;
  const match = String(value)
    .trim()
    .match(/^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})$/);
  if (!match) return undefined;

  try {
    const { gy, gm, gd } = toGregorian(Number(match[1]), Number(match[2]), Number(match[3]));
    return new Date(Date.UTC(gy, gm - 1, gd));
  } catch {
    return undefined;
  }
}

export function stripMarkdown(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/~~~[\s\S]*?~~~/g, ' ')
    .replace(/\$\$[\s\S]*?\$\$/g, ' ')
    .replace(/\$[^$\n]+\$/g, ' ')
    .replace(/!\[\[([^\]]+)\]\]/g, '$1')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, target: string, alias?: string) => alias || target)
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/^>\s?\[![^\]]+\][+-]?\s*/gm, '')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/^\s*\d+[.)]\s+/gm, '')
    .replace(/[*_`~]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function truncateText(text: string, maxLength = 160): string {
  if (text.length <= maxLength) return text;
  const sliced = text.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace > maxLength * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${base.trim()}…`;
}

export function slugifyPostSlug(value: string): string {
  return value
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

export function getPostSlug(post: Post): string {
  // همان قاعدهٔ نام‌گذاری نشانی در نسخهٔ قبلی (کوارتز):
  // فاصله‌ها به خط تیره تبدیل می‌شوند تا نشانی یادداشت‌های قدیمی تغییر نکند.
  return slugifyPostSlug(post.id);
}

export function getPostTitle(post: Post): string {
  return post.data.title?.trim() || getPostSlug(post).replace(/[-_]/g, ' ');
}

export function getPostDescription(post: Post): string {
  const custom = post.data.description?.trim();
  if (custom) return custom;
  const excerpt = truncateText(stripMarkdown(post.body ?? ''), 160);
  return excerpt || SITE.description;
}

export function getPostDate(post: Post): Date {
  const published = post.data.pubDate;
  if (published instanceof Date && !Number.isNaN(published.getTime())) return published;
  const jalali = parseJalaliDate(post.data['تاریخ']);
  if (jalali) return jalali;
  return FALLBACK_DATE;
}

export function getPostDateLabel(post: Post): string {
  return formatDate(getPostDate(post));
}

export function getPostPath(post: Post): string {
  return `/${getPostSlug(post)
    .split('/')
    .map((part) => encodeURIComponent(part))
    .join('/')}`;
}

export function getPostUrl(post: Post): string {
  return new URL(getPostPath(post), SITE.url).href;
}

export function getReadingTime(post: Post): { minutes: number; words: number; label: string } {
  const text = stripMarkdown(post.body ?? '');
  const words = text ? text.split(/\s+/).filter(Boolean).length : 0;
  const minutes = Math.max(1, Math.ceil(words / WORDS_PER_MINUTE));
  return {
    minutes,
    words,
    label: `${toPersianDigits(minutes)} دقیقه مطالعه`,
  };
}

export async function getPublishedPosts(): Promise<Post[]> {
  const posts = await getCollection('posts', ({ data }) => !data.draft);
  return posts.sort((a, b) => getPostDate(b).getTime() - getPostDate(a).getTime());
}

export function getAllTags(posts: Post[]): { tag: string; count: number }[] {
  const counts = new Map<string, number>();
  for (const post of posts) {
    for (const tag of post.data.tags ?? []) {
      const clean = tag.trim();
      if (!clean) continue;
      counts.set(clean, (counts.get(clean) ?? 0) + 1);
    }
  }
  return [...counts.entries()]
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag, 'fa'));
}

export function getTagPath(tag: string): string {
  return `/tags/${encodeURIComponent(tag)}`;
}

export function getRelatedPosts(current: Post, posts: Post[], limit = 3): Post[] {
  const currentTags = new Set((current.data.tags ?? []).map((tag) => tag.trim()));
  return posts
    .filter((post) => post.id !== current.id)
    .map((post) => {
      const shared = (post.data.tags ?? []).filter((tag) => currentTags.has(tag.trim())).length;
      return { post, score: shared };
    })
    .sort((a, b) => b.score - a.score || getPostDate(b.post).getTime() - getPostDate(a.post).getTime())
    .slice(0, limit)
    .map((item) => item.post);
}

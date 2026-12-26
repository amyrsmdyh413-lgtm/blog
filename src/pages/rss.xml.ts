import rss from '@astrojs/rss';
import type { APIContext } from 'astro';
import { SITE } from '../config';
import {
  getPostDate,
  getPostDescription,
  getPostTitle,
  getPostUrl,
  getPublishedPosts,
} from '../lib/posts';

export async function GET(context: APIContext) {
  const posts = await getPublishedPosts();
  const site = context.site ?? new URL(SITE.url);

  return rss({
    title: `${SITE.title} — ${SITE.tagline}`,
    description: SITE.description,
    site,
    trailingSlash: false,
    xmlns: {
      atom: 'http://www.w3.org/2005/Atom',
    },
    items: posts.map((post) => ({
      title: getPostTitle(post),
      pubDate: getPostDate(post),
      description: getPostDescription(post),
      link: getPostUrl(post),
      categories: post.data.tags ?? [],
      author: SITE.author.fullName,
    })),
    customData: `<language>fa-IR</language><atom:link href="${new URL('/rss.xml', site).href}" rel="self" type="application/rss+xml"/>`,
  });
}

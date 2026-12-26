import type { APIRoute } from 'astro';
import {
  getPostDate,
  getPostDescription,
  getPostPath,
  getPostTitle,
  getPublishedPosts,
  getReadingTime,
  stripMarkdown,
} from '../lib/posts';

export const GET: APIRoute = async () => {
  const posts = await getPublishedPosts();

  const index = posts.map((post) => ({
    title: getPostTitle(post),
    description: getPostDescription(post),
    tags: post.data.tags ?? [],
    body: stripMarkdown(post.body ?? '').slice(0, 3000),
    url: getPostPath(post),
    date: getPostDate(post).toISOString(),
    readingTime: getReadingTime(post).label,
  }));

  return new Response(JSON.stringify(index), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
    },
  });
};

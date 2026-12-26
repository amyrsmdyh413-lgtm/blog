import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const actionSchema = z.object({
  label: z.string(),
  href: z.string(),
  variant: z.enum(['primary', 'ghost']).optional(),
});

const featureSchema = z.object({
  icon: z.string().optional(),
  title: z.string(),
  text: z.string().optional(),
  href: z.string().optional(),
});

const sectionSchema = z.object({
  type: z.enum(['hero', 'prose', 'features', 'quote', 'notes', 'contact', 'cta']),
  eyebrow: z.string().optional(),
  title: z.string().optional(),
  text: z.string().optional(),
  quote: z.string().optional(),
  author: z.string().optional(),
  source: z.string().optional(),
  tone: z.enum(['paper', 'accent']).optional(),
  items: z.array(featureSchema).default([]),
  actions: z.array(actionSchema).default([]),
});

const posts = defineCollection({
  loader: glob({
    pattern: ['*.md', '*.mdx'],
    base: './content/posts',
    generateId: ({ entry }) => entry.replace(/\.mdx?$/i, ''),
  }),
  schema: z.object({
    title: z.string().optional(),
    description: z.string().optional(),
    pubDate: z.coerce.date().optional(),
    updatedDate: z.coerce.date().optional(),
    tags: z.array(z.string()).default([]),
    draft: z.boolean().default(false),
    featured: z.boolean().default(false),
    comments: z.boolean().default(true),
    // فیلدهای قدیمی دفتر یادداشت (برای سازگاری با ابسیدین)
    'تاریخ': z.string().optional(),
    'نوع': z.string().optional(),
    'شناسه': z.union([z.string(), z.number()]).optional(),
  }),
});

const home = defineCollection({
  loader: glob({
    pattern: 'index.md',
    base: './content',
  }),
  schema: z.object({
    title: z.string().optional(),
    description: z.string().optional(),
    comments: z.boolean().optional(),
  }),
});

const pages = defineCollection({
  loader: glob({
    pattern: '**/*.md',
    base: './content/pages',
    generateId: ({ entry }) => entry.replace(/\.mdx?$/i, ''),
  }),
  schema: z.object({
    title: z.string(),
    description: z.string().optional(),
    draft: z.boolean().default(false),
    sections: z.array(sectionSchema).default([]),
  }),
});

export const collections = { posts, home, pages };

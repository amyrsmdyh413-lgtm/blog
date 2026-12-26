import { defineConfig } from 'astro/config';
import mdx from '@astrojs/mdx';
import sitemap from '@astrojs/sitemap';
import { remarkObsidian } from './src/lib/remark-obsidian.mjs';

export default defineConfig({
  site: 'https://mashqeman.ir',
  // مثل نسخهٔ قبلی: نشانی‌ها بدون اسلش پایانی (مثلاً /notes و /ابزار-یا-معجزه؟)
  // تا نشانی یادداشت‌های قدیمی و نگاشت دیدگاه‌ها دقیقاً حفظ شود.
  trailingSlash: 'never',
  integrations: [
    mdx(),
    sitemap({
      filter: (page) => !page.includes('/404'),
      changefreq: 'weekly',
      priority: 0.7,
    }),
  ],
  markdown: {
    remarkPlugins: [remarkObsidian],
    shikiConfig: {
      themes: {
        light: 'github-light',
        dark: 'github-dark',
      },
      wrap: true,
    },
  },
  build: {
    format: 'file',
  },
});

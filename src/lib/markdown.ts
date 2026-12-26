import { marked } from 'marked';

marked.setOptions({
  gfm: true,
  breaks: true,
});

export function renderMarkdown(markdown: string | undefined): string {
  if (!markdown) return '';
  return String(marked.parse(markdown));
}

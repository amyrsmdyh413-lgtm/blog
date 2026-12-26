/**
 * در حالت ساخت «فایل» (مثل about.html)، مسیر Astro در زمان بیلد ممکن است
 * پسوند .html داشته باشد؛ این تابع آن را به نشانی عمومی تمیز تبدیل می‌کند.
 */
export function normalizePagePath(pathname: string): string {
  let path = pathname || '/';

  if (path.endsWith('/index.html')) {
    path = path.slice(0, -'index.html'.length);
  } else if (path.endsWith('.html')) {
    path = path.slice(0, -'.html'.length);
  }

  if (!path) path = '/';
  if (path !== '/') path = path.replace(/\/+$/, '') || '/';

  return path;
}

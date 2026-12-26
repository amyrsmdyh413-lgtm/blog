export const SITE = {
  title: 'مشقِ من',
  shortTitle: 'مشق',
  tagline: 'دفتر یادداشت و تمرین نوشتن',
  description:
    'مشقِ من؛ دفتر یادداشت و تمرین نوشتن امیرمحمد. جایی برای انتشار تفکرها، چکش‌کاری آن‌ها و بهتر شدن — با نقد و همراهی شما.',
  url: 'https://mashqeman.ir',
  locale: 'fa-IR',
  lang: 'fa',
  dir: 'rtl',
  author: {
    name: 'امیرمحمد',
    fullName: 'امیرمحمد ام',
    url: 'https://github.com/amyrsmdyh413-lgtm',
  },
  // برای تغییر یا حذف ایمیل عمومی، همین خط را ویرایش کن.
  email: 'amyrsmdyh413@gmail.com',
  github: 'https://github.com/amyrsmdyh413-lgtm',
  telegram: '',
  defaultOgImage: '/og-image.png',
  themeColor: {
    light: '#f6f0e4',
    dark: '#14110f',
  },
} as const;

export const NAV = [
  { label: 'خانه', href: '/' },
  { label: 'یادداشت‌ها', href: '/notes' },
  { label: 'درباره', href: '/about' },
  { label: 'تماس', href: '/contact' },
] as const;

export const GISCUS = {
  repo: 'amyrsmdyh413-lgtm/blog',
  repoId: 'R_kgDOVB7OlA',
  category: 'Announcements',
  categoryId: 'DIC_kwDOVB7OlM4DHZIB',
  mapping: 'pathname',
  lang: 'fa',
} as const;

export const WEB3FORMS_KEY = import.meta.env.PUBLIC_WEB3FORMS_KEY ?? '';

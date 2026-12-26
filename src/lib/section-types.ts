export interface SectionAction {
  label: string;
  href: string;
  variant?: 'primary' | 'ghost';
}

export interface SectionItem {
  icon?: string;
  title: string;
  text?: string;
  href?: string;
}

export interface PageSection {
  type: 'hero' | 'prose' | 'features' | 'quote' | 'notes' | 'contact' | 'cta';
  eyebrow?: string;
  title?: string;
  text?: string;
  quote?: string;
  author?: string;
  source?: string;
  tone?: 'paper' | 'accent';
  items: SectionItem[];
  actions: SectionAction[];
}

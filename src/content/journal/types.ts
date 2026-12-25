import { locales, type Locale } from '@/i18n/config';

/** Every post is written in these two; so is the privacy policy. */
export const SOURCE_LOCALES = ['en', 'el'] as const;
export type SourceLocale = (typeof SOURCE_LOCALES)[number];

export function isSourceLocale(locale: string): locale is SourceLocale {
  return (SOURCE_LOCALES as readonly string[]).includes(locale);
}

/**
 * The posts that also exist in the other five languages (see translations/).
 * A post is only served, linked and listed in hreflang for the languages it
 * is written in — there is no English fallback page. Lives here, apart from
 * the copy, so client components can use it without shipping the articles.
 */
export const TRANSLATED_SLUGS = [
  'luggage-lockers-vs-staffed-storage-heraklion',
  'luggage-storage-heraklion-complete-guide',
  'luggage-storage-near-heraklion-port',
  'luggage-storage-prices-heraklion',
] as const;
export type TranslatedSlug = (typeof TRANSLATED_SLUGS)[number];

export function isTranslatedSlug(slug: string): slug is TranslatedSlug {
  return (TRANSLATED_SLUGS as readonly string[]).includes(slug);
}

/** The languages a page path (without locale prefix) exists in. */
export function localesForPath(path: string): readonly Locale[] {
  if (path === '/privacy') return SOURCE_LOCALES;
  if (path.startsWith('/journal/') && !isTranslatedSlug(path.slice('/journal/'.length))) return SOURCE_LOCALES;
  return locales;
}

/** Named in each article's byline and structured data. */
export function journalAuthor(locale: Locale): string {
  return locale === 'el' ? 'Χάρης' : 'Charis';
}

export type Block =
  | { type: 'p'; text: string }
  | { type: 'h2'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'table'; head: string[]; rows: string[][] };

export interface PostContent {
  title: string;
  /** Shorter <title> for search results, when `title` — also the H1, the
   * structured-data headline and the text of every link to the post — is too
   * long for one. Defaults to `title`. */
  metaTitle?: string;
  /** Doubles as the meta description and the listing-card excerpt. */
  description: string;
  body: Block[];
}

export interface JournalPost {
  slug: string;
  /** ISO date — datePublished in JSON-LD. */
  publishedAt: string;
  /** ISO date of the last real change to the copy. Shown as "Updated …" and
   * used for dateModified and the sitemap. Set it when you edit a post. */
  updatedAt?: string;
  content: Record<SourceLocale, PostContent>;
}

/** A post as it appears in one language. */
export interface LocalizedPost extends Omit<JournalPost, 'content'> {
  content: PostContent;
}

export function lastModified(post: Pick<JournalPost, 'publishedAt' | 'updatedAt'>): string {
  return post.updatedAt ?? post.publishedAt;
}

/** Links inside block text are written `[link text](/book)`. Paths starting
 * with / are site pages without the locale (it is added when rendered);
 * anything else must be a full https:// URL. */
const LINK = /\[([^\]]+)\]\(([^)\s]+)\)/g;

export type InlinePart = string | { text: string; href: string };

export function splitLinks(text: string): InlinePart[] {
  const parts: InlinePart[] = [];
  let last = 0;
  for (const match of text.matchAll(LINK)) {
    if (match.index > last) parts.push(text.slice(last, match.index));
    parts.push({ text: match[1], href: match[2] });
    last = match.index + match[0].length;
  }
  if (last < text.length) parts.push(text.slice(last));
  return parts;
}

function plainText(text: string): string {
  return text.replace(LINK, '$1');
}

export function blockTexts(block: Block): string[] {
  if (block.type === 'ul') return block.items;
  if (block.type === 'table') return [...block.head, ...block.rows.flat()];
  return [block.text];
}

/** Rough reading time from the post body, so it never drifts out of sync
 * with the copy the way a hand-written number would. */
export function readingMinutes(body: Block[]): number {
  const words = body
    .flatMap(blockTexts)
    .reduce((total, text) => total + plainText(text).split(/\s+/).length, 0);
  return Math.max(1, Math.round(words / 200));
}

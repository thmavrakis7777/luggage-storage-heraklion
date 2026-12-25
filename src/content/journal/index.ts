import { locales, type Locale } from '@/i18n/config';
import type { JournalPost, LocalizedPost, PostContent, TranslatedSlug } from './types';
import { blockTexts, isSourceLocale, isTranslatedSlug, localesForPath, splitLinks } from './types';
import { translations as de } from './translations/de';
import { translations as es } from './translations/es';
import { translations as fr } from './translations/fr';
import { translations as it } from './translations/it';
import { translations as nl } from './translations/nl';
import { siteUrl } from '@/lib/site';
import { post as safety } from './posts/is-luggage-storage-safe-in-heraklion';
import { post as speed } from './posts/drop-off-your-bags-in-under-a-minute';
import { post as prices } from './posts/luggage-storage-prices-heraklion';
import { post as location } from './posts/luggage-storage-heraklion-city-centre-location';
import { post as airportBus } from './posts/luggage-storage-near-heraklion-airport-bus';
import { post as longTerm } from './posts/long-term-luggage-storage-heraklion';
import { post as groups } from './posts/group-luggage-storage-heraklion';
import { post as heraklion } from './posts/one-day-in-heraklion-without-your-luggage';
import { post as completeGuide } from './posts/luggage-storage-heraklion-complete-guide';
import { post as fewHours } from './posts/leave-luggage-heraklion-few-hours';
import { post as port } from './posts/luggage-storage-near-heraklion-port';
import { post as cruise } from './posts/heraklion-cruise-passengers-luggage-storage';
import { post as lionsSquare } from './posts/luggage-storage-near-lions-square-heraklion';
import { post as cathedral } from './posts/luggage-storage-near-saint-minas-cathedral-heraklion';
import { post as lockers } from './posts/luggage-lockers-vs-staffed-storage-heraklion';

/** Newest first — this is the order the listing page renders. */
const posts: JournalPost[] = [
  lockers,
  completeGuide,
  fewHours,
  port,
  cruise,
  lionsSquare,
  cathedral,
  safety,
  prices,
  location,
  speed,
  airportBus,
  longTerm,
  groups,
  heraklion,
];

const translations: Record<string, Record<TranslatedSlug, PostContent>> = { de, es, fr, it, nl };

/** When the translations went live, and when their copy last changed (leave
 * undefined until it does). The translated pages have their own dates: an
 * edit to the EN/EL text alone does not change them. */
const TRANSLATIONS_PUBLISHED = '2026-12-25';
const TRANSLATIONS_UPDATED: string | undefined = undefined;

function localize(post: JournalPost, locale: Locale): LocalizedPost | undefined {
  if (isSourceLocale(locale)) return { ...post, content: post.content[locale] };
  if (!isTranslatedSlug(post.slug)) return undefined;
  return {
    slug: post.slug,
    publishedAt: TRANSLATIONS_PUBLISHED,
    updatedAt: TRANSLATIONS_UPDATED,
    content: translations[locale][post.slug],
  };
}

/** The posts written in this language, in listing order. */
export function getAllPosts(locale: Locale): LocalizedPost[] {
  return posts.map((post) => localize(post, locale)).filter((post): post is LocalizedPost => !!post);
}

export function getPost(slug: string, locale: Locale): LocalizedPost | undefined {
  return getAllPosts(locale).find((post) => post.slug === slug);
}

// A link to a page that doesn't exist in that language fails the build
// instead of shipping.
for (const locale of locales) {
  const localePosts = getAllPosts(locale);
  const sitePaths = ['/', '/book', '/journal', ...localePosts.map((post) => `/journal/${post.slug}`)];
  for (const post of localePosts) {
    for (const part of post.content.body.flatMap(blockTexts).flatMap(splitLinks)) {
      if (typeof part === 'string') continue;
      const ok = part.href.startsWith('/') ? sitePaths.includes(part.href) : part.href.startsWith('https://');
      if (!ok) throw new Error(`Journal post "${post.slug}" (${locale}) links to ${part.href}`);
    }
  }
}

/** The other posts, for the "keep reading" links at the end of an article —
 * internal linking is most of what makes a small journal like this worth
 * publishing at all. */
export function getRelatedPosts(slug: string, locale: Locale, count = 3): LocalizedPost[] {
  const all = getAllPosts(locale);
  const index = all.findIndex((post) => post.slug === slug);
  if (index === -1) return all.slice(0, count);
  return [...all.slice(index + 1), ...all.slice(0, index)].slice(0, count);
}

/** hreflang map for a journal or privacy path. Only the languages the page is
 * actually written in appear — pointing hreflang at locales that 404 would
 * be worse than omitting them. */
export function journalLanguageAlternates(path: string): Record<string, string> {
  return Object.fromEntries(localesForPath(path).map((locale) => [locale, `${siteUrl}/${locale}${path}`]));
}

export * from './types';

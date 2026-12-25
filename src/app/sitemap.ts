import type { MetadataRoute } from 'next';
import { locales } from '@/i18n/config';
import { siteUrl } from '@/lib/site';
import {
  getAllPosts,
  isSourceLocale,
  journalLanguageAlternates,
  lastModified,
  SOURCE_LOCALES,
} from '@/content/journal';
import { PRIVACY_UPDATED } from '@/content/privacy';

// lastmod must only move when a page's content actually changes — Google
// ignores lastmod on sites where it changes on every deploy. Bump these by
// hand when the copy of these pages is edited.
// EN and EL are dated apart: the other five gained the journal links section
// on 2026-12-25.
const HOME_EN_EL_UPDATED = '2026-10-30';
const HOME_UPDATED = '2026-12-25';
// Visible copy only: the 2026-10-24 search title/description change left the
// page itself as it was.
const BOOK_UPDATED = '2026-09-24';

const pages = ['', '/book'];

function pageUpdated(page: string, locale: string): string {
  if (page === '/book') return BOOK_UPDATED;
  return isSourceLocale(locale) ? HOME_EN_EL_UPDATED : HOME_UPDATED;
}

export default function sitemap(): MetadataRoute.Sitemap {
  const entries: MetadataRoute.Sitemap = [];

  for (const page of pages) {
    for (const locale of locales) {
      entries.push({
        url: `${siteUrl}/${locale}${page}`,
        lastModified: new Date(`${pageUpdated(page, locale)}T00:00:00Z`),
        changeFrequency: 'weekly',
        priority: page === '' ? 1 : 0.8,
        // Mirrors the hreflang set each page emits in <head>, x-default included.
        alternates: {
          languages: {
            ...Object.fromEntries(locales.map((l) => [l, `${siteUrl}/${l}${page}`])),
            'x-default': `${siteUrl}/${locales[0]}${page}`,
          },
        },
      });
    }
  }

  // Each language lists only the posts written in it, with hreflang to the
  // languages that have them — advertising locales that 404 would be worse
  // than omitting them.
  for (const locale of locales) {
    const posts = getAllPosts(locale);
    // The listing shows each post's title and description, not its body, so
    // it changes when a post is published — not when a body is updated.
    const newestPublished = posts
      .map((post) => post.publishedAt)
      .reduce((latest, date) => (date > latest ? date : latest));

    entries.push({
      url: `${siteUrl}/${locale}/journal`,
      lastModified: new Date(`${newestPublished}T00:00:00Z`),
      changeFrequency: 'monthly',
      priority: 0.6,
      alternates: { languages: journalLanguageAlternates('/journal') },
    });

    for (const post of posts) {
      entries.push({
        url: `${siteUrl}/${locale}/journal/${post.slug}`,
        lastModified: new Date(`${lastModified(post)}T00:00:00Z`),
        changeFrequency: 'monthly',
        priority: 0.6,
        alternates: { languages: journalLanguageAlternates(`/journal/${post.slug}`) },
      });
    }
  }

  for (const locale of SOURCE_LOCALES) {
    entries.push({
      url: `${siteUrl}/${locale}/privacy`,
      lastModified: new Date(`${PRIVACY_UPDATED}T00:00:00Z`),
      changeFrequency: 'yearly',
      priority: 0.2,
      alternates: { languages: journalLanguageAlternates('/privacy') },
    });
  }

  return entries;
}

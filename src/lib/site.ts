import type { Metadata } from 'next';

/** Public address of the site. Set NEXT_PUBLIC_SITE_URL when the game moves to its own domain. */
export const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL ?? 'https://kingdom-chaos.vercel.app';
export const SITE_NAME = 'Kingdom of Four Gems';

/** Picture shown when a link is shared (made by scripts/make-share-images.ts). */
export const SHARE_IMAGE = {
  url: '/share.jpg',
  width: 1200,
  height: 630,
  alt: 'Kingdom of Four Gems: the painted island board with four castles and the Crown Temple',
};

/** Pages search engines should list. Private rooms stay out. */
export const PUBLIC_PATHS = ['/', '/online', '/practice', '/tutorial', '/hotseat', '/how-to-play', '/games-like-ludo', '/privacy'] as const;

/** Title, description, canonical address and share card for one public page. */
export function pageMetadata({ path, title, description }: { path: (typeof PUBLIC_PATHS)[number]; title: string; description: string }): Metadata {
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: 'website', url: path, siteName: SITE_NAME, title, description, images: [SHARE_IMAGE] },
    twitter: { card: 'summary_large_image', title, description, images: [SHARE_IMAGE.url] },
  };
}

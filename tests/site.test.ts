import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import sitemap from '@/app/sitemap';
import { PUBLIC_PATHS, SHARE_IMAGE, SITE_URL } from '@/lib/site';

const root = process.cwd();

describe('search and sharing', () => {
  it('lists every public page in the sitemap, and each one exists', () => {
    expect(sitemap().map((e) => e.url)).toEqual(PUBLIC_PATHS.map((p) => new URL(p, SITE_URL).href));
    for (const p of PUBLIC_PATHS) expect(existsSync(join(root, 'src/app', p, 'page.tsx')), p).toBe(true);
  });

  it('points the share picture and app icons at files that exist', () => {
    const manifest = JSON.parse(readFileSync(join(root, 'public/manifest.webmanifest'), 'utf8')) as { icons: { src: string }[] };
    for (const url of [SHARE_IMAGE.url, ...manifest.icons.map((i) => i.src)]) expect(existsSync(join(root, 'public', url)), url).toBe(true);
  });
});

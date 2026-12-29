import { ChevronLeft } from 'lucide-react';
import Link from 'next/link';

/** Reading page (rules, guides): the page's own subject is the h1, not the logo. */
export function Article({ title, intro, children }: { title: string; intro: string; children: React.ReactNode }) {
  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-6">
      <Link href="/" className="btn btn-ghost">
        <ChevronLeft size={18} aria-hidden="true" /> Kingdom of Four Gems
      </Link>
      <h1 className="font-display mt-6 text-3xl font-bold text-balance text-[#1d2440] sm:text-5xl">{title}</h1>
      <p className="mt-3 text-lg text-[#2c3558]">{intro}</p>
      <div className="mt-6 space-y-5">{children}</div>
    </main>
  );
}

export function ArticleSection({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <section id={id} className="panel scroll-mt-4 space-y-3 p-5 text-[#1d2440]">
      <h2 className="text-xl font-semibold sm:text-2xl">{title}</h2>
      {children}
    </section>
  );
}

export function PlayLinks() {
  return (
    <nav className="grid gap-3 sm:grid-cols-3" aria-label="Play now">
      <Link href="/online" className="btn btn-primary">
        Play Online
      </Link>
      <Link href="/hotseat" className="btn btn-blue">
        Play on This Device
      </Link>
      <Link href="/practice" className="btn btn-green">
        Practice vs AI
      </Link>
    </nav>
  );
}

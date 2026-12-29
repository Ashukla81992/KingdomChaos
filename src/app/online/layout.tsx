import { ArticleSection } from '@/components/site/Article';
import { pageMetadata } from '@/lib/site';

export const metadata = pageMetadata({
  path: '/online',
  title: 'Play Online with Friends',
  description:
    'Play Kingdom of Four Gems online with 2–4 friends. Create a private room, share the invite code, and race for the crown in this free browser board game.',
});

export default function OnlineLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {children}
      <div className="mx-auto w-full max-w-xl px-4 pb-10">
        <ArticleSection title="Playing a board game online with friends">
          <ol className="list-decimal space-y-2 pl-5">
            <li>One person creates a private room and gets a short invite code.</li>
            <li>Everyone else opens the site on a phone, tablet or laptop and joins with that code. There is nothing to download.</li>
            <li>The host starts the match with 2, 3 or 4 players. Text chat is built in, and adults can turn on voice chat.</li>
          </ol>
          <p>All of it is free. Sitting in the same room? Pass one screen around with Play on This Device instead.</p>
        </ArticleSection>
      </div>
    </>
  );
}

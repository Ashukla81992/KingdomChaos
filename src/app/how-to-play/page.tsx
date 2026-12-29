import Link from 'next/link';
import { Article, ArticleSection, PlayLinks } from '@/components/site/Article';
import { CARD_INFO, CATEGORY_INFO, CHARACTER_INFO, RULE_SECTIONS } from '@/engine/rulesText';
import type { CardCategory, CardType, CharacterKind } from '@/engine/types';
import { portrait } from '@/lib/seats';
import { pageMetadata } from '@/lib/site';

export const metadata = pageMetadata({
  path: '/how-to-play',
  title: 'How to Play: Rules, Characters and Cards',
  description:
    'The full rules of Kingdom of Four Gems, a free online board game for 2–4 players: turns and dice, captures, gems, the King, Queen, Witch and Knight, every card, the dungeon and the dragon.',
});

const CHARACTERS: CharacterKind[] = ['king', 'queen', 'witch', 'knight'];
const CATEGORIES: CardCategory[] = ['map', 'power', 'special'];
/** The rules text is shared with the game, so this page cannot drift from it. */
const SECTIONS = RULE_SECTIONS.filter((s) => s.id !== 'physical');

export default function HowToPlayPage() {
  return (
    <Article title="How to play Kingdom of Four Gems" intro="Two to four players race a King, Queen, Witch and Knight around an island. Collect four gems, visit four gates, capture a rival, and bring all four characters to the Crown Temple first.">
      <ArticleSection title="Your first turn in five steps">
        <ol className="list-decimal space-y-2 pl-5">
          <li>Roll the die.</li>
          <li>Pick one character. Every space it can reach with exactly that roll lights up.</li>
          <li>Move there. Pass a gem station to pick up a gem, or end on a rival to send it home.</li>
          <li>Take one Adventure action if you like: play a card, dig, or enter the dungeon.</li>
          <li>Rolled a 6 or captured a rival? Roll once more. Otherwise end your turn.</li>
        </ol>
        <p>
          Prefer to learn by doing? <Link href="/tutorial" className="font-semibold text-[#1f5fb0] underline">Play the guided tutorial</Link>.
        </p>
      </ArticleSection>
      <ArticleSection title="The four characters">
        <ul className="grid gap-3 sm:grid-cols-2">
          {CHARACTERS.map((kind, i) => (
            <li key={kind} className="flex gap-3">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={portrait(i, kind)} alt={`${CHARACTER_INFO[kind].name} game piece`} width={56} height={72} loading="lazy" className="h-[72px] w-14 shrink-0 object-contain" />
              <div>
                <h3 className="font-semibold">
                  {CHARACTER_INFO[kind].name}: {CHARACTER_INFO[kind].abilityName}
                </h3>
                <p className="text-sm">{CHARACTER_INFO[kind].ability}</p>
              </div>
            </li>
          ))}
        </ul>
      </ArticleSection>
      <PlayLinks />
      <nav className="panel p-5" aria-label="Full rules contents">
        <h2 className="text-xl font-semibold sm:text-2xl">Full rules</h2>
        <ul className="mt-3 grid gap-x-6 gap-y-2 sm:grid-cols-2">
          {SECTIONS.map((s) => (
            <li key={s.id}>
              <a href={`#${s.id}`} className="text-[#1f5fb0] underline">
                {s.title}
              </a>
            </li>
          ))}
          <li>
            <a href="#card-list" className="text-[#1f5fb0] underline">
              Every card
            </a>
          </li>
        </ul>
      </nav>
      {SECTIONS.map((s) => (
        <ArticleSection key={s.id} id={s.id} title={s.title}>
          {s.paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
          {s.bullets && (
            <ul className="list-disc space-y-2 pl-5">
              {s.bullets.map((b) => (
                <li key={b}>{b}</li>
              ))}
            </ul>
          )}
        </ArticleSection>
      ))}
      <ArticleSection id="card-list" title="Every card">
        {CATEGORIES.map((category) => (
          <div key={category}>
            <h3 className="text-lg font-semibold">{CATEGORY_INFO[category].name} cards</h3>
            <dl className="mt-2 space-y-2">
              {(Object.keys(CARD_INFO) as CardType[])
                .filter((type) => CARD_INFO[type].category === category)
                .map((type) => (
                  <div key={type}>
                    <dt className="font-semibold">{CARD_INFO[type].name}</dt>
                    <dd className="text-sm">{CARD_INFO[type].full}</dd>
                  </div>
                ))}
            </dl>
          </div>
        ))}
      </ArticleSection>
      <PlayLinks />
    </Article>
  );
}

import Link from 'next/link';
import { Article, ArticleSection, PlayLinks } from '@/components/site/Article';
import { pageMetadata } from '@/lib/site';

export const metadata = pageMetadata({
  path: '/games-like-ludo',
  title: 'Games Like Ludo, With More Strategy',
  description:
    'Like Ludo but want more to decide than which token to move? Compare Pachisi, Parcheesi, Sorry!, Backgammon and Kingdom of Four Gems, a free fantasy race game you can play in your browser.',
});

const COMPARE: [string, string, string][] = [
  ['Your pieces', 'Four identical tokens', 'A King, Queen, Witch and Knight with different powers'],
  ['Leaving home', 'Usually needs a 6', 'Any roll'],
  ['The route', 'One track, one direction', 'Roads run both ways, with inner routes and a dungeon'],
  ['Rolling a 6', 'Extra roll', 'Extra roll'],
  ['Landing on a rival', 'Sends it back to the start', 'Sends it home, but it keeps the checkpoints it reached'],
  ['Besides moving', 'Nothing', 'One action a turn: play a card, dig, tame the dragon'],
  ['To win', 'Bring four tokens home', 'Collect four gems, capture a rival, bring four characters to the temple'],
];

const OTHERS: { name: string; text: string }[] = [
  { name: 'Pachisi', text: 'The Indian game Ludo comes from. Four players sit in two partnerships and throw cowrie shells, so you often move to help your partner instead of yourself. Best for four people who like teams.' },
  { name: 'Parcheesi', text: 'Uses two dice, which you can split between two pieces, and lets two of your pieces form a blockade nobody can pass. A small step up from Ludo.' },
  { name: 'Sorry!', text: 'Swaps the die for cards that move you backwards, split a move or trade places with a rival. Quick, and easy for children.' },
  { name: 'Backgammon', text: 'A race for two players with real depth: every roll can be played several ways, and leaving a single piece exposed is a risk you choose. Best if there are only two of you.' },
];

export default function GamesLikeLudoPage() {
  return (
    <Article title="Games like Ludo, with more strategy" intro="Ludo is easy to start and exciting when someone gets sent home. The trouble is that the die makes most of the decisions. These games keep the race and give you more to choose.">
      <ArticleSection title="Kingdom of Four Gems: Ludo’s race on a fantasy island">
        <p>This is our own game, so judge it by trying it: it is free and runs in your browser. It is for 2–4 players, and it is a longer, deeper game than Ludo.</p>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/board/island-preview.jpg" alt="The Kingdom of Four Gems board: an island with four castles, winding roads and a golden temple" width={960} height={640} className="h-auto w-full rounded-2xl" />
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <caption className="sr-only">Ludo compared with Kingdom of Four Gems</caption>
            <thead>
              <tr className="border-b-2 border-[#d9cfb8]">
                <td className="p-2" />
                <th scope="col" className="p-2">Ludo</th>
                <th scope="col" className="p-2">Kingdom of Four Gems</th>
              </tr>
            </thead>
            <tbody>
              {COMPARE.map(([what, ludo, ours]) => (
                <tr key={what} className="border-b border-[#e8dfca] align-top">
                  <th scope="row" className="py-2 pr-2 font-semibold">{what}</th>
                  <td className="p-2">{ludo}</td>
                  <td className="p-2">{ours}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p>
          Read <Link href="/how-to-play" className="font-semibold text-[#1f5fb0] underline">the full rules</Link> or start with <Link href="/tutorial" className="font-semibold text-[#1f5fb0] underline">the guided tutorial</Link>.
        </p>
      </ArticleSection>
      <PlayLinks />
      <ArticleSection title="Four other games to try">
        {OTHERS.map((g) => (
          <div key={g.name}>
            <h3 className="text-lg font-semibold">{g.name}</h3>
            <p>{g.text}</p>
          </div>
        ))}
      </ArticleSection>
      <ArticleSection title="Which one should you play?">
        <ul className="list-disc space-y-2 pl-5">
          <li>Young children, or a quick game: Sorry! or Ludo itself.</li>
          <li>Two players who want depth: Backgammon.</li>
          <li>Four players in teams: Pachisi.</li>
          <li>Two to four players who like fantasy, powers and choosing a route: Kingdom of Four Gems.</li>
        </ul>
      </ArticleSection>
    </Article>
  );
}

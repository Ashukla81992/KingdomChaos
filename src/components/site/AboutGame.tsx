import Link from 'next/link';

/** Plain description under the main menu, for new visitors and search engines. */
export function AboutGame() {
  return (
    <section className="panel mt-10 w-full space-y-4 p-5 text-[#1d2440] sm:p-7" aria-labelledby="about-game">
      <h2 id="about-game" className="text-2xl font-semibold">
        A free online board game for 2–4 players
      </h2>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/board/island-preview.jpg" alt="The island board, with a castle in each corner and the golden Crown Temple in the middle" width={960} height={640} loading="lazy" className="h-auto w-full rounded-2xl" />
      <p>
        Kingdom of Four Gems starts like Ludo: roll the die, race around the board, send rivals home. Then it gives you choices. Your four pieces are a King, Queen, Witch and Knight with different powers, every road runs both ways, and cards can open bridges or block passes. Under the island is a dungeon with a dragon you can tame.
      </p>
      <p>Play in your browser with friends in a private online room, around one phone or laptop, or alone against the computer. There is nothing to download.</p>
      <p className="flex flex-wrap gap-x-5 gap-y-2 font-semibold">
        <Link href="/how-to-play" className="text-[#1f5fb0] underline">
          How to play: the full rules
        </Link>
        <Link href="/games-like-ludo" className="text-[#1f5fb0] underline">
          Games like Ludo, with more strategy
        </Link>
      </p>
    </section>
  );
}

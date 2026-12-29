import { pageMetadata } from '@/lib/site';

export const metadata = pageMetadata({
  path: '/tutorial',
  title: 'Learn to Play',
  description:
    'Learn Kingdom of Four Gems in one guided game: rolling and exact moves, the King, Queen, Witch and Knight, gems, captures, and the race to the crown.',
});

export default function TutorialLayout({ children }: { children: React.ReactNode }) {
  return children;
}

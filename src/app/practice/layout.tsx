import { pageMetadata } from '@/lib/site';

export const metadata = pageMetadata({
  path: '/practice',
  title: 'Practice vs the Computer',
  description:
    'Practice Kingdom of Four Gems against the computer. Learn the board, try every character, and sharpen your Ludo-style race and Chess-like choices before playing friends.',
});

export default function PracticeLayout({ children }: { children: React.ReactNode }) {
  return children;
}

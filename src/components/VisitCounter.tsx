'use client';

import { useEffect } from 'react';
import { countVisit } from '@/lib/count';

export function VisitCounter() {
  useEffect(() => countVisit(), []);
  return null;
}

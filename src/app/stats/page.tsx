'use client';

import { useState } from 'react';
import { MenuShell } from '@/components/MenuShell';

interface Row {
  day: string;
  name: string;
  count: number;
}

const COLUMNS: [string, string][] = [
  ['visit', 'Visits'],
  ['tutorial_finished', 'Tutorials finished'],
  ['practice_started', 'Practice started'],
  ['practice_finished', 'Practice finished'],
  ['same_device_started', 'Same-device games'],
  ['guest_joined', 'New guests'],
  ['account_created', 'New accounts'],
  ['room_created', 'Rooms made'],
  ['room_joined', 'Friends joined'],
  ['match_started', 'Matches started'],
  ['match_finished', 'Matches finished'],
  ['match_left', 'Players who left'],
  ['match_ended_by_host', 'Ended by host'],
];

/** The owner's daily totals for the last 30 days, behind STATS_KEY. */
export default function StatsPage() {
  const [key, setKey] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      const res = await fetch('/api/stats', { headers: { authorization: `Bearer ${encodeURIComponent(key)}` } });
      const data = await res.json();
      if (!res.ok) return setError(data.error);
      setRows(data.rows);
    } catch {
      setError('Could not reach the server. Try again.');
    }
  };

  if (!rows) {
    return (
      <MenuShell title="Numbers">
        <form className="panel space-y-4 p-5" onSubmit={load}>
          <label className="block">
            <span className="font-display mb-1 block font-semibold">Key</span>
            <input className="field" type="password" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="off" required />
          </label>
          <button className="btn btn-primary w-full">Show the numbers</button>
          {error && (
            <p role="alert" className="font-semibold text-[#8c2a10]">
              {error}
            </p>
          )}
        </form>
      </MenuShell>
    );
  }

  const days = [...new Set(rows.map((r) => r.day))].sort().reverse();
  const at = (day: string, name: string) => rows.find((r) => r.day === day && r.name === name)?.count ?? 0;
  const total = (name: string) => rows.reduce((n, r) => n + (r.name === name ? r.count : 0), 0);
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <h1 className="text-2xl font-bold">Last 30 days</h1>
      <p className="mt-1 text-sm text-[#4a5374]">Days are in UTC. A visit is counted once per browser per day.</p>
      <div className="panel mt-4 overflow-x-auto p-3">
        <table className="w-full text-right text-sm tabular-nums" data-stats>
          <thead>
            <tr>
              <th className="p-2 text-left">Day</th>
              {COLUMNS.map(([name, label]) => (
                <th key={name} className="p-2 align-bottom">
                  {label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            <tr className="font-bold">
              <td className="p-2 text-left">Total</td>
              {COLUMNS.map(([name]) => (
                <td key={name} className="p-2">
                  {total(name)}
                </td>
              ))}
            </tr>
            {days.map((day) => (
              <tr key={day} className="border-t border-[#f0e6cf]">
                <td className="p-2 text-left whitespace-nowrap">{day}</td>
                {COLUMNS.map(([name]) => (
                  <td key={name} className="p-2">
                    {at(day, name)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </main>
  );
}

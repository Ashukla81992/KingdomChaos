'use client';

import { GEM_KINDS, type PlayerView } from '@/engine';
import { bestMoment, headline, placeTag, reasonText, standings, type Standing } from './results';
import { portrait, seatTheme } from './seats';

/** Portrait 4:5, the size most feeds and chat apps show without cropping. */
export const CARD_W = 1080;
export const CARD_H = 1350;

const INK = '#1d2440';
const MUTED = '#4a5374';
const DISPLAY = '"Fredoka Variable", "Nunito Variable", ui-rounded, system-ui, sans-serif';
const SANS = '"Nunito Variable", ui-rounded, system-ui, sans-serif';

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draws `img` inside the box, keeping its aspect ratio, bottom-aligned. */
function drawContain(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, w: number, h: number) {
  if (!img) return;
  const s = Math.min(w / img.width, h / img.height);
  const dw = img.width * s;
  const dh = img.height * s;
  ctx.drawImage(img, x + (w - dw) / 2, y + h - dh, dw, dh);
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxW: number, font: (px: number) => string, start: number, min = 18) {
  let px = start;
  ctx.font = font(px);
  while (px > min && ctx.measureText(text).width > maxW) ctx.font = font(--px);
  return px;
}

function drawCrown(ctx: CanvasRenderingContext2D, cx: number, cy: number, w: number) {
  const h = w * 0.62;
  ctx.save();
  ctx.translate(cx - w / 2, cy - h / 2);
  ctx.beginPath();
  ctx.moveTo(0, h);
  ctx.lineTo(0, h * 0.25);
  ctx.lineTo(w * 0.25, h * 0.6);
  ctx.lineTo(w * 0.5, 0);
  ctx.lineTo(w * 0.75, h * 0.6);
  ctx.lineTo(w, h * 0.25);
  ctx.lineTo(w, h);
  ctx.closePath();
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, '#ffe27a');
  g.addColorStop(1, '#f4a81d');
  ctx.fillStyle = g;
  ctx.strokeStyle = '#a8650a';
  ctx.lineWidth = w * 0.05;
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#e0263f';
  for (const fx of [0.25, 0.5, 0.75]) {
    ctx.beginPath();
    ctx.arc(w * fx, h * 0.8, w * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

export interface CardImages {
  portraits: Record<number, HTMLImageElement | null>;
  gems: Record<string, HTMLImageElement | null>;
}

async function loadCardImages(view: PlayerView): Promise<CardImages> {
  const portraits: CardImages['portraits'] = {};
  const gems: CardImages['gems'] = {};
  await Promise.all([
    ...view.players.map(async (p) => {
      portraits[p.seat] = await loadImage(portrait(p.seat, 'king'));
    }),
    ...GEM_KINDS.flatMap((k) => [
      loadImage(`/art/gem-${k}.png`).then((i) => (gems[k] = i)),
      loadImage(`/art/gem-${k}-empty.png`).then((i) => (gems[`${k}-empty`] = i)),
    ]),
  ]);
  return { portraits, gems };
}

function drawGems(ctx: CanvasRenderingContext2D, imgs: CardImages, s: Standing, x: number, y: number, size: number, gap: number) {
  GEM_KINDS.forEach((k, i) => {
    const have = s.player.gems.includes(k);
    const img = imgs.gems[have ? k : `${k}-empty`];
    ctx.globalAlpha = have ? 1 : 0.45;
    if (img) ctx.drawImage(img, x + i * (size + gap), y, size, size);
    ctx.globalAlpha = 1;
  });
}

function formatClock(ms: number) {
  const t = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(t / 60);
  return `${m}:${String(t % 60).padStart(2, '0')}`;
}

/** Paints the shareable results card. Pure canvas so it works offline and needs no extra library. */
export function paintResultsCard(ctx: CanvasRenderingContext2D, view: PlayerView, imgs: CardImages, siteUrl: string) {
  const r = view.result!;
  const rows = standings(view);
  const winners = rows.filter((s) => s.winner);
  const losers = rows.filter((s) => !s.winner);
  const lead = seatTheme((winners[0] ?? rows[0]).player.seat);
  const W = CARD_W;

  // Background: parchment, with the winner's colours across the top.
  const bg = ctx.createLinearGradient(0, 0, 0, CARD_H);
  bg.addColorStop(0, '#fffdf7');
  bg.addColorStop(1, '#fbeed3');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, CARD_H);
  const band = ctx.createLinearGradient(0, 0, W, 560);
  band.addColorStop(0, lead.color);
  band.addColorStop(1, lead.dark);
  ctx.fillStyle = band;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, 500);
  ctx.quadraticCurveTo(W / 2, 600, 0, 500);
  ctx.closePath();
  ctx.fill();
  // Sun rays behind the winner.
  ctx.save();
  ctx.globalAlpha = 0.12;
  ctx.fillStyle = '#ffffff';
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(W / 2, 340);
    ctx.arc(W / 2, 340, 700, a, a + Math.PI / 32);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  ctx.font = `800 30px ${SANS}`;
  ctx.fillText('KINGDOM CHAOS · MATCH RESULTS', W / 2, 66);

  ctx.fillStyle = '#ffffff';
  ctx.shadowColor = 'rgba(0,0,0,0.25)';
  ctx.shadowBlur = 12;
  ctx.shadowOffsetY = 4;
  fitText(ctx, headline(view, false), W - 120, (px) => `700 ${px}px ${DISPLAY}`, 92);
  ctx.fillText(headline(view, false), W / 2, 158);
  ctx.shadowColor = 'transparent';

  // Winner portraits (one, or several for a shared victory).
  const heroes = winners.length ? winners : [];
  const heroH = heroes.length > 2 ? 220 : 280;
  const slot = Math.min(320, (W - 120) / Math.max(1, heroes.length));
  heroes.forEach((s, i) => {
    const cx = W / 2 + (i - (heroes.length - 1) / 2) * slot;
    const t = seatTheme(s.player.seat);
    const baseY = 520;
    // Pedestal glow.
    const glow = ctx.createRadialGradient(cx, baseY - heroH / 2, 10, cx, baseY - heroH / 2, heroH * 0.7);
    glow.addColorStop(0, 'rgba(255,240,190,0.75)');
    glow.addColorStop(1, 'rgba(255,240,190,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - heroH, baseY - heroH * 1.3, heroH * 2, heroH * 1.4);
    drawContain(ctx, imgs.portraits[s.player.seat], cx - slot / 2, baseY - heroH, slot, heroH);
    drawCrown(ctx, cx, baseY - heroH - 26, heroes.length > 2 ? 54 : 70);
    // Name plate.
    const sub = `${t.kingdom.toUpperCase()} KINGDOM · ${s.gems}/4 GEMS`;
    ctx.font = `800 22px ${SANS}`;
    const plateW = heroes.length > 1 ? slot - 16 : Math.min(W - 200, Math.max(360, ctx.measureText(sub).width + 70));
    roundRect(ctx, cx - plateW / 2, baseY + 12, plateW, 92, 28);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(29,36,64,0.18)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 6;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 5;
    ctx.strokeStyle = '#f4a81d';
    ctx.stroke();
    ctx.fillStyle = INK;
    fitText(ctx, s.player.name, plateW - 40, (px) => `700 ${px}px ${DISPLAY}`, 44, 22);
    ctx.fillText(s.player.name, cx, baseY + 58);
    ctx.fillStyle = t.dark;
    fitText(ctx, sub, plateW - 30, (px) => `800 ${px}px ${SANS}`, 22, 14);
    ctx.fillText(sub, cx, baseY + 90);
  });
  if (!heroes.length) {
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `700 40px ${DISPLAY}`;
    ctx.fillText('No winner this time', W / 2, 360);
  }

  // Ranked list (everyone when there is no winner, otherwise the rest of the table).
  const list = heroes.length ? losers : rows;
  const listTop = 650;
  ctx.textAlign = 'left';
  if (heroes.length && winners.length === 1) {
    drawGems(ctx, imgs, winners[0], W / 2 - (4 * 56 + 3 * 14) / 2, 642, 56, 14);
  }
  const top = heroes.length && winners.length === 1 ? 730 : listTop;
  const moment = bestMoment(view);
  /** The rows end above the moment of the match (when there is one) and the footer. */
  const listEnd = moment ? CARD_H - 312 : CARD_H - 190;
  const gap = moment ? 12 : 16;
  const rowH = Math.min(list.length > 3 ? 120 : 130, (listEnd - top - gap * (list.length - 1)) / Math.max(1, list.length));
  // Few players: centre the rows in the space above the footer instead of leaving a gap.
  const used = list.length * (rowH + gap) - gap;
  const startY = top + Math.max(0, (listEnd - top - used) / 2);
  list.forEach((s, i) => {
    const t = seatTheme(s.player.seat);
    const y = startY + i * (rowH + gap);
    const x = 70;
    const w = W - 140;
    roundRect(ctx, x, y, w, rowH, 30);
    ctx.fillStyle = s.winner ? '#fff4d6' : 'rgba(255,255,255,0.92)';
    ctx.shadowColor = 'rgba(29,36,64,0.12)';
    ctx.shadowBlur = 14;
    ctx.shadowOffsetY = 4;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 3;
    ctx.strokeStyle = t.light;
    ctx.stroke();
    // Seat colour stripe.
    ctx.save();
    roundRect(ctx, x, y, w, rowH, 30);
    ctx.clip();
    ctx.fillStyle = t.color;
    ctx.fillRect(x, y, 14, rowH);
    ctx.restore();
    // Place medallion.
    const mx = x + 70;
    const my = y + rowH / 2;
    ctx.beginPath();
    ctx.arc(mx, my, 34, 0, Math.PI * 2);
    ctx.fillStyle = s.place === 1 ? '#f4a81d' : s.place === 2 ? '#c9ced8' : s.place === 3 ? '#d99a62' : '#e9e3d6';
    ctx.fill();
    ctx.fillStyle = INK;
    ctx.textAlign = 'center';
    ctx.font = `700 34px ${DISPLAY}`;
    ctx.fillText(String(s.place), mx, my + 12);
    // Portrait.
    ctx.save();
    ctx.globalAlpha = s.winner ? 1 : 0.9;
    drawContain(ctx, imgs.portraits[s.player.seat], x + 116, y + 8, 80, rowH - 16);
    ctx.restore();
    // Name + tag.
    ctx.textAlign = 'left';
    ctx.fillStyle = INK;
    fitText(ctx, s.player.name, 330, (px) => `700 ${px}px ${DISPLAY}`, 40, 20);
    ctx.fillText(s.player.name, x + 214, my - 4);
    ctx.fillStyle = t.dark;
    ctx.font = `800 21px ${SANS}`;
    ctx.fillText(`${placeTag(s, rows.length).toUpperCase()} · ${t.kingdom.toUpperCase()}`, x + 214, my + 30);
    // Gems + captures on the right.
    drawGems(ctx, imgs, s, x + w - 300, my - 42, 50, 8);
    ctx.textAlign = 'right';
    ctx.fillStyle = MUTED;
    ctx.font = `700 21px ${SANS}`;
    ctx.fillText(`${s.gems}/4 gems · ${s.captures} capture${s.captures === 1 ? '' : 's'}`, x + w - 36, my + 40);
  });

  // Moment of the match, above the footer.
  if (moment) {
    const t = seatTheme(view.players.find((p) => p.id === moment.playerId)?.seat ?? 0);
    const y = CARD_H - 298;
    roundRect(ctx, 70, y, W - 140, 130, 30);
    ctx.fillStyle = t.dark;
    ctx.fill();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd75a';
    ctx.font = `800 22px ${SANS}`;
    ctx.fillText(`MOMENT OF THE MATCH · TURN ${moment.turn}`, W / 2, y + 34);
    ctx.fillStyle = '#ffffff';
    fitText(ctx, moment.title, W - 220, (px) => `700 ${px}px ${DISPLAY}`, 44, 24);
    ctx.fillText(moment.title, W / 2, y + 78);
    fitText(ctx, moment.text, W - 200, (px) => `700 ${px}px ${SANS}`, 26, 15);
    ctx.fillText(moment.text, W / 2, y + 112, W - 180);
  }

  // Footer.
  ctx.textAlign = 'center';
  ctx.fillStyle = MUTED;
  ctx.font = `700 26px ${SANS}`;
  ctx.fillText(reasonText(view), W / 2, CARD_H - 124, W - 100);
  ctx.fillText(`Match length ${formatClock(r.durationMs)} · ${r.turns} turns`, W / 2, CARD_H - 88);
  ctx.fillStyle = lead.dark;
  ctx.font = `700 30px ${DISPLAY}`;
  ctx.fillText(siteUrl.replace(/^https?:\/\//, ''), W / 2, CARD_H - 40);
}

/** Renders the card to a PNG blob. */
export async function renderResultsCard(view: PlayerView, siteUrl: string): Promise<Blob> {
  try {
    await Promise.all([document.fonts.load(`700 40px "Fredoka Variable"`), document.fonts.load(`800 20px "Nunito Variable"`)]);
  } catch {}
  const imgs = await loadCardImages(view);
  const canvas = document.createElement('canvas');
  canvas.width = CARD_W;
  canvas.height = CARD_H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available');
  paintResultsCard(ctx, view, imgs, siteUrl);
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('Could not create the image'))), 'image/png'));
}

// Raccoon "What would you do?" — Busted Again test video (handoff-2026-12-08-raccoon-build).
import { FilmDef, Word } from '../../types';
import { DURATION, Film } from './film';
import words from './words.json';
import { cards } from './Cards';
import { CARD_TIMES } from './film';

export const raccoon: FilmDef = {
  id: 'Raccoon',
  duration: DURATION,
  words: words as Word[],
  voice: 'raccoon/voice.wav',
  // RicksClips: one word at a time, centre at 72% of the height, about 4.7% of the frame tall, a heavy white rounded
  // font (ours: Fredoka, open licence) with a black outline, sentence case
  captions: { words: 1, minHold: 0.3, y: 0.706, lead: 0.05, font: 'Fredoka', weight: 700, size: 110, color: '#FFFFFF', stroke: 14, strokeColor: '#0a0608', shadow: '0px 6px 10px rgba(0,0,0,0.45)' },
  overlay: cards(CARD_TIMES),
  create: (canvas, o) => Film.create(canvas, o, 'sunset'),
};

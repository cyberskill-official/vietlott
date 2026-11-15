import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BADGE_SVG,
  FULL_SVG,
  GAME_BADGE_CSS,
  GAME_BADGE_URI,
  GAME_FULL_URI,
} from './game_logos.ts';
import { GAME_ORDER, UI_GAMES } from './schedule.ts';

test('UI_GAMES: consolidates UI modes to the 6 official Vietlott SMS products', () => {
  assert.deepEqual(UI_GAMES, [
    'power655',
    'mega645',
    'bingo18',
    'max3d',
    'max3dpro',
    'lotto535',
  ]);
  assert.equal(UI_GAMES.length, 6);
});

test('game_logos: provides valid vector SVG badges & full logos for every game without any "HOT" tag', () => {
  for (const g of GAME_ORDER) {
    assert.ok(BADGE_SVG[g].startsWith('<svg'), `Missing badge SVG for ${g}`);
    assert.ok(FULL_SVG[g].startsWith('<svg'), `Missing full SVG for ${g}`);
    assert.ok(
      !/\bHOT\b/i.test(BADGE_SVG[g]),
      `Badge SVG for ${g} must not include HOT label`,
    );
    assert.ok(
      !/\bHOT\b/i.test(FULL_SVG[g]),
      `Full SVG for ${g} must not include HOT label`,
    );
    assert.ok(GAME_BADGE_URI[g].startsWith('data:image/svg+xml;utf8,'));
    assert.ok(GAME_FULL_URI[g].startsWith('data:image/svg+xml;utf8,'));
    assert.ok(GAME_BADGE_CSS.includes(`[data-game="${g}"]`));
  }
});

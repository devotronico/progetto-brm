import { describe, expect, it } from 'vitest';
import { MATCH_DEFAULTS, PICKUP_KINDS } from '../../src/config';
import { BOT_DIFFICULTIES } from '../../src/contracts';
import { T, roundTimeLabel } from '../../src/app/strings';

describe('roundTimeLabel', () => {
  it('shows minutes and seconds', () => {
    expect(roundTimeLabel(60)).toBe('1:00');
    expect(roundTimeLabel(90)).toBe('1:30');
    expect(roundTimeLabel(180)).toBe('3:00');
    expect(roundTimeLabel(605)).toBe('10:05');
  });

  it('names the round without a time limit', () => {
    expect(roundTimeLabel(0)).toBe('Senza limite');
  });

  it('gives every length offered in the lobby its own label', () => {
    const labels = MATCH_DEFAULTS.roundSecondsOptions.map(roundTimeLabel);
    expect(new Set(labels).size).toBe(labels.length);
  });
});

describe('strings', () => {
  it('describe every pickup', () => {
    for (const kind of PICKUP_KINDS) {
      expect(T.pickups[kind].name).not.toBe('');
      expect(T.pickups[kind].effect).not.toBe('');
    }
  });

  it('name every difficulty', () => {
    expect(BOT_DIFFICULTIES.map((difficulty) => T.difficulty[difficulty])).toEqual(['Facile', 'Normale', 'Difficile']);
  });

  it('build the round and match announcements from the seat colour', () => {
    expect(T.round.wonBy('Rosso')).toBe('Round a Rosso!');
    expect(T.matchEnd.wonBy('Blu')).toBe('Blu vince la partita!');
    expect(T.tags.human(0)).toBe('G1');
    expect(T.tags.human(3)).toBe('G4');
  });
});

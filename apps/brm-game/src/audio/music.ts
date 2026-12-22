/**
 * The music loops, written for this game and played by a tiny step sequencer
 * that schedules notes a little ahead on the audio clock.
 *
 *   menu         a calm festival evening: plucked arpeggios and a music-box tune (4/4)
 *   battle       a brisk village-band dance in 6/8: reed lead, oom-pah strings, tambourine
 *   finale       the battle tune pushed: faster, a tone higher, busier percussion
 *
 * One loop per world of the adventure (named after its theme):
 *
 *   cimitero     D harmonic minor, slow 4/4: dark organ, tolling bell, a heartbeat
 *                drum, a creaking low ostinato and a wavering theremin tune
 *   villa        a waltz in an empty ballroom, 3/4 in G harmonic minor: harpsichord, a
 *                ticking and chiming grandfather clock, a celesta tune and a choir of ghosts
 *   napoli       a tarantella for New Year's Eve, fast 6/8 in E harmonic minor turning
 *                to G major: a trembling mandolin, organetto bass and chords, tammorra,
 *                castanets and firecrackers at the end of the phrases
 *   fiaba       D Dorian in 3/4: ringing harp arpeggios, a recorder tune, a soft
 *                tabor and a music box that sparkles
 *   montagna     a sleigh ride in G major: sleigh bells and hooves all along, a
 *                glockenspiel tune over an accordion, then an alphorn in C whose notes
 *                come back from the other side of the valley
 *   miniera      the work song of a gang of miners, E Dorian in 4/4: picks ringing on
 *                the off-beats over stamping boots, a harmonica that bends into its
 *                notes, then a banjo running away in G major
 *   deserto      E Phrygian dominant (Hijaz) in 4/4: a drone, darbuka (maqsum),
 *                oud plucks and a sliding, breathy ney
 *   astronave    C Lydian with augmented chords: a pulsing bass, a warbling arpeggio,
 *                console bleeps and a gliding theremin
 *   castello     a csárdás in the castle of a count, C minor with the raised fourth of
 *                the gypsy scale: a pipe organ and a weeping violin, slow, then the
 *                fast half with a cimbalom, a double bass and bats squeaking
 *   laboratorio  A minor electro at 127 bpm: four-on-the-floor kick, claps, hats,
 *                a 16th-note bass, a square arpeggiator and a chiptune lead
 */
import type { MusicTrack } from '../contracts';
import { midiToHz } from './synth';

const NOTE_INDEX: Readonly<Record<string, number>> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** "A4" → 69, "G#4" → 68. */
function midi(name: string): number {
  const sharp = name[1] === '#';
  return 12 * (Number(name.slice(sharp ? 2 : 1)) + 1) + NOTE_INDEX[name[0]!]! + (sharp ? 1 : 0);
}

interface Chord {
  bass: number;
  tones: readonly [number, number, number];
}

const chord = (bass: string, a: string, b: string, c: string): Chord => ({
  bass: midi(bass),
  tones: [midi(a), midi(b), midi(c)],
});

const CHORDS: Readonly<Record<string, Chord>> = {
  Am: chord('A2', 'A3', 'C4', 'E4'),
  Dm: chord('D3', 'A3', 'D4', 'F4'),
  E: chord('E2', 'G#3', 'B3', 'E4'),
  C: chord('C3', 'G3', 'C4', 'E4'),
  G: chord('G2', 'G3', 'B3', 'D4'),
  F: chord('F2', 'A3', 'C4', 'F4'),
  Em: chord('E2', 'G3', 'B3', 'E4'),
  Gm: chord('G2', 'G3', 'A#3', 'D4'),
  A: chord('A2', 'A3', 'C#4', 'E4'),
  Bb: chord('A#2', 'A#3', 'D4', 'F4'),
  D: chord('D3', 'A3', 'D4', 'F#4'),
  Caug: chord('C3', 'G#3', 'C4', 'E4'),
  Ab: chord('G#2', 'G#3', 'C4', 'D#4'),
  B7: chord('B2', 'A3', 'D#4', 'F#4'),
  Cm: chord('C3', 'G3', 'C4', 'D#4'),
  D7: chord('D3', 'A3', 'C4', 'F#4'),
  Eb: chord('D#3', 'G3', 'A#3', 'D#4'),
  Cdim: chord('C#3', 'G3', 'A#3', 'E4'),
  Fm: chord('F2', 'G#3', 'C4', 'F4'),
  G7: chord('G2', 'G3', 'B3', 'F4'),
};

interface Bar {
  chord: Chord;
  /** One entry per step: a MIDI pitch, or null to let the previous note ring. */
  lead: readonly (number | null)[];
}

const bar = (chordName: string, lead: string): Bar => ({
  chord: CHORDS[chordName]!,
  lead: lead.split(' ').map((token) => (token === '.' ? null : midi(token))),
});

type Style =
  | 'evening'
  | 'dance'
  | 'graveyard'
  | 'waltz'
  | 'tarantella'
  | 'fairy'
  | 'sleigh'
  | 'worksong'
  | 'desert'
  | 'space'
  | 'csardas'
  | 'machine';

export interface TrackDef {
  style: Style;
  stepSeconds: number;
  stepsPerBar: number;
  /** Semitones added to every pitch. */
  transpose: number;
  /** 0..1: how hard the percussion drives. */
  drive: number;
  bars: readonly Bar[];
}

const DANCE_BARS: readonly Bar[] = [
  bar('Am', 'A4 . C5 B4 . A4'),
  bar('Am', 'E5 . D5 C5 . B4'),
  bar('Dm', 'D5 . F5 E5 . D5'),
  bar('Am', 'C5 . A4 E4 . .'),
  bar('E', 'G#4 . B4 E5 . D5'),
  bar('E', 'B4 . G#4 E4 . .'),
  bar('Am', 'A4 C5 E5 A5 . G5'),
  bar('Am', 'E5 . C5 A4 . .'),
  bar('C', 'G5 . E5 G5 . E5'),
  bar('G', 'D5 . B4 D5 . G4'),
  bar('Am', 'C5 . E5 A5 . E5'),
  bar('E', 'G#5 . E5 B4 . .'),
  bar('F', 'A5 . F5 C5 . F5'),
  bar('Dm', 'A5 . F5 D5 . F5'),
  bar('E', 'E5 G#5 B5 G#5 E5 D5'),
  bar('Am', 'C5 . A4 A4 . .'),
];

const EVENING_BARS: readonly Bar[] = [
  bar('C', 'E5 . G5 . C6 . G5 .'),
  bar('Am', 'E5 . A5 . . . C5 .'),
  bar('F', 'F5 . A5 . C6 . A5 .'),
  bar('G', 'D5 . G5 . B5 . . .'),
  bar('C', 'C6 . G5 . E5 . G5 .'),
  bar('Em', 'B5 . G5 . E5 . . .'),
  bar('F', 'A5 . F5 . C5 . F5 .'),
  bar('G', 'G5 . D5 . G5 . . .'),
  bar('C', 'G5 . E5 . C5 . E5 .'),
  bar('Am', 'A5 . E5 . C5 . . .'),
  bar('F', 'C6 . A5 . F5 . A5 .'),
  bar('G', 'B5 . G5 . D5 . . .'),
  bar('C', 'E5 G5 C6 . G5 . E5 .'),
  bar('Em', 'G5 . B5 . E5 . . .'),
  bar('F', 'F5 A5 C6 . A5 . F5 .'),
  bar('G', 'D5 . B4 . G4 . . .'),
];

/** Cimitero: D harmonic minor, eight eighths to the bar. */
const GRAVEYARD_BARS: readonly Bar[] = [
  bar('Dm', 'D5 . . E5 F5 . E5 D5'),
  bar('Dm', 'C#5 . . . A4 . . .'),
  bar('Gm', 'D5 . . A#4 G4 . A#4 D5'),
  bar('A', 'C#5 . . . E5 . . .'),
  bar('Bb', 'F5 . . E5 D5 . F5 .'),
  bar('Gm', 'G5 . . F5 E5 . D5 .'),
  bar('A', 'E5 . C#5 . A4 . C#5 .'),
  bar('Dm', 'D5 . . . . . . .'),
  bar('Dm', 'A5 . . G5 F5 . E5 F5'),
  bar('F', 'C5 . A4 . F4 . A4 .'),
  bar('Gm', 'A#4 . . A4 G4 . A#4 D5'),
  bar('Dm', 'F5 . . . A4 . . .'),
  bar('Bb', 'A#4 . D5 . F5 . A#5 .'),
  bar('Gm', 'A5 . G5 . D5 . A#4 .'),
  bar('A', 'C#5 . E5 . G5 . F5 E5'),
  bar('Dm', 'D5 . . . . . . .'),
];

/**
 * Villa: a waltz in G harmonic minor (the F#), with a flat second (A flat) and a
 * diminished chord on C sharp for the shivers, six eighths to the bar of 3/4. Two
 * phrases of the tune, then two of long notes for the choir.
 */
const WALTZ_BARS: readonly Bar[] = [
  bar('Gm', 'D5 . G5 . A#5 .'),
  bar('Gm', 'A5 . F#5 . G5 .'),
  bar('Cm', 'D#5 . G5 . C6 .'),
  bar('Gm', 'A#5 . . . G5 .'),
  bar('Cdim', 'C#5 . E5 . A#5 .'),
  bar('D7', 'A5 . F#5 . C5 .'),
  bar('Eb', 'A#4 . D#5 . G5 .'),
  bar('D7', 'F#5 . . . D5 .'),
  bar('Gm', 'D5 . G5 . A#5 .'),
  bar('Gm', 'D6 . C6 . A#5 .'),
  bar('Cm', 'C6 . A#5 . G5 .'),
  bar('Ab', 'G#5 . . . C6 .'),
  bar('Gm', 'A#5 A5 A#5 . G5 .'),
  bar('Cdim', 'E5 . G5 . C#5 .'),
  bar('D7', 'D5 D#5 D5 C5 A4 F#4'),
  bar('Gm', 'G4 . . . . .'),
  bar('Eb', 'G5 . . . A#5 .'),
  bar('Bb', 'F5 . . . D5 .'),
  bar('Cm', 'D#5 . . . G5 .'),
  bar('D7', 'F#5 . . . A5 .'),
  bar('Gm', 'A#5 . . . D6 .'),
  bar('Cm', 'C6 . A#5 . G5 .'),
  bar('Ab', 'G#5 . . . D#5 .'),
  bar('D7', 'F#5 . . . . .'),
  bar('Eb', 'G5 . A#5 . D#6 .'),
  bar('Bb', 'D6 . . . A#5 .'),
  bar('Cm', 'C6 . G5 . D#5 .'),
  bar('Cdim', 'E5 . . . A#5 .'),
  bar('Gm', 'D6 . A#5 . G5 .'),
  bar('Cm', 'D#5 . D5 . C5 .'),
  bar('D7', 'D5 D#5 D5 C5 A4 F#4'),
  bar('Gm', 'G4 . . . . .'),
];

/**
 * Napoli: a tarantella in E harmonic minor (the D#), six eighths to the bar of 6/8.
 * Two minor phrases (A, A'), then two in G major (B, B') that turn back to E minor.
 */
const TARANTELLA_BARS: readonly Bar[] = [
  bar('Em', 'B4 E5 G5 B5 . A5'),
  bar('B7', 'G5 F#5 G5 A5 . F#5'),
  bar('B7', 'D#5 F#5 A5 B5 . A5'),
  bar('Em', 'G5 F#5 E5 B4 . .'),
  bar('Am', 'C5 E5 A5 C6 . B5'),
  bar('Em', 'B5 A5 G5 E5 . G5'),
  bar('B7', 'F#5 A5 G5 F#5 E5 D#5'),
  bar('Em', 'E5 . . . . .'),
  bar('Em', 'B4 E5 G5 B5 . A5'),
  bar('B7', 'A5 G5 F#5 D#5 . F#5'),
  bar('B7', 'A5 . F#5 B5 . A5'),
  bar('Em', 'G5 . E5 . B4 .'),
  bar('C', 'C5 E5 G5 C6 . B5'),
  bar('Am', 'A5 . E5 C6 B5 A5'),
  bar('B7', 'B5 . A5 F#5 . D#5'),
  bar('Em', 'E5 . . . . .'),
  bar('G', 'D6 . B5 G5 A5 B5'),
  bar('D', 'C6 . A5 F#5 G5 A5'),
  bar('D', 'B5 A5 G5 F#5 . D5'),
  bar('G', 'G5 . D5 G5 . B5'),
  bar('C', 'C6 . E6 . D6 C6'),
  bar('G', 'B5 . D6 . C6 B5'),
  bar('D', 'A5 B5 A5 F#5 G5 A5'),
  bar('G', 'G5 . . . . .'),
  bar('G', 'D6 . B5 G5 A5 B5'),
  bar('D', 'C6 . A5 F#5 G5 A5'),
  bar('Em', 'B5 . G5 E5 F#5 G5'),
  bar('B7', 'A5 . F#5 D#5 E5 F#5'),
  bar('Am', 'E6 . C6 A5 B5 C6'),
  bar('Em', 'B5 . G5 E5 . G5'),
  bar('B7', 'F#5 A5 G5 F#5 E5 D#5'),
  bar('Em', 'E5 . . . . .'),
];

/** Fiaba: D Dorian (the B natural), six eighths to the bar of 3/4. */
const FAIRY_BARS: readonly Bar[] = [
  bar('Dm', 'A4 . D5 . E5 F5'),
  bar('C', 'G5 . E5 . C5 .'),
  bar('Dm', 'D5 . F5 . A5 .'),
  bar('G', 'B5 . A5 G5 D5 .'),
  bar('F', 'C6 . A5 . F5 .'),
  bar('C', 'G5 . E5 . G5 .'),
  bar('Am', 'A5 . G5 . E5 .'),
  bar('Dm', 'D5 . . . . .'),
  bar('Dm', 'F5 . E5 . D5 .'),
  bar('G', 'B4 . D5 . G5 .'),
  bar('C', 'E5 . D5 . C5 .'),
  bar('Am', 'E5 . A5 . C6 .'),
  bar('F', 'A5 . G5 F5 C5 .'),
  bar('G', 'D5 . G5 . B5 .'),
  bar('Am', 'A5 . G5 . E5 F5'),
  bar('Dm', 'D5 . . . . .'),
];

/** Deserto: E Phrygian dominant (E F G# A B C D) over a drone on E, eight eighths to the bar. */
const DESERT_BARS: readonly Bar[] = [
  bar('E', 'E5 . F5 . G#5 . F5 E5'),
  bar('E', 'F5 . E5 . D5 . E5 .'),
  bar('Dm', 'D5 . . E5 F5 . E5 D5'),
  bar('E', 'E5 . . . B4 . . .'),
  bar('Am', 'C5 . B4 . A4 . G#4 .'),
  bar('E', 'B4 . G#4 . F4 . E4 .'),
  bar('F', 'F4 . A4 . C5 . F5 .'),
  bar('E', 'E5 . . . . . . .'),
  bar('E', 'B5 . A5 . G#5 . A5 B5'),
  bar('F', 'C6 . B5 . A5 . G#5 .'),
  bar('E', 'G#5 . F5 . E5 . F5 G#5'),
  bar('Am', 'A5 . . . E5 . . .'),
  bar('Dm', 'F5 . E5 . D5 . C5 .'),
  bar('E', 'B4 . C5 . D5 . E5 .'),
  bar('F', 'F5 . E5 . F5 . G#5 .'),
  bar('E', 'E5 . . . . . . .'),
];

/** Astronave: C Lydian (the F#), with augmented and flat-side chords, eight eighths to the bar. */
const SPACE_BARS: readonly Bar[] = [
  bar('C', 'E5 . . G5 F#5 . . .'),
  bar('D', 'A5 . . . F#5 . D5 .'),
  bar('C', 'E5 . G5 . B5 . . .'),
  bar('D', 'A5 . . . . . F#5 .'),
  bar('Caug', 'G#5 . . . E5 . C5 .'),
  bar('D', 'D5 . F#5 . A5 . . .'),
  bar('Ab', 'G#5 . . . D#5 . C5 .'),
  bar('Bb', 'A#4 . D5 . F5 . . .'),
  bar('C', 'C6 . . B5 A5 . G5 .'),
  bar('D', 'F#5 . . . A5 . . .'),
  bar('Em', 'G5 . . . B5 . E5 .'),
  bar('D', 'D5 . F#5 . A5 . C6 .'),
  bar('Ab', 'C6 . . . G#5 . D#5 .'),
  bar('Bb', 'D5 . . . F5 . A#5 .'),
  bar('D', 'A5 . F#5 . D5 . E5 .'),
  bar('C', 'C5 . . . . . . .'),
];

/**
 * Montagna: a sleigh ride, eight eighths to the bar. The first half trots along in
 * G major, with a side step to E minor; the second is an alphorn's, in C, built on
 * the notes such a horn has, and the F sharp of its D7 brings the sleigh back.
 */
const SLEIGH_BARS: readonly Bar[] = [
  bar('G', 'D5 . G5 A5 B5 . G5 .'),
  bar('G', 'D6 . B5 . G5 . D5 .'),
  bar('C', 'E6 . D6 C6 B5 . A5 .'),
  bar('G', 'B5 . . . D5 . . .'),
  bar('Em', 'G5 . B5 A5 G5 . E5 .'),
  bar('Am', 'A5 . C6 B5 A5 . E5 .'),
  bar('D7', 'F#5 . A5 . C6 B5 A5 F#5'),
  bar('G', 'G5 . B5 . D5 . . .'),
  bar('G', 'D5 . G5 A5 B5 . G5 .'),
  bar('B7', 'D#6 . B5 . F#5 . B5 .'),
  bar('Em', 'E6 . D6 B5 G5 . E5 .'),
  bar('C', 'C6 . . B5 C6 . G5 .'),
  bar('Am', 'C6 . B5 A5 E6 . C6 .'),
  bar('G', 'D6 . B5 . G5 . B5 .'),
  bar('D7', 'A5 B5 A5 F#5 D5 . F#5 .'),
  bar('G', 'G5 . . . . . G4 .'),
  bar('C', 'G4 . . C5 E5 . . .'),
  bar('C', 'G5 . . . E5 . C5 .'),
  bar('F', 'A5 . . G5 F5 . C5 .'),
  bar('C', 'E5 . . . . . G4 .'),
  bar('C', 'C5 . E5 . G5 . C6 .'),
  bar('Am', 'A5 . . . E5 . A5 .'),
  bar('D7', 'F#5 . A5 . D6 . C6 .'),
  bar('G', 'B5 . . . G5 . . .'),
  bar('C', 'G5 . E5 G5 C6 . G5 .'),
  bar('C', 'E6 . D6 C6 G5 . E5 .'),
  bar('F', 'F5 . A5 . C6 . A5 .'),
  bar('C', 'G5 . . . E5 . . .'),
  bar('Am', 'C6 . B5 A5 E5 . A5 .'),
  bar('G', 'D6 . B5 . G5 . D5 .'),
  bar('D7', 'F#5 . A5 . C6 . A5 .'),
  bar('G', 'G5 . . . . . . .'),
];

/**
 * Miniera: a work song, eight eighths to the bar. The first half calls and is
 * answered over the picks, in E Dorian (the C sharp of the chord of A); the second
 * runs in G major and comes home through a B7.
 */
const WORKSONG_BARS: readonly Bar[] = [
  bar('Em', 'E5 . . G5 . E5 D5 .'),
  bar('Em', 'E5 . . . B4 . . .'),
  bar('G', 'D5 . . E5 . D5 B4 .'),
  bar('D', 'A4 . . . . . . .'),
  bar('Em', 'E5 . . G5 . A5 B5 .'),
  bar('A', 'A5 . G5 E5 . . C#5 .'),
  bar('B7', 'D#5 . . F#5 . D#5 B4 .'),
  bar('Em', 'E5 . . . . . . .'),
  bar('G', 'B4 D5 G5 B5 A5 G5 D5 G5'),
  bar('D', 'A5 F#5 D5 F#5 A5 . F#5 .'),
  bar('C', 'G5 E5 C5 E5 G5 A5 G5 E5'),
  bar('G', 'D5 . B4 D5 G5 . . .'),
  bar('G', 'B5 D6 B5 G5 A5 G5 E5 D5'),
  bar('A', 'E5 A5 C#6 A5 B5 A5 G5 E5'),
  bar('B7', 'F#5 D#5 B4 D#5 F#5 A5 G5 F#5'),
  bar('Em', 'E5 . B4 . E5 . . .'),
];

/**
 * Castello: a csárdás in C minor with the F# and the B natural of the gypsy scale,
 * eight eighths to the bar. The slow half (lassú) weeps in long notes, the fast half
 * (friss) runs in eighths, up to E flat major and back.
 */
const CSARDAS_BARS: readonly Bar[] = [
  bar('Cm', 'C5 . . D5 D#5 . D5 C5'),
  bar('Cm', 'G5 . . . F#5 . G5 .'),
  bar('Fm', 'G#5 . . G5 F5 . D#5 F5'),
  bar('Cm', 'D#5 . . . C5 . . .'),
  bar('Ab', 'C6 . . A#5 G#5 . G5 G#5'),
  bar('Eb', 'G5 . . . D#5 . G5 .'),
  bar('D7', 'F#5 . A5 . C6 . A5 F#5'),
  bar('G7', 'G5 . . . B4 . D5 .'),
  bar('Cm', 'C5 . . D5 D#5 . F#5 G5'),
  bar('Cm', 'C6 . . B5 C6 . G5 .'),
  bar('Fm', 'G#5 . C6 . F5 . G#5 .'),
  bar('Cm', 'G5 . . F#5 G5 . D#5 .'),
  bar('Ab', 'D#5 . G#5 . C6 . D#6 .'),
  bar('Fm', 'D6 . C6 . G#5 . F5 .'),
  bar('G7', 'G5 G#5 G5 F5 D#5 D5 B4 D5'),
  bar('Cm', 'C5 . . . . . . .'),
  bar('Cm', 'C5 D5 D#5 C5 G5 . G5 .'),
  bar('Cm', 'F#5 G5 G#5 G5 D#5 . C5 .'),
  bar('G7', 'B4 C5 D5 B4 G5 . F5 .'),
  bar('Cm', 'D#5 F5 D#5 D5 C5 . G4 .'),
  bar('Fm', 'F5 G5 G#5 F5 C6 . G#5 .'),
  bar('Cm', 'G5 F#5 G5 G#5 G5 . D#5 .'),
  bar('D7', 'F#5 A5 C6 A5 F#5 D#5 D5 C5'),
  bar('G7', 'B4 . D5 . G5 . . .'),
  bar('Eb', 'G5 G#5 A#5 G5 D#6 . A#5 .'),
  bar('Bb', 'A#5 C6 D6 A#5 F5 . D5 .'),
  bar('Ab', 'C6 D6 D#6 C6 G#5 . D#5 .'),
  bar('Eb', 'G5 . A#5 . G5 F5 D#5 .'),
  bar('Fm', 'G#5 G5 F5 G#5 C6 . F5 .'),
  bar('Cm', 'G5 F#5 G5 D#5 C5 . D#5 .'),
  bar('G7', 'D5 D#5 F5 D5 B4 G4 B4 D5'),
  bar('Cm', 'C5 . G4 . C5 . . .'),
];

/** Laboratorio: A minor, sixteen sixteenths to the bar. */
const MACHINE_BARS: readonly Bar[] = [
  bar('Am', 'A4 . . . C5 . . . E5 . . . D5 . C5 .'),
  bar('Am', 'E5 . . . . . . . A4 . B4 . C5 . D5 .'),
  bar('F', 'C5 . . . A4 . . . F5 . . . E5 . C5 .'),
  bar('G', 'D5 . . . . . . . B4 . . . G4 . B4 .'),
  bar('Am', 'A5 . . . G5 . . . E5 . . . G5 . A5 .'),
  bar('F', 'F5 . . . E5 . . . C5 . . . A4 . . .'),
  bar('C', 'G5 . . . E5 . . . C5 . . . E5 . G5 .'),
  bar('G', 'B4 . . . D5 . . . G5 . . . . . . .'),
  bar('Am', 'E5 . E5 . A5 . . . G5 . E5 . D5 . C5 .'),
  bar('Dm', 'D5 . . . F5 . . . A5 . . . F5 . D5 .'),
  bar('F', 'C6 . . . A5 . . . F5 . . . A5 . C6 .'),
  bar('G', 'B5 . . . G5 . . . D5 . . . G5 . B5 .'),
  bar('Am', 'A5 . . . . . . . E5 . . . A5 . . .'),
  bar('F', 'F5 . E5 . C5 . A4 . F5 . E5 . C5 . . .'),
  bar('E', 'G#4 . . . B4 . . . E5 . . . G#5 . B5 .'),
  bar('Am', 'A5 . . . . . . . . . . . . . . .'),
];

export const TRACKS: Readonly<Record<MusicTrack, TrackDef>> = {
  menu: { style: 'evening', stepSeconds: 0.33, stepsPerBar: 8, transpose: 0, drive: 0, bars: EVENING_BARS },
  battle: { style: 'dance', stepSeconds: 0.19, stepsPerBar: 6, transpose: 0, drive: 0.6, bars: DANCE_BARS },
  finale: { style: 'dance', stepSeconds: 0.158, stepsPerBar: 6, transpose: 2, drive: 1, bars: DANCE_BARS },
  cimitero: { style: 'graveyard', stepSeconds: 0.3, stepsPerBar: 8, transpose: 0, drive: 0.4, bars: GRAVEYARD_BARS },
  villa: { style: 'waltz', stepSeconds: 0.21, stepsPerBar: 6, transpose: 0, drive: 0.4, bars: WALTZ_BARS },
  napoli: { style: 'tarantella', stepSeconds: 0.125, stepsPerBar: 6, transpose: 0, drive: 0.7, bars: TARANTELLA_BARS },
  fiaba: { style: 'fairy', stepSeconds: 0.2, stepsPerBar: 6, transpose: 0, drive: 0.3, bars: FAIRY_BARS },
  montagna: { style: 'sleigh', stepSeconds: 0.152, stepsPerBar: 8, transpose: 0, drive: 0.5, bars: SLEIGH_BARS },
  miniera: { style: 'worksong', stepSeconds: 0.166, stepsPerBar: 8, transpose: 0, drive: 0.7, bars: WORKSONG_BARS },
  deserto: { style: 'desert', stepSeconds: 0.16, stepsPerBar: 8, transpose: 0, drive: 0.6, bars: DESERT_BARS },
  astronave: { style: 'space', stepSeconds: 0.17, stepsPerBar: 8, transpose: 0, drive: 0.4, bars: SPACE_BARS },
  castello: { style: 'csardas', stepSeconds: 0.172, stepsPerBar: 8, transpose: 0, drive: 0.6, bars: CSARDAS_BARS },
  laboratorio: { style: 'machine', stepSeconds: 0.118, stepsPerBar: 16, transpose: 0, drive: 0.9, bars: MACHINE_BARS },
};

export const totalSteps = (def: TrackDef): number => def.bars.length * def.stepsPerBar;

/**
 * The player loops over two passes of the bars: on the second pass the dance
 * tracks and the tracks of the adventure change their arrangement, so a
 * two-minute round does not hear the same twenty seconds six times over.
 */
export const cycleSteps = (def: TrackDef): number => totalSteps(def) * 2;

// ───────────────────────────── instruments ─────────────────────────────

interface Band {
  ctx: BaseAudioContext;
  out: AudioNode;
  noise: AudioBuffer;
}

function note(
  band: Band,
  type: OscillatorType,
  pitch: number,
  at: number,
  duration: number,
  gain: number,
  attack: number,
  detune = 0,
  lowpass = 0,
): void {
  const osc = band.ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = midiToHz(pitch);
  osc.detune.value = detune;
  const amp = band.ctx.createGain();
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(gain, at + attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  if (lowpass > 0) {
    const filter = band.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = lowpass;
    osc.connect(filter).connect(amp);
  } else {
    osc.connect(amp);
  }
  amp.connect(band.out);
  osc.start(at);
  osc.stop(at + duration + 0.05);
}

/** Reedy squeeze-box lead: two slightly detuned saws behind a low-pass. */
function reed(band: Band, pitch: number, at: number, duration: number, gain: number): void {
  note(band, 'sawtooth', pitch, at, duration, gain, 0.015, -7, 2300);
  note(band, 'sawtooth', pitch, at, duration, gain, 0.015, 7, 2300);
}

const pluck = (band: Band, pitch: number, at: number, gain: number, ring = 0.22): void =>
  note(band, 'triangle', pitch, at, ring, gain, 0.004);

const bell = (band: Band, pitch: number, at: number, duration: number, gain: number): void => {
  note(band, 'sine', pitch, at, duration, gain, 0.004);
  note(band, 'sine', pitch + 12, at, duration * 0.5, gain * 0.3, 0.004);
};

const bassNote = (band: Band, pitch: number, at: number, duration: number, gain: number): void =>
  note(band, 'triangle', pitch, at, duration, gain, 0.008, 0, 900);

function drum(band: Band, at: number, gain: number): void {
  const osc = band.ctx.createOscillator();
  osc.frequency.setValueAtTime(120, at);
  osc.frequency.exponentialRampToValueAtTime(52, at + 0.11);
  const amp = band.ctx.createGain();
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
  osc.connect(amp).connect(band.out);
  osc.start(at);
  osc.stop(at + 0.18);
}

function shaker(band: Band, at: number, gain: number, duration: number): void {
  const src = band.ctx.createBufferSource();
  src.buffer = band.noise;
  src.loop = true;
  const filter = band.ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.value = 6500;
  const amp = band.ctx.createGain();
  amp.gain.value = 0; // silent before `at` (see shape() in synth.ts)
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  src.connect(filter).connect(amp).connect(band.out);
  src.start(at, (at * 3.7) % 1);
  src.stop(at + duration + 0.02);
}

interface GlideOptions {
  /** Seconds the pitch takes to slide from the previous note. */
  glide: number;
  vibratoHz: number;
  /** Vibrato depth in cents, reached gradually. */
  vibratoCents: number;
  attack: number;
  lowpass?: number;
}

/**
 * A held note that slides in from `fromPitch` and wavers, its vibrato swelling
 * in: the theremin of the graveyard and of the spaceship, the ney of the desert,
 * the recorder of the fairy tale.
 */
function glide(
  band: Band,
  type: OscillatorType,
  pitch: number,
  fromPitch: number,
  at: number,
  duration: number,
  gain: number,
  o: GlideOptions,
): void {
  const osc = band.ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(midiToHz(fromPitch), at);
  osc.frequency.exponentialRampToValueAtTime(midiToHz(pitch), at + o.glide);
  const lfo = band.ctx.createOscillator();
  lfo.frequency.value = o.vibratoHz;
  const depth = band.ctx.createGain();
  depth.gain.setValueAtTime(0, at);
  depth.gain.linearRampToValueAtTime(o.vibratoCents, at + Math.min(duration * 0.6, 0.4));
  lfo.connect(depth).connect(osc.detune);
  const amp = band.ctx.createGain();
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(gain, at + o.attack);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  if (o.lowpass !== undefined) {
    const filter = band.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = o.lowpass;
    osc.connect(filter).connect(amp);
  } else {
    osc.connect(amp);
  }
  amp.connect(band.out);
  osc.start(at);
  osc.stop(at + duration + 0.05);
  lfo.start(at);
  lfo.stop(at + duration + 0.05);
}

/** A burst of filtered noise: hats, claps, breath, sand, wind. */
function hiss(
  band: Band,
  at: number,
  type: BiquadFilterType,
  frequency: number,
  q: number,
  gain: number,
  duration: number,
  attack = 0,
): void {
  const src = band.ctx.createBufferSource();
  src.buffer = band.noise;
  src.loop = true;
  const filter = band.ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = frequency;
  filter.Q.value = q;
  const amp = band.ctx.createGain();
  amp.gain.value = 0; // silent before `at` (see shape() in synth.ts)
  if (attack > 0) {
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(gain, at + attack);
  } else {
    amp.gain.setValueAtTime(gain, at);
  }
  amp.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(duration, attack + 0.01));
  src.connect(filter).connect(amp).connect(band.out);
  src.start(at, (at * 5.3) % 1);
  src.stop(at + duration + 0.02);
}

/** A drum whose pitch falls from `from` to `to` Hz in `length` seconds. */
function thump(band: Band, at: number, gain: number, from: number, to: number, length: number): void {
  const osc = band.ctx.createOscillator();
  osc.frequency.setValueAtTime(from, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length * 0.8);
  const amp = band.ctx.createGain();
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(amp).connect(band.out);
  osc.start(at);
  osc.stop(at + length + 0.04);
}

/** A church bell: the hum an octave down, the strike tone and its minor-third partial. */
function toll(band: Band, pitch: number, at: number, gain: number): void {
  note(band, 'sine', pitch - 12, at, 3, gain * 0.7, 0.01);
  note(band, 'sine', pitch, at, 2.4, gain, 0.003);
  note(band, 'sine', pitch + 15, at, 1.4, gain * 0.35, 0.003);
}

/** A recorder: a pure tone with a breathy chiff on the attack and a faint overtone. */
function recorder(band: Band, pitch: number, at: number, duration: number, gain: number): void {
  glide(band, 'sine', pitch, pitch, at, duration, gain, { glide: 0.01, vibratoHz: 5, vibratoCents: 12, attack: 0.04 });
  note(band, 'triangle', pitch + 12, at, duration * 0.8, gain * 0.12, 0.04);
  hiss(band, at, 'bandpass', midiToHz(pitch) * 2, 4, gain * 0.35, 0.09, 0.01);
}

/** An oud: a bright, quickly fading pick. */
function oud(band: Band, pitch: number, at: number, gain: number): void {
  note(band, 'sawtooth', pitch, at, 0.34, gain, 0.003, 0, 1700);
  note(band, 'triangle', pitch + 12, at, 0.14, gain * 0.35, 0.003);
}

/** A harpsichord: a wiry pluck with the octave string along, no louder however hard it is struck. */
function harpsichord(band: Band, pitch: number, at: number, gain: number, ring = 0.42): void {
  note(band, 'sawtooth', pitch, at, ring, gain, 0.002, 0, 4200);
  note(band, 'square', pitch + 12, at, ring * 0.45, gain * 0.35, 0.002, 4, 5200);
}

/** A celesta: a pure tone struck by a felt hammer, its overtone two octaves up gone at once. */
function celesta(band: Band, pitch: number, at: number, duration: number, gain: number): void {
  note(band, 'sine', pitch, at, Math.max(0.5, duration), gain, 0.004);
  note(band, 'sine', pitch + 24, at, 0.16, gain * 0.3, 0.002);
}

/** A voice of the choir of ghosts: a dark "ooh" that swells in, slides from its last note and wavers. */
const ghostVoice = (band: Band, pitch: number, from: number, at: number, duration: number, gain: number): void =>
  glide(band, 'sawtooth', pitch, from, at, duration, gain, {
    glide: 0.18,
    vibratoHz: 4.8,
    vibratoCents: 26,
    attack: 0.14,
    lowpass: 760,
  });

/** A pipe of the organ: a hollow reed and its octave, which speak, hold level as long as the key is down and stop. */
function pipe(band: Band, pitch: number, at: number, duration: number, gain: number, octave = true): void {
  const amp = band.ctx.createGain();
  amp.gain.setValueAtTime(0, at);
  amp.gain.linearRampToValueAtTime(gain, at + 0.05);
  amp.gain.setValueAtTime(gain, at + Math.max(0.06, duration - 0.07));
  amp.gain.linearRampToValueAtTime(0, at + Math.max(0.1, duration));
  const filter = band.ctx.createBiquadFilter();
  filter.type = 'lowpass';
  filter.frequency.value = 1500;
  filter.connect(amp).connect(band.out);
  const ranks: readonly (readonly [OscillatorType, number])[] = octave
    ? [
        ['square', 0],
        ['triangle', 12],
      ]
    : [['square', 0]];
  for (const [type, above] of ranks) {
    const osc = band.ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = midiToHz(pitch + above);
    osc.connect(filter);
    osc.start(at);
    osc.stop(at + Math.max(0.1, duration) + 0.03);
  }
}

/** The violin of the csárdás: a bright bow that slides into its note and throbs on it. */
const violin = (band: Band, pitch: number, from: number, at: number, duration: number, gain: number): void =>
  glide(band, 'sawtooth', pitch, from, at, duration, gain, {
    glide: 0.06,
    vibratoHz: 6.2,
    vibratoCents: 32,
    attack: 0.035,
    lowpass: 3000,
  });

/** A cimbalom: a string struck by a cotton-wrapped hammer, bright for an instant and ringing on. */
function cimbalom(band: Band, pitch: number, at: number, gain: number, ring = 0.5): void {
  note(band, 'triangle', pitch, at, ring, gain, 0.002);
  note(band, 'sawtooth', pitch + 12, at, 0.09, gain * 0.35, 0.002, 5, 5000);
}

/** Sleigh bells: a collar of tiny bells shaken once. */
function sleighBells(band: Band, at: number, gain: number): void {
  hiss(band, at, 'bandpass', 8800, 2.2, gain, 0.09);
  note(band, 'square', 113, at, 0.06, gain * 0.1, 0.002);
}

/** A hoof on packed snow, played on a temple block. */
const hoof = (band: Band, pitch: number, at: number, gain: number): void =>
  note(band, 'sine', pitch, at, 0.07, gain, 0.002);

/** A glockenspiel: a bar of steel that rings high and clear, its overtone gone at once. */
function glockenspiel(band: Band, pitch: number, at: number, duration: number, gain: number): void {
  note(band, 'sine', pitch + 12, at, Math.max(0.45, duration), gain, 0.002);
  note(band, 'sine', pitch + 29.6, at, 0.12, gain * 0.35, 0.002);
}

/** An alphorn: a round, woody tone that takes its time to speak and leans into the note. */
const alphorn = (band: Band, pitch: number, from: number, at: number, duration: number, gain: number): void =>
  glide(band, 'sawtooth', pitch, from, at, duration, gain, {
    glide: 0.05,
    vibratoHz: 4.4,
    vibratoCents: 9,
    attack: 0.06,
    lowpass: 1150,
  });

/** A pick on the rock: a hard click, a short ring of steel, a few crumbs after it. */
function pickaxe(band: Band, at: number, gain: number): void {
  hiss(band, at, 'bandpass', 3100, 2.4, gain, 0.035);
  note(band, 'sine', 98.4, at, 0.22, gain * 0.3, 0.001);
  note(band, 'sine', 105.1, at, 0.12, gain * 0.16, 0.001);
  hiss(band, at + 0.05, 'bandpass', 1300, 1.4, gain * 0.3, 0.09);
}

/** A harmonica: reeds that bend up into the note, breath around them. */
function harmonica(band: Band, pitch: number, from: number, at: number, duration: number, gain: number): void {
  glide(band, 'square', pitch, from, at, duration, gain, {
    glide: 0.08,
    vibratoHz: 5.6,
    vibratoCents: 22,
    attack: 0.03,
    lowpass: 2100,
  });
  note(band, 'sawtooth', pitch, at, duration * 0.9, gain * 0.5, 0.04, 9, 2600);
  hiss(band, at, 'bandpass', 2400, 1.5, gain * 0.5, 0.1, 0.02);
}

/** A banjo: a bright pluck on a skin, gone almost at once. */
function banjo(band: Band, pitch: number, at: number, gain: number): void {
  note(band, 'sawtooth', pitch, at, 0.17, gain, 0.001, 0, 3600);
  note(band, 'triangle', pitch, at, 0.24, gain * 0.9, 0.001);
  hiss(band, at, 'bandpass', 1900, 2, gain * 0.5, 0.018);
}

/** A mandolin pick: a bright saw that fades fast; `detune` tells the two strings of the course apart. */
const mandolin = (band: Band, pitch: number, at: number, gain: number, detune: number): void =>
  note(band, 'sawtooth', pitch, at, 0.2, gain, 0.002, detune, 3400);

/** The tammorra: the boom of its skin on the beats, the rattle of its tin jingles on every stroke. */
function tammorra(band: Band, at: number, gain: number, boom: boolean): void {
  if (boom) thump(band, at, gain, 92, 54, 0.22);
  hiss(band, at, 'bandpass', 6200, 1.4, gain * (boom ? 0.22 : 0.12), boom ? 0.12 : 0.07);
}

/** Castanets: a dry, woody click. */
const castanet = (band: Band, at: number, gain: number): void => hiss(band, at, 'bandpass', 2700, 5, gain, 0.03);

/** A firecracker down the street: a sharp crack over a short thud. */
function firecracker(band: Band, at: number, gain: number): void {
  hiss(band, at, 'bandpass', 1300, 0.8, gain, 0.07);
  thump(band, at, gain * 0.8, 220, 70, 0.09);
}

/**
 * The chord tone a third or a sixth below `pitch` (a fourth or a fifth when the
 * chord has neither): the part of the second mandolin.
 */
function harmonyBelow(c: Chord, pitch: number): number {
  const classes = new Set([c.bass, ...c.tones].map((p) => p % 12));
  for (const gap of [3, 4, 8, 9, 5, 7]) {
    if (classes.has((pitch - gap) % 12)) return pitch - gap;
  }
  return pitch - 12;
}

/** The lead pitch that sounds just before `step` of bar `barIndex` (from the earlier bars too), or null. */
function previousPitch(def: TrackDef, barIndex: number, step: number): number | null {
  for (let b = 0; b < def.bars.length; b++) {
    const index = (barIndex - b + def.bars.length) % def.bars.length;
    const lead = def.bars[index]!.lead;
    const from = b === 0 ? step - 1 : lead.length - 1;
    if (from < 0) continue;
    const pitch = soundingPitch(lead, from);
    if (pitch !== null) return pitch;
  }
  return null;
}

/** How many steps the lead note starting at `step` rings (until the next note, at most `most` steps). */
function heldSteps(lead: readonly (number | null)[], step: number, most = 3): number {
  let held = 1;
  while (held < most && step + held < lead.length && lead[step + held] === null) held += 1;
  return held;
}

/** The lead note sounding at `step`: the one starting there, or the last one started earlier in the bar. */
function soundingPitch(lead: readonly (number | null)[], step: number): number | null {
  for (let i = step; i >= 0; i--) {
    const pitch = lead[i];
    if (pitch !== null && pitch !== undefined) return pitch;
  }
  return null;
}

/** Where a step falls: its bar, its place in the bar, and which pass of the loop. */
interface StepPlace {
  barIndex: number;
  step: number;
  secondPass: boolean;
  /** In the first half of the bars. */
  firstHalf: boolean;
}

/** Schedules everything that sounds on one step of a track, at audio time `at`. */
export function scheduleStep(band: Band, def: TrackDef, index: number, at: number): void {
  const barIndex = Math.floor(index / def.stepsPerBar) % def.bars.length;
  const place: StepPlace = {
    barIndex,
    step: index % def.stepsPerBar,
    secondPass: Math.floor(index / totalSteps(def)) % 2 === 1,
    firstHalf: barIndex < def.bars.length / 2,
  };
  switch (def.style) {
    case 'evening':
    case 'dance':
      scheduleVillage(band, def, place, at);
      return;
    case 'graveyard':
      scheduleGraveyard(band, def, place, at);
      return;
    case 'waltz':
      scheduleWaltz(band, def, place, at);
      return;
    case 'tarantella':
      scheduleTarantella(band, def, place, at);
      return;
    case 'fairy':
      scheduleFairy(band, def, place, at);
      return;
    case 'sleigh':
      scheduleSleigh(band, def, place, at);
      return;
    case 'worksong':
      scheduleWorksong(band, def, place, at);
      return;
    case 'desert':
      scheduleDesert(band, def, place, at);
      return;
    case 'space':
      scheduleSpace(band, def, place, at);
      return;
    case 'csardas':
      scheduleCsardas(band, def, place, at);
      return;
    case 'machine':
      scheduleMachine(band, def, place, at);
      return;
  }
}

/** The tracks of the festival: the menu's evening and the dance of the battle. */
function scheduleVillage(band: Band, def: TrackDef, place: StepPlace, at: number): void {
  const { barIndex, step, secondPass } = place;
  const { chord: c, lead } = def.bars[barIndex]!;
  const t = def.transpose;
  const s = def.stepSeconds;
  const leadPitch = lead[step] ?? null;

  if (def.style === 'evening') {
    if (step === 0) bassNote(band, c.bass + t, at, s * 4, 0.2);
    if (step === 4) bassNote(band, c.bass + 7 + t, at, s * 3, 0.12);
    const pattern = barIndex % 2 === 0 ? [0, 1, 2, 1, 0, 2, 1, 2] : [0, 2, 1, 2, 0, 1, 2, 1];
    pluck(band, c.tones[pattern[step]!]! + 12 + t, at, 0.06, 0.3);
    if (leadPitch !== null) bell(band, leadPitch + t, at, s * heldSteps(lead, step) * 1.6, 0.11);
    if (step === 2 || step === 6) shaker(band, at, 0.012, 0.06);
    return;
  }

  // 'dance': bass on the two beats, strings on the off-steps, reed lead, tambourine.
  if (step === 0) bassNote(band, c.bass + t, at, s * 2.4, 0.26);
  if (step === 3) bassNote(band, c.bass + (barIndex % 2 === 0 ? 7 : 0) + t, at, s * 2.2, 0.2);
  if (step === 1 || step === 4) pluck(band, c.tones[1]! + t, at, 0.07);
  if (step === 2 || step === 5) {
    pluck(band, c.tones[2]! + t, at, 0.06);
    pluck(band, c.tones[0]! + 12 + t, at, 0.04);
  }
  const firstHalf = barIndex < def.bars.length / 2;
  if (secondPass && firstHalf) {
    // Second pass, first half: a mandolin tremolo an octave up takes the tune.
    const pitch = soundingPitch(lead, step);
    if (pitch !== null) pluck(band, pitch + 12 + t, at, 0.05, s * 0.9);
  } else if (leadPitch !== null) {
    const duration = s * heldSteps(lead, step) * 0.94;
    reed(band, leadPitch + t, at, duration, 0.052);
    if (def.drive >= 1 || secondPass) note(band, 'triangle', leadPitch + 12 + t, at, duration * 0.7, 0.03, 0.01);
  }
  if (step === 0) drum(band, at, 0.22 + 0.1 * def.drive);
  if (step === 3 && def.drive >= 1) drum(band, at, 0.2);
  shaker(band, at, (step % 3 === 0 ? 0.05 : 0.02) * (0.5 + def.drive), step % 3 === 0 ? 0.07 : 0.035);
}

/**
 * Cimitero. A dark organ holds the chord through the bar over a pedal bass; a
 * bell tolls; a heartbeat thumps (lub-dub, twice a bar); a low ostinato creaks
 * through the chord; a theremin sings the tune, sliding from note to note. On
 * the second pass a music box an octave up takes the first half of the tune, and
 * the theremin comes back with a ghostly shadow an octave down.
 */
function scheduleGraveyard(band: Band, def: TrackDef, place: StepPlace, at: number): void {
  const { barIndex, step, secondPass, firstHalf } = place;
  const { chord: c, lead } = def.bars[barIndex]!;
  const t = def.transpose;
  const s = def.stepSeconds;
  const barSeconds = s * def.stepsPerBar;
  const leadPitch = lead[step] ?? null;

  if (step === 0) {
    for (const tone of c.tones) note(band, 'square', tone + t, at, barSeconds * 0.98, 0.014, 0.25, 0, 850);
    note(band, 'sine', c.bass + t, at, barSeconds * 0.98, 0.15, 0.08);
    if (barIndex % 2 === 0 || secondPass) toll(band, c.bass + 24 + t, at, 0.06);
  } else {
    const pattern = [0, 1, 2, 1, 0, 2, 1, 2];
    pluck(band, c.tones[pattern[step]!]! + t, at, 0.04, 0.55);
  }
  if (step === 0 || step === 4) thump(band, at, 0.34, 72, 40, 0.18);
  if (step === 1 || step === 5) thump(band, at, 0.2, 64, 38, 0.13);
  if (step === 6 && barIndex % 4 === 3) hiss(band, at, 'bandpass', 650, 3, 0.03, s * 4, 0.5);

  if (leadPitch === null) return;
  const held = heldSteps(lead, step, 6);
  if (secondPass && firstHalf) {
    bell(band, leadPitch + 12 + t, at, s * held * 1.4, 0.06);
    return;
  }
  const from = previousPitch(def, barIndex, step) ?? leadPitch;
  glide(band, 'sine', leadPitch + t, from + t, at, s * held * 1.05, 0.1, {
    glide: 0.09,
    vibratoHz: 5.5,
    vibratoCents: 24,
    attack: 0.06,
  });
  if (secondPass) note(band, 'triangle', leadPitch - 12 + t, at, s * held, 0.035, 0.08);
}

/**
 * Villa, a waltz in 3/4. A plucked bass falls on the first beat and the
 * harpsichord answers on the other two, running through the chord in between; a
 * grandfather clock ticks on every beat and chimes at the end of the phrases; now
 * and then the wind blows through a broken pane. A celesta plays the first half
 * of the tune, a choir of ghosts sings the second in two parts. On the second pass
 * the harpsichord takes the first half with a trill on the long notes, over the
 * choir humming the chord, the celesta joins the choir in the second, and a door
 * creaks on the last bar.
 */
function scheduleWaltz(band: Band, def: TrackDef, place: StepPlace, at: number): void {
  const { barIndex, step, secondPass, firstHalf } = place;
  const { chord: c, lead } = def.bars[barIndex]!;
  const t = def.transpose;
  const s = def.stepSeconds;
  const leadPitch = lead[step] ?? null;

  if (step === 0) {
    bassNote(band, c.bass + t, at, s * 2.6, 0.24);
    if (barIndex % 2 === 0) thump(band, at, 0.16, 84, 48, 0.2);
    if (barIndex % 8 === 7) toll(band, c.bass + 24 + t, at, 0.05);
    if (barIndex % 4 === 2) hiss(band, at, 'bandpass', 520, 3, 0.035, s * 8, s * 3);
  }
  if (step === 2 || step === 4) {
    for (const tone of [c.tones[1], c.tones[2]]) note(band, 'sawtooth', tone + t, at, 0.24, 0.03, 0.002, 0, 3600);
  } else if (step % 2 === 1) {
    harpsichord(band, c.tones[(step >> 1) % 3]! + 12 + t, at, 0.02);
  }
  // Tick, tock: the pendulum swings on across the bars.
  if (step % 2 === 0) {
    const tock = (barIndex * 3 + step / 2) % 2 === 1;
    hiss(band, at, 'bandpass', tock ? 1500 : 2300, 9, tock ? 0.16 : 0.2, 0.035);
  }
  if (secondPass && barIndex === def.bars.length - 1 && step === 1) {
    const creak = { glide: s * 4, vibratoHz: 19, vibratoCents: 110, attack: 0.25, lowpass: 1100 };
    glide(band, 'sawtooth', 57, 45, at, s * 5, 0.03, creak);
  }

  if (secondPass && firstHalf) {
    if (step === 0) {
      for (const tone of [c.tones[0], c.tones[2]]) ghostVoice(band, tone + t, tone + t, at, s * 6, 0.03);
    }
    const pitch = soundingPitch(lead, step);
    if (pitch === null) return;
    // A long note does not ring on a harpsichord: it trills with the note above.
    if (leadPitch !== null) harpsichord(band, pitch + t, at, 0.06);
    else if (heldSteps(lead, step - 1, 2) > 1 && step >= 2) harpsichord(band, pitch + (step % 2) + t, at, 0.034, 0.2);
    return;
  }
  if (leadPitch === null) return;
  const held = heldSteps(lead, step, 6);
  if (firstHalf || secondPass) celesta(band, leadPitch + 12 + t, at, s * held * 1.5, firstHalf ? 0.08 : 0.05);
  if (firstHalf) return;
  const from = previousPitch(def, barIndex, step) ?? leadPitch;
  ghostVoice(band, leadPitch + t, from + t, at, s * held * 1.1, 0.075);
  if (!secondPass) {
    const low = harmonyBelow(c, leadPitch) + t;
    ghostVoice(band, low, low, at, s * held * 1.1, 0.045);
  }
}

/**
 * Napoli, a tarantella in 6/8. The organetto pumps its bass on the two beats
 * (the root, then the fifth every other bar) and a short chord after each; the
 * tammorra booms on the beats and rattles its jingles on every eighth; from the
 * major half on, castanets click in between; the mandolin plays the tune,
 * picking the quick notes and trembling on the long ones; firecrackers go off at
 * the end of every phrase. On the second pass the organetto takes the first half
 * of the tune while the mandolin picks the chord, two mandolins play the second
 * half in thirds and sixths, and the last bar sends a rocket whistling up.
 */
function scheduleTarantella(band: Band, def: TrackDef, place: StepPlace, at: number): void {
  const { barIndex, step, secondPass, firstHalf } = place;
  const { chord: c, lead } = def.bars[barIndex]!;
  const t = def.transpose;
  const s = def.stepSeconds;
  const leadPitch = lead[step] ?? null;

  if (step === 0 || step === 3) {
    const fifth = step === 3 && barIndex % 2 === 0 ? 7 : 0;
    note(band, 'sawtooth', c.bass + fifth + t, at, s * 1.7, 0.16, 0.008, 0, 520);
  }
  if (step === 2 || step === 5) {
    for (const tone of c.tones) note(band, 'sawtooth', tone + t, at, s * 0.9, 0.03, 0.006, 0, 1500);
  }
  tammorra(band, at, step === 0 ? 0.24 + 0.08 * def.drive : 0.2, step === 0 || step === 3);
  if (secondPass || !firstHalf) {
    if (step === 1 || step === 2 || step === 4) castanet(band, at, 0.1);
    if (step === 5) {
      castanet(band, at, 0.08);
      castanet(band, at + s / 2, 0.12);
    }
  }
  if (barIndex % 8 === 7 && (step === 3 || step === 4)) firecracker(band, at, step === 3 ? 0.12 : 0.16);
  if (secondPass && barIndex === def.bars.length - 1 && step === 0) {
    glide(band, 'sine', 100, 84, at, s * 5, 0.03, { glide: s * 4.5, vibratoHz: 9, vibratoCents: 30, attack: 0.05 });
  }

  const pitch = soundingPitch(lead, step);
  if (pitch === null) return;
  if (secondPass && firstHalf) {
    if (leadPitch !== null) reed(band, leadPitch + t, at, s * heldSteps(lead, step, 6) * 0.94, 0.05);
    const order = [0, 1, 2, 1, 2, 1];
    mandolin(band, c.tones[order[step]!]! + 12 + t, at, 0.035, step % 2 === 0 ? -6 : 6);
    return;
  }
  // A quick note gets one pick; a note that rings on is picked again and again (tremolo).
  const picks = leadPitch === null || lead[step + 1] === null ? 2 : 1;
  for (let k = 0; k < picks; k++) {
    const when = at + (k * s) / 2;
    const gain = leadPitch !== null && k === 0 ? 0.075 : 0.05;
    const detune = k % 2 === 0 ? -6 : 6;
    mandolin(band, pitch + t, when, gain, detune);
    if (secondPass) mandolin(band, harmonyBelow(c, pitch) + t, when, gain * 0.6, -detune);
  }
}

/**
 * Fiaba, in 3/4. A harp runs up the chord over two octaves (down, on the second
 * pass) and lets it ring; a soft tabor marks the bar; a recorder plays the tune;
 * a music box sparkles every other bar, and takes the first half of the tune on
 * the second pass, while a lute doubles the second half an octave down.
 */
function scheduleFairy(band: Band, def: TrackDef, place: StepPlace, at: number): void {
  const { barIndex, step, secondPass, firstHalf } = place;
  const { chord: c, lead } = def.bars[barIndex]!;
  const t = def.transpose;
  const s = def.stepSeconds;
  const leadPitch = lead[step] ?? null;

  if (step === 0) bassNote(band, c.bass + t, at, s * 3, 0.17);
  if (step === 3) bassNote(band, c.bass + 7 + t, at, s * 2.5, 0.1);
  const harp = [c.bass + 12, c.tones[0], c.tones[1], c.tones[2], c.tones[0] + 12, c.tones[1] + 12];
  const harpPitch = harp[secondPass ? harp.length - 1 - (step % harp.length) : step % harp.length]!;
  pluck(band, harpPitch + t, at, 0.055, 0.9);
  if (step === 0) {
    thump(band, at, 0.16, 210, 120, 0.09);
    hiss(band, at, 'bandpass', 1500, 1, 0.05, 0.06);
  }
  if (step === 3 || (step === 5 && secondPass)) thump(band, at, step === 3 ? 0.08 : 0.05, 230, 130, 0.07);
  if (step === 0 && barIndex % 2 === 1) bell(band, c.tones[2] + 24 + t, at, s * 4, 0.03);

  if (leadPitch === null) return;
  const held = heldSteps(lead, step, 5);
  if (secondPass && firstHalf) {
    bell(band, leadPitch + 12 + t, at, s * held * 1.6, 0.07);
    return;
  }
  recorder(band, leadPitch + t, at, s * held * 0.95, 0.09);
  if (secondPass) pluck(band, leadPitch - 12 + t, at, 0.04, s * held);
}

/**
 * Montagna, a sleigh ride. The bells of the horse shake on every eighth, louder on
 * the beats, and its hooves go clip-clop under them; a double bass and an accordion
 * play oom-pah. The first half is a glockenspiel's; in the second an alphorn sings
 * and the valley answers, softer, three eighths later, over chords the accordion
 * holds. On the second pass the accordion takes the first tune with a second voice
 * below and a whip cracks at the head of the phrases, while the glockenspiel rings
 * through the chords of the alphorn's half.
 */
function scheduleSleigh(band: Band, def: TrackDef, place: StepPlace, at: number): void {
  const { barIndex, step, secondPass, firstHalf } = place;
  const { chord: c, lead } = def.bars[barIndex]!;
  const t = def.transpose;
  const s = def.stepSeconds;
  const leadPitch = lead[step] ?? null;
  const beat = step % 2 === 0;

  sleighBells(band, at, step % 4 === 0 ? 0.13 : beat ? 0.09 : 0.05);
  if (step % 4 !== 1) hoof(band, (beat ? 76 : 71) + t, at, beat ? 0.07 : 0.045);
  if (step % 4 === 0) {
    bassNote(band, c.bass + (step === 4 ? 7 : 0) + t, at, s * 2.4, step === 0 ? 0.24 : 0.17);
    if (step === 0) thump(band, at, 0.16 + 0.08 * def.drive, 104, 50, 0.16);
  }
  if (secondPass && firstHalf && step === 0 && barIndex % 4 === 0) hiss(band, at, 'highpass', 2600, 0.8, 0.16, 0.05);

  if (firstHalf) {
    if (step % 4 === 2)
      for (const tone of c.tones) note(band, 'sawtooth', tone + t, at, s * 1.1, 0.022, 0.012, 5, 1900);
    if (leadPitch === null) return;
    const duration = s * heldSteps(lead, step, 5);
    if (!secondPass) {
      glockenspiel(band, leadPitch + t, at, duration * 1.7, 0.085);
      return;
    }
    reed(band, leadPitch + t, at, duration * 0.98, 0.05);
    note(band, 'sawtooth', harmonyBelow(c, leadPitch) + t, at, duration * 0.98, 0.032, 0.015, 6, 1900);
    return;
  }

  // The accordion holds the chord, swelling, half a bar at a time.
  if (step % 4 === 0) for (const tone of c.tones) note(band, 'sawtooth', tone + t, at, s * 4.1, 0.017, 0.12, -6, 1300);
  if (secondPass && !beat) glockenspiel(band, c.tones[((step - 1) / 2 + barIndex) % 3]! + 12 + t, at, s * 2, 0.032);
  if (leadPitch === null) return;
  const duration = s * heldSteps(lead, step, 7) * 1.05;
  const from = (previousPitch(def, barIndex, step) ?? leadPitch) + t;
  // The horn leans into its note from a little below or above, wherever it comes from.
  const lean = leadPitch + t + Math.max(-1.5, Math.min(1.5, from - leadPitch - t));
  alphorn(band, leadPitch + t, lean, at, duration, 0.105);
  alphorn(band, leadPitch + t, leadPitch + t, at + s * 3, duration, 0.024);
}

/**
 * Miniera, a work song. Boots stamp on the beats and the picks fall on the off-beats,
 * the last one of the bar a little late; a double bass walks under them. A harmonica
 * calls the first half; in the second a banjo runs away with the tune over
 * held chords. On the second pass the banjo rolls under the call and the gang
 * hums along, and a reed follows the run a third below.
 */
function scheduleWorksong(band: Band, def: TrackDef, place: StepPlace, at: number): void {
  const { barIndex, step, secondPass, firstHalf } = place;
  const { chord: c, lead } = def.bars[barIndex]!;
  const t = def.transpose;
  const s = def.stepSeconds;
  const leadPitch = lead[step] ?? null;

  if (step % 4 === 0) {
    thump(band, at, 0.2 + 0.1 * def.drive, 96, 44, 0.2);
    hiss(band, at, 'lowpass', 420, 0.8, 0.1, 0.09);
    bassNote(band, c.bass + (step === 4 ? 7 : 0) + t, at, s * 2.6, step === 0 ? 0.24 : 0.17);
  }
  if (step === 7) bassNote(band, c.bass + (barIndex % 2 === 0 ? 10 : 5) + t, at, s * 0.9, 0.11);
  if (step === 2) pickaxe(band, at, 0.15);
  if (step === 6) pickaxe(band, at + s * 0.06, 0.19);
  if (step % 2 === 1) shaker(band, at, 0.022, 0.05);

  if (firstHalf) {
    if (secondPass) {
      const roll = [0, 2, 1, 3, 0, 2, 3, 1][step]!;
      banjo(band, (roll === 3 ? c.tones[0] + 12 : c.tones[roll]!) + 12 + t, at, 0.026);
      if (step === 0)
        for (const tone of [c.tones[0], c.tones[2]])
          note(band, 'triangle', tone - 12 + t, at, s * 7.6, 0.05, 0.14, 0, 620);
    } else if (step % 4 === 2) {
      for (const tone of c.tones) pluck(band, tone + t, at, 0.034, 0.14);
    }
    if (leadPitch === null) return;
    const from = previousPitch(def, barIndex, step) ?? leadPitch;
    // It bends into the note from a tone away at most.
    const bend = leadPitch + Math.max(-2, Math.min(2, from - leadPitch));
    harmonica(band, leadPitch + t, bend + t, at, s * heldSteps(lead, step, 6) * 0.98, 0.05);
    return;
  }

  if (step % 4 === 0) for (const tone of c.tones) note(band, 'square', tone + t, at, s * 3.8, 0.012, 0.05, 6, 1500);
  if (leadPitch === null) return;
  banjo(band, leadPitch + t, at, 0.075);
  if (secondPass) {
    const third = harmonyBelow(c, leadPitch) + t;
    note(band, 'sawtooth', third, at, s * heldSteps(lead, step, 3) * 0.95, 0.026, 0.02, 7, 2100);
  }
}

/** The drone of the desert: E2. */
const DRONE = midi('E2');

/**
 * Deserto. A drone on E and B under everything; the darbuka plays maqsum (doum,
 * tek, -, tek, doum, -, tek, -) with soft "ka" strokes in the gaps; an oud picks
 * the chord in those gaps; a ney sings the tune, breathy, sliding into each note.
 * On the second pass the oud takes the first half of the tune in tremolo and a
 * riq's jingles join.
 */
function scheduleDesert(band: Band, def: TrackDef, place: StepPlace, at: number): void {
  const { barIndex, step, secondPass, firstHalf } = place;
  const { chord: c, lead } = def.bars[barIndex]!;
  const t = def.transpose;
  const s = def.stepSeconds;
  const barSeconds = s * def.stepsPerBar;
  const leadPitch = lead[step] ?? null;

  if (step === 0) {
    note(band, 'sawtooth', DRONE + t, at, barSeconds * 1.02, 0.05, 0.15, -4, 420);
    note(band, 'sawtooth', DRONE + 7 + t, at, barSeconds * 1.02, 0.03, 0.15, 4, 420);
    bassNote(band, c.bass + t, at, s * 3, 0.16);
  }
  if (step === 0 || step === 4) {
    thump(band, at, step === 0 ? 0.34 : 0.27, 98, 55, 0.24);
  } else if (step === 1 || step === 3 || step === 6) {
    hiss(band, at, 'bandpass', 3200, 2, 0.12, 0.05);
    note(band, 'triangle', 79 + t, at, 0.03, 0.035, 0.002);
  } else {
    hiss(band, at, 'bandpass', 2400, 2, 0.045, 0.035);
    oud(band, c.tones[(step + barIndex) % 3]! + t, at, 0.05);
  }
  if (secondPass && step % 2 === 1) hiss(band, at, 'highpass', 7200, 0.8, 0.025, 0.09);

  if (secondPass && firstHalf) {
    const pitch = soundingPitch(lead, step);
    if (pitch !== null) oud(band, pitch + t, at, 0.06);
    return;
  }
  if (leadPitch === null) return;
  const held = heldSteps(lead, step, 6);
  const from = previousPitch(def, barIndex, step) ?? leadPitch;
  const duration = s * held * 1.0;
  glide(band, 'triangle', leadPitch + t, from + t, at, duration, 0.08, {
    glide: 0.07,
    vibratoHz: 4.5,
    vibratoCents: 20,
    attack: 0.05,
    lowpass: 2600,
  });
  hiss(band, at, 'bandpass', midiToHz(leadPitch + t), 6, 0.03, duration, 0.05);
}

/**
 * Astronave. A sawtooth bass pulses on every other step, root and octave; a
 * warbling arpeggio runs through the chord high up; the console bleeps in a fixed
 * pattern; soft hats tick; a theremin glides through the tune. On the second
 * pass a hollow square voice with a fifth takes the first half of the tune.
 */
function scheduleSpace(band: Band, def: TrackDef, place: StepPlace, at: number): void {
  const { barIndex, step, secondPass, firstHalf } = place;
  const { chord: c, lead } = def.bars[barIndex]!;
  const t = def.transpose;
  const s = def.stepSeconds;
  const leadPitch = lead[step] ?? null;

  if (step % 2 === 0) note(band, 'sawtooth', c.bass + (step % 4 === 2 ? 12 : 0) + t, at, s * 1.6, 0.14, 0.01, 0, 560);
  const order = [0, 1, 2, 3, 2, 1, 0, 1];
  const slot = order[step % order.length]!;
  const arp = (slot === 3 ? c.tones[0] + 12 : c.tones[slot]!) + 12 + t;
  glide(band, 'triangle', arp, arp, at, s * 0.9, 0.042, {
    glide: 0.005,
    vibratoHz: 14,
    vibratoCents: 35,
    attack: 0.005,
  });
  if ((barIndex * 5 + step * 3) % 7 === 0) {
    const bleeps = [88, 91, 93, 95, 98];
    note(band, 'square', bleeps[(barIndex + step) % bleeps.length]! + t, at, 0.05, 0.018, 0.002);
  }
  if (step % 2 === 1) hiss(band, at, 'highpass', 7500, 0.7, 0.02, 0.04);

  if (leadPitch === null) return;
  const held = heldSteps(lead, step, 6);
  const duration = s * held * 1.0;
  if (secondPass && firstHalf) {
    note(band, 'square', leadPitch + t, at, duration, 0.035, 0.02, 0, 1800);
    note(band, 'sine', leadPitch + 7 + t, at, duration, 0.03, 0.02, 6);
    return;
  }
  const from = previousPitch(def, barIndex, step) ?? leadPitch;
  glide(band, 'sine', leadPitch + t, from + t, at, duration, 0.13, {
    glide: 0.16,
    vibratoHz: 6.5,
    vibratoCents: 28,
    attack: 0.04,
  });
}

/**
 * Castello, a csárdás. The slow half belongs to the organ, which holds the chord over
 * its pedals while a violin weeps the tune, a cimbalom rolls through the chord and a
 * bell tolls every four bars. In the fast half a double bass walks on the beats, the
 * organ answers in short chords off them, the cimbalom hammers in between and the
 * violin runs; bats squeak at the end of the phrases. On the second pass the organ
 * takes the tune of the slow half with both hands, and in the fast one two violins
 * play in thirds and sixths over a stamping drum.
 */
function scheduleCsardas(band: Band, def: TrackDef, place: StepPlace, at: number): void {
  const { barIndex, step, secondPass, firstHalf } = place;
  const { chord: c, lead } = def.bars[barIndex]!;
  const t = def.transpose;
  const s = def.stepSeconds;
  const barSeconds = s * def.stepsPerBar;
  const leadPitch = lead[step] ?? null;
  const from = (previousPitch(def, barIndex, step) ?? leadPitch ?? 0) + t;

  if (barIndex % 8 === 7 && step >= 5) {
    // Bats under the vault: two chirps, a third one higher.
    note(band, 'sine', 101 + (step % 2) * 3 + (step === 7 ? 4 : 0) + t, at, 0.06, 0.02, 0.012);
  }

  if (firstHalf) {
    if (step === 0) {
      for (const tone of c.tones) pipe(band, tone + t, at, barSeconds * 0.98, 0.012, false);
      pipe(band, c.bass + t, at, barSeconds * 0.98, 0.024);
      if (barIndex % 4 === 0) toll(band, c.bass + 24 + t, at, 0.05);
      thump(band, at, 0.2, 76, 42, 0.24);
    } else {
      const roll = [0, 0, 1, 2, 0, 1, 2, 1];
      cimbalom(band, c.tones[roll[step]!]! + (step >= 4 ? 12 : 0) + t, at, step % 2 === 0 ? 0.045 : 0.032);
    }
    if (leadPitch === null) return;
    const duration = s * heldSteps(lead, step, 8) * 1.02;
    if (secondPass) {
      pipe(band, leadPitch + t, at, duration, 0.027, step !== 0);
      if (step !== 0) pipe(band, harmonyBelow(c, leadPitch) + t, at, duration, 0.014, false);
      return;
    }
    violin(band, leadPitch + t, from, at, duration, 0.07);
    return;
  }

  if (step % 2 === 0) {
    const fifth = step === 4 ? 7 : 0;
    bassNote(band, c.bass + fifth + t, at, s * 1.5, step === 0 ? 0.26 : 0.19);
    if (secondPass || step === 0) thump(band, at, step === 0 ? 0.24 : 0.14, 110, 52, 0.15);
  } else {
    for (const tone of [c.tones[1], c.tones[2]]) pipe(band, tone + t, at, s * 0.55, 0.02, false);
    hiss(band, at, 'bandpass', 3000, 2, 0.05 + 0.03 * def.drive, 0.04);
  }
  const run = [0, 2, 1, 2, 0, 2, 1, 2];
  cimbalom(band, c.tones[run[step]!]! + 12 + t, at + s / 2, 0.034, 0.22);
  if (leadPitch === null) return;
  const duration = s * heldSteps(lead, step, 4) * 0.92;
  violin(band, leadPitch + t, from, at, duration, 0.066);
  if (secondPass) violin(band, harmonyBelow(c, leadPitch) + t, from, at, duration, 0.036);
}

/**
 * Laboratorio, electro in sixteenths. Kick on every beat, claps on two and four,
 * closed hats on the off-sixteenths and open ones on the off-eighths; a square
 * bass bounces between the root, its octave and its fifth; a square arpeggiator
 * runs up and down the chord; two detuned squares play the chiptune lead. On the
 * second pass the arpeggiator comes forward and the first half of the tune turns
 * into short sawtooth stabs.
 */
function scheduleMachine(band: Band, def: TrackDef, place: StepPlace, at: number): void {
  const { barIndex, step, secondPass, firstHalf } = place;
  const { chord: c, lead } = def.bars[barIndex]!;
  const t = def.transpose;
  const s = def.stepSeconds;
  const leadPitch = lead[step] ?? null;

  if (step % 4 === 0) thump(band, at, 0.3 + 0.04 * def.drive, 160, 42, 0.2);
  if (step === 4 || step === 12) {
    hiss(band, at, 'bandpass', 1500, 1.2, 0.13, 0.12);
    hiss(band, at, 'highpass', 4200, 0.7, 0.05, 0.05);
  }
  if (step % 2 === 1) hiss(band, at, 'highpass', 8500, 0.7, 0.024, 0.03);
  if (step % 4 === 2) hiss(band, at, 'highpass', 7000, 0.7, 0.028, 0.12);
  const bounce = [0, 0, 12, 0, 0, 12, 0, 7, 0, 0, 12, 0, 0, 12, 7, 12];
  note(band, 'square', c.bass + bounce[step % bounce.length]! + t, at, s * 0.8, 0.06, 0.003, 0, 700);
  const order = [0, 1, 2, 3, 2, 1, 0, 1, 2, 3, 2, 1, 0, 1, 2, 3];
  const slot = order[step % order.length]!;
  const arp = (slot === 3 ? c.tones[0] + 12 : c.tones[slot]!) + 12 + t;
  const featured = secondPass && firstHalf;
  note(band, 'square', arp, at, s * 0.7, featured ? 0.045 : 0.022, 0.002, 0, 3000);

  if (leadPitch === null) return;
  if (featured) {
    note(band, 'sawtooth', leadPitch + t, at, s * 1.5, 0.04, 0.003, 0, 1800);
    return;
  }
  const duration = s * heldSteps(lead, step, 8) * 0.92;
  note(band, 'square', leadPitch + t, at, duration, 0.032, 0.005, -6, 2600);
  note(band, 'square', leadPitch + t, at, duration, 0.032, 0.005, 6, 2600);
  if (secondPass) note(band, 'triangle', leadPitch - 12 + t, at, duration, 0.04, 0.005);
}

// ───────────────────────────── player ─────────────────────────────

const LOOKAHEAD = 0.3;
const PUMP_MS = 60;
const FADE = 0.6;

interface Playing {
  track: MusicTrack;
  def: TrackDef;
  gain: GainNode;
  step: number;
  nextTime: number;
}

/** Plays one track at a time on a live AudioContext, cross-fading on changes. */
export class MusicPlayer {
  private current: Playing | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly ctx: AudioContext,
    private readonly out: AudioNode,
    private readonly noise: AudioBuffer,
  ) {}

  get track(): MusicTrack | null {
    return this.current?.track ?? null;
  }

  play(track: MusicTrack | null): void {
    if (track === this.track) return;
    this.fadeOutCurrent();
    if (track === null) return;
    const now = this.ctx.currentTime;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + FADE);
    gain.connect(this.out);
    this.current = { track, def: TRACKS[track], gain, step: 0, nextTime: now + 0.08 };
    this.timer ??= setInterval(this.pump, PUMP_MS);
    this.pump();
  }

  stop(): void {
    this.fadeOutCurrent();
    if (this.timer !== null) clearInterval(this.timer);
    this.timer = null;
  }

  private fadeOutCurrent(): void {
    const old = this.current;
    this.current = null;
    if (!old) return;
    const now = this.ctx.currentTime;
    old.gain.gain.cancelScheduledValues(now);
    old.gain.gain.setValueAtTime(old.gain.gain.value, now);
    old.gain.gain.linearRampToValueAtTime(0, now + FADE);
    setTimeout(() => old.gain.disconnect(), (FADE + LOOKAHEAD + 1.5) * 1000);
  }

  private readonly pump = (): void => {
    const playing = this.current;
    if (!playing || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    // After a stall (hidden tab, suspended context) pick the beat up again instead of bursting.
    if (playing.nextTime < now - 0.1) playing.nextTime = now + 0.05;
    const band = { ctx: this.ctx, out: playing.gain, noise: this.noise };
    while (playing.nextTime < now + LOOKAHEAD) {
      scheduleStep(band, playing.def, playing.step, playing.nextTime);
      playing.step = (playing.step + 1) % cycleSteps(playing.def);
      playing.nextTime += playing.def.stepSeconds;
    }
  };
}

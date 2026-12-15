/**
 * Voices on the wire (protocol.ts, "voices"): μ-law, the 8-bit companding of telephone
 * lines (ITU-T G.711). Each sample keeps its sign, a 3-bit exponent and a 4-bit mantissa,
 * so quiet sounds keep their detail and loud ones their range, in one byte instead of two.
 * Plain data and pure functions: the tests run it under Node.
 */
import { VOICE_FRAME_SAMPLES } from '../contracts';
import { VOICE_FORMAT_MULAW, VOICE_PACKET_BYTES } from './protocol';

const BIAS = 0x84;
const CLIP = 32635;

/** A sample in [-1, 1] as a μ-law byte. */
export function mulawEncode(sample: number): number {
  let value = Math.round(Math.max(-1, Math.min(1, sample)) * 32767);
  const sign = value < 0 ? 0x80 : 0;
  if (sign !== 0) value = -value;
  value = Math.min(value, CLIP) + BIAS;
  // The exponent is the position of the highest bit above the 8 lowest.
  let exponent = 7;
  for (let mask = 0x4000; (value & mask) === 0 && exponent > 0; mask >>= 1) exponent -= 1;
  const mantissa = (value >> (exponent + 3)) & 0x0f;
  return ~(sign | (exponent << 4) | mantissa) & 0xff;
}

/** A μ-law byte as a sample in [-1, 1]. */
export function mulawDecode(byte: number): number {
  const code = ~byte & 0xff;
  const exponent = (code >> 4) & 0x07;
  const value = ((((code & 0x0f) << 3) + BIAS) << exponent) - BIAS;
  return ((code & 0x80) !== 0 ? -value : value) / 32768;
}

const DECODED = Float32Array.from({ length: 256 }, (_, byte) => mulawDecode(byte));

/** A frame of this computer's voice as the packet it travels in. */
export function encodeVoice(frame: Float32Array): Uint8Array<ArrayBuffer> {
  const packet = new Uint8Array(VOICE_PACKET_BYTES);
  packet[0] = VOICE_FORMAT_MULAW;
  for (let i = 0; i < VOICE_FRAME_SAMPLES; i++) packet[1 + i] = mulawEncode(frame[i] ?? 0);
  return packet;
}

/** The samples of a voice packet (protocol.ts, parseRelayedVoice) as a frame. */
export function decodeVoice(samples: Uint8Array): Float32Array {
  const frame = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) frame[i] = DECODED[samples[i]!]!;
  return frame;
}

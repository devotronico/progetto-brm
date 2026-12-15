import { describe, expect, it } from 'vitest';
import { VOICE_FRAME_SAMPLES } from '../../src/contracts';
import { VOICE_FORMAT_MULAW, VOICE_PACKET_BYTES } from '../../src/net/protocol';
import { decodeVoice, encodeVoice, mulawDecode, mulawEncode } from '../../src/net/voice';

describe('μ-law', () => {
  it('keeps silence silent and the sign of every sample', () => {
    expect(mulawDecode(mulawEncode(0))).toBe(0);
    for (const sample of [0.001, 0.02, 0.3, 0.75, 1]) {
      expect(mulawDecode(mulawEncode(sample))).toBeGreaterThan(0);
      expect(mulawDecode(mulawEncode(-sample))).toBeCloseTo(-mulawDecode(mulawEncode(sample)), 10);
    }
  });

  it('loses at most a small part of each sample: quiet ones keep their detail', () => {
    for (let step = -1000; step <= 1000; step++) {
      const sample = step / 1000;
      const error = Math.abs(mulawDecode(mulawEncode(sample)) - sample);
      expect(error).toBeLessThanOrEqual(Math.max(0.0005, Math.abs(sample) * 0.035));
    }
  });

  it('rises with the sample through all 256 codes', () => {
    const levels = Array.from({ length: 256 }, (_, byte) => mulawDecode(byte)).sort((a, b) => a - b);
    expect(new Set(levels).size).toBeGreaterThanOrEqual(255);
    expect(mulawEncode(2)).toBe(mulawEncode(1));
    expect(mulawEncode(-2)).toBe(mulawEncode(-1));
  });
});

describe('voice packets', () => {
  it('carry a frame in one byte a sample', () => {
    const frame = Float32Array.from({ length: VOICE_FRAME_SAMPLES }, (_, i) => 0.4 * Math.sin(i / 5));
    const packet = encodeVoice(frame);
    expect(packet).toHaveLength(VOICE_PACKET_BYTES);
    expect(packet[0]).toBe(VOICE_FORMAT_MULAW);
    const back = decodeVoice(packet.subarray(1));
    expect(back).toHaveLength(VOICE_FRAME_SAMPLES);
    let noise = 0;
    let signal = 0;
    frame.forEach((sample, i) => {
      signal += sample * sample;
      noise += (back[i]! - sample) ** 2;
    });
    // Telephone quality: well over 30 dB between the voice and the noise of the coding.
    expect(10 * Math.log10(signal / noise)).toBeGreaterThan(30);
  });
});

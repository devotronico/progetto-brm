import { describe, expect, it } from 'vitest';
import { numbersLikeAndroid, padModel } from '../../src/input/padModels';

describe('pad models', () => {
  it('reads vendor and product from the ids of Chromium, Firefox and Safari', () => {
    const dualSense = { vendor: '054c', product: '0ce6' };
    expect(padModel('DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)')).toEqual(dualSense);
    expect(padModel('Wireless Controller (Vendor: 054C Product: 0CE6)')).toEqual(dualSense);
    expect(padModel('054c-0ce6-DualSense Wireless Controller')).toEqual(dualSense);
    expect(padModel('54c-ce6-DualSense Wireless Controller')).toEqual(dualSense);
  });

  it('finds none in an id without numbers', () => {
    for (const id of ['xinput', 'Xbox 360 Controller (XInput STANDARD GAMEPAD)', 'Xbox Wireless Controller', ''])
      expect(padModel(id)).toBeNull();
  });

  it('knows the pads that number their buttons in the Android order: every 8BitDo, and the listed models of other makers', () => {
    expect(numbersLikeAndroid({ vendor: '2dc8', product: '6101' })).toBe(true);
    expect(numbersLikeAndroid({ vendor: '2dc8', product: '0000' })).toBe(true);
    expect(numbersLikeAndroid({ vendor: '3537', product: '1022' })).toBe(true);
    expect(numbersLikeAndroid({ vendor: '3537', product: '0000' })).toBe(false);
    expect(numbersLikeAndroid({ vendor: '0079', product: '0006' })).toBe(false);
    expect(numbersLikeAndroid({ vendor: '0079', product: '2dc8' })).toBe(false);
  });
});

/**
 * Pads recognised by their USB vendor and product numbers, which browsers put in Gamepad.id.
 */

/** A pad's vendor and product number, 4 lowercase hex digits each. */
export interface PadModel {
  readonly vendor: string;
  readonly product: string;
}

/**
 * Reads the model from a pad id: Chromium writes "… (Vendor: 2dc8 Product: 6101)", Firefox
 * "2dc8-6101-…" and Safari the same without leading zeros. Null for an id without numbers, such as
 * Chromium's XInput pads or Firefox's "xinput".
 */
export function padModel(id: string): PadModel | null {
  const match =
    /Vendor: ([0-9a-f]{4}) Product: ([0-9a-f]{4})/i.exec(id) ?? /^([0-9a-f]{1,4})-([0-9a-f]{1,4})-/i.exec(id);
  if (match === null) return null;
  const hex = (digits: string): string => digits.toLowerCase().padStart(4, '0');
  return { vendor: hex(match[1]!), product: hex(match[2]!) };
}

/** Nintendo: the Switch Pro Controller and the Joy-Con, and the pads that pass for them (8BitDo in Switch mode). */
export const NINTENDO_VENDOR = '057e';

/** 8BitDo: every one of its pads numbers its buttons in the Android order when the browser cannot remap it. */
const ANDROID_ORDER_VENDORS: ReadonlySet<string> = new Set(['2dc8']);

/**
 * Other pads (vendor:product) that number their buttons in the Android order in their D-input or
 * Android mode: A, B, X, Y as 0, 1, 3, 4, Select 10, Start 11. Taken from the Windows entries of
 * SDL_GameControllerDB (github.com/mdqinc/SDL_GameControllerDB) that map them so, leaving out every
 * id that another entry maps the usual way (Select 8, Start 9) and a Bluetooth chip maker's id.
 */
const ANDROID_ORDER_PADS: ReadonlySet<string> = new Set([
  '0079:181c',
  '0079:184f', // TGZ, ZDT Android Controller
  '0111:1431', // SteelSeries Stratus Duo
  '03f0:048d', // HyperX Clutch
  '04b4:2410', // Flydigi Apex
  '04e8:a000', // Samsung EIGP20
  '0502:1309', // Anbernic RG P01
  '05a0:3232', // 8BitDo Zero (old vendor number)
  '05ac:022c',
  '05ac:022d',
  '05ac:033d',
  '05ac:044d',
  '05ac:056b',
  '05ac:061a', // GameSir G3 / G4 / T3, Ipega, GT2a over Bluetooth
  '05fd:262a', // InterAct Hammerhead FX
  '0b05:7905',
  '0b05:7906', // ASUS ROG Kunai 3
  '0f0d:0123',
  '0f0d:0196', // Hori PS4 Controller Light, Horipad Steam
  '1001:0002', // ThundeRobot G30
  '1002:9000', // 8BitDo FC30 Pro (old vendor number)
  '1008:01e5', // Anbernic Game Pad
  '1038:1441', // SteelSeries Nimbus Cloud
  '1080:0009', // 8BitDo F30 Arcade Stick (old vendor number)
  '11c0:5100', // Satechi Controller
  '1235:ab20', // 8BitDo SN30 (old vendor number)
  '1532:0705',
  '1532:0707', // Razer Raiju Mobile
  '1915:7856', // Uniplay U6
  '1949:0402',
  '1949:0403',
  '1949:0409', // Ipega PG9023 / PG9087, Mobapad Chitu HD
  '2002:9000', // 8BitDo NES30 Pro (old vendor number)
  '20bc:5500',
  '20bc:6050', // Betop BFM, Xiaomi XMGP01YM
  '20d6:4026',
  '20d6:4033', // PowerA OPS Controller, OPS Pro Controller
  '24c6:891a',
  '24c6:891b',
  '24c6:892a',
  '24c6:892b', // Moga XP5-X Plus, XP5-A Plus
  '2563:0526',
  '2563:0527',
  '2563:0623',
  '2563:0676', // ShanWan Bluetooth pads
  '2717:3144',
  '2717:5033', // Xiaomi Controller, XMGP01YM
  '2810:0009', // 8BitDo SFC30 (old vendor number)
  '2f24:006e',
  '2f24:0073',
  '2f24:008a', // USB Controller, Mayflash Magic NS, JYS Adapter
  '3537:1007',
  '3537:1022',
  '3537:1046',
  '3537:1094',
  '3537:1116', // GameSir G7 Pro, Tegenaria Lite, X5 Lite, Anbernic RG P01
  '3820:0009', // 8BitDo NES30 Pro (old vendor number)
  '7331:0001', // DualShock 3 copy
]);

/** True for a pad that numbers its buttons in the Android order (see ANDROID_ORDER_PADS). */
export function numbersLikeAndroid(model: PadModel): boolean {
  return ANDROID_ORDER_VENDORS.has(model.vendor) || ANDROID_ORDER_PADS.has(`${model.vendor}:${model.product}`);
}

import type { GraphicsQuality } from '../../contracts';

export interface QualityProfile {
  level: GraphicsQuality;
  /** Upper bound for the device pixel ratio. */
  maxPixelRatio: number;
  /** Real-time shadow map of the key light; when off, blob shadows are drawn instead. */
  shadows: boolean;
  shadowMapSize: number;
  /** Blur radius of the shadow filter, in shadow-map texels. */
  shadowRadius: number;
  /** HDR bloom pass. */
  bloom: boolean;
  /** Multiplier applied to every particle burst. */
  particleScale: number;
  /** Capacity of the additive spark pool / of the smoke pool. */
  maxSparks: number;
  maxSmoke: number;
}

export const QUALITY_PROFILES: Readonly<Record<GraphicsQuality, QualityProfile>> = {
  low: {
    level: 'low',
    maxPixelRatio: 1,
    shadows: false,
    shadowMapSize: 0,
    shadowRadius: 0,
    bloom: false,
    particleScale: 0.5,
    maxSparks: 1400,
    maxSmoke: 260,
  },
  medium: {
    level: 'medium',
    maxPixelRatio: 1.5,
    shadows: true,
    shadowMapSize: 1024,
    shadowRadius: 2.5,
    bloom: false,
    particleScale: 1,
    maxSparks: 2800,
    maxSmoke: 520,
  },
  high: {
    level: 'high',
    maxPixelRatio: 2,
    shadows: true,
    shadowMapSize: 1536,
    shadowRadius: 4,
    bloom: true,
    particleScale: 1.3,
    maxSparks: 3600,
    maxSmoke: 680,
  },
};

/**
 * Festival dressing around the stage: poles carrying strings of warm bulbs,
 * pennant garlands and paper lanterns along the left, far and right sides.
 * Nothing hangs along the near side, where it would come between the camera
 * and the playfield, and nothing here casts a shadow onto it. Themes that are
 * not festive (the worlds of the adventure) get an empty group.
 */
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Points,
  PointsMaterial,
  QuadraticBezierCurve3,
  SphereGeometry,
  TubeGeometry,
  Vector3,
  type Texture,
} from 'three';
import { POINT_SIZE_SCALE } from '../core/camera';
import type { Rng } from '../core/math';
import { ball, cyl, mergeParts, part, shadeVertical, xf } from '../core/model';
import type { ResourceBag } from '../core/resources';
import type { StageLayout, ThemeSpec } from './themeKit';

const POLE_HEIGHT = 2.7;
/** Distance of the poles from the outer walls. */
const POLE_OFFSET = 0.9;
const MAX_SPAN = 5.6;
const BULB_SPACING = 0.52;
const PENNANT_SPACING = 0.4;
const LANTERN_COLORS = [0xff5a4a, 0xffa23c, 0xffd95e, 0xff7fb0];
const CABLE = 0x3a2a3f;

interface Span {
  from: Vector3;
  to: Vector3;
  /** True for the spans along the left and right sides, which run away from the camera. */
  lateral: boolean;
}

const _matrix = new Matrix4();
const _color = new Color();
const _point = new Vector3();

function sagging(from: Vector3, to: Vector3, drop: number, sag: number): QuadraticBezierCurve3 {
  const a = from.clone().setY(from.y - drop);
  const b = to.clone().setY(to.y - drop);
  const mid = a.clone().lerp(b, 0.5);
  mid.y -= sag * 2;
  return new QuadraticBezierCurve3(a, mid, b);
}

export class Festival {
  readonly group = new Group();
  private readonly glow: PointsMaterial | null = null;

  constructor(layout: StageLayout, spec: ThemeSpec, rng: Rng, bag: ResourceBag, softDot: Texture) {
    if (!spec.festive) return;
    const x = layout.halfX + POLE_OFFSET;
    const z = layout.halfZ + POLE_OFFSET;
    const corners = [new Vector3(-x, 0, z), new Vector3(-x, 0, -z), new Vector3(x, 0, -z), new Vector3(x, 0, z)];

    const tops: Vector3[] = [];
    const spans: Span[] = [];
    for (let side = 0; side < 3; side++) {
      const a = corners[side]!;
      const b = corners[side + 1]!;
      const pieces = Math.max(1, Math.ceil(a.distanceTo(b) / MAX_SPAN));
      for (let i = 0; i < pieces; i++) {
        const from = a
          .clone()
          .lerp(b, i / pieces)
          .setY(POLE_HEIGHT);
        if (side === 0 || i > 0) tops.push(from);
        spans.push({
          from,
          to: a
            .clone()
            .lerp(b, (i + 1) / pieces)
            .setY(POLE_HEIGHT),
          lateral: side !== 1,
        });
      }
      tops.push(b.clone().setY(POLE_HEIGHT));
    }

    const solid: BufferGeometry[] = [];
    tops.forEach((top, index) => {
      solid.push(part(cyl(0.15, 0.19, 0.16, 10), 0x6d5a86, xf(top.x, 0.08, top.z)));
      solid.push(part(cyl(0.045, 0.065, POLE_HEIGHT, 8), 0xfff3dc, xf(top.x, POLE_HEIGHT / 2, top.z)));
      for (let band = 0; band < 3; band++) {
        const color = spec.pennants[(band + index) % spec.pennants.length]!;
        solid.push(part(cyl(0.062, 0.068, 0.2, 8), color, xf(top.x, 0.55 + band * 0.62, top.z)));
      }
      solid.push(part(ball(0.1, 10, 8), 0xffc531, xf(top.x, POLE_HEIGHT + 0.06, top.z)));
    });

    const bulbs: { at: Vector3; color: number }[] = [];
    const lanterns: { at: Vector3; color: number }[] = [];
    const flagPositions: number[] = [];
    const flagColors: number[] = [];
    let flagIndex = 0;

    spans.forEach((span, index) => {
      const length = span.from.distanceTo(span.to);
      const lights = sagging(span.from, span.to, 0.1, 0.07 * length);
      solid.push(part(new TubeGeometry(lights, 12, 0.014, 4), CABLE));
      const count = Math.max(2, Math.round(length / BULB_SPACING));
      const lanternAt = index % 2 === 0 ? Math.floor(count / 2) : -1;
      for (let i = 1; i < count; i++) {
        lights.getPointAt(i / count, _point);
        if (i === lanternAt) {
          const at = _point.clone().setY(_point.y - 0.3);
          lanterns.push({ at, color: rng.pick(LANTERN_COLORS) });
          solid.push(part(cyl(0.008, 0.008, 0.14, 4), CABLE, xf(at.x, at.y + 0.26, at.z)));
          solid.push(part(cyl(0.07, 0.09, 0.05, 10), CABLE, xf(at.x, at.y + 0.2, at.z)));
          solid.push(part(cyl(0.09, 0.07, 0.05, 10), CABLE, xf(at.x, at.y - 0.2, at.z)));
          continue;
        }
        bulbs.push({ at: _point.clone().setY(_point.y - 0.06), color: spec.bulbs[(i + index) % spec.bulbs.length]! });
      }

      const garland = sagging(span.from, span.to, 0.62, 0.11 * length);
      solid.push(part(new TubeGeometry(garland, 12, 0.011, 4), CABLE));
      const flags = Math.max(2, Math.round(length / PENNANT_SPACING));
      // Flags on the lateral strings are turned towards the camera, as if the breeze had caught them.
      const yaw = span.lateral ? Math.PI / 2 : 0;
      const along = span.to.clone().sub(span.from).setY(0).normalize();
      for (let i = 0; i < flags; i++) {
        garland.getPointAt((i + 0.5) / flags, _point);
        const turn = yaw + rng.signed() * 0.35;
        const dx = (along.x * Math.cos(turn) - along.z * Math.sin(turn)) * 0.13;
        const dz = (along.x * Math.sin(turn) + along.z * Math.cos(turn)) * 0.13;
        flagPositions.push(
          _point.x - dx,
          _point.y,
          _point.z - dz,
          _point.x + dx,
          _point.y,
          _point.z + dz,
          _point.x,
          _point.y - 0.3,
          _point.z,
        );
        _color.set(spec.pennants[flagIndex++ % spec.pennants.length]!);
        for (let v = 0; v < 3; v++) flagColors.push(_color.r, _color.g, _color.b);
      }
    });

    const plain = bag.add(new MeshLambertMaterial({ vertexColors: true }));
    this.group.add(new Mesh(bag.add(mergeParts(solid)), plain));

    const flagGeometry = bag.add(new BufferGeometry());
    flagGeometry.setAttribute('position', new BufferAttribute(new Float32Array(flagPositions), 3));
    flagGeometry.setAttribute('color', new BufferAttribute(new Float32Array(flagColors), 3));
    flagGeometry.computeVertexNormals();
    // Paper flags are lit from both sides and glow a little against the evening sky.
    const paper = bag.add(
      new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, emissive: 0xffffff, emissiveIntensity: 0.16 }),
    );
    this.group.add(new Mesh(flagGeometry, paper));

    const lit = bag.add(new MeshBasicMaterial({ vertexColors: true }));
    const bulbShape = bag.add(part(new SphereGeometry(0.08, 8, 6), 0xffffff));
    const bulbMesh = bag.add(new InstancedMesh(bulbShape, lit, Math.max(1, bulbs.length)));
    bulbMesh.count = bulbs.length;
    bulbs.forEach((bulb, i) => {
      bulbMesh.setMatrixAt(i, _matrix.makeTranslation(bulb.at.x, bulb.at.y, bulb.at.z));
      bulbMesh.setColorAt(i, _color.set(bulb.color).multiplyScalar(1.5));
    });
    // Paper lanterns are brightest around the candle and dimmer towards the bottom.
    const lanternShape = bag.add(
      shadeVertical(part(new SphereGeometry(0.22, 14, 10).scale(1, 0.9, 1), 0xffffff), -0.2, 0.12, 0.62),
    );
    const lanternMesh = bag.add(new InstancedMesh(lanternShape, lit, Math.max(1, lanterns.length)));
    lanternMesh.count = lanterns.length;
    lanterns.forEach((lantern, i) => {
      lanternMesh.setMatrixAt(i, _matrix.makeTranslation(lantern.at.x, lantern.at.y, lantern.at.z));
      lanternMesh.setColorAt(i, _color.set(lantern.color).multiplyScalar(1.3));
    });
    this.group.add(bulbMesh, lanternMesh);

    // One soft additive dot per light: the glow that makes them read as lit, with or without bloom.
    const glowPositions: number[] = [];
    const glowColors: number[] = [];
    for (const bulb of bulbs) {
      glowPositions.push(bulb.at.x, bulb.at.y, bulb.at.z);
      _color.set(bulb.color).multiplyScalar(0.6);
      glowColors.push(_color.r, _color.g, _color.b);
    }
    for (const lantern of lanterns) {
      // Lanterns count twice so that their halo is wider and stronger than a bulb's.
      for (let k = 0; k < 2; k++) {
        glowPositions.push(lantern.at.x, lantern.at.y + k * 0.01, lantern.at.z);
        _color.set(lantern.color).multiplyScalar(0.5);
        glowColors.push(_color.r, _color.g, _color.b);
      }
    }
    const glowGeometry = bag.add(new BufferGeometry());
    glowGeometry.setAttribute('position', new BufferAttribute(new Float32Array(glowPositions), 3));
    glowGeometry.setAttribute('color', new BufferAttribute(new Float32Array(glowColors), 3));
    this.glow = bag.add(
      new PointsMaterial({
        map: softDot,
        size: 0.8 * POINT_SIZE_SCALE,
        sizeAttenuation: true,
        vertexColors: true,
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    const glow = new Points(glowGeometry, this.glow);
    glow.renderOrder = 12;
    this.group.add(glow);

    for (const child of this.group.children) child.frustumCulled = false;
  }

  /** The lights breathe very slightly, like bulbs on a tired generator. */
  update(time: number): void {
    if (!this.glow) return;
    this.glow.opacity = 0.86 + 0.14 * Math.sin(time * 2.3) * Math.sin(time * 0.7 + 1.3);
  }
}

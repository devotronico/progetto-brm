/**
 * The game's own 3D models as pictures for the landing page, saved as WebP in
 * apps/brm-web/src/assets/:
 *
 *   cutouts/automaton-<name>.webp  760x940    the four automata, each in a pose of its own, on
 *                                             a transparent ground
 *   cutouts/board-atlas.webp       1120x624   the pieces of the board seen from above (crate,
 *                                             pillar, wall, charges, automata), for src/hero
 *   cutouts/wall.webp              128x150    one block of the border wall, repeated between
 *                                             the sections
 *   tiles/world-<n>.webp           560x315    the screenshots of the ten worlds, small, for the
 *                                             path of the adventure
 *
 * It runs inside the game's screenshot harness, which serves brm-game with Vite: the page
 * imports the model builders of the renderer and draws them in a scene of its own, with the
 * lights of Piazza Grande. Nothing in brm-game changes. The previews of apps/brm-design use
 * the same pictures.
 *
 * Regenerate them all (a few seconds), from anywhere in the monorepo; after `screens` if the
 * pictures of the worlds have changed:
 *
 *   pnpm --filter brm-web cutouts
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../src/assets');
const WORLDS = 10;

/** Runs in the page. Returns { name: dataUrl }. */
async function draw() {
  const THREE = await import('/@id/three');
  const { buildAutomaton, AUTOMATON } = await import('/src/render/actors/automaton.ts');
  const { SLOT_LOOKS } = await import('/src/contracts.ts');
  const model = await import('/src/render/core/model.ts');
  const { createPiazzaKit } = await import('/src/render/world/themes/piazza.ts');
  const { ResourceBag } = await import('/src/render/core/resources.ts');
  const { part, lathe, drumProfile, cyl, torus, mergeParts, xf } = model;

  const NAMES = ['rosso', 'blu', 'giallo', 'verde'];
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const SUPER = 2;

  const scene = new THREE.Scene();
  const hemi = new THREE.HemisphereLight(0xe8e4ff, 0xffb48a, 1.9);
  const key = new THREE.DirectionalLight(0xfff0d8, 2.9);
  key.position.set(-3.2, 6, 4.6);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  key.shadow.bias = -0.0006;
  key.shadow.normalBias = 0.02;
  Object.assign(key.shadow.camera, { left: -1.4, right: 1.4, top: 1.6, bottom: -1.2, near: 1, far: 16 });
  const rim = new THREE.DirectionalLight(0xff9fc4, 1.1);
  rim.position.set(4, 3.4, -5);
  scene.add(hemi, key, rim);

  const skin = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 70, specular: 0x4a4a5c });
  const paper = new THREE.MeshPhongMaterial({ vertexColors: true, shininess: 26, specular: 0x2e2e38 });
  const shadowed = (mesh) => {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  };

  function automaton(slot, pose = {}) {
    const look = SLOT_LOOKS[slot];
    const m = buildAutomaton(look);
    const rig = new THREE.Group();
    const body = shadowed(new THREE.Mesh(m.body, skin));
    body.position.y = AUTOMATON.hipY + (pose.lift ?? 0);
    body.rotation.set(pose.bodyX ?? 0, pose.bodyY ?? 0, pose.bodyZ ?? 0);
    const head = shadowed(new THREE.Mesh(m.head, skin));
    head.position.y = AUTOMATON.neckY;
    head.rotation.set(pose.headX ?? 0, pose.headY ?? 0, pose.headZ ?? 0);
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(look.light).lerp(new THREE.Color('#fff'), 0.7) });
    const eyes = new THREE.Mesh(m.eyes, glow);
    eyes.position.set(0, AUTOMATON.eyesY, AUTOMATON.eyesZ);
    head.add(eyes);
    if (m.spinner) {
      const spinner = shadowed(new THREE.Mesh(m.spinner, skin));
      spinner.position.y = AUTOMATON.spinnerY;
      spinner.rotation.y = pose.spin ?? 0.5;
      head.add(spinner);
    }
    const windKey = shadowed(new THREE.Mesh(m.key, skin));
    windKey.position.set(0, AUTOMATON.keyY, AUTOMATON.keyZ);
    windKey.rotation.z = pose.key ?? 0.6;
    body.add(head, windKey);
    for (const side of [-1, 1]) {
      const arm = shadowed(new THREE.Mesh(m.arm, skin));
      arm.position.set(side * AUTOMATON.shoulderX, AUTOMATON.shoulderY, 0);
      const [ax, az] = (side < 0 ? pose.armL : pose.armR) ?? [0, 0.25];
      arm.rotation.set(ax, 0, side * az);
      body.add(arm);
      const foot = shadowed(new THREE.Mesh(m.foot, skin));
      const [fz, fy, fx] = (side < 0 ? pose.footL : pose.footR) ?? [0, 0, 0];
      foot.position.set(side * AUTOMATON.footX, fy, fz);
      foot.rotation.x = fx;
      rig.add(foot);
    }
    rig.add(body);
    return rig;
  }

  /** The drum of brm-game's charges.ts, which keeps its builder to itself. */
  function drum(slot) {
    const look = SLOT_LOOKS[slot];
    const [R, H, FH, FR] = [0.27, 0.36, 0.23, 0.07];
    class Fuse extends THREE.Curve {
      getPoint(t, target = new THREE.Vector3()) {
        const a = t * Math.PI * 2.5;
        const r = FR * Math.min(1, t * 2.5);
        return target.set(Math.sin(a) * r, H + FH * t, (1 - Math.cos(a)) * r * 0.5 + r * 0.5 * t);
      }
    }
    const fuse = new Fuse();
    const dark = new THREE.Color(look.dark);
    const geometry = mergeParts([
      part(lathe(drumProfile(R, H, 0.07, 0.012), 40), look.color),
      part(cyl(R + 0.012, R + 0.012, 0.11, 40, true), 0xfff3dc, xf(0, H / 2, 0)),
      part(torus(R - 0.035, 0.03, 8, 40), dark, xf(0, H - 0.03, 0, Math.PI / 2, 0, 0)),
      part(torus(R - 0.035, 0.03, 8, 40), dark, xf(0, 0.03, 0, Math.PI / 2, 0, 0)),
      part(cyl(0.055, 0.07, 0.035, 16), 0xfff3dc, xf(0, H + 0.012, 0)),
      part(new THREE.TubeGeometry(fuse, 32, 0.02, 8, false), 0x4a3a34),
    ]);
    const group = new THREE.Group();
    group.add(shadowed(new THREE.Mesh(geometry, paper)));
    return group;
  }

  const bag = new ResourceBag();
  const kit = createPiazzaKit({ anisotropy: renderer.capabilities.getMaxAnisotropy(), bag });
  const cell = (cellModel) => {
    const group = new THREE.Group();
    for (const layer of cellModel.layers) group.add(shadowed(new THREE.Mesh(layer.geometry, layer.material)));
    return group;
  };

  /** Draws `object` alone and gives back a canvas trimmed by nothing: the frame is the same for a family. */
  function shoot(object, camera, width, height) {
    renderer.setPixelRatio(1);
    renderer.setSize(width * SUPER, height * SUPER, false);
    scene.add(object);
    renderer.render(scene, camera);
    scene.remove(object);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const c = canvas.getContext('2d');
    c.imageSmoothingQuality = 'high';
    c.drawImage(renderer.domElement, 0, 0, width, height);
    return canvas;
  }

  const portrait = (width, height, { fov = 24, from, at }) => {
    const camera = new THREE.PerspectiveCamera(fov, width / height, 0.1, 40);
    camera.position.set(...from);
    camera.lookAt(...at);
    return camera;
  };

  const out = {};
  const save = (name, canvas, quality = 0.9) => {
    out[name] = canvas.toDataURL('image/webp', quality);
  };

  // ───────────── the four automata, each in a pose of its own ─────────────
  const poses = [
    // Rosso strides ahead, one arm in the air.
    {
      yaw: 0.34,
      lift: 0.03,
      bodyX: 0.08,
      headY: -0.1,
      headZ: 0.08,
      armL: [-0.5, 0.35],
      armR: [-0.35, 2.2],
      footL: [0.17, 0.05, -0.35],
      footR: [-0.14, 0.02, 0.4],
    },
    // Blu cheers with both arms.
    {
      yaw: 0.22,
      lift: 0.05,
      headZ: -0.1,
      headX: -0.1,
      armL: [0, 2.55],
      armR: [0, 2.5],
      footL: [0, 0, 0],
      footR: [0.03, 0.05, -0.2],
    },
    // Giallo leans over and points at something.
    {
      yaw: -0.3,
      lift: 0.02,
      bodyZ: 0.09,
      headZ: 0.12,
      headY: 0.2,
      armL: [-1.5, 0.25],
      armR: [0.35, 0.6],
      footL: [0.1, 0.03, -0.25],
      footR: [-0.05, 0, 0.1],
      spin: 0.35,
    },
    // Verde stands firm, fists on the hips.
    {
      yaw: -0.5,
      lift: 0.02,
      bodyX: -0.05,
      headX: 0.04,
      headY: 0.12,
      headZ: -0.06,
      armL: [0.15, 0.75],
      armR: [0.15, 0.75],
      footL: [0.02, 0, 0],
      footR: [0.02, 0, 0],
    },
  ];
  const [w, h] = [760, 940];
  const cam = portrait(w, h, { from: [0, 1.0, 3.85], at: [0, 0.6, 0] });
  poses.forEach((pose, slot) => {
    const puppet = automaton(slot, pose);
    puppet.rotation.y = pose.yaw;
    save(`automaton-${NAMES[slot]}`, shoot(puppet, cam, w, h));
  });

  // ───────────── the atlas of the board: an orthographic camera, so that the pieces tile ─────────────
  // One cell is TILE px wide and TILE·sin(60°) deep; every frame is TILE × 1.5·TILE with the
  // centre of the cell's floor at the same point (FOOT from the bottom).
  const TILE = 128;
  const FRAME = { width: 160, height: 208 };
  const elevation = Math.PI / 3;
  const span = FRAME.width / TILE;
  const tall = FRAME.height / TILE;
  const ortho = new THREE.OrthographicCamera(-span / 2, span / 2, tall / 2, -tall / 2, 0.1, 40);
  const lift = 0.36;
  ortho.position.set(0, Math.sin(elevation) * 10, Math.cos(elevation) * 10);
  ortho.lookAt(0, 0, 0);
  // Moves the picture down so that the pieces have room for their height.
  ortho.top = tall / 2 + lift;
  ortho.bottom = -tall / 2 + lift;
  ortho.updateProjectionMatrix();
  const straight = cell(kit.crate);
  const wall = cell(kit.innerWall);
  const border = cell(kit.borderWall);
  const frames = [() => straight, () => wall, () => border, ...[0, 1, 2, 3].map((slot) => () => drum(slot))];
  for (let slot = 0; slot < 4; slot++) {
    // facing: down, right, up; the left one is the right one mirrored.
    for (const yaw of [0, Math.PI / 2, Math.PI]) {
      frames.push(() => {
        const puppet = automaton(slot, { armL: [0.2, 0.35], armR: [-0.2, 0.35] });
        puppet.rotation.y = yaw;
        return puppet;
      });
    }
  }
  const columns = 7;
  const atlas = document.createElement('canvas');
  atlas.width = FRAME.width * columns;
  atlas.height = FRAME.height * Math.ceil(frames.length / columns);
  const a = atlas.getContext('2d');
  frames.forEach((make, i) => {
    const picture = shoot(make(), ortho, FRAME.width, FRAME.height);
    a.drawImage(picture, (i % columns) * FRAME.width, Math.floor(i / columns) * FRAME.height);
  });
  save('board-atlas', atlas, 0.92);

  // One block of the border wall, cut at the edges of its cell: side by side they make a wall.
  const block = document.createElement('canvas');
  block.width = TILE;
  block.height = 150;
  block.getContext('2d').drawImage(atlas, 2 * FRAME.width + (FRAME.width - TILE) / 2, 54, TILE, 150, 0, 0, TILE, 150);
  save('wall', block, 0.92);
  return out;
}

/** Runs in the page: one picture, smaller. */
async function shrink({ source, width, height }) {
  const image = new Image();
  image.src = source;
  await image.decode();
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d');
  c.imageSmoothingQuality = 'high';
  c.drawImage(image, 0, 0, width, height);
  return canvas.toDataURL('image/webp', 0.8);
}

export default async function cutouts({ page, log }) {
  const save = (name, dataUrl) => {
    const bytes = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
    const file = path.join(ASSETS, `${name}.webp`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, bytes);
    log(`${name}: ${(bytes.length / 1024).toFixed(0)} KB`);
  };
  for (const [name, dataUrl] of Object.entries(await page.evaluate(draw))) save(`cutouts/${name}`, dataUrl);
  for (let n = 1; n <= WORLDS; n++) {
    const picture = fs.readFileSync(path.join(ASSETS, `screens/world-${n}.webp`)).toString('base64');
    save(
      `tiles/world-${n}`,
      await page.evaluate(shrink, { source: `data:image/webp;base64,${picture}`, width: 560, height: 315 }),
    );
  }
}

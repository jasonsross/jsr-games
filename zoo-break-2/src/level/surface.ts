import * as THREE from 'three';
import { WATER_Y, type Ground } from './Ground';
import { at, LEVEL } from './layout';

/** Painting resolution, in pixels per metre. */
const PX = 8;

/** Above 0 where snow still lies on the grass: blown over the penguins' wall, and in hollows here and there. */
export function snowPatch(ground: Ground, x: number, z: number): number {
  const edge = Math.min(ground.halfX - Math.abs(x), ground.halfZ - Math.abs(z));
  const near = ground.enclosures.find((e) => e.land === 'snow')!.wall.distance(x, z, 3);
  const lumps = Math.sin(x * 0.83 + Math.sin(z * 0.61) * 1.7) * Math.sin(z * 0.74 + Math.sin(x * 0.47 + 2) * 1.5) + 0.25 * Math.sin(x * 2.9 + z) * Math.sin(z * 2.3 - x);
  if ((ground.harbour && ground.harbour.depth(x, z, 6) > -2) || ground.enclosures.some((e) => e.wall.contains(x, z))) return -1;
  return Math.max(0.85 - near + lumps * 0.9, lumps - 0.72 - Math.max(0, 1 - edge));
}

/**
 * What covers the ground, as a picture: red = path, green = sand, blue = paved square,
 * alpha = dark where the ground meets a wall or rock.
 */
export function paintCover(ground: Ground, snow = false): THREE.DataTexture {
  const w = LEVEL.size[0] * PX;
  const h = LEVEL.size[1] * PX;
  const data = new Uint8Array(w * h * 4);
  // Snow only lies where there's a snowy enclosure for it to blow out of.
  snow &&= ground.enclosures.some((e) => e.land === 'snow');
  const spots = LEVEL.spots.map((s) => ({ ...at(s), r: s[2] }));
  const square = LEVEL.square ? { ...at(LEVEL.square), r: LEVEL.square[2] } : { x: 1e4, z: 1e4, r: 0 };
  const soft = (v: number, edge = 0.16) => 255 * Math.max(0, Math.min(1, v / edge / 2 + 0.5));
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) / PX - ground.halfX;
      const z = (j + 0.5) / PX - ground.halfZ;
      const pen = ground.enclosures.find((e) => !e.home && e.wall.contains(x, z));
      let path = -1;
      let sand = ground.harbour ? Math.max(1.1 + ground.harbour.depth(x, z, 3), 0) : 0;
      if (pen) {
        const wet = pen.pool ? 0.5 + pen.pool.depth(x, z, 2) : pen.stream ? 0.35 + pen.stream.w / 2 - pen.stream.line.distance(x, z, 3) : -1;
        sand = pen.land !== 'grass' ? 1 : wet;
      } else {
        for (const p of ground.paths) path = Math.max(path, p.w / 2 - p.line.distance(x, z, 2));
        for (const s of spots) path = Math.max(path, s.r - Math.hypot(x - s.x, z - s.z));
      }
      if (ground.penGate) path = Math.max(path, ground.penGate.w / 2 + 0.1 - ground.penGate.path.distance(x, z, 2));
      const white = snow && (pen ? pen.land === 'snow' : Math.hypot(x - square.x, z - square.z) > square.r + 0.6 && snowPatch(ground, x, z) > 0);
      if (white) sand = 1;
      // Sand and paving together mean snow.
      if (snow && !pen && Math.hypot(x - square.x, z - square.z) < square.r + 0.3) sand = 0;
      const nearWall = Math.min(
        ...ground.climbs.map((c) => c.rock.distance(x, z, 1)),
        ...ground.enclosures.map((e) => e.wall.distance(x, z, 1)),
        ...ground.boxes.map((b) => Math.hypot(Math.max(b.minX - x, 0, x - b.maxX), Math.max(b.minZ - z, 0, z - b.maxZ))),
      );
      const o = (j * w + i) * 4;
      data[o] = soft(path);
      data[o + 1] = soft(sand - 0.2);
      data[o + 2] = white ? 255 : pen ? 0 : soft(square.r - Math.hypot(x - square.x, z - square.z));
      data[o + 3] = 255 * Math.max(0, 1 - nearWall / 0.7) ** 1.5;
    }
  }
  const tex = new THREE.DataTexture(data, w, h);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

/** What you'd hear and leave prints in, going by what `paintCover` painted here. */
export function groundKind(cover: THREE.DataTexture, x: number, z: number): 'sand' | 'grass' | 'snow' | 'stone' {
  const { data, width, height } = cover.image;
  const i = Math.floor((x / LEVEL.size[0] + 0.5) * width);
  const j = Math.floor((z / LEVEL.size[1] + 0.5) * height);
  if (i < 0 || j < 0 || i >= width || j >= height) return 'grass';
  const [path, sand, square] = (data as Uint8Array).subarray((j * width + i) * 4);
  if (path > 135) return 'sand';
  if (square > 128) return sand > 128 ? 'snow' : 'stone';
  return sand > 128 ? 'sand' : 'grass';
}

/** The land as one smooth sheet, cut into squares so that only those on the screen are drawn. */
export function buildLand(ground: Ground, material: THREE.Material): THREE.Group {
  const perM = 4;
  const geo = new THREE.PlaneGeometry(LEVEL.size[0], LEVEL.size[1], LEVEL.size[0] * perM, LEVEL.size[1] * perM).rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setY(i, ground.landHeight(pos.getX(i), pos.getZ(i)));
  geo.computeVertexNormals();
  const land = new THREE.Group();
  const [w, h] = [LEVEL.size[0] * perM, LEVEL.size[1] * perM];
  const all = geo.index!.array;
  const side = 8 * perM;
  for (let z = 0; z < h; z += side)
    for (let x = 0; x < w; x += side) {
      const part = new THREE.BufferGeometry();
      for (const name of ['position', 'normal', 'uv']) part.setAttribute(name, geo.attributes[name]);
      const corners: number[] = [];
      for (let j = z; j < Math.min(h, z + side); j++) corners.push(...all.subarray((j * w + x) * 6, (j * w + Math.min(w, x + side)) * 6));
      part.setIndex(corners);
      // Worked out from this square's own corners, not the whole sheet's
      const box = new THREE.Box3();
      const v = new THREE.Vector3();
      for (const c of corners) box.expandByPoint(v.fromBufferAttribute(pos, c));
      part.boundingBox = box;
      part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
      const mesh = new THREE.Mesh(part, material);
      mesh.receiveShadow = true;
      land.add(mesh);
    }
  return land;
}

/** Ground cover as flat colours, for the plain-block level. */
export function plainLandMaterial(cover: THREE.Texture): THREE.Material {
  const mat = new THREE.MeshStandardMaterial({ roughness: 1 });
  mat.onBeforeCompile = (s) => {
    s.uniforms.uCover = { value: cover };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vCover;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvCover = position.xz / vec2(${LEVEL.size[0]}., ${LEVEL.size[1]}.) + .5;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform sampler2D uCover;\nvarying vec2 vCover;').replace(
      '#include <map_fragment>',
      `vec4 c = texture2D(uCover, vCover);
       vec3 g = mix(vec3(.20, .42, .10), vec3(.80, .66, .36), c.g);
       g = mix(g, vec3(.62, .42, .22), c.r);
       g = mix(g, mix(vec3(.55, .41, .27), vec3(.86, .94, 1.), step(.5, c.g)), c.b);
       diffuseColor.rgb = g * (1. - .25 * c.a);`,
    );
  };
  return mat;
}

/**
 * For colouring the water: red = how deep it is, from 0 at the shore to 1 at 1.2 m;
 * green = how close to something standing in it, where foam gathers; blue = how cold it is: most in the penguins' pool, some in the cove; alpha = how muddy.
 */
export function paintDepth(ground: Ground, touching: (x: number, z: number) => number): THREE.DataTexture {
  const w = LEVEL.size[0] * PX;
  const h = LEVEL.size[1] * PX;
  const data = new Uint8Array(w * h * 4);
  const cove = ground.enclosures.find((e) => e.id === 'cove');
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = (i + 0.5) / PX - ground.halfX;
      const z = (j + 0.5) / PX - ground.halfZ;
      const o = (j * w + i) * 4;
      data[o] = ground.isDry(x, z) ? 0 : 255 * Math.max(0, Math.min(1, (WATER_Y - ground.landHeight(x, z)) / 1.2));
      data[o + 1] = 255 * Math.max(0, Math.min(1, touching(x, z)));
      data[o + 2] = ground.enclosures.some((e) => e.land === 'snow' && e.wall.contains(x, z)) ? 255 : cove?.wall.contains(x, z) ? 70 : 0;
      data[o + 3] = ground.enclosures.some((e) => e.land === 'mud' && e.wall.contains(x, z) && !(e.stream && e.stream.line.distance(x, z) < e.stream.w)) ? 255 : 0;
    }
  }
  const tex = new THREE.DataTexture(data, w, h);
  tex.magFilter = tex.minFilter = THREE.LinearFilter;
  tex.needsUpdate = true;
  return tex;
}

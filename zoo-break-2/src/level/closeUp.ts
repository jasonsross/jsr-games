import * as THREE from 'three';

/** Patterns in the picture, one below the other: see art/blender/patterns.py and relief.py. */
const [SIZE, COUNT] = [512, 8];
/** Blender shares places out over this many repeats either way. */
const REPEATS = 16;

/** For trying the game without them. */
export const CLOSE_UP = { on: true };

const patterns = new THREE.DataArrayTexture(new Uint8Array(COUNT).fill(128), 1, 1, COUNT);
patterns.format = THREE.RedFormat;
patterns.needsUpdate = true;

/**
 * Stone, wood, bark and so on, drawn on top of each model's own picture, so that big things look as crisp as small ones.
 * Every corner of a model says which pattern it gets, how strong, and where on it (`color`, which nothing else here uses).
 */
export async function loadCloseUp(): Promise<void> {
  const image = await new THREE.ImageLoader().loadAsync('./textures/close_up.webp');
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [SIZE, SIZE * COUNT];
  const pen = canvas.getContext('2d', { willReadFrequently: true })!;
  pen.drawImage(image, 0, 0);
  const { data } = pen.getImageData(0, 0, SIZE, SIZE * COUNT);
  const grey = new Uint8Array(SIZE * SIZE * COUNT);
  for (let i = 0; i < grey.length; i++) grey[i] = data[i * 4];
  patterns.dispose();
  patterns.image = { data: grey, width: SIZE, height: SIZE, depth: COUNT };
  patterns.wrapS = patterns.wrapT = THREE.RepeatWrapping;
  patterns.magFilter = THREE.LinearFilter;
  patterns.minFilter = THREE.LinearMipmapLinearFilter;
  patterns.generateMipmaps = true;
  patterns.needsUpdate = true;
}

const chunk = THREE.ShaderChunk;
// In a list, so that materials share the picture instead of each getting a copy
(THREE.ShaderLib.physical.uniforms as Record<string, THREE.IUniform>).closeUp = { value: [patterns] };
chunk.color_pars_fragment = /* glsl */ `
#ifdef USE_COLOR_ALPHA
  varying vec4 vColor;
  uniform highp sampler2DArray closeUp[1];
#elif defined( USE_COLOR )
  varying vec3 vColor;
#endif`;
chunk.color_fragment = /* glsl */ `
#ifdef USE_COLOR_ALPHA
{
  float note = floor(vColor.a * 256. + .5);
  float strength = mod(note, 16.) / 15.;
  vec3 p = vColor.xyz * ${REPEATS}.;
  vec3 dx = dFdx(p), dy = dFdy(p);
  vec3 faces = abs(cross(dx, dy));
  // Seen from whichever side it faces most; along the grain first
  vec2 spot = faces.z > max(faces.x, faces.y) ? p.xy : faces.y > faces.x ? p.xz : p.yz;
  // Working out the size here saves the chip a much dearer kind of lookup
  float lod = .5 * log2(${SIZE}. * ${SIZE}. * .5 * (dot(dx, dx) + dot(dy, dy)));
  float tone = textureLod(closeUp[0], vec3(spot, max(floor(note / 16.) - 1., 0.)), lod).r;
  diffuseColor.rgb *= 1. + (tone * 2. - 1.) * strength;
}
#elif defined( USE_COLOR )
  diffuseColor.rgb *= vColor;
#endif`;

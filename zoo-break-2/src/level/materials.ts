import * as THREE from 'three';
import { WATER_Y } from './Ground';
import { LEVEL } from './layout';

/** Shared by everything that moves with the wind or the water. */
export const clock = { value: 0 };

export const NOISE = /* glsl */ `
  float hash(vec2 p) {
    // Whole-number sums come out the same on every graphics chip. Fractions don't, which drew lines between squares on phones.
    uvec2 q = uvec2(ivec2(floor(p + .5))) * uvec2(1597334673u, 3812015801u);
    uint n = (q.x ^ q.y) * 1597334673u;
    return float(n >> 8) / 16777216.;
  }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.), f.x), f.y);
  }`;
/**
 * The same chances as `hash` above, worked out once and looked up: the ground asks for over a hundred of them for every dot on
 * the screen. Red is for the square itself, green and blue for two others that `stones` needs. Repeats after 256 squares.
 */
function chances(): THREE.DataTexture {
  const chance = (x: number, y: number) => (Math.imul(Math.imul(x, 1597334673) ^ Math.imul(y, 3812015801), 1597334673) >>> 8) / 16777216;
  const data = new Uint8Array(256 * 256 * 4);
  for (let j = 0; j < 256; j++)
    for (let i = 0; i < 256; i++) {
      const x = i < 128 ? i : i - 256;
      const y = j < 128 ? j : j - 256;
      data.set([chance(x, y), chance(x + 17, y + 17), chance(x + 5, y + 5), 1].map((v) => Math.min(255, Math.round(v * 255))), (j * 256 + i) * 4);
    }
  const t = new THREE.DataTexture(data, 256, 256);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = t.minFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}
let looked: { uChance: { value: THREE.Texture } } | undefined;
/** Written out nine times rather than as a loop: iPhones don't do that by themselves, and crawl through loops. */
const NINE = [-1, 0, 1].flatMap((y) => [-1, 0, 1].map((x) => `
    c = texture2D(uChance, (i + vec2(${x + 0.5}, ${y + 0.5})) / 256.).xyz;
    o = vec2(${(x + 0.12).toFixed(2)}, ${(y + 0.12).toFixed(2)}) + .76 * c.xy - f;
    d = dot(o, o);
    b = min(b, max(a, d));
    id = d < a ? c.z : id;
    a = min(a, d);`)).join('');
const LOOKED_UP = /* glsl */ `
  uniform sampler2D uChance;
  // The graphics chip blends the four corners by itself
  float noise(vec2 p) {
    vec2 i = floor(p), f = p - i;
    return texture2D(uChance, (i + .5 + f * f * (3. - 2. * f)) / 256.).x;
  }
  // Rounded stones: x = how far inside a stone, y = a number for that stone.
  vec2 stones(vec2 p) {
    vec2 i = floor(p), f = p - i, o;
    float a = 9., b = 9., id = 0., d;
    vec3 c;${NINE}
    return vec2(sqrt(b) - sqrt(a), id);
  }`;
/** Beaches beyond this line (towards the gate) are grey shingle, not sand. */
const SHINGLE = (LEVEL.size[1] / 2 - 51.6).toFixed(1);
const COVER = `vec2(${LEVEL.size[0]}., ${LEVEL.size[1]}.)`;

/** Rocky Coast: grass, sandy paths with a pebbled edge, a cobbled square, snow, and sand that darkens where it's wet. */
const COASTLAND = /* glsl */ `
        vec2 w = vAt.xz;
        vec2 wobble = vec2(noise(w * 1.7), noise(w * 1.7 + 31.)) - .5 + (vec2(noise(w * 6.), noise(w * 6. + 9.)) - .5) * .4;
        vec4 c = texture2D(uCover, (w + wobble * .42) / ${COVER} + .5);
        float shade = texture2D(uCover, w / ${COVER} + .5).a;
        float big = noise(w * .35) * .6 + noise(w * .9 + 7.) * .4;

        vec3 grass = texture2D(uGrass, w * .3).rgb * mix(vec3(.72, .86, .62), vec3(1.16, 1.12, .8), big);
        vec3 sand = texture2D(uSand, w * .27).rgb;
        vec3 beach = sand * vec3(1.24, 1.2, 1.12);
        vec3 path = sand * mix(vec3(.74, .64, .55), vec3(.93, .83, .73), big);

        float sandy = smoothstep(.3, .7, c.g);
        vec3 col = mix(grass, beach, sandy);
        col *= 1. - .22 * smoothstep(0., .5, c.g) * (1. - sandy);
        // The cove's beach: grey pebbles of all sizes, with darker drifts of small ones
        float shingle = sandy * (1. - step(.3, c.b)) * step(w.y, ${SHINGLE});
        if (shingle > 0.) {
          vec2 small = stones(w * 9.);
          vec2 large = stones(w * 2.9 + 4.);
          vec3 grit = mix(vec3(.30, .32, .34), vec3(.47, .46, .44), big);
          vec3 bits = mix(grit * .8, mix(grit * .9, mix(vec3(.34, .38, .42), vec3(.62, .60, .56), small.y), .7), smoothstep(.04, .2, small.x));
          float isLarge = smoothstep(.1, .2, large.x) * step(.72, large.y) * step(.45, noise(w * .9 + 3.));
          bits = mix(bits, mix(vec3(.40, .43, .47), vec3(.66, .64, .61), fract(large.y * 9.)) * (.8 + .5 * smoothstep(.1, .6, large.x)), isLarge);
          col = mix(col, bits * mix(.8, 1.08, noise(w * .7 + 11.)), shingle);
        }
        // Snow: bright on the rises, blue in the hollows, icy towards the water
        float snow = max(smoothstep(.35, .65, min(c.b, c.g)), smoothstep(.9, 1.7, vAt.y + big * .9));
        // and in patches across the country outside
        float outside = max(step(${(LEVEL.size[0] / 2).toFixed(1)}, abs(w.x)), step(${(LEVEL.size[1] / 2).toFixed(1)}, abs(w.y)));
        snow = max(snow, outside * step(-.1, vAt.y) * smoothstep(.56, .62, noise(w * .3 + 5.) * .7 + noise(w * 1.3) * .3));
        if (snow > 0.) {
          float soft = noise(w * 1.1 + 3.) * .6 + noise(w * 3.7) * .4;
          vec3 cold = mix(vec3(.42, .60, .83), vec3(.80, .88, .97), smoothstep(.1, .75, soft));
          // Waddled flat here and there
          cold = mix(cold, vec3(.46, .66, .86), .5 * smoothstep(.55, .75, noise(w * .8 + 20.)) * smoothstep(.4, .7, noise(w * 7.)));
          cold = mix(vec3(.16, .48, .70), cold, smoothstep(-.5, -.2, vAt.y));
          col = mix(col, cold, snow);
        }
        // Path, with small stones pressed into its edge
        float onPath = smoothstep(.42, .62, c.r);
        float edge = smoothstep(.16, .4, c.r) * (1. - smoothstep(.62, .95, c.r));
        col = mix(col, path, onPath);
        vec2 pebble = edge > 0. ? stones(w * 4.6) : vec2(0.);
        float isPebble = smoothstep(.1, .24, pebble.x) * step(.35, pebble.y) * smoothstep(.35, .7, edge);
        col *= 1. - .3 * edge * (1. - isPebble);
        col = mix(col, mix(vec3(.42, .36, .29), vec3(.68, .61, .5), pebble.y), isPebble);
        // Cobbled square
        float inSquare = smoothstep(.4, .6, c.b) * step(-.25, vAt.y) * (1. - snow) * step(c.g, .3);
        if (inSquare > 0.) {
          vec2 cob = stones(w * 2.1 + wobble * .3);
          float top = smoothstep(.05, .2, cob.x);
          vec3 stone = mix(vec3(.40, .35, .29), vec3(.62, .55, .45), cob.y) * (.9 + .25 * noise(w * 9.));
          stone *= .84 + .2 * smoothstep(.1, .5, cob.x);
          col = mix(col, mix(vec3(.25, .215, .165) * (.7 + .6 * noise(w * 3.)), stone, top), inSquare);
        }
        // Wet near the water, and where the last wave reached
        float reach = .09 + .05 * sin(uTime * 1.1 + w.x * .7) + .04 * noise(w * 2.);
        wetness = 1. - smoothstep(${WATER_Y.toFixed(2)} + reach, ${WATER_Y.toFixed(2)} + reach + .07, vAt.y);
        col *= mix(vec3(1.), vec3(.66, .62, .58), wetness * (1. - snow));
        diffuseColor.rgb = col * (1. - .42 * shade);`;

/** Bamboo Jungle: moss and fallen bamboo leaves, trodden earth with flat stones let into it, a paved court, and mud. */
export const JUNGLE_FLOOR = /* glsl */ `
        vec2 w = vAt.xz;
        vec2 wobble = vec2(noise(w * 1.7), noise(w * 1.7 + 31.)) - .5 + (vec2(noise(w * 6.), noise(w * 6. + 9.)) - .5) * .4;
        vec4 c = texture2D(uCover, (w + wobble * .42) / ${COVER} + .5);
        float shade = texture2D(uCover, w / ${COVER} + .5).a;
        float big = noise(w * .35) * .6 + noise(w * .9 + 7.) * .4;
        vec3 sand = texture2D(uSand, w * .27).rgb;
        // Lush grass, with cushions of moss and drifts of fallen leaves
        vec3 col = texture2D(uGrass, w * .3).rgb * mix(vec3(.30, .56, .42), vec3(.74, .90, .50), big);
        float moss = smoothstep(.56, .7, noise(w * .8 + 40.) * .7 + noise(w * 2.6) * .3);
        col = mix(col, vec3(.17, .29, .07) * (.75 + .5 * noise(w * 11.)), moss * .7);
        float litter = smoothstep(.52, .68, noise(w * .55 + 60.) * .65 + noise(w * 2.1 + 3.) * .35);
        vec2 leaf = litter > 0. ? stones(w * 6.5) : vec2(0.);
        col = mix(col, mix(vec3(.27, .24, .09), vec3(.42, .38, .15), leaf.y), litter * (.25 + .3 * smoothstep(.06, .2, leaf.x) * step(.5, leaf.y)));
        // Mud: dark, smooth and shiny where it's wettest
        float muddy = smoothstep(.3, .7, c.g);
        float slop = smoothstep(.45, .62, noise(w * .7 + 12.) * .6 + noise(w * 1.9) * .4);
        vec3 mud = sand * mix(vec3(.46, .42, .40), vec3(.25, .22, .205), slop);
        col *= 1. - .25 * smoothstep(0., .5, c.g) * (1. - muddy);
        col = mix(col, mud, muddy);
        // Trodden earth, with flat stones here and there and small ones pressed into its edge
        float onPath = smoothstep(.42, .62, c.r);
        float edge = smoothstep(.16, .4, c.r) * (1. - smoothstep(.62, .95, c.r));
        col = mix(col, sand * mix(vec3(.66, .59, .50), vec3(.90, .80, .67), big), onPath);
        vec2 flag = c.r > .8 ? stones(w * 1.25 + wobble * .25) : vec2(0.);
        float isFlag = smoothstep(.09, .15, flag.x) * step(.5, flag.y) * smoothstep(.8, .95, c.r) * (1. - c.b);
        vec3 slab = mix(vec3(.40, .39, .33), vec3(.60, .57, .47), fract(flag.y * 7.)) * (.86 + .26 * noise(w * 8.));
        col *= 1. - .3 * smoothstep(.02, .09, flag.x) * (1. - smoothstep(.09, .15, flag.x)) * step(.5, flag.y) * smoothstep(.8, .95, c.r) * (1. - c.b);
        col = mix(col, slab, isFlag);
        vec2 pebble = edge > 0. ? stones(w * 4.6) : vec2(0.);
        float isPebble = smoothstep(.1, .24, pebble.x) * step(.35, pebble.y) * smoothstep(.35, .7, edge);
        col *= 1. - .3 * edge * (1. - isPebble);
        col = mix(col, mix(vec3(.33, .34, .27), vec3(.60, .58, .47), pebble.y), isPebble);
        // The court: big worn slabs with moss between them, in rings
        float inSquare = smoothstep(.4, .6, c.b);
        if (inSquare > 0.) {
          vec2 slabAt = stones(w * 1.45 + wobble * .12);
          float top = smoothstep(.05, .13, slabAt.x);
          vec3 stone = mix(vec3(.45, .42, .34), vec3(.68, .62, .50), slabAt.y) * (.86 + .28 * noise(w * 7.));
          stone = mix(stone, vec3(.30, .38, .13), .5 * smoothstep(.6, .75, noise(w * 1.3 + 9.)));
          col = mix(col, mix(vec3(.20, .27, .08) * (.7 + .6 * noise(w * 3.)), stone * (.88 + .16 * smoothstep(.1, .5, slabAt.x)), top), inSquare);
        }
        float reach = .05 + .03 * noise(w * 2.);
        wetness = 1. - smoothstep(${WATER_Y.toFixed(2)} + reach, ${WATER_Y.toFixed(2)} + reach + .07, vAt.y);
        col *= mix(vec3(1.), vec3(.66, .62, .58), wetness);
        wetness = max(wetness, muddy * slop);
        diffuseColor.rgb = col * (1. - .45 * shade);`;

/** The ground. `paint` decides what the painted cover (see paintCover) looks like in this level. */
export function landMaterial(cover: THREE.Texture, grass: THREE.Texture, sand: THREE.Texture, paint = COASTLAND): THREE.Material {
  const mat = new THREE.MeshStandardMaterial({ roughness: 0.95 });
  mat.onBeforeCompile = (s) => {
    looked ??= { uChance: { value: chances() } };
    Object.assign(s.uniforms, looked, { uCover: { value: cover }, uGrass: { value: grass }, uSand: { value: sand }, uTime: clock });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vAt;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        uniform sampler2D uCover, uGrass, uSand;
        uniform float uTime;
        varying vec3 vAt;
        float wetness;
        ${LOOKED_UP}`,
      )
      .replace(
        '#include <map_fragment>',
        paint,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, .38, wetness);');
  };
  return mat;
}

/**
 * Water the way most games do it: a picture of real waves (made by art/water/bake.py) slides over itself at three sizes, and
 * everything follows from how the surface leans: what it mirrors, where the sun sparkles, how the bottom seems to bend,
 * and where sunlight gathers in the shallows.
 */
export function waterMaterial(depth: THREE.Texture, waves: THREE.Texture, light: THREE.Texture): THREE.Material {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uDepth: { value: depth }, uWaves: { value: waves }, uLight: { value: light }, uTime: clock },
    vertexShader: `varying vec3 vAt; void main() { vAt = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(vAt, 1.); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uDepth, uWaves, uLight;
      uniform float uTime;
      varying vec3 vAt;
      const mat2 TURN = mat2(.8, .6, -.6, .8);
      void main() {
        vec2 w = vAt.xz;
        // Long swell, waves and ripples, each on its own way
        vec3 swell = texture2D(uWaves, w / 17. + uTime * vec2(.011, .006)).xyz * 2. - 1.;
        vec3 wave = texture2D(uWaves, TURN * w / 7.3 + uTime * vec2(-.021, .017)).xyz * 2. - 1.;
        vec3 ripple = texture2D(uWaves, w * TURN / 3.1 + uTime * vec2(.03, -.041)).xyz * 2. - 1.;
        vec2 lean = swell.xy * .5 + wave.xy * .55 + ripple.xy * .5;

        vec4 info = texture2D(uDepth, w / ${COVER} + .5);
        if (info.r < .003) discard;
        // The bottom seems to move with the waves: not at the very edge, where it would show gaps.
        info = mix(info, texture2D(uDepth, (w + lean * .5) / ${COVER} + .5), smoothstep(.02, .2, info.r));
        float d = info.r, cold = info.b;
        // No big waves in the shallows, or in the pools
        float calm = mix(smoothstep(.0, .5, d) * .6 + .4, .5, cold);

        // Red light is lost first, then green: turquoise over sand, deep blue further out
        vec3 sea = mix(vec3(.008, .17, .33), vec3(.22, .74, .66), exp(-d * vec3(3.4, 2.3, 1.9)));
        vec3 pool = mix(vec3(.01, .20, .42), vec3(.26, .72, .86), exp(-d * vec3(2.6, 1.7, 1.2)));
        vec3 col = mix(sea, pool, cold);
        // A wallow is brown, whatever its depth
        col = mix(col, mix(vec3(.26, .20, .125), vec3(.15, .115, .075), smoothstep(0., .7, d)), info.a * .92);
        // Light shining through the tops of the waves
        col += vec3(.02, .13, .12) * (swell.z * .75 + wave.z * .6) * calm;

        // Sunlight gathered by the surface, dancing on the bottom. Two layers, so it never repeats
        vec2 bent = w + lean * .3;
        float dance = min(texture2D(uLight, bent / 5.3 + uTime * vec2(.012, .016)).r, texture2D(uLight, TURN * bent / 4.4 - uTime * vec2(.017, .009)).r);
        col += vec3(.55, .62, .5) * dance * exp(-d * 2.6) * smoothstep(.02, .12, d) * (1. - .8 * info.a);

        // The sky, more of it the flatter you look
        vec3 n = normalize(vec3(-lean.x * .34 * calm, 1., -lean.y * .34 * calm));
        vec3 v = normalize(cameraPosition - vAt);
        vec3 r = reflect(-v, n);
        float cloud = texture2D(uLight, r.xz / max(r.y, .25) * .32 + w * .006 + uTime * .002).b;
        vec3 sky = mix(mix(vec3(.62, .82, .93), vec3(.20, .46, .80), clamp(r.y * 1.15, 0., 1.)), vec3(.98, .98, .96), cloud * .8);
        sky = mix(sky, vec3(.52, .44, .32), info.a * .75);
        float mirror = (.05 + .95 * pow(1. - max(dot(n, v), 0.), 3.4)) * (1. - .7 * info.a);
        col = mix(col, sky, min(mirror * 1.15, .8));

        // Sun on the water: a broad shine, and sparkles on the ripples. This sun stands ahead of you, or you'd never see it
        vec3 h = normalize(normalize(vec3(-.42, .62, -.66)) + v);
        vec3 fine = normalize(vec3(-(lean.x + ripple.x * .6) * .34, 1., -(lean.y + ripple.y * .6) * .34));
        col += vec3(1., .93, .78) * (pow(max(dot(n, h), 0.), 70.) * .1 + pow(max(dot(fine, h), 0.), 900.) * 1.2 * calm);

        // Foam: on the shore, round whatever stands in the water, and in waves that wash in and fade away
        vec2 drift = lean * .12;
        float lace = texture2D(uLight, w / 3.7 + drift + uTime * .006).g * .62 + texture2D(uLight, TURN * w / 2.1 - drift - uTime * .009).g * .38;
        float rim = 1. - smoothstep(.0, .085 + .03 * sin(uTime * 1.1 + w.x * .7), d);
        float turn = swell.z * .2 + wave.z * .08;
        float phase = fract(uTime * .12 + turn + w.x * .013);
        float line = d - mix(.42, .0, phase);
        // Sharp in front, torn to lace behind
        float wash = smoothstep(-.02, .0, line) * (1. - smoothstep(.0, .13, line)) * smoothstep(0., .25, phase) * smoothstep(1., .75, phase);
        float ring = smoothstep(.25, .95, info.g + .1 * sin(uTime * 1.9 + w.x * 3.));
        float much = clamp(max(rim * .72, max(wash * .5, ring * .58)), 0., 1.) * (1. - .8 * max(cold, info.a));
        float foam = smoothstep(.95 - much, 1.45 - much, lace + .1) * smoothstep(0., .25, much);
        col = mix(col, vec3(.93, .97, .96), foam * .92);

        gl_FragColor = vec4(col, max(max(mix(.42, .96, smoothstep(0., .5, d)), foam * .95), max(mirror, info.a * .88)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

/** Makes the tops of plants lean with the wind while their roots stay put. `amount` is how far, in metres, at 1 m above where each one grows (`aRoot`). */
export function sway(mat: THREE.Material, amount: number): THREE.Material {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = clock;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime;\nattribute float aRoot;').replace(
      '#include <project_vertex>',
      /* glsl */ `
      vec4 at = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        at = instanceMatrix * at;
      #endif
      at = modelMatrix * at;
      float gust = sin(uTime * 1.3 + at.x * .35 + at.z * .2) * .6 + sin(uTime * 2.9 + at.x * 1.3 - at.z * .9) * .4;
      at.xz += vec2(1., .35) * gust * ${amount.toFixed(3)} * max(at.y - aRoot, 0.);
      vec4 mvPosition = viewMatrix * at;
      gl_Position = projectionMatrix * mvPosition;`,
    );
  };
  mat.customProgramCacheKey = () => `sway${amount}`;
  return mat;
}

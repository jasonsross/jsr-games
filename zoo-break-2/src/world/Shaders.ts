import * as THREE from 'three';

/**
 * Custom Option C Three.js shaders matching zoo-break-2-spec.md:
 * 1. Shimmering depth-tinted stylized pond/fountain water
 * 2. Spherical-normal wind-swaying storybook tree foliage
 * 3. Soft terrain-edge splat-blended courtyard ground (grass / cobblestone / sand)
 */

export interface WaterUniforms {
  uTime: { value: number };
  uMotionScale: { value: number };
  uShallowColor: { value: THREE.Color };
  uDeepColor: { value: THREE.Color };
  uFoamColor: { value: THREE.Color };
  uSunDir: { value: THREE.Vector3 };
}

export function createStylizedWaterMaterial(options?: {
  shallowHex?: string;
  deepHex?: string;
  opacity?: number;
  rippleStrength?: number;
}): { material: THREE.ShaderMaterial; uniforms: WaterUniforms } {
  const uniforms: WaterUniforms = {
    uTime: { value: 0 },
    uMotionScale: { value: 1 },
    uShallowColor: { value: new THREE.Color(options?.shallowHex ?? '#64c2c4') },
    uDeepColor: { value: new THREE.Color(options?.deepHex ?? '#2c7e93') },
    uFoamColor: { value: new THREE.Color('#eef8f6') },
    uSunDir: { value: new THREE.Vector3(-0.55, 0.78, -0.35).normalize() },
  };
  const opacity = options?.opacity ?? 0.9;
  const rippleAmp = options?.rippleStrength ?? 0.025;

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uMotionScale;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec3 pos = position;
        float wave = sin(pos.x * 2.6 + uTime * 2.2) * cos(pos.y * 2.4 - uTime * 1.7);
        pos.z += wave * ${rippleAmp.toFixed(4)} * uMotionScale;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uMotionScale;
      uniform vec3 uShallowColor;
      uniform vec3 uDeepColor;
      uniform vec3 uFoamColor;
      uniform vec3 uSunDir;
      varying vec2 vUv;
      varying vec3 vWorldPos;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
      }

      float noise(vec2 p) {
        vec2 i = floor(p);
        vec2 f = fract(p);
        vec2 u = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        // Radial depth proxy from UV center (0.5, 0.5)
        vec2 centered = (vUv - 0.5) * 2.0;
        float edgeDist = clamp(1.0 - length(centered), 0.0, 1.0);
        float depthFac = smoothstep(0.0, 0.72, edgeDist);

        float t = uTime * 0.55 * max(0.15, uMotionScale);
        vec2 p1 = vWorldPos.xz * 0.85 + vec2(t * 0.45, -t * 0.30);
        vec2 p2 = vWorldPos.xz * 1.45 + vec2(-t * 0.35, t * 0.42);
        float c1 = noise(p1);
        float c2 = noise(p2);
        float caustic = smoothstep(0.56, 0.82, c1 * 0.55 + c2 * 0.55);

        vec3 col = mix(uShallowColor, uDeepColor, depthFac);
        // Soft sunlit storybook caustics
        col = mix(col, vec3(0.76, 0.94, 0.92), caustic * 0.32);

        // Sparkling golden-white sun glints
        float glint = smoothstep(0.76, 0.93, noise(vWorldPos.xz * 2.6 + vec2(t * 0.9, t * 0.6)));
        col += vec3(1.0, 0.97, 0.84) * glint * 0.34;

        // Animated lacy shore foam ring near water edge
        float foamWave = sin(edgeDist * 26.0 - uTime * 2.6 * max(0.2, uMotionScale)) * 0.5 + 0.5;
        float shoreFoam = smoothstep(0.24, 0.02, edgeDist) * (0.58 + 0.42 * foamWave);
        col = mix(col, uFoamColor, clamp(shoreFoam, 0.0, 0.85));

        float alpha = smoothstep(0.0, 0.08, edgeDist) * ${opacity.toFixed(2)};
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  return { material, uniforms };
}

export interface FoliageUniforms {
  uTime: { value: number };
  uMotionScale: { value: number };
  uSunDir: { value: THREE.Vector3 };
}

/**
 * Option C spherical-normal wind-swaying foliage material.
 * Gives multi-puff storybook trees & hedges that warm, sunlit, painterly
 * Link's Awakening / Captain Toad canopy shading without faceted sphere seams.
 */
export function createStorybookFoliageMaterial(
  baseHex: string,
  sunHex: string,
  shadowHex: string,
  swayAmp = 0.08
): { material: THREE.MeshStandardMaterial; uniforms: FoliageUniforms } {
  const uniforms: FoliageUniforms = {
    uTime: { value: 0 },
    uMotionScale: { value: 1 },
    uSunDir: { value: new THREE.Vector3(-0.55, 0.78, -0.35).normalize() },
  };

  const material = new THREE.MeshStandardMaterial({
    color: new THREE.Color(baseHex),
    roughness: 0.86,
    metalness: 0.0,
  });

  const cBase = new THREE.Color(baseHex);
  const cSun = new THREE.Color(sunHex);
  const cShad = new THREE.Color(shadowHex);

  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = uniforms.uTime;
    shader.uniforms.uMotionScale = uniforms.uMotionScale;
    shader.uniforms.uSunDir = uniforms.uSunDir;
    shader.uniforms.uColBase = { value: cBase };
    shader.uniforms.uColSun = { value: cSun };
    shader.uniforms.uColShad = { value: cShad };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform float uTime;
        uniform float uMotionScale;
        varying vec3 vCanopyLocal;
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vCanopyLocal = position;
        float sway = sin(uTime * 1.9 + position.x * 1.8 + position.z * 1.4) * ${swayAmp.toFixed(4)} * uMotionScale;
        float liftFactor = clamp((position.y + 0.6) * 0.6, 0.0, 1.3);
        transformed.x += sway * liftFactor;
        transformed.z += cos(uTime * 1.5 + position.z * 1.7) * ${(swayAmp * 0.7).toFixed(4)} * uMotionScale * liftFactor;
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform vec3 uSunDir;
        uniform vec3 uColBase;
        uniform vec3 uColSun;
        uniform vec3 uColShad;
        varying vec3 vCanopyLocal;
        `
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `
        #include <color_fragment>
        // Smooth spherical canopy normal approximation for lush unified storybook shading
        vec3 sphN = normalize(vCanopyLocal + vec3(0.0, 0.35, 0.0));
        float sunDot = clamp(dot(sphN, normalize(uSunDir)) * 0.5 + 0.5, 0.0, 1.0);
        vec3 painterly = mix(uColShad, uColBase, smoothstep(0.18, 0.62, sunDot));
        painterly = mix(painterly, uColSun, smoothstep(0.58, 0.94, sunDot));
        diffuseColor.rgb = painterly;
        `
      );
  };

  return { material, uniforms };
}

/**
 * Generates a smooth splat-map canvas texture and custom Three.js ground material
 * that softly blends grass.png (base), cobblestone.png (R channel), sand_paddock.png (G channel),
 * and soft darker pond-bed soil (B channel) with zero harsh polygon seams!
 */
export function createCourtyardTerrainMaterial(
  grassTex: THREE.Texture,
  cobbleTex: THREE.Texture,
  sandTex: THREE.Texture,
  splatTex: THREE.CanvasTexture
): THREE.MeshStandardMaterial {
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
  });

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uGrassTex = { value: grassTex };
    shader.uniforms.uCobbleTex = { value: cobbleTex };
    shader.uniforms.uSandTex = { value: sandTex };
    shader.uniforms.uSplatTex = { value: splatTex };

    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        varying vec2 vTerrainUv;
        varying vec3 vWorldPos;
        `
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `
        #include <begin_vertex>
        vTerrainUv = uv;
        vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;
        `
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `
        #include <common>
        uniform sampler2D uGrassTex;
        uniform sampler2D uCobbleTex;
        uniform sampler2D uSandTex;
        uniform sampler2D uSplatTex;
        varying vec2 vTerrainUv;
        varying vec3 vWorldPos;
        `
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec4 splat = texture2D(uSplatTex, vTerrainUv);
        vec2 uvGrass = vWorldPos.xz * 0.24;
        vec2 uvCobble = vWorldPos.xz * 0.34;
        vec2 uvSand = vWorldPos.xz * 0.22;

        vec3 colGrass = texture2D(uGrassTex, uvGrass).rgb;
        vec3 colCobble = texture2D(uCobbleTex, uvCobble).rgb;
        vec3 colSand = texture2D(uSandTex, uvSand).rgb;
        vec3 colPondBed = vec3(0.24, 0.36, 0.32);

        // Soft painterly edge blending: grass -> sand paddock -> cobblestone plaza -> pond basin
        vec3 blended = mix(colGrass, colSand, splat.g);
        blended = mix(blended, colCobble, splat.r);
        blended = mix(blended, colPondBed, splat.b);

        // Subtle warm sunlit vignette across the diorama
        float distFade = smoothstep(11.0, 22.0, length(vWorldPos.xz));
        blended = mix(blended, blended * vec3(0.86, 0.90, 0.80), distFade * 0.45);
        diffuseColor.rgb *= blended;
        `
      );
  };

  return mat;
}

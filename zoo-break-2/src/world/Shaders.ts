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

export interface FountainWaterUniforms {
  uTime: { value: number };
  uMotionScale: { value: number };
  uSplashRadius: { value: number };
  uSunDir: { value: THREE.Vector3 };
}

/**
 * Industry-standard stylized 3D fountain basin water:
 * - Analytical concentric + organic wave normals for Fresnel sky reflection & crisp sun specular glints
 * - Translucent depth-tinted turquoise that lets carved stone floor subtly show through
 * - Animated frothy splash-ring foam aligned to where falling water arcs impact the basin
 */
export function createFountainWaterMaterial(options?: {
  splashRadiusNorm?: number;
  opacity?: number;
}): { material: THREE.ShaderMaterial; uniforms: FountainWaterUniforms } {
  const uniforms: FountainWaterUniforms = {
    uTime: { value: 0 },
    uMotionScale: { value: 1 },
    uSplashRadius: { value: options?.splashRadiusNorm ?? 0.72 },
    uSunDir: { value: new THREE.Vector3(-0.55, 0.78, 0.45).normalize() },
  };
  const opacity = options?.opacity ?? 0.84;

  const material = new THREE.ShaderMaterial({
    uniforms: uniforms as unknown as Record<string, THREE.IUniform>,
    transparent: true,
    depthWrite: false,
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uMotionScale;
      uniform float uSplashRadius;
      varying vec2 vUv;
      varying vec3 vWorldPos;
      void main() {
        vUv = uv;
        vec3 pos = position;
        vec2 c = (uv - 0.5) * 2.0;
        float r = length(c);
        float ripple = sin((r - uSplashRadius) * 28.0 - uTime * 5.2 * max(0.15, uMotionScale))
                     * exp(-abs(r - uSplashRadius) * 3.5);
        pos.z += ripple * 0.014 * uMotionScale;
        vec4 wp = modelMatrix * vec4(pos, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uMotionScale;
      uniform float uSplashRadius;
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
          mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
          mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
          u.y
        );
      }

      void main() {
        vec2 c = (vUv - 0.5) * 2.0;
        float r = length(c);
        if (r > 1.0) discard;

        float t = uTime * max(0.15, uMotionScale);
        vec2 dir = r > 1e-4 ? c / r : vec2(1.0, 0.0);

        // Concentric ripples radiating from splash ring + soft organic shimmer
        float dSplash = abs(r - uSplashRadius);
        float ringWave = cos((r - uSplashRadius) * 30.0 - t * 5.4) * exp(-dSplash * 3.2);
        float n1 = noise(vWorldPos.xz * 3.2 + vec2(t * 0.7, -t * 0.5));
        float n2 = noise(vWorldPos.xz * 5.8 + vec2(-t * 0.5, t * 0.8));
        float caustic = smoothstep(0.50, 0.82, n1 * 0.55 + n2 * 0.55);

        // Perturbed normal for crisp Fresnel + sun specular sparkle
        vec3 N = normalize(vec3(
          dir.x * ringWave * 0.24 + (n1 - 0.5) * 0.16,
          1.0,
          dir.y * ringWave * 0.24 + (n2 - 0.5) * 0.16
        ));
        vec3 V = normalize(cameraPosition - vWorldPos);
        vec3 H = normalize(uSunDir + V);
        float fresnel = pow(1.0 - max(dot(N, V), 0.0), 3.0);
        float spec = pow(max(dot(N, H), 0.0), 46.0);

        // Depth-tinted storybook turquoise water + sky reflection
        vec3 shallowCol = vec3(0.45, 0.85, 0.86);
        vec3 deepCol = vec3(0.15, 0.53, 0.66);
        vec3 skyReflect = vec3(0.84, 0.95, 0.98);
        vec3 col = mix(deepCol, shallowCol, smoothstep(0.45, 0.98, r));
        col = mix(col, vec3(0.74, 0.96, 0.96), caustic * 0.34);
        col = mix(col, skyReflect, fresnel * 0.42);
        col += vec3(1.0, 0.98, 0.90) * spec * 0.85;

        // Animated lacy foam at splash impact ring + gentle rim meniscus
        float splashNoise = 0.62 + 0.38 * noise(vec2(atan(c.y, c.x) * 4.5, t * 2.2));
        float splashFoam = smoothstep(0.15, 0.01, dSplash) * splashNoise;
        float rimFoam = smoothstep(0.88, 0.99, r) * (0.45 + 0.35 * sin(r * 35.0 - t * 3.0));
        float foam = clamp(splashFoam * 0.82 + rimFoam * 0.55, 0.0, 0.92);
        col = mix(col, vec3(0.95, 0.99, 1.0), foam);

        float alpha = clamp(${opacity.toFixed(2)} + foam * 0.14 + spec * 0.12, 0.0, 0.96);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });

  return { material, uniforms };
}

/**
 * Scrolling translucent aqua-and-foam shader for smooth parabolic fountain water arcs.
 */
export function createWaterStreamMaterial(): {
  material: THREE.ShaderMaterial;
  uniforms: { uTime: { value: number }; uMotionScale: { value: number } };
} {
  const uniforms = {
    uTime: { value: 0 },
    uMotionScale: { value: 1 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform float uMotionScale;
      varying vec2 vUv;
      void main() {
        float t = uTime * 2.8 * max(0.2, uMotionScale);
        float flow1 = sin((vUv.x * 16.0 - t * 4.0) + sin(vUv.y * 6.283) * 0.6) * 0.5 + 0.5;
        float flow2 = sin((vUv.x * 26.0 - t * 6.2) - vUv.y * 12.566) * 0.5 + 0.5;
        float streak = smoothstep(0.32, 0.88, flow1 * 0.6 + flow2 * 0.4);

        vec3 aqua = vec3(0.56, 0.90, 0.94);
        vec3 foam = vec3(0.96, 0.99, 1.0);
        vec3 col = mix(aqua, foam, streak * 0.72 + smoothstep(0.75, 1.0, vUv.x) * 0.35);

        // Soft fade at spout exit and water entry
        float endFade = smoothstep(0.0, 0.08, vUv.x) * smoothstep(1.0, 0.90, vUv.x);
        float alpha = (0.48 + 0.38 * streak) * endFade;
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

import * as THREE from 'three';

/*
 * Nearly everything that throws a shadow in a level stands still. So the whole level's shadows are drawn once, before you
 * start, and only the animals, keepers and other moving things are drawn again for every picture. The sun is two lights
 * to three.js, but the second one only brings the moving shadows: the sunlight itself is counted once.
 */
const chunk = THREE.ShaderChunk;
chunk.shadowmap_pars_fragment = chunk.shadowmap_pars_fragment.replace('uniform sampler2D directionalShadowMap', 'uniform sampler2DShadow directionalShadowMap').replace(
  /#endif\s*$/,
  /* glsl */ `
  // The graphics chip compares and blends four dots by itself in each of these.
  float getShadow(sampler2DShadow map, vec2 size, float strength, float bias, float radius, vec4 at) {
    vec3 p = at.xyz / at.w;
    p.z += bias;
    if (p.x < 0. || p.x > 1. || p.y < 0. || p.y > 1. || p.z > 1.) return 1.;
    vec2 d = radius / size;
    return .25 * (texture(map, p + vec3(-d.x, -d.y * .4, 0.)) + texture(map, p + vec3(d.x * .4, -d.y, 0.)) + texture(map, p + vec3(d.x, d.y * .4, 0.)) + texture(map, p + vec3(-d.x * .4, d.y, 0.)));
  }
#endif`,
);
const loop = /#pragma unroll_loop_start\s*for \( int i = 0; i < NUM_DIR_LIGHTS; i \+\+ \) \{[\s\S]*?#pragma unroll_loop_end/;
chunk.lights_fragment_begin = chunk.lights_fragment_begin.replace(
  loop,
  /* glsl */ `
  directionalLight = directionalLights[0];
  getDirectionalLightInfo(directionalLight, directLight);
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS == 2
  if (receiveShadow && dot(geometryNormal, directLight.direction) > 0.) {
    float sun = getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, 1., directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]);
    directLight.color *= min(sun, getShadow(directionalShadowMap[1], directionalLightShadows[1].shadowMapSize, 1., directionalLightShadows[1].shadowBias, directionalLightShadows[1].shadowRadius, vDirectionalShadowCoord[1]));
  }
  #endif
  RE_Direct(directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);`,
);

/** What stands still and throws a shadow is also on this layer. */
const STILL = 3;
/** How far round the player moving things have shadows, in metres each way. */
const NEAR = 19;
const ALL = 48;
const SIZE = 2048;

/** A picture of how far away things are, which can be compared while it's read. */
function target(w: number, h: number): THREE.WebGLRenderTarget {
  const depth = new THREE.DepthTexture(w, h, THREE.UnsignedShortType);
  depth.compareFunction = THREE.LessEqualCompare;
  depth.magFilter = depth.minFilter = THREE.LinearFilter;
  const t = new THREE.WebGLRenderTarget(w, h, { format: THREE.RedFormat, depthTexture: depth, generateMipmaps: false });
  return t;
}

export class Sun {
  readonly lights = new THREE.Group();
  private readonly still: THREE.DirectionalLight;
  private readonly moving: THREE.DirectionalLight;
  private readonly targets: THREE.WebGLRenderTarget[];
  /** Holds what to draw without taking it out of the real scene. */
  private readonly stage = new THREE.Scene();
  private readonly x = new THREE.Vector3();
  private readonly y = new THREE.Vector3();
  private readonly z = new THREE.Vector3();
  private half = NEAR;
  /** Leaves the moving shadows as they were, for the speed test. */
  skip = false;

  constructor(private readonly renderer: THREE.WebGLRenderer, color: string, strength: number, private readonly from: THREE.Vector3, halfX: number, halfZ: number) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.autoUpdate = false;
    // "Up" in the shadow picture is the way the level runs, so that the level fills it.
    const north = new THREE.Vector3(0, 0, -1);
    new THREE.Matrix4().lookAt(from, new THREE.Vector3(), north).extractBasis(this.x, this.y, this.z);
    const light = (w: number, h: number) => {
      const l = new THREE.DirectionalLight(color, strength);
      l.castShadow = true;
      l.shadow.autoUpdate = false;
      l.shadow.mapSize.set(w, h);
      l.shadow.normalBias = 0.04;
      l.shadow.radius = 0.85;
      l.shadow.camera.up.copy(north);
      this.lights.add(l, l.target);
      return l;
    };
    // The level and a little way beyond, and as high as the lighthouse
    const edge = { x: 0, y: 0, z: 0 };
    for (const [px, py, pz] of [[1, 9, 1], [1, 9, -1], [1, -2, 1], [1, -2, -1]]) {
      const p = new THREE.Vector3(px * (halfX + 7), py, pz * (halfZ + 7));
      for (const a of ['x', 'y', 'z'] as const) edge[a] = Math.max(edge[a], Math.abs(p.dot(this[a])));
    }
    const most = Math.min(4096, renderer.capabilities.maxTextureSize);
    const dots = (metres: number) => Math.min(most, Math.ceil((metres * 2) / 0.02 / 256) * 256);
    this.still = light(dots(edge.x), dots(edge.y));
    this.still.position.copy(from).setLength(edge.z + 5);
    Object.assign(this.still.shadow.camera, { left: -edge.x, right: edge.x, top: edge.y, bottom: -edge.y, near: 1, far: edge.z * 2 + 10 });
    this.still.shadow.bias = -0.02 / (edge.z * 2 + 9);
    this.moving = light(SIZE, SIZE);
    this.setWide(false);

    this.targets = [this.still, this.moving].map((l) => {
      const t = target(l.shadow.mapSize.x, l.shadow.mapSize.y);
      // three.js hands this texture to everything the sun shines on.
      l.shadow.map = { texture: t.depthTexture, dispose: () => t.dispose() } as unknown as THREE.WebGLRenderTarget;
      return t;
    });
    const depth = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 1.6, polygonOffsetUnits: 3 });
    this.stage.overrideMaterial = depth;
    this.stage.matrixWorldAutoUpdate = false;
  }

  /** Free camera: moving shadows over the whole level, instead of sharper ones near the player. */
  setWide(on: boolean): void {
    this.half = on ? ALL : NEAR;
    Object.assign(this.moving.shadow.camera, { left: -this.half, right: this.half, top: this.half, bottom: -this.half, near: 2, far: on ? 140 : 60 });
    this.moving.shadow.bias = -0.02 / (on ? 138 : 58);
  }

  private draw(l: THREE.DirectionalLight, into: THREE.WebGLRenderTarget, things: THREE.Object3D[]): void {
    l.updateMatrixWorld();
    l.target.updateMatrixWorld();
    l.shadow.camera.updateProjectionMatrix();
    l.shadow.updateMatrices(l);
    this.stage.children = things;
    this.renderer.setRenderTarget(into);
    this.renderer.render(this.stage, l.shadow.camera);
    // Only how far away things are is needed: the colours needn't be kept
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    gl.invalidateFramebuffer(gl.FRAMEBUFFER, [gl.COLOR_ATTACHMENT0]);
    this.renderer.setRenderTarget(null);
  }

  /** Once, when everything is in its place: the shadows of all that never moves. */
  drawStill(scene: THREE.Scene, moving: THREE.Object3D[]): void {
    scene.updateMatrixWorld();
    for (const m of moving) m.traverse((o) => (o.castShadow = false));
    scene.traverse((o) => (o as THREE.Mesh).isMesh && o.castShadow && o.layers.enable(STILL));
    this.still.shadow.camera.layers.set(STILL);
    this.draw(this.still, this.targets[0], [scene]);
  }

  /** Every picture: the shadows of these, round `look`. Everything must know its place already (`updateMatrixWorld`). */
  drawMoving(look: THREE.Vector3, moving: THREE.Object3D[]): void {
    if (this.skip) return;
    // Moves by whole dots of the shadow picture, or the edges of the shadows would crawl.
    const dot = (this.half * 2) / SIZE;
    const middle = this.moving.target.position.set(0, 0, 0);
    if (this.half === NEAR) {
      for (const a of [this.x, this.y]) middle.addScaledVector(a, Math.round(look.dot(a) / dot) * dot);
      middle.addScaledVector(this.z, look.dot(this.z));
    }
    this.moving.position.copy(middle).addScaledVector(this.from, this.half === NEAR ? 1 : 2.4);
    this.draw(this.moving, this.targets[1], moving);
  }
}

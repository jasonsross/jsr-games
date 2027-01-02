import * as THREE from 'three';
import { GLTFLoader, type GLTFParser } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { CLOSE_UP } from './level/closeUp';
import insides from './insides.json';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

/** A texture's file, and the moment it's in. */
interface Wanted {
  url: string;
  coming?: Promise<void>;
}

/** What's been packed by tools/pack: shapes come first, and each texture can wait until it's needed. */
export class ModelLoader extends GLTFLoader {
  private readonly ktx: KTX2Loader;
  private readonly wanted = new Map<THREE.Texture, Wanted>();
  private readonly byUrl = new Map<string, THREE.Texture>();
  /** Graphics memory used by the textures that are in, in bytes. */
  memory = 0;
  /** Once the game is running: hand the graphics chip one texture per picture, instead of several at once. */
  paced = false;
  private readonly queue: (() => void)[] = [];

  /** `patient`: don't wait for textures. They show their average colour until `textures` has fetched them. */
  constructor(private readonly renderer: THREE.WebGLRenderer, patient = false) {
    super();
    this.ktx = new KTX2Loader().setTranscoderPath('./libs/basis/').detectSupport(renderer);
    this.ktx.init();
    this.setMeshoptDecoder(MeshoptDecoder);
    this.register(() => ({
      name: 'zb2_nothing_unseen',
      afterRoot: async ({ scene }) =>
        scene.traverse((o) => {
          const mat = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
          if (!mat) return;
          // Notes on which close-up pattern goes where: see closeUp.ts
          const { attributes } = (o as THREE.Mesh).geometry;
          if (attributes._close) {
            attributes.color = attributes._close;
            delete attributes._close;
            mat.vertexColors = CLOSE_UP.on;
          }
          // Nothing here is metal, yet every dot of everything looked up how much of a metal it is.
          if (mat.metalness === 0) mat.metalnessMap = null;
          // Insides that nobody ever sees: see tools/playtest/sides.mjs
          if (((insides as Record<string, number>)[mat.name] ?? 100) <= 2) mat.side = THREE.FrontSide;
        }),
    }));
    // Takes the place of three's own plugin of this name, which would hold each model back until its textures are in.
    this.register((parser: GLTFParser) => ({
      name: 'KHR_texture_basisu',
      loadTexture: (index: number) => {
        const { json } = parser;
        const source = json.textures[index].extensions?.KHR_texture_basisu?.source;
        if (source === undefined) return null;
        const image = json.images[source];
        const url = (parser as unknown as { options: { path: string } }).options.path + image.uri;
        const texture = this.byUrl.get(url) ?? this.promise(url, image.extras.average);
        parser.associations.set(texture, { textures: index });
        return patient ? Promise.resolve(texture) : this.fetch(texture).then(() => texture);
      },
    }));
  }

  /** Notes on each shape which file it came from, for the tools that measure models. */
  override async loadAsync(...[url, each]: Parameters<GLTFLoader['loadAsync']>): ReturnType<GLTFLoader['loadAsync']> {
    const gltf = await super.loadAsync(url, each);
    gltf.scene.traverse((o) => {
      const index = (o as THREE.Mesh).geometry?.index;
      if (index) index.name = url.replace(/^.*models\/|\?.*$/g, '');
    });
    return gltf;
  }

  /** One flat colour for now, in the very texture that the real picture will go into, so that copies of its material get it too. */
  private promise(url: string, [r, g, b]: number[]): THREE.Texture {
    const t = new THREE.CompressedTexture([{ data: new Uint8Array([r, g, b, 255]), width: 1, height: 1 }], 1, 1, THREE.RGBAFormat as unknown as THREE.CompressedPixelFormat);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.magFilter = THREE.LinearFilter;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.anisotropy = 2;
    t.needsUpdate = true;
    this.wanted.set(t, { url });
    this.byUrl.set(url, t);
    return t;
  }

  private fetch(t: THREE.Texture): Promise<void> {
    const w = this.wanted.get(t);
    if (!w) return Promise.resolve();
    return (w.coming ??= this.ktx.loadAsync(w.url).then(async (real) => {
      if (this.paced) await new Promise<void>((go) => this.queue.push(go));
      // A texture's size and format are fixed once it's on the graphics chip: let go of the flat one first.
      t.dispose();
      t.image = real.image;
      t.mipmaps = real.mipmaps;
      t.format = real.format;
      t.type = real.type;
      t.needsUpdate = true;
      this.renderer.initTexture(t);
      for (const m of real.mipmaps ?? []) this.memory += (m as unknown as { data: Uint8Array }).data.byteLength;
    }));
  }

  /** Call once for every picture drawn. */
  settle(): void {
    this.queue.shift()?.();
  }

  /** Fetches the textures on these things, a few at a time and in this order. */
  async textures(things: THREE.Object3D[], each = () => {}, atOnce = 8): Promise<void> {
    const list = [...new Set(things.flatMap((thing) => this.on(thing)))];
    const next = async (): Promise<void> => {
      for (let t = list.shift(); t; t = list.shift()) {
        await this.fetch(t);
        each();
      }
    };
    await Promise.all(Array.from({ length: atOnce }, next));
  }

  /** The textures still to come on this thing and everything in it. */
  on(thing: THREE.Object3D): THREE.Texture[] {
    const found = new Set<THREE.Texture>();
    thing.traverse((o) => {
      const mat = (o as THREE.Mesh).material;
      for (const m of Array.isArray(mat) ? mat : mat ? [mat] : []) {
        for (const v of Object.values(m)) if (v instanceof THREE.Texture && this.wanted.has(v)) found.add(v);
      }
    });
    return [...found];
  }
}

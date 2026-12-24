import {
  BufferAttribute,
  DataTexture,
  EquirectangularReflectionMapping,
  LinearFilter,
  LinearMipmapLinearFilter,
  Texture,
  SRGBColorSpace,
  type BufferGeometry,
  type Mesh,
} from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import manifest from './manifest.json';
import type { Tier } from './tier';

export type Baked = { dusk: Texture; fire: Texture };

export type StudioAssets = {
  geometry: { Room: BufferGeometry; Near: BufferGeometry; KilnDoor: BufferGeometry };
  doorOrigin: [number, number, number];
  room: Baked;
  near: Baked;
  things: Map<string, BufferGeometry>;
  env: { wheel: DataTexture; shelf: DataTexture; ware: DataTexture; sill: DataTexture; back: DataTexture };
};

type FileName = keyof typeof manifest.files;

/** Reads a file while reporting every byte as it lands. */
async function fetchBytes(url: string, onBytes: (n: number) => void): Promise<Blob> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  if (!response.body) {
    const blob = await response.blob();
    onBytes(blob.size);
    return blob;
  }
  const reader = response.body.getReader();
  const parts: BlobPart[] = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value as Uint8Array<ArrayBuffer>);
    onBytes(value.byteLength);
  }
  return new Blob(parts, { type: response.headers.get('content-type') ?? '' });
}

async function toTexture(blob: Blob): Promise<Texture> {
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none' });
  const texture = new Texture(bitmap);
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.magFilter = LinearFilter;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  // the browser's copy is not needed once it is on the graphics card
  texture.onUpdate = () => {
    bitmap.close();
    texture.onUpdate = null;
  };
  return texture;
}

export async function loadStudio(tier: Tier, base: string, onProgress: (fraction: number) => void): Promise<StudioAssets> {
  const set = tier === 'full' ? 'full' : 'lite';
  const names = {
    model: 'studio.glb',
    roomDusk: `room-dusk-${set}.webp`,
    roomFire: 'room-fire.webp',
    nearDusk: `near-dusk-${set}.webp`,
    nearFire: 'near-fire.webp',
    things: 'things.glb',
    envWheel: `env-wheel-${set}.hdr`,
    envShelf: `env-shelf-${set}.hdr`,
    envWare: 'env-ware.hdr',
    envSill: 'env-sill.hdr',
    envBack: 'env-back.hdr',
  } satisfies Record<string, FileName>;
  const total = Object.values(names).reduce((sum, name) => sum + manifest.files[name as FileName], 0);
  let got = 0;
  const get = (name: string) =>
    fetchBytes(`${base}${name}?v=${manifest.version}`, (n) => {
      got += n;
      onProgress(Math.min(1, got / total));
    });

  const [model, roomDusk, roomFire, nearDusk, nearFire, things, envWheel, envShelf, envWare, envSill, envBack] = await Promise.all([
    get(names.model),
    get(names.roomDusk),
    get(names.roomFire),
    get(names.nearDusk),
    get(names.nearFire),
    get(names.things),
    get(names.envWheel),
    get(names.envShelf),
    get(names.envWare),
    get(names.envSill),
    get(names.envBack),
  ]);

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const [gltf, loose] = await Promise.all([
    loader.parseAsync(await model.arrayBuffer(), ''),
    loader.parseAsync(await things.arrayBuffer(), ''),
  ]);
  loose.scene.updateMatrixWorld(true);
  const mesh = (name: string) => {
    const found = gltf.scene.getObjectByName(name) as Mesh | undefined;
    if (!found) throw new Error(`studio.glb has no node called ${name}`);
    return found;
  };
  gltf.scene.updateMatrixWorld(true);
  const settle = (m: Mesh) => {
    // compression stores positions as small integers, with the way back in the node
    for (const name of ['position', 'normal']) {
      const packed = m.geometry.getAttribute(name);
      if (!packed) continue;
      const open = new Float32Array(packed.count * 3);
      for (let i = 0; i < packed.count; i++) {
        open[i * 3] = packed.getX(i);
        open[i * 3 + 1] = packed.getY(i);
        open[i * 3 + 2] = packed.getZ(i);
      }
      m.geometry.setAttribute(name, new BufferAttribute(open, 3));
    }
    return m.geometry.applyMatrix4(m.matrixWorld);
  };
  const thingGeometry = new Map<string, BufferGeometry>();
  loose.scene.traverse((o) => {
    if ((o as Mesh).isMesh) thingGeometry.set(o.name, settle(o as Mesh));
  });
  const env = async (blob: Blob) => {
    const { data, width, height, type } = new HDRLoader().parse(await blob.arrayBuffer());
    const texture = new DataTexture(data as Uint16Array<ArrayBuffer>, width, height, undefined, type);
    texture.mapping = EquirectangularReflectionMapping;
    texture.minFilter = texture.magFilter = LinearFilter;
    texture.flipY = true;
    texture.needsUpdate = true;
    return texture;
  };
  const [a, b, c, d, wheel, shelf, ware, sill, back] = await Promise.all([
    toTexture(roomDusk),
    toTexture(roomFire),
    toTexture(nearDusk),
    toTexture(nearFire),
    env(envWheel),
    env(envShelf),
    env(envWare),
    env(envSill),
    env(envBack),
  ]);
  return {
    geometry: { Room: settle(mesh('Room')), Near: settle(mesh('Near')), KilnDoor: settle(mesh('KilnDoor')) },
    doorOrigin: [0.8, 0, -0.936],
    room: { dusk: a, fire: b },
    near: { dusk: c, fire: d },
    things: thingGeometry,
    env: { wheel, shelf, ware, sill, back },
  };
}

export const RANGE = manifest.range;

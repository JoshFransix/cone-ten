import type { MeshPhysicalMaterial } from 'three';
import type { PotUniforms } from './potMaterial';

type Colour = readonly [number, number, number];

export type Glaze = {
  name: string;
  /** for the middle of a sentence */
  called: string;
  note: string;
  /** where it breaks over an edge, where it is even, where it pools, and as dry powder */
  thin: Colour;
  body: Colour;
  pool: Colour;
  raw: Colour;
  /** the bucket, in shadow and in light */
  wet: readonly [Colour, Colour];
  /** how thickly it goes on, compared with ash */
  cover: number;
  /** how far it creeps down the wall as it melts */
  run: number;
  /** cracks per metre or so, and how dark they stain */
  crackle: number;
  stain: number;
  /** iron specks burning through from the clay */
  speck: number;
  /** rust streaks combed down from the rim */
  fur: number;
};

export type GlazeId = 'ash' | 'celadon' | 'tenmoku';

export const GLAZES: Record<GlazeId, Glaze> = {
  ash: {
    name: 'Ash',
    called: 'ash glaze',
    note: 'Wood ash and clay. Green where it settles, rust where it runs thin, and it crackles as it cools.',
    thin: [0.225, 0.078, 0.03],
    body: [0.36, 0.355, 0.235],
    pool: [0.045, 0.115, 0.15],
    raw: [0.6, 0.47, 0.38],
    wet: [[0.25, 0.18, 0.135], [0.38, 0.29, 0.23]],
    cover: 0,
    run: 1,
    crackle: 82,
    stain: 0.72,
    speck: 0.55,
    fur: 0,
  },
  celadon: {
    name: 'Celadon',
    called: 'celadon',
    note: 'A trace of iron in a clear glaze. Sea green, and darker in every line your fingers left.',
    thin: [0.33, 0.35, 0.25],
    body: [0.2, 0.36, 0.275],
    pool: [0.04, 0.165, 0.135],
    raw: [0.6, 0.6, 0.55],
    wet: [[0.27, 0.27, 0.235], [0.42, 0.425, 0.375]],
    cover: 0.2,
    run: 0.45,
    crackle: 44,
    stain: 0.3,
    speck: 0.22,
    fur: 0,
  },
  tenmoku: {
    name: 'Tenmoku',
    called: 'tenmoku',
    note: 'As much iron as a glaze will hold. Black, breaking to rust at the rim, and it runs.',
    thin: [0.3, 0.085, 0.018],
    body: [0.03, 0.014, 0.009],
    pool: [0.006, 0.006, 0.009],
    raw: [0.33, 0.14, 0.085],
    wet: [[0.12, 0.042, 0.024], [0.21, 0.08, 0.045]],
    cover: 0.26,
    run: 1.45,
    crackle: 0,
    stain: 0,
    speck: 0.1,
    fur: 1,
  },
};

export const GLAZE_LIST = Object.keys(GLAZES) as GlazeId[];

export function coat(material: MeshPhysicalMaterial & { uniforms: PotUniforms }, id: GlazeId) {
  const g = GLAZES[id];
  const u = material.uniforms;
  u.uThin.value.setRGB(...g.thin);
  u.uBody.value.setRGB(...g.body);
  u.uPool.value.setRGB(...g.pool);
  u.uRaw.value.setRGB(...g.raw);
  u.uCover.value = g.cover;
  u.uRun.value = g.run;
  u.uCells.value = g.crackle;
  u.uStain.value = g.stain;
  u.uSpeck.value = g.speck;
  u.uFur.value = g.fur;
}

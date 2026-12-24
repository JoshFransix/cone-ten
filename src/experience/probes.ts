import { PMREMGenerator, type Texture, type Vector3, type WebGLRenderer, type WebGLRenderTarget } from 'three';
import type { StudioAssets } from './assets';

const SPOTS = {
  wheel: [0, 0.92, 0],
  shelf: [1.6, 1.36, 0.2],
  ware: [-1.75, 1.1, -0.4],
  sill: [-0.6, 1.1, -2.0],
  back: [0, 1.0, 2.0],
} as const;

export type ProbeName = keyof typeof SPOTS;

/** Small panoramas of the baked room, so a thing is lit by the part of the room it is in. */
export class Probes {
  private targets = new Map<ProbeName, WebGLRenderTarget>();

  constructor(gl: WebGLRenderer, env: StudioAssets['env']) {
    const generator = new PMREMGenerator(gl);
    for (const name of Object.keys(SPOTS) as ProbeName[]) this.targets.set(name, generator.fromEquirectangular(env[name]));
    generator.dispose();
  }

  get(name: ProbeName): Texture {
    return this.targets.get(name)!.texture;
  }

  near(p: Vector3): Texture {
    let best: ProbeName = 'wheel';
    let least = Infinity;
    for (const name of Object.keys(SPOTS) as ProbeName[]) {
      const [x, y, z] = SPOTS[name];
      const d = (p.x - x) ** 2 + (p.y - y) ** 2 + (p.z - z) ** 2;
      if (d < least) {
        least = d;
        best = name;
      }
    }
    return this.get(best);
  }

  dispose() {
    this.targets.forEach((t) => t.dispose());
  }
}

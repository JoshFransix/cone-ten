import { BufferAttribute, BufferGeometry, DynamicDrawUsage, Sphere, Vector3 } from 'three';
import { FLOOR_THICKNESS, RINGS, wallAt, type PotShape } from './Clay';

const FOOT = 4;
const RIM = 9;
const INNER = 40;
const POINTS = FOOT + (RINGS - 1) + RIM + INNER;

// One profile is worked out at a time, so the scratch space is shared.
const radius = new Float32Array(POINTS);
const height = new Float32Array(POINTS);
const normalR = new Float32Array(POINTS);
const normalY = new Float32Array(POINTS);
const along = new Float32Array(POINTS);
const bend = new Float32Array(POINTS);
const softBend = new Float32Array(POINTS);

/** Fills the scratch profile: under the foot, up the outside, over the rim, down the inside. */
function traceProfile(pot: PotShape) {
  const { rings, height: h, wall } = pot;
  const foot = rings[0];
  let n = 0;
  const put = (r: number, y: number) => {
    radius[n] = r;
    height[n] = y;
    n++;
  };
  put(0.0001, 0.0015);
  put(foot * 0.6, 0.0015);
  put(foot - 0.004, 0);
  put(foot - 0.001, 0.0008);
  for (let i = 1; i < RINGS; i++) put(rings[i], (i / (RINGS - 1)) * h);

  const floor = Math.max(FLOOR_THICKNESS, h * (1 - pot.depth));
  const top = rings[RINGS - 1];
  const topInner = Math.max(0.0002, (top - wallAt(wall, 1)) * pot.mouth);
  const centre = (top + topInner) / 2;
  const half = (top - topInner) / 2;
  const crown = Math.min(half, 0.004 + half * 0.22);
  for (let i = 1; i <= RIM; i++) {
    const a = (i / (RIM + 1)) * Math.PI;
    put(centre + half * Math.cos(a), h + crown * Math.sin(a));
  }
  const room = Math.max(0, h - floor);
  for (let i = 0; i < INNER; i++) {
    const s = 1 - i / (INNER - 1);
    const u = Math.pow(s, 1.7);
    const y = floor + room * u;
    const t = y / h;
    const f = Math.min(RINGS - 1.001, t * (RINGS - 1));
    const k = Math.floor(f);
    const outer = rings[k] + (rings[k + 1] - rings[k]) * (f - k);
    const q = Math.min(1, u / 0.3);
    const round = Math.sqrt(1 - (1 - q) * (1 - q));
    put(Math.max(0.0001, (outer - wallAt(wall, t)) * pot.mouth * round), y);
  }

  along[0] = 0;
  for (let i = 1; i < POINTS; i++) {
    along[i] = along[i - 1] + Math.hypot(radius[i] - radius[i - 1], height[i] - height[i - 1]);
  }
  for (let i = 0; i < POINTS; i++) {
    const a = Math.max(0, i - 1);
    const b = Math.min(POINTS - 1, i + 1);
    let tr = radius[b] - radius[a];
    let ty = height[b] - height[a];
    const l = Math.hypot(tr, ty) || 1;
    tr /= l;
    ty /= l;
    normalR[i] = ty;
    normalY[i] = -tr;
  }
  normalR[0] = 0;
  normalY[0] = -1;
  normalR[POINTS - 1] = 0;
  normalY[POINTS - 1] = 1;
  // how sharply the wall turns: positive in hollows, negative over edges
  bend[0] = bend[POINTS - 1] = 0;
  for (let i = 1; i < POINTS - 1; i++) {
    const cross = normalR[i - 1] * normalY[i + 1] - normalY[i - 1] * normalR[i + 1];
    bend[i] = -cross / Math.max(0.0012, along[i + 1] - along[i - 1]) / 60;
  }
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < POINTS; i++) {
      softBend[i] = (bend[Math.max(0, i - 1)] + 2 * bend[i] + bend[Math.min(POINTS - 1, i + 1)]) / 4;
    }
    bend.set(softBend);
  }
}

/**
 * A lathe that can be rewritten in place every frame. Each vertex also carries
 * `pot`: distance along the profile, how sharply it bends, and 1 on the inside.
 */
export class PotGeometry extends BufferGeometry {
  private cos: Float32Array;
  private sin: Float32Array;

  constructor(private segments: number) {
    super();
    const columns = segments + 1;
    this.cos = new Float32Array(columns);
    this.sin = new Float32Array(columns);
    for (let i = 0; i < columns; i++) {
      const a = ((i % segments) / segments) * Math.PI * 2;
      this.cos[i] = Math.cos(a);
      this.sin[i] = Math.sin(a);
    }
    for (const name of ['position', 'normal', 'pot']) {
      const attribute = new BufferAttribute(new Float32Array(POINTS * columns * 3), 3);
      attribute.setUsage(DynamicDrawUsage);
      this.setAttribute(name, attribute);
    }
    const index = new Uint16Array((POINTS - 1) * segments * 6);
    let n = 0;
    for (let p = 0; p < POINTS - 1; p++) {
      for (let s = 0; s < segments; s++) {
        const a = p * columns + s;
        const b = a + columns;
        index[n++] = a;
        index[n++] = b;
        index[n++] = a + 1;
        index[n++] = b;
        index[n++] = b + 1;
        index[n++] = a + 1;
      }
    }
    this.setIndex(new BufferAttribute(index, 1));
    this.boundingSphere = new Sphere(new Vector3(0, 0.14, 0), 0.22);
  }

  write(pot: PotShape) {
    traceProfile(pot);
    const columns = this.segments + 1;
    const position = this.attributes.position as BufferAttribute;
    const normal = this.attributes.normal as BufferAttribute;
    const data = this.attributes.pot as BufferAttribute;
    const P = position.array;
    const N = normal.array;
    const D = data.array;
    const inside = POINTS - INNER - 3;
    let o = 0;
    for (let p = 0; p < POINTS; p++) {
      const r = radius[p];
      const y = height[p];
      const nr = normalR[p];
      const ny = normalY[p];
      const v = along[p];
      const k = bend[p];
      const i = p >= inside ? 1 : 0;
      for (let s = 0; s < columns; s++, o += 3) {
        const c = this.cos[s];
        const z = this.sin[s];
        P[o] = r * c;
        P[o + 1] = y;
        P[o + 2] = r * z;
        N[o] = nr * c;
        N[o + 1] = ny;
        N[o + 2] = nr * z;
        D[o] = v;
        D[o + 1] = k;
        D[o + 2] = i;
      }
    }
    position.needsUpdate = normal.needsUpdate = data.needsUpdate = true;
  }
}

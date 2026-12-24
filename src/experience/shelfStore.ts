import type { GlazeId } from './clay/glazes';
import type { PotShape } from './clay/Clay';

export type KeptPot = {
  id: number;
  made: number;
  seed: number;
  glaze: GlazeId;
  glazeLine: number;
  height: number;
  wall: number;
  depth: number;
  mouth: number;
  rings: Float32Array;
};

const NAME = 'cone-ten';
const STORE = 'pots';

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(NAME, 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(STORE, mode);
      const request = work(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

export const loadPots = () => run<KeptPot[]>('readonly', (s) => s.getAll() as IDBRequest<KeptPot[]>);

export const keepPot = (pot: Omit<KeptPot, 'id'>) => run('readwrite', (s) => s.add(pot)).then(Number);

export const breakPot = (id: number) => run('readwrite', (s) => s.delete(id));

export function describe(shape: PotShape, seed: number, glaze: GlazeId, glazeLine: number): Omit<KeptPot, 'id'> {
  return {
    made: Date.now(),
    seed,
    glaze,
    glazeLine,
    height: shape.height,
    wall: shape.wall,
    depth: shape.depth,
    mouth: shape.mouth,
    rings: shape.rings.slice(),
  };
}

/** Small moments worth hearing. The scene calls them out, and whoever is listening makes the noise. */
export type Cue = 'lift' | 'set' | 'thud' | 'cut' | 'door' | 'smash';

type Listener = (cue: Cue, strength: number, kind: string) => void;

const listeners = new Set<Listener>();

export function cue(name: Cue, strength = 1, kind = '') {
  listeners.forEach((l) => l(name, strength, kind));
}

export function onCue(listener: Listener) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

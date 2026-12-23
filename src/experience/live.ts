import { Clay } from './clay/Clay';

/**
 * Values that change every frame. The scene reads and writes these directly so
 * that React only hears about things the page has to show in words.
 */
export const live = {
  clay: new Clay(),
  spin: 0,
  wheelSpeed: 0,
  /** where the hand is on the clay, in world space, for slip to fly from */
  hand: { x: 0, y: 0, z: 0 },

  /** 0 to 1 across the clay while the wire is drawn, or -1 when it is not out */
  wire: -1,
  cut: 0,

  /** how far the pot is being pushed into the glaze, metres, and where it is now */
  dipGoal: 0,
  dip: 0,
  deepest: 0,
  /** height of the glaze edge once the pot is upright again, 10 while bare */
  glazeLine: 10,
  /** jolts the glaze surface */
  splash: 0,

  heat: 0,
  door: 0,
  shimmer: 0,
  room: 1,
  melt: 0,
  crackle: 0,

  /** drag to turn the pot on the shelf */
  turn: 0.6,
  turnSpeed: 0,
};

export function clearPot() {
  live.clay.reset();
  live.wire = -1;
  live.cut = live.dip = live.dipGoal = live.deepest = 0;
  live.glazeLine = 10;
  live.melt = live.crackle = live.heat = 0;
}

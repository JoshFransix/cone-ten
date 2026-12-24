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
  /** seconds since the wire came out the other side */
  loose: 0,

  /** how far the pot is being pushed into the glaze, metres, and where it is now */
  dipGoal: 0,
  dip: 0,
  deepest: 0,
  /** how far the glaze has risen around the pot, metres */
  rise: 0,
  /** height of the glaze edge once the pot is upright again, 10 while bare */
  glazeLine: 10,
  /** jolts the glaze surface */
  splash: 0,

  heat: 0,
  door: 0,
  shimmer: 0,
  room: 1,
  /** the room again, dimmed a little while something is in the visitor's hand */
  backdrop: 1,
  /** where the kiln door is being pushed to when the firing isn't moving it, degrees */
  doorGoal: 0,

  /** looking around: turned, raised and closer than the shot, each easing to its goal */
  look: { yaw: 0, pitch: 0, zoom: 0, yawGoal: 0, pitchGoal: 0, zoomGoal: 0, yawSpeed: 0, pitchSpeed: 0 },
  /** how far the visitor has walked in from the door, seconds of the opening shot */
  walk: 0,
  melt: 0,
  crackle: 0,

  /** how fast the pot on the shelf is still turning after a flick */
  turnSpeed: 0,
};

export function clearPot() {
  live.clay.reset();
  live.wire = -1;
  live.cut = live.loose = live.dip = live.dipGoal = live.deepest = 0;
  live.glazeLine = 10;
  live.melt = live.crackle = live.heat = 0;
}

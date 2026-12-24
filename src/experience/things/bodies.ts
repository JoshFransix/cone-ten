import type { Body } from './Body';

/** All the bodies in the room, so that they can keep out of each other's way. */
export const bodies = new Map<string, Body>();

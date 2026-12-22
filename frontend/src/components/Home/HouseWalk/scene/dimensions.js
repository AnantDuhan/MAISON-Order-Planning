import * as THREE from 'three';

/*
 * The house, in metres: a street front with an arched double door, then four
 * rooms in a row joined by arched openings of the same size. Everything here
 * uses the plan's own axes (x right, y into the house, z up), the same as the
 * model and the shader. Three is y-up, so plan() converts.
 */
export const DOOR_WIDTH = 2.4;
export const DOOR_HEIGHT = 4.1;
export const WALL = 0.5;
export const ROOM_DEPTH = 6;

/** Where a room begins, measured from the street front. */
export const roomStart = index => WALL + index * (ROOM_DEPTH + WALL);

export const plan = (x, y, z) => new THREE.Vector3(x, z, -y);

import { clamp, easeInOut, lerp, smooth, span } from './easing';
import { ROOMS } from './rooms';

/*
 * Where the camera stands and what it looks at, along the walk. Keys that sit
 * close together make it linger: in front of the door, then once per room.
 *
 *  position   stands at x, y, z       looks at x, y, z
 */
const KEYS = [
    [0.000,   1.02, -8.80, 1.62,    2.02,  0.00, 2.02],
    [0.045,   0.82, -7.70, 1.62,    1.56,  0.00, 1.98],
    [0.130,   0.05, -3.90, 1.62,    0.08,  5.00, 1.72],
    [0.185,  -0.10, -1.30, 1.62,    0.20,  5.00, 1.60],
    [0.232,  -0.22,  0.05, 1.62,    0.46,  4.35, 1.50],
    [0.300,  -0.34,  0.80, 1.60,    0.62,  4.45, 1.42],
    [0.355,   0.02,  4.60, 1.62,    0.05, 12.00, 1.62],
    [0.422,   0.22,  6.50, 1.62,   -0.46, 10.90, 1.62],
    [0.490,   0.34,  7.30, 1.60,   -0.62, 11.00, 1.58],
    [0.545,  -0.02, 11.10, 1.62,   -0.05, 18.50, 1.62],
    [0.612,  -0.22, 13.00, 1.60,    0.46, 17.40, 1.42],
    [0.680,  -0.34, 13.80, 1.55,    0.66, 17.50, 1.32],
    [0.735,   0.02, 17.60, 1.62,    0.05, 25.00, 1.62],
    [0.802,   0.22, 19.50, 1.62,   -0.46, 23.90, 1.52],
    [0.872,   0.34, 20.30, 1.60,   -0.60, 24.00, 1.46],
    [0.930,   0.04, 23.10, 1.62,    0.00, 32.00, 1.66],
    [1.000,   0.00, 26.70, 1.64,    0.00, 40.00, 1.72],
];

/** A smooth curve through the keys: the camera slows down but never stops dead. */
const follow = position => {
    let i = 0;
    while (i < KEYS.length - 2 && position > KEYS[i + 1][0]) i++;
    const before = KEYS[Math.max(i - 1, 0)];
    const from = KEYS[i];
    const to = KEYS[i + 1];
    const after = KEYS[Math.min(i + 2, KEYS.length - 1)];

    const length = to[0] - from[0];
    const t = clamp((position - from[0]) / length);
    const t2 = t * t;
    const t3 = t2 * t;
    return [1, 2, 3, 4, 5, 6].map(k => {
        const speedFrom = ((to[k] - before[k]) / (to[0] - before[0])) * length;
        const speedTo = ((after[k] - from[k]) / (after[0] - from[0])) * length;
        return (2 * t3 - 3 * t2 + 1) * from[k] + (t3 - 2 * t2 + t) * speedFrom
            + (3 * t2 - 2 * t3) * to[k] + (t3 - t2) * speedTo;
    });
};

/** The room the camera is in or closest to, 0 to 3. */
export const nearestRoom = position => clamp(Math.floor((position - 0.165) / 0.19), 0, 3);

/** The room the camera is in, or -1 on the street and past the last doorway. */
export const roomAt = position => (position > 0.17 && position < 0.935 ? nearestRoom(position) : -1);

/** The doors swing open early on: 0 shut, 1 open. */
export const doorsOpenAt = position => easeInOut(span(position, 0.038, 0.15));

/**
 * { stand: [x, y, z], look: [x, y, z] } at this position. On an upright
 * screen the words go under the picture instead of beside it, so the camera
 * squares up to the door and to each object (`objectsX`, one per room).
 */
export const viewAt = (position, { upright, objectsX }) => {
    const [x, y, z, lookX, lookY, lookZ] = follow(position);
    const stand = [x, y, z];
    const look = [lookX, lookY, lookZ];
    if (!upright) return { stand, look };

    if (position < 0.13) {
        const atDoor = 1 - smooth(span(position, 0.02, 0.13));
        stand[0] = lerp(stand[0], 0, atDoor);
        stand[1] = lerp(stand[1], -9.4, atDoor * 0.6);
        look[0] = lerp(look[0], 0, atDoor);
    }
    ROOMS.forEach((room, i) => {
        const closeness = 1 - smooth(clamp((Math.abs(position - room.stop - 0.002) - 0.04) / 0.045));
        stand[0] = lerp(stand[0], objectsX[i] * 0.3, closeness);
        look[0] = lerp(look[0], objectsX[i] * 1.02, closeness);
    });
    return { stand, look };
};

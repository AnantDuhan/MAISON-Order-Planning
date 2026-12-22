import { clamp, easeInOut, easeOut, lerp, span } from '../easing';
import { plan, roomStart } from './dimensions';
import { assemble } from './models';

/*
 * One object per room, in the order of ROOMS: where it stands, how large it
 * is, and what it does while you walk past. They stand for the department;
 * they are not products in the shop.
 */
export const DISPLAYS = [
    { model: 'headphones', at: plan(1.62, roomStart(0) + 3.75, 0.46), scale: 1.62 },
    { model: 'shirt', at: plan(-1.62, roomStart(1) + 3.75, 0.62), scale: 1.36 },
    { model: 'pendant', at: plan(1.62, roomStart(2) + 3.75, 0.3), scale: 1.55 },
    { model: 'vase', at: plan(-1.62, roomStart(3) + 3.75, 0.46), scale: 1.42 },
];

const turn = (root, position, from, to, start, end) => {
    root.rotation.y = lerp(from, to, span(position, start, end));
};

/** Only the right half of the headphones is stored; the left is its mirror image. */
const addMirrorImage = (root, part) => {
    const copy = part.clone(true);
    copy.position.x *= -1;
    copy.scale.x *= -1;
    root.add(copy);
};

const headphones = ({ root, parts }) => {
    addMirrorImage(root, parts.cup_R);
    addMirrorImage(root, parts.arm_R);
    return position => turn(root, position, -0.95, 0.42, 0.14, 0.36);
};

const shirt = ({ root }) => position => turn(root, position, 0.75, -0.1, 0.33, 0.55);

const RING_RADIUS = 0.1235;
const RING_ROLLS = 2.4;

/** The pendant spins to rest while its ring rolls in along the plinth. */
const pendant = ({ root, parts }) => {
    root.rotation.y = -0.1;
    const ringRest = parts.ring.position.x;
    return position => {
        parts.disc.rotation.y = lerp(-3.4, 0.5, easeOut(span(position, 0.52, 0.74)));
        const toGo = (1 - easeOut(span(position, 0.5, 0.63))) * RING_ROLLS;
        parts.ring.position.x = ringRest + toGo;
        parts.ring.children.forEach(piece => { piece.rotation.z = -toGo / RING_RADIUS; });
    };
};

const RING = 48; // indices in one ring of a stem; it grows a whole ring at a time
const NECK = 0.62; // height at which the stems leave the vase

/** The twigs draw themselves in, and each leaf opens as the tip passes it. */
const vase = ({ root, parts }) => {
    const leaves = Object.entries(parts).filter(([name]) => name.startsWith('leaf_')).map(([, part]) => part);
    const tip = Math.max(...leaves.map(leaf => leaf.position.y));
    const stems = [];
    Object.entries(parts).forEach(([name, part]) => {
        if (name.startsWith('stem_')) part.traverse(thing => { if (thing.isMesh) stems.push(thing.geometry); });
    });

    return position => {
        turn(root, position, -0.5, 0.5, 0.71, 0.93);
        const grown = easeInOut(span(position, 0.7, 0.845)) * 1.25;
        stems.forEach(stem => {
            stem.setDrawRange(0, Math.floor((stem.index.count / RING) * clamp(grown)) * RING);
        });
        leaves.forEach(leaf => {
            const height = (leaf.position.y - NECK) / (tip - NECK);
            const open = easeOut(span(grown, height * 0.95 + 0.02, height * 0.95 + 0.28));
            leaf.visible = open > 0.002;
            leaf.scale.setScalar(Math.max(open, 0.0001));
        });
    };
};

const GESTURES = { headphones, shirt, pendant, vase };

/** Places a room's object: { root, moveTo(position) }. */
export const createDisplay = (display, model, materials) => {
    const object = assemble(model, materials);
    object.root.position.copy(display.at);
    object.root.scale.setScalar(display.scale);
    return { root: object.root, moveTo: GESTURES[display.model](object) };
};

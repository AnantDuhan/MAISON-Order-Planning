import * as THREE from 'three';

import { DOOR_HEIGHT, DOOR_WIDTH, plan, roomStart } from './dimensions';
import { DISPLAYS } from './objects';
import { isSmallScreen } from './renderer';

const SUN_POWER = 4.6;
const SUN_COLOUR = '#FFF1DF';
const SUN_TRAVELS = plan(-0.8, 0.5, -0.52).normalize(); // in from the right, over the street
const LAMP_POWERS = [46, 46, 58, 46]; // the dark room needs a little more

export const archShape = (width, height) => {
    const radius = width / 2;
    const shape = new THREE.Shape();
    shape.moveTo(-radius, 0);
    shape.lineTo(radius, 0);
    shape.lineTo(radius, height - radius);
    shape.absarc(0, height - radius, radius, 0, Math.PI, false);
    shape.lineTo(-radius, 0);
    return shape;
};

/** Low sun through the arched windows, with one shadow map for the whole house. */
export const createSun = scene => {
    const sun = new THREE.DirectionalLight(SUN_COLOUR, SUN_POWER);
    const middle = plan(0, 11, 1.8);
    sun.position.copy(middle).addScaledVector(SUN_TRAVELS, -26);
    sun.target.position.copy(middle);
    sun.castShadow = true;
    sun.shadow.autoUpdate = false;
    sun.shadow.radius = 0.0052;
    sun.shadow.bias = -0.0009;
    sun.shadow.normalBias = 0.035;
    sun.shadow.mapSize.set(...(isSmallScreen() ? [2048, 1280] : [3072, 2048]));
    Object.assign(sun.shadow.camera, { left: -17, right: 17, top: 10.5, bottom: -9.5, near: 1, far: 56 });
    scene.add(sun, sun.target);
    return {
        sun,
        full: SUN_POWER,
        light: new THREE.Color(SUN_COLOUR).multiplyScalar(SUN_POWER / Math.PI), // for the house shader
        towards: new THREE.Vector3(0.8, -0.5, 0.52).normalize(), // on the plan's axes
    };
};

/**
 * The street front is wider than the house, and its wing would keep the sun
 * out of the first room. So the front itself casts no shadow, and this
 * invisible sheet with a door-shaped hole casts one for just the part that
 * stands before the rooms.
 */
export const createSunBlind = scene => {
    const sheet = new THREE.Shape([[-3.9, -0.32], [3.9, -0.32], [3.9, 5.7], [-3.9, 5.7]].map(([x, z]) => new THREE.Vector2(x, z)));
    sheet.holes.push(archShape(DOOR_WIDTH, DOOR_HEIGHT));
    const material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    material.shadowSide = THREE.DoubleSide;
    const blind = new THREE.Mesh(new THREE.ShapeGeometry(sheet, 32), material);
    blind.position.z = -0.25;
    blind.castShadow = true;
    scene.add(blind);
};

/**
 * One lamp over each display, for the evening. Only the lamp of the room you
 * are in casts shadows. Exactly one always does, so the number of shadow maps
 * never changes and no shader has to be compiled again mid-walk.
 */
export const createLamps = scene => {
    const lamps = DISPLAYS.map(({ at }, room) => {
        const lamp = new THREE.SpotLight('#ffd7a3', 0, 9, 0.44, 0.85, 1.6);
        lamp.position.copy(plan(at.x * 0.25, roomStart(room) + 1.55, 4.85));
        lamp.target.position.set(at.x, 1.05, at.z - 0.1);
        lamp.castShadow = room === 0;
        lamp.shadow.autoUpdate = false;
        lamp.shadow.radius = 0.03;
        lamp.shadow.bias = -0.0006;
        lamp.shadow.normalBias = 0.02;
        lamp.shadow.mapSize.set(1024, 1024);
        lamp.shadow.camera.near = 0.6;
        scene.add(lamp, lamp.target);
        return lamp;
    });
    let lit = 0;

    const toPlan = ({ x, y, z }) => new THREE.Vector3(x, -z, y);
    return {
        power: LAMP_POWERS[0],
        from: lamps.map(lamp => toPlan(lamp.position)),
        at: lamps.map(lamp => toPlan(lamp.target.position)),
        setBrightness(amount) {
            lamps.forEach((lamp, room) => { lamp.intensity = LAMP_POWERS[room] * amount; });
        },
        castShadowsIn(room) {
            lamps[lit].castShadow = false;
            lamps[room].castShadow = true;
            lit = room;
        },
        updateShadow() {
            lamps[lit].shadow.needsUpdate = true;
        },
    };
};

/** The two lanterns either side of the front door. */
export const createLanterns = scene => {
    const lanterns = [-2, 2].map(x => {
        const lantern = new THREE.PointLight('#ffb765', 0, 6, 1.6);
        lantern.position.copy(plan(x, -0.55, 2.55));
        scene.add(lantern);
        return lantern;
    });
    return { setBrightness: amount => lanterns.forEach(lantern => { lantern.intensity = 5.5 * amount; }) };
};

/** What the windows look out on: haze, and a garden too bright to make out. */
export const createGarden = scene => {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 128;
    const paint = canvas.getContext('2d');
    const fade = paint.createLinearGradient(0, 0, 0, 128);
    [[0, '#f3f5f5'], [0.45, '#fbf8f1'], [0.72, '#eceadb'], [1, '#d5d9c2']].forEach(([at, colour]) => fade.addColorStop(at, colour));
    paint.fillStyle = fade;
    paint.fillRect(0, 0, 8, 128);

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const garden = new THREE.Mesh(new THREE.PlaneGeometry(26, 7), new THREE.MeshBasicMaterial({ map, toneMapped: false }));
    garden.position.copy(plan(4.6, 13.6, 2.6));
    garden.rotation.y = -Math.PI / 2;
    scene.add(garden);
    return garden;
};

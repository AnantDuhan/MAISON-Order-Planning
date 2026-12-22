import * as THREE from 'three';

import { clamp, easeInOut, lerp, smooth, span } from '../easing';
import { doorsOpenAt, nearestRoom, viewAt } from '../cameraPath';
import { plan } from './dimensions';
import { createHouseLight, createHouseMaterials } from './houseMaterial';
import { createGarden, createLamps, createLanterns, createSun, createSunBlind } from './lights';
import { createContactShadow, createMaterials, createStudioReflections, loadTextures } from './materials';
import { assemble, loadModel, materialNames } from './models';
import { createDisplay, DISPLAYS } from './objects';
import { createFloorMirror, createRoomReflections } from './reflections';
import { createQuality, createRenderer, isSmallScreen } from './renderer';
import { createStitches } from './stitches';

// The page's own background (--c-canvas in styles/theme.css), because the walk
// ends by stepping out into it.
const PAGE_COLOURS = [new THREE.Color('#f7f4ef'), new THREE.Color('#0f0e0d')];
const NOON = new THREE.Color('#ffffff');
const DUSK = new THREE.Color('#1c2533');

const DOOR_SWING = 1.78; // radians
const EVENING_SECONDS = 0.8;
const SEWING_SECONDS = 2.4;

// Like a shift lens: frame a taller picture and leave out its top, so the
// doorway fills the stage while its sides stay upright.
const CROPPED_FROM_TOP = 0.09;

/*
 * On an upright screen the words go under the picture, so the picture is
 * fitted into the space they leave. How far its subject reaches above and below
 * eye level, in widths of the screen at 40 degrees across, and how much of any
 * spare space goes on top. The loader's door in HouseWalk.css uses `street` too.
 */
const SUBJECTS = {
    street: { above: 0.3295, below: 0.385, spareOnTop: 0.73 }, // top stitch to lowest step
    rooms: { above: 0.4, below: 0.5, spareOnTop: 0.41 }, // tallest object to foot of plinth
};
const GAP = 24; // px kept free around it
const SMALLEST = 0.5; // on very short screens the words may cover the rest

/** The shadow each object leaves where it stands, or hangs over the floor. */
const CONTACT_SHADOWS = [
    { width: 1.9, depth: 1, strength: 0.24 },
    { width: 1.9, depth: 1.1, strength: 0.16, onFloor: true },
    null, // the pendant hangs against its own arch
    { width: 1.15, depth: 1.1, strength: 0.4 },
];

/**
 * Builds the house. Resolves once everything is downloaded and the shaders
 * are compiled, so the first draw() is quick.
 *
 *   canvas                     put this in the page
 *   draw({ position, ... })    draws one frame, returns true while something still moves;
 *                              throws if the graphics driver can't manage it
 *   noteFrameTime(ms)          keeps it smooth; returns true if this device can't
 *   setEvening(on, { now })    day or evening, faded unless `now`
 *   sewDoor()                  show the stitches round the door already sewn
 *   prepareOtherLight()        get the other time of day ready before it's asked for
 *   close()                    gives all graphics memory back
 */
export const createHouse = async ({ onLost } = {}) => {
    const [texture, houseModel, doorsModel, dressModel, ...displayModels] = await Promise.all([
        loadTextures(),
        loadModel('house'),
        loadModel('doors'),
        loadModel('dress'),
        ...DISPLAYS.map(display => loadModel(display.model)),
    ]);

    const renderer = createRenderer();
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(38, 1.6, 0.05, 90);
    const quality = createQuality();
    let closed = false;
    renderer.domElement.addEventListener('webglcontextlost', () => { if (!closed) onLost?.(); });
    // If a phone's graphics driver can't compile a shader, its walls stay black.
    let shaderProblem = null;
    renderer.debug.onShaderError = (gl, program) => { shaderProblem ||= gl.getProgramInfoLog(program) || 'no reason given'; };

    // ---- light, and the house itself
    const sun = createSun(scene);
    const lamps = createLamps(scene);
    const lanterns = createLanterns(scene);
    const garden = createGarden(scene);
    createSunBlind(scene);

    const light = createHouseLight({
        sunLight: sun.light,
        towardsSun: sun.towards,
        lampFrom: lamps.from,
        lampAt: lamps.at,
        lampPower: lamps.power,
        oak: texture('oak'),
        reflection: null,
    });
    const paint = createHouseMaterials(light);
    const house = assemble(houseModel, paint);
    const surface = material => house.root.children.find(mesh => mesh.material === material);
    surface(paint.facade).castShadow = false; // see createSunBlind
    scene.add(house.root);

    // ---- the street: doors, stitches, trees, lanterns
    const street = createMaterials([...new Set([...materialNames(doorsModel), ...materialNames(dressModel), 'paintedDoor'])], texture);
    const doors = assemble(doorsModel, { ...street, ink: street.paintedDoor });
    const dress = assemble(dressModel, street);
    const { stitches, sew } = createStitches(street.brass);
    scene.add(doors.root, dress.root, stitches);

    const studio = createStudioReflections(renderer);
    const streetMaterials = Object.values(street).filter(material => material.isMeshStandardMaterial);
    streetMaterials.forEach(material => { material.envMap = studio; });

    // ---- an object in each room
    const displays = DISPLAYS.map((display, room) => {
        const materials = createMaterials(materialNames(displayModels[room]), texture);
        const placed = createDisplay(display, displayModels[room], materials);
        scene.add(placed.root);
        const shadow = CONTACT_SHADOWS[room];
        if (shadow) {
            const patch = createContactShadow(shadow);
            patch.position.set(display.at.x, (shadow.onFloor ? 0 : display.at.y) + 0.004, display.at.z);
            scene.add(patch);
        }
        const lacquered = Object.values(materials);
        lacquered.forEach(material => { material.envMap = studio; }); // until its room has been photographed
        return { ...placed, materials: lacquered };
    });

    const mirror = createFloorMirror({
        renderer,
        scene,
        hide: [surface(paint.oak), surface(paint.stone), surface(paint.facade)],
    });
    light.reflection.value = mirror.target.texture;

    const reflectionsFor = createRoomReflections({
        renderer,
        scene,
        light,
        garden,
        hide: [...displays.map(display => display.root), doors.root, dress.root, stitches],
    });

    // ---- day and evening
    const background = new THREE.Color();
    scene.background = background;
    let evening = null; // 0 by day, 1 in the evening, in between while it fades
    let eveningGoal = 0;

    const setLight = amount => {
        evening = amount;
        light.evening.value = amount;
        background.copy(PAGE_COLOURS[0]).lerp(PAGE_COLOURS[1], amount);
        garden.material.color.copy(NOON).lerp(DUSK, amount);
        sun.sun.intensity = sun.full * (1 - amount);
        lamps.setBrightness(amount);
        lanterns.setBrightness(amount);

        const dark = amount > 0.5;
        const photos = reflectionsFor(dark);
        displays.forEach(({ materials }, room) => materials.forEach(material => {
            material.envMap = photos[room];
            material.envMapIntensity = dark ? 1.15 : 1;
        }));
        streetMaterials.forEach(material => { material.envMapIntensity = lerp(0.72, 0.12, amount); });
        street.paintedDoor.envMapIntensity = lerp(0.55, 0.16, amount);
        street.brass.envMapIntensity = lerp(1, 0.42, amount);
        street.glow.color.set(dark ? '#ffd9a0' : '#fff6e4');
    };

    // ---- the picture
    const lookAt = new THREE.Vector3();
    const drift = { x: 0, y: 0 };
    const size = { width: 0, height: 0, ratio: 0 };
    const objectsX = DISPLAYS.map(display => display.at.x);
    let sewn = 0;

    const fitTo = ({ width, height }) => {
        const sharpest = isSmallScreen() ? 1.6 : 1.5;
        const ratio = Math.max(0.75, Math.min(window.devicePixelRatio || 1, sharpest) * quality.scale);
        if (size.width === width && size.height === height && size.ratio === ratio) return;
        Object.assign(size, { width, height, ratio });
        renderer.setPixelRatio(ratio);
        renderer.setSize(width, height, false);
        renderer.getDrawingBufferSize(light.screen.value);
    };

    /** Framed for `inView`. Any more height (a phone's address bar has hidden) shows more floor. */
    const frameUpright = (position, { width, height, inView, aboveHero, aboveLabels }) => {
        const inside = smooth(span(position, 0.1, 0.17));
        const mix = key => lerp(SUBJECTS.street[key], SUBJECTS.rooms[key], inside);
        const space = lerp(aboveHero, aboveLabels, inside);
        const wanted = (mix('above') + mix('below')) * width;
        const given = clamp(space - GAP, wanted * SMALLEST, wanted);
        const scale = given / wanted;
        const eyeLevel = mix('spareOnTop') * (space - given) + mix('above') * width * scale;

        camera.aspect = width / inView;
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(Math.PI / 9) / scale / camera.aspect));
        camera.setViewOffset(width, inView, 0, inView / 2 - eyeLevel, width, height);
    };

    const frameWide = ({ width, height, inView }) => {
        const fullHeight = inView / (1 - CROPPED_FROM_TOP);
        camera.aspect = width / fullHeight;
        camera.fov = lerp(38, 42, clamp((1.6 - camera.aspect) / 0.6));
        camera.setViewOffset(width, fullHeight, 0, fullHeight * CROPPED_FROM_TOP, width, height);
    };

    const aimCamera = (position, view) => {
        if (view.upright) frameUpright(position, view);
        else frameWide(view);

        const { stand, look } = viewAt(position, { upright: view.upright, objectsX });
        const sideways = drift.x * 0.16;
        camera.position.copy(plan(stand[0] + sideways, stand[1], stand[2] - drift.y * 0.07));
        lookAt.copy(plan(look[0] + sideways * 0.3, look[1], look[2]));
        camera.lookAt(lookAt);
        camera.updateMatrixWorld();
    };

    const draw = ({ position, seconds, view, pointer }) => {
        let moving = false;

        if (sewn < 1) {
            sewn = Math.min(1, sewn + seconds / SEWING_SECONDS);
            sew(easeInOut(sewn));
            moving = true;
        }
        if (evening !== eveningGoal) {
            const step = seconds / EVENING_SECONDS;
            const gap = eveningGoal - evening;
            setLight(Math.abs(gap) <= step ? eveningGoal : evening + Math.sign(gap) * step);
            moving = true;
        }
        ['x', 'y'].forEach(axis => {
            const gap = (pointer?.[axis] || 0) - drift[axis];
            drift[axis] += gap * (1 - Math.exp(-seconds * 7));
            if (Math.abs(gap) > 0.002) moving = true;
        });

        const open = doorsOpenAt(position);
        doors.parts.leaf_R.rotation.y = -DOOR_SWING * open;
        doors.parts.leaf_L.rotation.y = DOOR_SWING * open;
        light.doorsOpen.value = open;
        displays.forEach(display => display.moveTo(position));

        const room = nearestRoom(position);
        if (light.litRoom.value !== room) {
            light.litRoom.value = room;
            lamps.castShadowsIn(room);
        }

        fitTo(view);
        aimCamera(position, view);

        // The mirror borrows the last frame's shadows; nobody can tell, and
        // the shadows are drawn once instead of twice.
        if (camera.position.z < 1.5) mirror.draw(camera, lookAt);
        if (evening < 1) sun.sun.shadow.needsUpdate = true;
        if (evening > 0) lamps.updateShadow();
        renderer.render(scene, camera);
        if (shaderProblem) throw new Error(`A shader doesn't compile here: ${shaderProblem}`);
        return moving;
    };

    // Compile shaders in the background where the browser can, so the page
    // still answers to taps meanwhile. Once for the screen, once for the mirror.
    renderer.setRenderTarget(mirror.target);
    const forMirror = renderer.compileAsync(scene, camera);
    renderer.setRenderTarget(null);
    await Promise.all([forMirror, renderer.compileAsync(scene, camera)]);

    return {
        canvas: renderer.domElement,
        draw,
        noteFrameTime: quality.note,
        setEvening(on, { now = false } = {}) {
            eveningGoal = on ? 1 : 0;
            if (now || evening === null) setLight(eveningGoal);
        },
        sewDoor() {
            sewn = 1;
            sew(1);
        },
        prepareOtherLight() {
            if (!closed) reflectionsFor(eveningGoal === 0);
        },
        close() {
            closed = true;
            renderer.dispose();
            renderer.forceContextLoss(); // frees everything at once
        },
    };
};

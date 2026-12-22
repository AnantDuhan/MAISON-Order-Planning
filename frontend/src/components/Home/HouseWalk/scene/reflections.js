import * as THREE from 'three';

import { DISPLAYS } from './objects';

/*
 * Brass is only as good as what it reflects, so each room is photographed in
 * every direction from where its object stands, once by day and once in the
 * evening. 256 matches the studio reflections: same size, same shader.
 */
const PHOTO_SIZE = 256;

export const createRoomReflections = ({ renderer, scene, light, garden, hide }) => {
    const albums = [null, null]; // by day, in the evening

    const photograph = evening => {
        const filter = new THREE.PMREMGenerator(renderer);
        const target = new THREE.WebGLCubeRenderTarget(PHOTO_SIZE, {
            type: THREE.HalfFloatType,
            generateMipmaps: true,
            minFilter: THREE.LinearMipmapLinearFilter,
        });
        const camera = new THREE.CubeCamera(0.1, 60, target);

        const before = {
            background: scene.background,
            garden: garden.material.color.clone(),
            evening: light.evening.value,
            polish: light.polish.value,
        };
        // An empty room, with the windows as bright as real ones: that glare
        // is what makes metal look like metal.
        hide.forEach(thing => { thing.visible = false; });
        scene.background = evening ? new THREE.Color('#141c2b') : new THREE.Color('#fbf8f2').multiplyScalar(3.4);
        garden.material.color.setScalar(evening ? 0.02 : 6.4);
        light.evening.value = evening ? 1 : 0;
        light.polish.value = 0;

        const photos = DISPLAYS.map(({ at }) => {
            camera.position.set(at.x * 0.8, 1.45, at.z + 0.25);
            camera.update(renderer, scene);
            return filter.fromCubemap(target.texture).texture;
        });

        hide.forEach(thing => { thing.visible = true; });
        scene.background = before.background;
        garden.material.color.copy(before.garden);
        light.evening.value = before.evening;
        light.polish.value = before.polish;
        target.dispose();
        filter.dispose();
        return photos;
    };

    /** The four rooms' reflections, photographed the first time they are asked for. */
    return evening => {
        const album = evening ? 1 : 0;
        albums[album] ||= photograph(evening);
        return albums[album];
    };
};

/**
 * The polished floor. Draws the rooms small, seen by a camera hung upside
 * down below the floor; the floor's shader lays that picture over the oak.
 * `hide` is what lies between that camera and the rooms: the floor itself,
 * the paving and the street front.
 */
export const createFloorMirror = ({ renderer, scene, hide }) => {
    const target = new THREE.WebGLRenderTarget(512, 320, { type: THREE.HalfFloatType });
    const below = new THREE.PerspectiveCamera();
    below.up.set(0, -1, 0);

    return {
        target,
        draw(camera, lookAt) {
            below.near = camera.near;
            below.far = camera.far;
            below.position.set(camera.position.x, -camera.position.y, camera.position.z);
            below.lookAt(lookAt.x, -lookAt.y, lookAt.z);
            below.projectionMatrix.copy(camera.projectionMatrix);
            below.projectionMatrixInverse.copy(camera.projectionMatrixInverse);

            hide.forEach(thing => { thing.visible = false; });
            renderer.setRenderTarget(target);
            renderer.render(scene, below);
            renderer.setRenderTarget(null);
            hide.forEach(thing => { thing.visible = true; });
        },
    };
};

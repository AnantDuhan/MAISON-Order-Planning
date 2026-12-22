import * as THREE from 'three';

import { clamp, easeOut, lerp } from '../easing';
import { DOOR_HEIGHT, DOOR_WIDTH, plan } from './dimensions';

/** Where the brass stitches run: up one side of the door, over the arch and down. */
const archLine = (radius, from, spring) => {
    const points = [];
    for (let z = from; z < spring; z += 0.02) points.push([-radius, z]);
    for (let angle = Math.PI; angle > 0; angle -= 0.015) {
        points.push([radius * Math.cos(angle), spring + radius * Math.sin(angle)]);
    }
    for (let z = spring; z > from; z -= 0.02) points.push([radius, z]);
    return points;
};

/**
 * The loader's running stitch, made solid: brass stitches round the front
 * door. sew(0) shows none, sew(1) all of them.
 */
export const createStitches = material => {
    const line = archLine(DOOR_WIDTH / 2 + 0.13, 0.12, DOOR_HEIGHT - DOOR_WIDTH / 2);
    const distance = [0];
    for (let i = 1; i < line.length; i++) {
        distance.push(distance[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1]));
    }
    const length = distance[distance.length - 1];
    const pointAt = along => {
        let i = 1;
        while (i < distance.length - 1 && distance[i] < along) i++;
        const t = (along - distance[i - 1]) / (distance[i] - distance[i - 1]);
        return [lerp(line[i - 1][0], line[i][0], t), lerp(line[i - 1][1], line[i][1], t)];
    };

    const count = Math.floor(length / 0.138);
    const stitches = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.0095, 0.07, 4, 10), material, count);
    stitches.castShadow = true;

    const stitch = new THREE.Object3D();
    let sewn = null;
    const sew = amount => {
        if (amount === sewn) return;
        sewn = amount;
        for (let i = 0; i < count; i++) {
            const middle = ((i + 0.5) / count) * length;
            const [x1, z1] = pointAt(middle - 0.02);
            const [x2, z2] = pointAt(middle + 0.02);
            const size = Math.max(0.001, easeOut(clamp(amount * (count + 10) - i, 0, 10) / 10));
            stitch.position.copy(plan((x1 + x2) / 2, -0.052, (z1 + z2) / 2));
            stitch.rotation.z = Math.atan2(z2 - z1, x2 - x1) - Math.PI / 2;
            stitch.scale.set(size, size, 0.7 * size);
            stitch.updateMatrix();
            stitches.setMatrixAt(i, stitch.matrix);
        }
        stitches.instanceMatrix.needsUpdate = true;
    };
    sew(0);
    return { stitches, sew };
};

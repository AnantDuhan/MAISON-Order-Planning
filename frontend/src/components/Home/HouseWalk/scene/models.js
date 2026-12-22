import * as THREE from 'three';

import doorsUrl from '../models/doors.bin?url';
import dressUrl from '../models/dress.bin?url';
import headphonesUrl from '../models/headphones.bin?url';
import houseUrl from '../models/house.bin?url';
import pendantUrl from '../models/pendant.bin?url';
import shirtUrl from '../models/shirt.bin?url';
import vaseUrl from '../models/vase.bin?url';

const FILES = {
    doors: doorsUrl,
    dress: dressUrl, // what dresses the street: steps' trees, lanterns, the clothes rail
    headphones: headphonesUrl,
    house: houseUrl,
    pendant: pendantUrl,
    shirt: shirtUrl,
    vase: vaseUrl,
};

/*
 * The file format, for whoever needs it next. A .bin is one gzip stream:
 *
 *   4 bytes   length of the header, little-endian
 *   header    JSON: `nodes` (parts that move: name n, parent p, matrix m) and
 *             `meshes` (part g, material t, vertex count v, index count i,
 *             byte offset o, and the box each value was squeezed into)
 *   data      per mesh: positions, normals, texture coordinates, indices
 *
 * Every column of numbers is stored as differences from the row above, split
 * into low, middle and high bytes. That is what makes it squeeze so small:
 * all seven models come to about 0.85 MB.
 */
const unzip = async url => {
    const response = await fetch(url);
    if (!response.ok) throw new Error(`${url} answered ${response.status}`);
    const bytes = response.body.pipeThrough(new DecompressionStream('gzip'));
    return new Uint8Array(await new Response(bytes).arrayBuffer());
};

const createReader = (bytes, start) => {
    let offset = start;
    return (count, columns, bytesEach) => {
        const out = new Int32Array(count * columns);
        for (let column = 0; column < columns; column++) {
            let value = 0;
            for (let row = 0; row < count; row++) {
                let packed = 0;
                for (let b = 0; b < bytesEach; b++) packed |= bytes[offset + row + count * b] << (8 * b);
                value += (packed >>> 1) ^ -(packed & 1); // undo zigzag: 0, 1, 2, 3 are 0, -1, 1, -2
                out[row * columns + column] = value;
            }
            offset += count * bytesEach;
        }
        return out;
    };
};

const toGeometry = (bytes, start, mesh) => {
    const read = createReader(bytes, start + mesh.o);
    const places = read(mesh.v, 3, 3);
    const facings = read(mesh.v, 3, 2);
    const patterns = read(mesh.v, 2, 3);
    const order = read(mesh.i, 1, 3);

    const position = new Float32Array(mesh.v * 3);
    const normal = new Int8Array(mesh.v * 4);
    const uv = new Float32Array(mesh.v * 2);
    for (let i = 0; i < mesh.v; i++) {
        for (let axis = 0; axis < 3; axis++) {
            position[i * 3 + axis] = mesh.lo[axis] + (places[i * 3 + axis] / 65535) * mesh.e;
            normal[i * 4 + axis] = facings[i * 3 + axis];
        }
        uv[i * 2] = mesh.ul[0] + (patterns[i * 2] / 65535) * mesh.ue;
        uv[i * 2 + 1] = mesh.ul[1] + (patterns[i * 2 + 1] / 65535) * mesh.ue;
    }

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(normal, 4, true));
    geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geometry.setIndex(new THREE.BufferAttribute(mesh.v < 65536 ? new Uint16Array(order) : new Uint32Array(order), 1));
    return geometry;
};

/** Downloads a model. Give the result to assemble(). */
export const loadModel = async name => {
    const bytes = await unzip(FILES[name]);
    const headerLength = new DataView(bytes.buffer).getUint32(0, true);
    const header = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + headerLength)));
    const meshes = header.meshes.map(mesh => ({
        part: mesh.g,
        material: mesh.t,
        geometry: toGeometry(bytes, 4 + headerLength, mesh),
    }));
    return { name, parts: header.nodes, meshes };
};

export const materialNames = model => [...new Set(model.meshes.map(mesh => mesh.material))];

/** Builds the model from its parts: { root, parts: { name: Group } }. */
export const assemble = (model, materials) => {
    const parts = {};
    let root = null;
    model.parts.forEach(({ n: name, p: parent, m: matrix }) => {
        const group = new THREE.Group();
        group.name = name;
        group.applyMatrix4(new THREE.Matrix4().fromArray(matrix));
        parts[name] = group;
        if (parent) parts[parent].add(group);
        else root = group;
    });
    model.meshes.forEach(({ part, material, geometry }) => {
        const mesh = new THREE.Mesh(geometry, materials[material]);
        mesh.castShadow = true;
        mesh.receiveShadow = material !== 'thread';
        parts[part].add(mesh);
    });
    return { root, parts };
};

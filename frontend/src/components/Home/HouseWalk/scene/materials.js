import * as THREE from 'three';

import glazeUrl from '../textures/glaze.webp';
import leatherUrl from '../textures/leather-normal.webp';
import linenUrl from '../textures/linen-normal.webp';
import oakUrl from '../textures/oak.webp';

const PICTURES = { glaze: glazeUrl, leather: leatherUrl, linen: linenUrl, oak: oakUrl };

/** Downloads every texture up front, so nothing pops in after the first frame. */
export const loadTextures = async () => {
    const loader = new THREE.TextureLoader();
    const loaded = {};
    await Promise.all(Object.entries(PICTURES).map(async ([name, url]) => {
        loaded[name] = await loader.loadAsync(url);
    }));

    return (name, { repeat = 1, colour = false } = {}) => {
        const texture = loaded[name].clone(); // shares the picture, has its own scale
        texture.wrapS = THREE.RepeatWrapping;
        texture.wrapT = THREE.RepeatWrapping;
        texture.repeat.set(repeat, repeat);
        texture.anisotropy = 8;
        if (colour) texture.colorSpace = THREE.SRGBColorSpace;
        return texture;
    };
};

const plain = options => new THREE.MeshStandardMaterial(options);
const rich = options => new THREE.MeshPhysicalMaterial(options);
const depth = amount => new THREE.Vector2(amount, amount);

const RECIPES = {
    // Objects. The names come from the models: brassdk is darker brass,
    // mesh is speaker cloth, olive2 is the underside of a leaf.
    ivory: () => rich({ color: '#f1ece3', roughness: 0.46, clearcoat: 0.35, clearcoatRoughness: 0.32 }),
    brass: () => plain({ color: '#dcb27a', roughness: 0.25, metalness: 1 }),
    brassdk: () => plain({ color: '#a8804c', roughness: 0.36, metalness: 1 }),
    copper: () => plain({ color: '#c47a44', roughness: 0.3, metalness: 1 }),
    steel: () => plain({ color: '#c3beb5', roughness: 0.28, metalness: 1 }),
    ink: () => rich({ color: '#1f1c19', roughness: 0.5, clearcoat: 0.2, clearcoatRoughness: 0.4 }),
    leather: texture => rich({
        color: '#9c6f42',
        roughness: 0.6,
        normalMap: texture('leather', { repeat: 6 }),
        normalScale: depth(0.55),
        sheen: 0.25,
        sheenRoughness: 0.6,
        sheenColor: '#d9b78a',
    }),
    mesh: texture => plain({
        color: '#2b2622',
        roughness: 0.92,
        normalMap: texture('linen', { repeat: 26 }),
        normalScale: depth(1),
    }),
    linen: texture => rich({
        color: '#f2ede3',
        roughness: 0.96,
        normalMap: texture('linen', { repeat: 9 }),
        normalScale: depth(0.42),
        sheen: 0.55,
        sheenRoughness: 0.75,
        sheenColor: '#fff6e6',
        side: THREE.DoubleSide,
    }),
    glaze: texture => rich({
        color: '#f2ece1',
        map: texture('glaze', { repeat: 2.2, colour: true }),
        roughness: 0.4,
        clearcoat: 0.75,
        clearcoatRoughness: 0.14,
    }),
    thread: () => plain({ color: '#b8873f', roughness: 0.5, metalness: 0.45 }),
    wood: () => rich({ color: '#3d2c20', roughness: 0.5, clearcoat: 0.3, clearcoatRoughness: 0.3 }),
    stem: () => plain({ color: '#6e4e31', roughness: 0.75 }),
    leaf: () => rich({
        color: '#b8965f',
        roughness: 0.62,
        side: THREE.DoubleSide,
        sheen: 0.3,
        sheenRoughness: 0.5,
        sheenColor: '#ffe2ae',
    }),
    gem: () => rich({
        color: '#ffffff',
        roughness: 0,
        metalness: 0.1,
        ior: 2.2,
        reflectivity: 1,
        iridescence: 0.35,
        flatShading: true,
        transparent: true,
        opacity: 0.82,
    }),

    // Street
    paintedDoor: () => rich({ color: '#211d1a', roughness: 0.44, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
    olive: () => plain({ color: '#75815b', roughness: 0.62, side: THREE.DoubleSide }),
    olive2: () => plain({ color: '#a7ad8d', roughness: 0.7, side: THREE.DoubleSide }),
    bark: () => plain({ color: '#7d6c59', roughness: 0.9 }),
    pot: () => plain({ color: '#e4dacb', roughness: 0.8 }),
    glow: () => new THREE.MeshBasicMaterial({ color: '#ffd9a0', toneMapped: false }),
};

/** One fresh material per name: { brass: Material, ... }. */
export const createMaterials = (names, texture) =>
    Object.fromEntries(names.map(name => [name, RECIPES[name](texture)]));

/**
 * What the street reflects: a photographer's room with one big window, a
 * strip light and a bounce. Brass needs the dark gaps between them.
 */
export const createStudioReflections = renderer => {
    const studio = new THREE.Scene();
    const addLight = (width, height, x, y, z, colour, power) => {
        const light = new THREE.Mesh(
            new THREE.PlaneGeometry(width, height),
            new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power), side: THREE.DoubleSide })
        );
        light.position.set(x, y, z);
        light.lookAt(0, 0, 0);
        studio.add(light);
    };

    studio.add(new THREE.Mesh(
        new THREE.SphereGeometry(20, 32, 16),
        new THREE.ShaderMaterial({
            side: THREE.BackSide,
            uniforms: { above: { value: new THREE.Color('#f1eeea') }, below: { value: new THREE.Color('#a9a39b') } },
            vertexShader: /* glsl */ `
                varying vec3 direction;
                void main() {
                    direction = normalize(position);
                    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
                }`,
            fragmentShader: /* glsl */ `
                uniform vec3 above, below;
                varying vec3 direction;
                void main() {
                    gl_FragColor = vec4(mix(below, above, smoothstep(-0.6, 0.7, direction.y)) * 0.92, 1.0);
                }`,
        })
    ));
    addLight(9, 7, -9, 8, 6, '#fff8ee', 7.5);
    addLight(2.2, 9, 10, 3, 4, '#f3f6fb', 6);
    addLight(7, 1.4, 0, 11, -3, '#ffffff', 5);
    addLight(3, 5, -4, 2, -11, '#fff0dc', 3);
    addLight(1, 7, 3.5, 2, 11, '#fffaf2', 4);
    addLight(14, 14, 0, -10, 0, '#f4f0ea', 0.9);

    const filter = new THREE.PMREMGenerator(renderer);
    const reflections = filter.fromScene(studio, 0.025, 0.1, 60).texture;
    filter.dispose();
    studio.traverse(thing => {
        thing.geometry?.dispose();
        thing.material?.dispose();
    });
    return reflections;
};

/** The soft dark patch where something stands or hangs close to a surface. */
export const createContactShadow = ({ width, depth: length, strength }) => {
    const canvas = document.createElement('canvas');
    canvas.width = 128;
    canvas.height = 128;
    const paint = canvas.getContext('2d');
    const fade = paint.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let i = 0; i <= 10; i++) {
        fade.addColorStop(i / 10, `rgba(46, 34, 20, ${strength * (1 - i / 10) ** 2.1})`);
    }
    paint.fillStyle = fade;
    paint.fillRect(0, 0, 128, 128);

    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    const patch = new THREE.Mesh(
        new THREE.PlaneGeometry(width, length),
        new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, toneMapped: false })
    );
    patch.rotation.x = -Math.PI / 2;
    patch.renderOrder = 1;
    return patch;
};

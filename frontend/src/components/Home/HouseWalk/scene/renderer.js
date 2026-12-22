import * as THREE from 'three';

/*
 * Written for three 0.170.0, which package.json pins exactly. The two patches
 * below replace text inside Three's own shaders, and houseMaterial.js calls
 * its shadow function directly. Either can change between releases, so check
 * the homepage by eye before moving to a newer version.
 */
const patchShader = (chunk, pattern, replacement) => {
    const source = THREE.ShaderChunk[chunk];
    if (source.includes('// maison')) return; // already patched (hot reload)
    const patched = source.replace(pattern, replacement);
    if (patched === source) console.warn(`HouseWalk: could not patch "${chunk}". Was three updated?`);
    THREE.ShaderChunk[chunk] = `// maison\n${patched}`;
};

/*
 * Soft shadows that are sharp where an object touches the floor and blur with
 * distance, like real ones: find how far away the blocker is, then widen the
 * blur to match. Used by every light through Three's own getShadow().
 */
patchShader(
    'shadowmap_pars_fragment',
    /(float getShadow\([^)]*\)\s*\{)/,
    /* glsl */ `
    float pixelNoise(vec2 pixel) {
        return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
    }

    vec2 spiral(int i, float count, float turn) {
        float angle = float(i) * 2.39996323 + turn;
        return sqrt((float(i) + 0.5) / count) * vec2(cos(angle), sin(angle));
    }

    float softShadow(sampler2D map, float strength, float bias, float radius, vec4 coord) {
        coord.xyz /= coord.w;
        coord.z += bias;
        if (coord.x < 0.0 || coord.x > 1.0 || coord.y < 0.0 || coord.y > 1.0 || coord.z > 1.0) return 1.0;

        float turn = pixelNoise(gl_FragCoord.xy) * 6.2831853;
        float total = 0.0;
        float blockers = 0.0;
        for (int i = 0; i < 12; i++) {
            float depth = unpackRGBAToDepth(texture2D(map, coord.xy + spiral(i, 12.0, turn) * radius));
            if (depth < coord.z - 0.0002) {
                total += depth;
                blockers += 1.0;
            }
        }
        if (blockers < 0.5) return 1.0;

        float blur = clamp((coord.z - total / blockers) * 9.0, 0.1, 1.0) * radius;
        float lit = 0.0;
        for (int i = 0; i < 18; i++) {
            lit += step(coord.z, unpackRGBAToDepth(texture2D(map, coord.xy + spiral(i, 18.0, turn) * blur)));
        }
        return mix(1.0, lit / 18.0, strength);
    }

    $1
        return softShadow(shadowMap, shadowIntensity, shadowBias, shadowRadius, shadowCoord);
    `
);

/*
 * How bright light becomes screen colour. Three's own neutral curve takes a
 * little off every channel, which turns dark walls brown-black. This one
 * leaves shadows as painted, rolls bright cream off to white, and cools the
 * picture slightly so cream still reads as cream under a warm sun.
 */
patchShader(
    'tonemapping_pars_fragment',
    /vec3 CustomToneMapping\(\s*vec3 color\s*\)\s*\{[^}]*\}/,
    /* glsl */ `
    vec3 CustomToneMapping(vec3 color) {
        color *= toneMappingExposure * vec3(0.985, 1.03, 1.10);
        float peak = max(color.r, max(color.g, color.b));
        if (peak < 0.72) return color;
        float rolled = 1.0 - 0.0784 / (peak - 0.44);
        return mix(color * rolled / peak, vec3(rolled), 1.0 - 1.0 / (0.42 * (peak - rolled) + 1.0));
    }`
);

export const isSmallScreen = () => Math.min(window.innerWidth, window.innerHeight) < 620;

export const createRenderer = () => {
    const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    renderer.toneMapping = THREE.CustomToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.domElement.setAttribute('aria-hidden', 'true');
    return renderer;
};

const FRAMES_PER_CHECK = 24;
const SLOW_MS = 23; // under about 43 frames a second
const SMOOTH_MS = 18.5;
const HOPELESS_MS = 90;
const PAUSE_MS = 250; // longer than this is a hiccup, not a slow frame...
const MOST_PAUSES = 5; // ...unless they come one after the other
const LOWEST_SCALE = 0.5;

/**
 * Sharpness gives way before smoothness. Judged by the typical frame out of
 * 24: slow ones mean fewer pixels, and room to spare wins them back, though
 * never up to a level that has already proved too slow.
 */
export const createQuality = () => {
    const times = [];
    let scale = 1;
    let ceiling = 1;
    let smoothChecks = 0;
    let slowBefore = 0;
    let screenIsCapped = false;
    let crawls = 0;
    let pauses = 0;

    const onSlow = typical => {
        if (!screenIsCapped && slowBefore && Math.abs(typical - slowBefore) < 1.2) {
            // Fewer pixels changed nothing, so the screen itself is held back
            // (a phone saving power). Give the sharpness back and stop trying.
            screenIsCapped = true;
            scale = 1;
            return;
        }
        if (screenIsCapped || scale === LOWEST_SCALE) {
            crawls = typical > HOPELESS_MS ? crawls + 1 : 0;
            return;
        }
        slowBefore = typical;
        ceiling = Math.max(LOWEST_SCALE, scale - 0.125);
        scale = Math.max(LOWEST_SCALE, scale - (typical > 34 ? 0.25 : 0.125));
        smoothChecks = 0;
    };

    const onSmooth = typical => {
        slowBefore = 0;
        if (typical >= SMOOTH_MS || scale >= ceiling) return;
        smoothChecks += 1;
        if (smoothChecks < 4) return;
        scale = Math.min(ceiling, scale + 0.125);
        smoothChecks = 0;
    };

    return {
        get scale() { return scale; },
        /**
         * Tell it how long the last frame took, in milliseconds. Returns true
         * if drawing stays at a crawl with nothing left to give up.
         */
        note(ms) {
            if (ms > PAUSE_MS) {
                times.length = 0;
                pauses += 1;
                return pauses > MOST_PAUSES;
            }
            pauses = 0;
            times.push(ms);
            if (times.length === FRAMES_PER_CHECK) {
                const typical = times.sort((a, b) => a - b)[FRAMES_PER_CHECK / 2];
                times.length = 0;
                if (typical > SLOW_MS) onSlow(typical);
                else onSmooth(typical);
            }
            return crawls > 1;
        },
    };
};

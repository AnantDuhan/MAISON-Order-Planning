import * as THREE from 'three';

/*
 * Walls, floors and mouldings.
 *
 * The rooms are plain boxes, each with one arched window and two doorways, so
 * their soft light can be worked out exactly instead of being baked into
 * textures: treat every opening as a glowing rectangle and ask how much of it
 * each pixel can see. Nothing to download, sharp at any size, and evening is
 * just a different set of lights.
 *
 * All measurements are metres on the plan: x right, y into the house, z up.
 */
const LIGHT = /* glsl */ `
    #define WALL 0.5
    #define DEPTH 6.0          // of a room
    #define PITCH 6.5          // a room and a wall
    #define HALF_WIDTH 3.5
    #define CEILING 5.2
    #define DOOR_HALF 1.2
    #define DOOR_SPRING 2.9    // where the arch starts to curve
    #define SKIRTING 0.262
    #define CORNICE 4.94

    uniform vec3 dayPaint, eveningPaint;
    uniform float evening;     // 0 by day, 1 in the evening
    uniform float doorsOpen;   // 0 shut, 1 open
    uniform vec3 sunLight, towardsSun;
    uniform vec3 lampFrom[4], lampAt[4];
    uniform float lampPower;
    uniform int litRoom;       // the one room whose lamp casts shadows

    varying vec2 vPattern;
    varying vec3 vPlace, vFacing;

    // ---- how much of a rectangle can be seen -------------------------------
    // The exact formula for a polygon light, with the usual fitted arccosine
    // (the same one Three uses for RectAreaLight). 1 means it fills the view.

    vec3 edgeTerm(vec3 a, vec3 b) {
        float x = dot(a, b);
        float y = abs(x);
        float fit = (0.8543985 + (0.4965155 + 0.0145206 * y) * y) / (3.4175940 + (4.1616724 + y) * y);
        return cross(a, b) * (x > 0.0 ? fit : 0.5 * inversesqrt(max(1.0 - x * x, 1e-7)) - fit);
    }

    float seen(vec3 from, vec3 facing, vec3 a, vec3 b, vec3 c, vec3 d) {
        vec3 middle = (a + c) * 0.5 - from;
        a = normalize(a - from + 1e-5);
        b = normalize(b - from + 1e-5);
        c = normalize(c - from + 1e-5);
        d = normalize(d - from + 1e-5);
        vec3 sum = edgeTerm(a, b) + edgeTerm(b, c) + edgeTerm(c, d) + edgeTerm(d, a);
        sum *= sign(dot(sum, middle));
        float size = length(sum);
        return max((size * size + dot(sum, facing)) / (size + 1.0), 0.0);
    }

    float seenInSideWall(vec3 from, vec3 facing, float x, vec2 y, vec2 z) {
        return seen(from, facing, vec3(x, y.x, z.x), vec3(x, y.y, z.x), vec3(x, y.y, z.y), vec3(x, y.x, z.y));
    }

    float seenOverhead(vec3 from, vec3 facing, float z, vec2 x, vec2 y) {
        return seen(from, facing, vec3(x.x, y.x, z), vec3(x.y, y.x, z), vec3(x.y, y.y, z), vec3(x.x, y.y, z));
    }

    float seenThroughDoorway(vec3 from, vec3 facing, float y) {
        vec2 x = vec2(-DOOR_HALF, DOOR_HALF);
        return seen(from, facing, vec3(x.x, y, 0.0), vec3(x.y, y, 0.0), vec3(x.y, y, 3.9), vec3(x.x, y, 3.9));
    }

    // ---- brightness of each opening, room by room --------------------------
    // Electronics, Clothes, Accessories (painted dark), Home & Living.

    const vec3 WINDOW = vec3(6.9, 7.0, 7.1);
    const vec3 CEILING_GLOW = vec3(1.62, 1.55, 1.44);
    const vec3 COVE = vec3(4.6, 2.88, 1.62);
    const vec3 LAMP = vec3(1.0, 0.679, 0.366);
    // light that has already bounced round the room
    const vec3 BOUNCED[4] = vec3[4](vec3(0.58, 0.55, 0.505), vec3(0.50, 0.45, 0.385), vec3(0.105, 0.092, 0.082), vec3(0.62, 0.59, 0.545));
    const vec3 BOUNCED_EVENING[4] = vec3[4](vec3(0.150, 0.095, 0.056), vec3(0.135, 0.082, 0.045), vec3(0.020, 0.013, 0.008), vec3(0.150, 0.095, 0.056));
    // what shines in through the doorway behind and the one ahead
    const vec3 BEHIND[4] = vec3[4](vec3(1.25, 1.2, 1.1), vec3(0.55, 0.5, 0.44), vec3(0.42, 0.36, 0.28), vec3(0.05, 0.042, 0.036));
    const vec3 AHEAD[4] = vec3[4](vec3(0.42, 0.36, 0.28), vec3(0.05, 0.042, 0.036), vec3(0.62, 0.57, 0.5), vec3(4.3, 4.2, 3.95));

    // ---- creases -----------------------------------------------------------
    // Corners, mouldings and the foot of anything standing on the floor get
    // a little less light than the open wall.

    float outsideDoorway(vec2 place) {
        return place.y < DOOR_SPRING ? abs(place.x) - DOOR_HALF : length(place - vec2(0.0, DOOR_SPRING)) - DOOR_HALF;
    }

    float underFurniture(int room, vec2 place) {
        float gap = 9.0;
        if (room == 0) gap = length(place - vec2(1.62, 0.0)) - 0.80;
        else if (room == 2) gap = length(max(abs(place - vec2(1.62, -0.13)) - vec2(1.05, 0.49), 0.0));
        else if (room == 3) gap = length(place - vec2(-1.62, 0.0)) - 0.72;
        gap = max(gap, 0.0);
        float light = 1.0 - 0.52 * exp(-gap * 5.5) - 0.20 * exp(-gap * 40.0);
        if (room == 1) {
            vec2 fromShirt = place + vec2(1.62, 0.0);
            light *= 1.0 - 0.22 * exp(-dot(fromShirt, fromShirt) * 2.4);
        }
        return light;
    }

    float creases(int room, vec3 place, vec3 facing, float y) {
        float x = clamp(place.x, -HALF_WIDTH, HALF_WIDTH);
        float z = place.z;
        vec3 along = 1.0 - abs(facing);
        float besideDoorway = smoothstep(1.15, 1.6, abs(x) + step(4.0, z));

        float corner = along.x * (exp(-(x + HALF_WIDTH) * 1.9) + exp(-(HALF_WIDTH - x) * 1.9))
            + along.z * (exp(-z * 1.9) + exp(-(CEILING - z) * 1.9))
            + along.y * besideDoorway * (exp(-y * 1.9) + exp(-abs(DEPTH - y) * 1.9));
        float light = 1.0 - 0.20 * corner;

        if (facing.z < 0.5 && z > SKIRTING) light *= 1.0 - 0.22 * exp(-(z - SKIRTING) * 26.0);
        if (facing.z > -0.5 && z < CORNICE) light *= 1.0 - 0.20 * exp(-(CORNICE - z) * 9.0);
        if (abs(facing.y) > 0.9) {
            float gap = outsideDoorway(vec2(x, z));
            if (gap > 0.27) light *= 1.0 - 0.26 * exp(-(gap - 0.27) * 20.0);
        }
        if (facing.z > 0.9 && z < 0.02) light *= underFurniture(room, vec2(x, y - 3.75));
        return light;
    }

    // ---- light inside a room -----------------------------------------------

    vec3 dayLight(int room, vec3 from, vec3 facing, float start) {
        bool dark = room == 2;
        vec3 light = WINDOW * (dark ? 0.72 : 1.0)
            * seenInSideWall(from, facing, 3.70, vec2(start + 1.70, start + 3.40), vec2(0.06, 3.72));
        light += CEILING_GLOW * (dark ? 0.55 : 1.0)
            * seenOverhead(from, facing, 5.02, vec2(-2.3, 2.3), vec2(start + 0.8, start + 5.2));
        light += BEHIND[room] * (room == 0 ? doorsOpen : 1.0) * seenThroughDoorway(from, facing, start - 0.03);
        light += AHEAD[room] * seenThroughDoorway(from, facing, start + DEPTH + 0.03);
        // warmer from the oak floor below, cooler from above
        light += BOUNCED[room] * mix(vec3(0.94, 0.97, 1.03), vec3(1.06, 1.0, 0.92), 0.5 - 0.5 * facing.z)
            * (1.0 - 0.10 * facing.x);
        if (from.x > 3.502) light = mix(light, vec3(2.3, 2.3, 2.28), 0.55); // inside the window frame
        return light;
    }

    vec3 eveningLight(int room, vec3 from, vec3 facing, float start) {
        vec2 lengthways = vec2(start + 0.5, start + 5.5);
        vec3 light = COVE * (room == 2 ? 0.8 : 1.0) * (
            seenOverhead(from, facing, 4.80, vec2(-3.30, -3.02), lengthways)
            + 0.8 * seenOverhead(from, facing, 4.80, vec2(3.02, 3.30), lengthways)
            + 0.7 * seenOverhead(from, facing, 4.84, vec2(-2.2, 2.2), vec2(start + 5.55, start + 5.80)));
        light += BOUNCED_EVENING[room] * (1.1 - 0.2 * facing.z);
        light += vec3(0.10, 0.068, 0.04)
            * (seenThroughDoorway(from, facing, start - 0.03) + seenThroughDoorway(from, facing, start + DEPTH + 0.03));
        return light;
    }

    vec3 indoors(int room, vec3 place, vec3 facing) {
        float start = WALL + float(room) * PITCH;
        vec3 from = place + facing * 0.012;
        vec3 light = vec3(0.0);
        if (evening < 0.999) light += dayLight(room, from, facing, start) * (1.0 - evening);
        if (evening > 0.001) light += eveningLight(room, from, facing, start) * evening;
        return light * creases(room, place, facing, clamp(place.y - start, 0.0, DEPTH));
    }

    // ---- light on the street -----------------------------------------------

    vec3 outdoors(vec3 place, vec3 facing) {
        float crease = 1.0 - 0.30 * exp(-(place.z + 0.32) * 3.2) * (1.0 - abs(facing.z));
        if (facing.y < -0.9 && place.y > -0.01) {
            float gap = outsideDoorway(place.xz);
            if (gap > 0.27) crease *= 1.0 - 0.22 * exp(-(gap - 0.27) * 16.0);
        }

        vec3 day = vec3(0.84, 0.86, 0.88) * (0.60 + 0.34 * facing.z)
            + vec3(0.30, 0.27, 0.225) * (0.5 - 0.5 * facing.z);

        vec3 night = vec3(0.030, 0.036, 0.050) * (0.7 + 0.3 * facing.z);
        for (int side = -1; side < 2; side += 2) {
            vec3 toLantern = vec3(float(side) * 2.12, -0.27, 2.60) - place;
            night += vec3(0.3136, 0.18816, 0.084672) * max(dot(normalize(toLantern), facing), 0.0)
                / (dot(toLantern, toLantern) + 0.05);
        }
        // light spilling out over the steps
        night += vec3(0.20, 0.13, 0.07) * doorsOpen * exp(-length(vec2(place.x * 0.7, place.y)) * 0.8) * step(0.5, facing.z);

        return mix(day, night, evening) * crease;
    }

    // ---- lamps over the displays, evenings only ----------------------------

    vec3 lampLight(int room, vec3 place, vec3 facing, float shadow) {
        vec3 toLamp = lampFrom[room] - place;
        float away = length(toLamp);
        toLamp /= away;
        float inBeam = smoothstep(cos(0.44), cos(0.066), dot(-toLamp, normalize(lampAt[room] - lampFrom[room])));
        float reach = clamp(1.0 - pow(away / 9.0, 4.0), 0.0, 1.0);
        float strength = inBeam * pow(away, -1.6) * reach * reach * max(dot(toLamp, facing), 0.0);
        return LAMP * lampPower * (room == 2 ? 1.26 : 1.0) * strength * RECIPROCAL_PI * (room == litRoom ? shadow : 1.0);
    }
`;

const VERTEX = /* glsl */ `
    #include <common>
    #include <shadowmap_pars_vertex>
    varying vec2 vPattern;
    varying vec3 vPlace, vFacing;

    void main() {
        #include <beginnormal_vertex>
        #include <defaultnormal_vertex>
        #include <begin_vertex>
        #include <project_vertex>
        #include <worldpos_vertex>
        #include <shadowmap_vertex>
        // back from Three's axes to the plan's
        vec4 place = modelMatrix * vec4(position, 1.0);
        vec3 facing = mat3(modelMatrix) * normal;
        vPattern = uv;
        vPlace = vec3(place.x, -place.z, place.y);
        vFacing = vec3(facing.x, -facing.z, facing.y);
    }
`;

const FRAGMENT = /* glsl */ `
    #include <common>
    #include <packing>
    #include <lights_pars_begin>
    #include <shadowmap_pars_fragment>
    ${LIGHT}

    #ifdef PARQUET
        uniform sampler2D oak, reflection;
        uniform vec2 screen;
        uniform float polish;
    #endif

    float grain(vec2 pixel) {
        return fract(52.9829189 * fract(dot(pixel, vec2(0.06711056, 0.00583715))));
    }

    void main() {
        vec3 place = vPlace;
        vec3 facing = normalize(vFacing);
        vec3 paint = mix(dayPaint, eveningPaint, evening);
        int room = clamp(int(floor((place.y - WALL) / PITCH)), 0, 3);

        // Soft light: street, front doorway, room, or the doorway between two.
        vec3 light;
        if (place.y < 0.004 || place.z < -0.01) {
            light = outdoors(place, facing);
        } else if (place.y < WALL) {
            vec3 street = outdoors(vec3(place.x, -0.02, place.z), facing) * 0.8;
            light = mix(street, indoors(0, place, facing), smoothstep(-0.1, WALL, place.y));
        } else {
            light = indoors(room, place, facing);
            float past = place.y - WALL - float(room) * PITCH - DEPTH;
            if (past > 0.01 && room < 3) light = mix(light, indoors(room + 1, place, facing), past / WALL);
        }

        // Sun, with real shadows.
        #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
            float sunward = dot(facing, towardsSun);
            if (sunward > 0.0 && evening < 0.999) {
                DirectionalLightShadow sun = directionalLightShadows[0];
                light += sunLight * sunward * (1.0 - evening) * getShadow(
                    directionalShadowMap[0], sun.shadowMapSize, sun.shadowIntensity, sun.shadowBias, sun.shadowRadius,
                    vDirectionalShadowCoord[0]);
            }
        #endif

        if (evening > 0.001 && place.y > 0.3) {
            float shadow = 1.0;
            #if defined(USE_SHADOWMAP) && NUM_SPOT_LIGHT_SHADOWS > 0
                if (room == litRoom) {
                    SpotLightShadow lamp = spotLightShadows[0];
                    shadow = getShadow(
                        spotShadowMap[0], lamp.shadowMapSize, lamp.shadowIntensity, lamp.shadowBias, lamp.shadowRadius,
                        vSpotLightCoord[0]);
                }
            #endif
            light += lampLight(room, place, facing, shadow) * evening;
        }

        #ifdef PARQUET
            vec3 wood = texture2D(oak, vPattern).rgb;
            paint *= wood * wood * (wood * 0.305306 + 0.682171) + wood * 0.012523; // sRGB to linear
        #endif

        vec3 color = paint * light;

        #ifdef PARQUET
            // Polished floor: more mirror-like the flatter you look along it,
            // wavering a little from board to board.
            vec3 towardsEye = normalize(cameraPosition - vec3(place.x, place.z, -place.y));
            float mirror = 0.035 + 0.55 * pow(1.0 - clamp(towardsEye.y, 0.0, 1.0), 5.0);
            float waver = (wood.r - 0.7) * 0.035;
            vec2 at = vec2(1.0 - gl_FragCoord.x / screen.x - waver, gl_FragCoord.y / screen.y + waver);
            vec3 reflected = vec3(0.0);
            for (int i = 0; i < 5; i++) reflected += texture2D(reflection, at + vec2(0.0, float(i) * 0.006)).rgb * 0.2;
            color += reflected * mirror * polish;
        #endif

        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        // a grain too fine to see, so smooth walls don't show bands
        gl_FragColor.rgb += (grain(gl_FragCoord.xy) - 0.5) / 255.0;
    }
`;

/* The colours of the house: [by day, in the evening]. */
const PAINT = {
    wall0: ['#efe9df', '#d9cfbf'],
    wall1: ['#d9cbb3', '#c2b191'],
    wall2: ['#3a302a', '#3a302a'],
    wall3: ['#efe9df', '#d9cfbf'],
    trim: ['#f3eee6', '#e6ddcf'],
    trim2: ['#40352e', '#40352e'], // in the dark room
    ceil: ['#f5f1ea', '#d9d0c2'],
    facade: ['#efe8dc', '#d8cdbc'],
    stone: ['#d9d2c6', '#c4bbad'],
    sand: ['#dccfb9', '#d6c6ab'],
    oak: ['#ffffff', '#e6d3b8'],
};

/**
 * The uniforms every surface shares. Change `.value` to change the whole
 * house at once.
 */
export const createHouseLight = ({ sunLight, towardsSun, lampFrom, lampAt, lampPower, oak, reflection }) => ({
    evening: { value: 0 },
    doorsOpen: { value: 0 },
    sunLight: { value: sunLight },
    towardsSun: { value: towardsSun },
    lampFrom: { value: lampFrom },
    lampAt: { value: lampAt },
    lampPower: { value: lampPower },
    litRoom: { value: 0 },
    oak: { value: oak },
    reflection: { value: reflection },
    screen: { value: new THREE.Vector2(1, 1) },
    polish: { value: 1 },
});

/** One material per surface of the house model, all sharing `light`. */
export const createHouseMaterials = light => Object.fromEntries(
    Object.entries(PAINT).map(([name, [day, evening]]) => {
        const material = new THREE.ShaderMaterial({
            lights: true,
            defines: name === 'oak' ? { PARQUET: 1 } : {},
            uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.lights),
            vertexShader: VERTEX,
            fragmentShader: FRAGMENT,
        });
        Object.assign(material.uniforms, light, {
            dayPaint: { value: new THREE.Color(day) },
            eveningPaint: { value: new THREE.Color(evening) },
        });
        material.shadowSide = THREE.DoubleSide;
        return [name, material];
    })
);

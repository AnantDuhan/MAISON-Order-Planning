import { roomAt } from './cameraPath';
import { smooth, span } from './easing';
import { createGlide, createTrack } from './scrollTrack';

const KEEP_OPEN_MS = 30 * 1000;
const UPRIGHT = '(max-aspect-ratio: 11/10)'; // same as in HouseWalk.css

/*
 * One house at a time. It takes a second or so to build, and a page can come
 * and go (Back from a product, the backend waking up, React's strict mode), so
 * it stays open for half a minute after the homepage is left, then closes and
 * gives its memory back.
 */
let opening = null;
let closeTimer = 0;
let onHouseLost = () => {}; // set by the walk on screen

const openHouse = () => {
    clearTimeout(closeTimer);
    if (!opening) {
        const attempt = import('./scene/house')
            .then(({ createHouse }) => createHouse({
                onLost: () => {
                    if (opening !== attempt) return;
                    opening = null;
                    onHouseLost();
                },
            }));
        attempt.catch(() => { if (opening === attempt) opening = null; });
        opening = attempt;
    }
    return opening;
};

const leaveHouse = () => {
    const left = opening;
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
        if (opening !== left) return;
        opening = null;
        left?.then(house => house.close(), () => {});
    }, KEEP_OPEN_MS);
};

/**
 * Runs the walk in the page: scrolling moves the camera, and the camera moves
 * the words. The words work straight away, the house joins them when it's ready.
 *
 *   elements   section (tall), stage (pinned), frame (holds the canvas), words
 *              (hero and labels, over the part always in view), veil (fades to
 *              the page colour)
 *   onReady    the house is on screen
 *   onRoom     the camera entered this room, 0 to 3, or -1 for none
 *   onFail     the house can't be shown
 *   onLost     it was on screen, but the browser took its graphics memory back
 */
export const startWalk = ({ elements, evening, onReady, onRoom, onFail, onLost }) => {
    const { section, stage, frame, words, veil } = elements;
    const startedAt = performance.now();
    const track = createTrack(section, stage);
    const glide = createGlide(track);
    const pointer = { x: 0, y: 0 };
    let house = null;
    let stopped = false;
    let request = 0;
    let framesLeft = 0;
    let last = 0; // time of the previous frame, 0 after a rest
    let room = null;
    let lightTimer = 0;
    let isEvening = evening;
    let view = null;

    // ---- the space there is for the picture
    const measureView = () => {
        const [hero, ...labels] = [...words.children].filter(el => el.matches('div, article:not([hidden])'));
        view = {
            width: frame.clientWidth,
            height: frame.clientHeight,
            inView: words.clientHeight,
            upright: window.matchMedia(UPRIGHT).matches,
            aboveHero: hero.offsetTop,
            aboveLabels: Math.min(...labels.map(label => label.offsetTop), words.clientHeight),
        };
        section.style.setProperty('--above-hero', `${view.aboveHero}px`); // for the loader
    };
    measureView();

    // ---- one frame, and a loop that sleeps when nothing moves
    const drawFrame = seconds => {
        const catchingUp = track.step(seconds);
        const nowIn = roomAt(track.position);
        if (nowIn !== room) {
            room = nowIn;
            onRoom(room);
        }
        if (!house || !track.isNear()) return catchingUp;
        veil.style.opacity = smooth(span(track.position, 0.95, 0.998));
        const moving = house.draw({ position: track.position, seconds, view, pointer });
        return moving || catchingUp;
    };

    const loop = now => {
        const ms = last ? now - last : 16;
        try {
            if (last && house?.noteFrameTime(ms)) throw new Error('This device draws it too slowly');
            framesLeft = drawFrame(Math.min(0.05, ms / 1000)) ? 2 : framesLeft - 1;
        } catch (error) {
            onFail(error);
            return;
        }
        request = framesLeft > 0 ? requestAnimationFrame(loop) : 0;
        last = request ? now : 0;
    };

    const wake = () => {
        if (stopped) return;
        framesLeft = 2;
        if (!request) request = requestAnimationFrame(loop);
    };

    // ---- what the visitor does
    const onPointerMove = event => {
        if (event.pointerType !== 'mouse') return;
        pointer.x = event.clientX / window.innerWidth - 0.5;
        pointer.y = event.clientY / window.innerHeight - 0.5;
        if (track.isNear()) wake();
    };
    // Tabbing to a link in a room you aren't in takes you there.
    const onFocusIn = event => {
        const stop = track.stopFor(event.target);
        if (stop !== null) window.scrollTo({ top: track.scrollTopFor(stop), behavior: 'instant' });
    };
    // Phones do this to pages in the background. Wait until someone is looking.
    const reportLost = () => {
        if (document.hidden) document.addEventListener('visibilitychange', reportLost, { once: true });
        else onLost();
    };
    onHouseLost = reportLost;

    const listeners = [
        [window, 'scroll', wake],
        [window, 'pointermove', onPointerMove],
        [window, 'wheel', glide.stop],
        [window, 'touchstart', glide.stop],
        [window, 'keydown', glide.stop],
        [section, 'focusin', onFocusIn],
    ];
    listeners.forEach(([target, type, handler]) => target.addEventListener(type, handler, { passive: true }));
    const resizes = new ResizeObserver(() => { measureView(); wake(); });
    [frame, words, ...words.children].forEach(el => resizes.observe(el));

    openHouse().then(opened => {
        if (stopped) return;
        house = opened;
        house.setEvening(isEvening, { now: true });
        // The loader has been sewing the same door all this while.
        if (performance.now() - startedAt > 900) house.sewDoor();
        frame.append(house.canvas);
        drawFrame(0.016); // the first frame, behind the loader
        onReady();
        wake();
        lightTimer = setTimeout(house.prepareOtherLight, 2200);
    }).catch(error => { if (!stopped) onFail(error); });

    return {
        goToRoom: (stop, duration) => glide.glideTo(stop, duration),
        setEvening(on) {
            isEvening = on;
            house?.setEvening(on);
            wake();
        },
        stop() {
            stopped = true;
            glide.stop();
            cancelAnimationFrame(request);
            clearTimeout(lightTimer);
            listeners.forEach(([target, type, handler]) => target.removeEventListener(type, handler));
            resizes.disconnect();
            document.removeEventListener('visibilitychange', reportLost);
            onHouseLost = () => {};
            house?.canvas.remove();
            leaveHouse();
        },
    };
};

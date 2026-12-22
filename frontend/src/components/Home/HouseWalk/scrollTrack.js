import { clamp, easeInOut, smooth, span } from './easing';

const RISE_PX = 34; // how far words travel while they fade

/**
 * Turns scrolling through a tall section, with a stage pinned inside it, into
 * a position from 0 to 1. The position eases towards the scrollbar, which is
 * what makes a mouse wheel feel smooth. Scrolling itself stays the browser's.
 *
 * Elements with data-window fade in and out along the way (see rooms.js).
 */
export const createTrack = (section, stage) => {
    const beats = [...section.querySelectorAll('[data-window]')].map(el => ({
        el,
        times: el.dataset.window.split(' ').map(Number),
        shown: null,
    }));

    const pinnedAt = () => parseFloat(getComputedStyle(stage).top) || 0;
    const travel = () => section.offsetHeight - stage.offsetHeight;
    const measure = () => clamp((pinnedAt() - section.getBoundingClientRect().top) / travel());

    const showBeats = position => {
        beats.forEach(beat => {
            const [start, full, fade, gone] = beat.times;
            const arriving = position < full;
            const shown = arriving ? smooth(span(position, start, full)) : 1 - smooth(span(position, fade, gone));
            if (shown === beat.shown) return;
            beat.shown = shown;
            const rise = (arriving ? 1 - shown : shown - 1) * RISE_PX;
            beat.el.style.opacity = shown;
            beat.el.style.transform = `translateY(${rise.toFixed(2)}px)`;
            beat.el.style.pointerEvents = shown > 0.5 ? 'auto' : 'none';
        });
    };

    const track = {
        position: measure(),

        /** Move towards the scrollbar. Returns true while still catching up. */
        step(seconds) {
            const goal = measure();
            const gap = goal - track.position;
            track.position = Math.abs(gap) < 0.00004 ? goal : track.position + gap * (1 - Math.exp(-seconds * 8.5));
            showBeats(track.position);
            section.style.setProperty('--walked', track.position.toFixed(4));
            return track.position !== goal;
        },

        isNear() {
            const { top, bottom } = section.getBoundingClientRect();
            return bottom > -60 && top < window.innerHeight + 60;
        },

        /** Where the page has to be scrolled to for this position. */
        scrollTopFor(position) {
            return section.getBoundingClientRect().top + window.scrollY - pinnedAt() + position * travel();
        },

        /** The position at which this element's beat is fully shown, or null. */
        stopFor(el) {
            const beat = beats.find(b => b.el.contains(el));
            if (!beat || beat.shown > 0.5) return null;
            const [, full, fade] = beat.times;
            return full < 0 ? 0 : (full + fade) / 2;
        },
    };

    showBeats(track.position);
    return track;
};

/**
 * Glides the page to a position of the track. Any scroll, touch or key press
 * from the visitor stops it. `behavior: 'instant'` matters: the site sets
 * scroll-behavior: smooth, which would fight every frame of this.
 */
export const createGlide = track => {
    let current = 0;
    const stop = () => { current += 1; };

    const glideTo = (position, duration) => {
        const from = window.scrollY;
        const distance = track.scrollTopFor(position) - from;
        const ms = duration || Math.min(2600, 700 + Math.abs(distance) * 0.28);
        const startedAt = performance.now();
        current += 1;
        const mine = current;

        const frame = now => {
            if (mine !== current) return;
            const t = clamp((now - startedAt) / ms);
            window.scrollTo({ top: from + distance * easeInOut(t), behavior: 'instant' });
            if (t < 1) requestAnimationFrame(frame);
        };
        requestAnimationFrame(frame);
    };

    return { glideTo, stop };
};

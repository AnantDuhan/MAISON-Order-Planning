import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

// How far down the page each visit was when it was left, by history entry.
const leftAt = new Map();

/**
 * Back and Forward return you to where you were on this page. The browser
 * tries this itself, but gives up when the page is taller than what is on
 * screen at that moment, which on a long page is nearly always.
 */
export const useReturnPosition = () => {
    const { key } = useLocation();
    const arrivedBy = useNavigationType();
    const currentKey = useRef(key);
    currentKey.current = key; // a #link on the page starts a new history entry

    useLayoutEffect(() => {
        const position = arrivedBy === 'POP' && leftAt.get(key);
        if (position) {
            const goThere = () => window.scrollTo({ top: position, behavior: 'instant' });
            goThere();
            requestAnimationFrame(goThere); // in case a smooth scroll was still running
        }

        const remember = () => leftAt.set(currentKey.current, window.scrollY);
        window.addEventListener('scroll', remember, { passive: true });
        return () => window.removeEventListener('scroll', remember);
        // Only on arrival: later changes of `key` are links within the page.
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
};

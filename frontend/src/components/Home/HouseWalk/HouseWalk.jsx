import React, { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { useTheme } from '../../../context/ThemeContext';
import { useMediaQuery } from '../../../utils/useMediaQuery';
import { DOOR } from '../../layout/Loader/Loader';
import { canShow3d, giveUpOn3d } from './canShow3d';
import './HouseWalk.css';
import { HERO_WINDOW, HINT_WINDOW } from './rooms';
import RoomText from './RoomText';
import StillRooms from './StillRooms';
import { startWalk } from './walk';

const STEP_INSIDE_MS = 5200;
const MOST_REBUILDS = 2;

/** The house's arched door as a line of stitches. HouseWalk.css does the sewing. */
const SewnDoor = ({ className, monogram }) => {
    const maskId = `house-walk-thread-${useId().replace(/:/g, '')}`;
    return (
        <svg className={className} viewBox='0 0 72 100' aria-hidden='true' focusable='false'>
            <defs>
                <mask id={maskId} maskUnits='userSpaceOnUse' x='0' y='0' width='72' height='100'>
                    <path className='house-walk__thread' d={DOOR} pathLength='100' />
                </mask>
            </defs>
            <path className='house-walk__chalk' d={DOOR} />
            <path className='house-walk__stitches' d={DOOR} mask={`url(#${maskId})`} />
            <text x='36' y={monogram.y} fontSize={monogram.size} textAnchor='middle'>M</text>
        </svg>
    );
};

const headerBar = () => document.querySelector('header > nav');

const measureHeader = () => {
    const bar = headerBar();
    return bar && bar.offsetTop + bar.offsetHeight + 1; // and its 1px border
};

/**
 * Height of the site header, without the phone menu that hangs from it when
 * open. The stage is pinned right below. Coming from another page the header
 * is already there, so this is right from the first render.
 */
const useHeaderHeight = () => {
    const [height, setHeight] = useState(measureHeader);
    useLayoutEffect(() => {
        const bar = headerBar();
        if (!bar) return undefined;
        const update = () => setHeight(measureHeader());
        update();
        const observer = new ResizeObserver(update);
        observer.observe(bar);
        return () => observer.disconnect();
    }, []);
    return height;
};

const Walk3d = ({ hero, rooms, canSubscribe, onRoom, onFail }) => {
    const { theme } = useTheme();
    const isEvening = theme === 'dark';
    const headerHeight = useHeaderHeight();
    const [ready, setReady] = useState(false);
    const [rebuilds, setRebuilds] = useState(0);
    const [currentRoom, setCurrentRoom] = useState(-1);

    const section = useRef(null);
    const stage = useRef(null);
    const frame = useRef(null);
    const words = useRef(null);
    const veil = useRef(null);
    const walk = useRef(null);
    const latest = useRef({});
    latest.current = { isEvening, onRoom, onFail };

    // Before the first paint, so the loader is in place from the start.
    useLayoutEffect(() => {
        walk.current = startWalk({
            elements: {
                section: section.current,
                stage: stage.current,
                frame: frame.current,
                words: words.current,
                veil: veil.current,
            },
            evening: latest.current.isEvening,
            onReady: () => setReady(true),
            onRoom: room => {
                setCurrentRoom(room);
                latest.current.onRoom(room);
            },
            onFail: error => latest.current.onFail(error),
            onLost: () => {
                if (rebuilds < MOST_REBUILDS) setRebuilds(rebuilds + 1);
                else latest.current.onFail(new Error('The browser keeps taking the graphics memory back'));
            },
        });
        return () => {
            walk.current.stop();
            walk.current = null;
            setReady(false);
        };
    }, [rebuilds]);

    useEffect(() => { walk.current?.setEvening(isEvening); }, [isEvening]);

    const openRooms = rooms.filter(room => room.open);
    const stepInside = () => walk.current?.goToRoom((openRooms[0] || rooms[0]).stop, STEP_INSIDE_MS);

    return (
        <section
            ref={section}
            className='house-walk'
            style={headerHeight ? { '--walk-top': `${headerHeight}px` } : undefined}
            aria-label='A walk through the house'
        >
            <a href='#new-arrivals' className='house-walk__skip btn-solid'>Skip to new arrivals</a>

            <div ref={stage} className={`house-walk__stage ${ready ? 'house-walk__stage--ready' : ''}`}>
                <div ref={frame} className='house-walk__frame' />

                {/* The site's loader, sewn exactly where the solid door will stand. */}
                <div className='house-walk__loader' aria-hidden='true'>
                    <SewnDoor className='house-walk__loader-door' monogram={{ y: 50.6, size: 19.5 }} />
                    <p className='house-walk__loader-label'>Opening the doors…</p>
                </div>

                <div ref={words} className='house-walk__words'>
                    <div className='house-walk__hero' data-window={HERO_WINDOW.join(' ')}>
                        {hero}
                        <div className='mt-7 flex flex-wrap gap-3 sm:mt-8'>
                            <Link to='/products' className='btn-solid'>Shop new arrivals</Link>
                            <button type='button' className='btn-outline' onClick={stepInside}>Step inside</button>
                        </div>
                    </div>
                    <p className='house-walk__hint font-sans text-sm text-ink-soft' data-window={HINT_WINDOW.join(' ')}>
                        <span className='house-walk__hint-stitches' aria-hidden='true' />
                        Scroll to open the doors
                    </p>

                    {rooms.map(room => (
                        <article
                            key={room.key}
                            className={`house-walk__label house-walk__label--${room.side}`}
                            data-window={room.window.join(' ')}
                            hidden={!room.open}
                        >
                            <RoomText room={room} canSubscribe={canSubscribe} />
                        </article>
                    ))}

                    <nav className={`house-walk__rooms font-sans text-sm ${currentRoom >= 0 ? 'house-walk__rooms--shown' : ''}`} aria-label='Rooms'>
                        <SewnDoor className='house-walk__progress' monogram={{ y: 75, size: 30 }} />
                        {openRooms.map(room => (
                            <button
                                key={room.key}
                                type='button'
                                aria-current={rooms[currentRoom]?.key === room.key ? 'true' : undefined}
                                onClick={() => walk.current?.goToRoom(room.stop)}
                            >
                                {room.department?.name || room.name}
                            </button>
                        ))}
                    </nav>
                </div>

                <div ref={veil} className='house-walk__veil' />
            </div>
        </section>
    );
};

/**
 * The homepage's opening: scroll through the front door and four rooms, one
 * per department. Visitors who can't or would rather not have the 3D version
 * get the same rooms as photographs.
 *
 *   hero          the headline and words over the street
 *   rooms         from furnishRooms() in rooms.js
 *   canSubscribe  offer the newsletter for rooms with nothing in them yet
 */
const HouseWalk = ({ hero, rooms, canSubscribe }) => {
    const lessMotion = useMediaQuery('(prefers-reduced-motion: reduce)');
    const [possible, setPossible] = useState(canShow3d);
    const visiting = useRef(-1); // the room they're in, should photographs have to take over

    if (lessMotion || !possible) {
        return <StillRooms hero={hero} rooms={rooms} canSubscribe={canSubscribe} startIn={rooms[visiting.current]?.key} />;
    }
    return (
        <Walk3d
            hero={hero}
            rooms={rooms}
            canSubscribe={canSubscribe}
            onRoom={room => { visiting.current = room; }}
            onFail={error => {
                console.warn('Showing photographs instead of the 3D walk:', error.message);
                giveUpOn3d();
                setPossible(false);
            }}
        />
    );
};

export default HouseWalk;

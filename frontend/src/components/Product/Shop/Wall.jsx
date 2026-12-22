import React from 'react';

import { hang } from './hanging';
import Piece, { BlankPiece } from './Piece';

/** A room's wall, with the light on it and the floor below. */
const Wall = ({ colour, children }) => (
    <section className={`shop-wall shop-wall--${colour}`}>
        <div className='shop-shell'>{children}</div>
        <div className='shop-wall__floor' />
    </section>
);

/** Pictures on their rail. `first` is for the rail nearest the top of the page. */
export const Rail = ({ pictures, firstRow, first = false }) => (
    <ul className='shop-rail'>
        {hang(pictures, firstRow).map((picture, i) => <Piece key={picture.key} picture={picture} eager={first && i < 3} />)}
    </ul>
);

/** Empty frames, as many as we expect, so nothing jumps when the pictures arrive. */
export const BlankRail = ({ count = 6, framing = 'small', firstRow }) => {
    const pictures = Array.from({ length: Math.min(count || 6, 12) }, (_, key) => ({ key, framing }));
    return (
        <ul className='shop-rail' aria-hidden='true'>
            {hang(pictures, firstRow).map(picture => <BlankPiece key={picture.key} picture={picture} />)}
        </ul>
    );
};

export default Wall;

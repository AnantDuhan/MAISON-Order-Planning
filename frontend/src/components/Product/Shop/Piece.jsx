import { Rating } from '@mui/material';
import React, { useState } from 'react';
import { Link } from 'react-router-dom';

import { priceLabel } from '../../../utils/priceLabel';
import { stockStatus } from '../../../utils/productFacts';
import { imageProps } from '../../../utils/responsiveImage';
import { useCanHover } from '../../../utils/useCanHover';
import { useQuickAdd } from '../../../utils/useQuickAdd';
import { useSaveToWishlist } from '../../../utils/useSaveToWishlist';

const MOST_SWATCHES = 6;

const Heart = () => (
    <svg width='20' height='20' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.6' aria-hidden='true'>
        <path d='M12 20.3S3.6 15.4 3.6 9.3A4.6 4.6 0 0 1 12 6.8a4.6 4.6 0 0 1 8.4 2.5c0 6.1-8.4 11-8.4 11Z' />
    </svg>
);

const Bag = () => (
    <svg width='18' height='18' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.6' aria-hidden='true'>
        <path d='M6 7.5h12l-.9 12.5H6.9L6 7.5Z' /><path d='M9 7.5V6.4a3 3 0 0 1 6 0v1.1' />
    </svg>
);

/** What opening the piece is for: "Choose a size", "Choose storage". */
const choiceWords = product => {
    const option = product.options.find(o => o.kind !== 'color');
    if (!option) return 'Choose a colour';
    return option.kind === 'size' ? 'Choose a size' : `Choose ${option.name.toLowerCase()}`;
};

/** How wide the photo shows, for picking the right copy of it. */
const sizesOf = ({ span, wide }) =>
    `(min-width: 1240px) ${Math.round(span * 97.3 - 48)}px, (min-width: 700px) ${Math.round(span * 7.4)}vw, ${wide ? 92 : 44}vw`;

const Swatches = ({ colours }) => (
    <span role='img' aria-label={`${colours.length} colours`} className='shop-piece__swatches'>
        {colours.slice(0, MOST_SWATCHES).map(({ value, hex }) => <i key={value} style={{ background: hex || '#CBB79A' }} />)}
        {colours.length > MOST_SWATCHES && `+${colours.length - MOST_SWATCHES}`}
    </span>
);

/**
 * One picture hanging from the rail: a product, or one of its colours. The
 * whole picture opens the product; the heart and the bag sit on top of it.
 * `eager` is for pictures on the first screen, which shouldn't load lazily.
 */
const Piece = ({ picture, eager = false }) => {
    const { product, colour, photos, pair, words, swatches, framing, shape, span, bare, wide } = picture;
    const { action, adding, add, earlyAccess } = useQuickAdd(product);
    const save = useSaveToWishlist();
    const canHover = useCanHover();
    const [pointedAt, setPointedAt] = useState(false);

    const name = colour ? `${product.name} in ${colour}` : product.name;
    const sizes = sizesOf(picture);
    const showsPair = shape === 'pair';
    const loading = eager ? { loading: 'eager', fetchpriority: 'high' } : { loading: 'lazy' };
    // A mouse over the picture brings up the next photo, fetched only then.
    const next = canHover && pointedAt && !showsPair && photos[1];

    const stock = stockStatus(product);
    const notes = [earlyAccess && 'Plus early access', ['low', 'out'].includes(stock.tone) && stock.label].filter(Boolean);

    return (
        <li
            className={`shop-piece shop-piece--${shape} shop-piece--${framing} ${wide ? 'shop-piece--wide' : ''}`}
            style={{ '--span': span, '--bare': bare }}
        >
            <span className='shop-piece__wires' />
            <div className='shop-piece__hung' onMouseEnter={() => setPointedAt(true)}>
                <div className='shop-piece__label'>
                    <h3>
                        <Link to={`/product/${product._id}${colour ? `?colour=${encodeURIComponent(colour)}` : ''}`}>{product.name}</Link>
                    </h3>
                    <p className='shop-piece__facts'>
                        <span className='shop-piece__price'>{priceLabel(product)}</span>
                        {words && <span>{words}</span>}
                        {swatches && <Swatches colours={swatches} />}
                    </p>
                    {product.numOfReviews > 0 && (
                        <p className='shop-piece__facts'>
                            <Rating size='small' value={product.ratings} precision={0.2} readOnly />
                            <span>{product.numOfReviews} {product.numOfReviews === 1 ? 'review' : 'reviews'}</span>
                        </p>
                    )}
                    {notes.length > 0 && <p className='shop-piece__note'>{notes.join(', ')}</p>}
                </div>
                <div className='shop-piece__frame'>
                    <div className='shop-piece__photo'>
                        {(showsPair ? pair : photos.slice(0, 1)).map((photo, i) => (
                            <img key={photo.url} {...imageProps(photo, sizes)} alt={i ? '' : name} {...loading} decoding='async' />
                        ))}
                        {next && <img {...imageProps(next, sizes)} alt='' className='shop-piece__next' />}
                    </div>
                    <button type='button' className='shop-piece__heart' onClick={() => save(product)} aria-label={`Save ${name} to your wishlist`}>
                        <Heart />
                    </button>
                    {action === 'options' && <span aria-hidden='true' className='shop-piece__choose'>{choiceWords(product)}</span>}
                    {action === 'add' && (
                        <button type='button' className='shop-piece__add' onClick={add} disabled={adding} aria-label={`Add ${name} to your bag`}>
                            <Bag />
                            <span>{adding ? 'Adding…' : 'Add to bag'}</span>
                        </button>
                    )}
                </div>
            </div>
        </li>
    );
};

/** An empty frame, while the pictures are on their way. */
export const BlankPiece = ({ picture: { framing, shape, span, bare, wide } }) => (
    <li
        className={`shop-piece shop-piece--${shape} shop-piece--${framing} ${wide ? 'shop-piece--wide' : ''}`}
        style={{ '--span': span, '--bare': bare }}
    >
        <span className='shop-piece__wires' />
        <div className='shop-piece__hung'>
            <div className='shop-piece__label'><h3>&nbsp;</h3><p className='shop-piece__facts'>&nbsp;</p></div>
            <div className='shop-piece__frame'><div className='shop-piece__photo shop-piece__photo--blank' /></div>
        </div>
    </li>
);

export default Piece;

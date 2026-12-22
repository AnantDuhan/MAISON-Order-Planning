import { rangeWords } from '../../../utils/productFacts';

const SHOES = /shoe|sneaker|trainer|boot|sandal|footwear/i;

const coloursOf = product => (product.options || []).find(o => o.kind === 'color')?.values || [];
const photosOf = (product, colour) => (product.images || []).filter(img => img?.url && (!colour || img.color === colour));

/**
 * What goes on a wall: a picture per product or, with `byColour`, one for each
 * colour of a product whose colours all have photos of their own.
 * `framingOf` says how a product's photos are framed; shoes are always framed as shoes.
 */
export const toPictures = (products, framingOf, { byColour = false } = {}) => products.flatMap(product => {
    const colours = coloursOf(product);
    const framing = SHOES.test(product.category) ? 'shoe' : framingOf(product);
    const eachHasPhotos = colours.length > 1 && colours.every(c => photosOf(product, c.value).length > 0);

    if (byColour && eachHasPhotos) {
        return colours.map(({ value }) => ({
            key: `${product._id} ${value}`,
            product,
            framing,
            colour: value,
            words: value,
            photos: photosOf(product, value),
        }));
    }
    return [{
        key: product._id,
        product,
        framing,
        words: byColour && colours.length === 1 ? colours[0].value : rangeWords(product),
        photos: photosOf(product),
        // Its first two colours side by side, for a frame wide enough to hold both.
        pair: eachHasPhotos ? colours.slice(0, 2).map(c => photosOf(product, c.value)[0]) : null,
        swatches: colours.length > 1 ? colours : null,
    }];
});

/*
 * Rows of three in different widths, so a wall reads as a gallery and not a
 * grid. Widths are in twelfths of the wall; the names are shapes in Shop.css.
 */
const ROWS = [
    [[5, 'big'], [4, 'tall'], [3, 'tall']],
    [[3, 'tall'], [4, 'square'], [5, 'square']],
    [[4, 'tall'], [5, 'big'], [3, 'tall']],
];
const THIRDS = [[4, 'tall'], [4, 'tall'], [4, 'tall']];
const QUARTERS = [[3, 'tall'], [3, 'tall'], [3, 'tall'], [3, 'tall']];
const PAIR_AND_ONE = [[8, 'pair'], [4, 'tall']];

const nextRow = (left, index, allShoes) => {
    if (left === 4) return QUARTERS; // rather than three and a lonely one
    if (allShoes) return THIRDS.slice(0, left);
    return left < 3 ? ROWS[0].slice(0, left) : ROWS[index % ROWS.length];
};

/**
 * Gives each picture its place: `span` and `shape`, `bare` (twelfths of empty
 * wall after it) and `wide` (the full width on phones, where the rest hang two
 * across).
 */
export const hang = (pictures, firstRow = 0) => {
    const allShoes = pictures.every(p => p.framing === 'shoe');
    const rows = [];
    let left = pictures.length;
    // Two gadgets, or five, would leave a gap. If the first can show both its colours, it fills it.
    if (left % 3 === 2 && pictures[0].framing === 'tech' && pictures[0].pair) {
        rows.push(PAIR_AND_ONE);
        left -= 2;
    }
    while (left > 0) {
        const row = nextRow(left, firstRow + rows.length, allShoes);
        rows.push(row);
        left -= row.length;
    }

    const places = rows.flatMap(row => {
        const bare = 12 - row.reduce((sum, [span]) => sum + span, 0);
        return row.map(([span, shape], i) => ({ span, shape, bare: i === row.length - 1 ? bare : 0 }));
    });
    const halves = places.filter(p => p.shape !== 'pair').length;
    return pictures.map((picture, i) => ({
        ...picture,
        ...places[i],
        wide: places[i].shape === 'pair' || (halves % 2 === 1 && i === pictures.length - 1),
    }));
};

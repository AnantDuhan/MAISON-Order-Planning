import React from 'react';

export const PRICE_RANGES = [
    { key: '0-1000', label: 'Under ₹1,000', value: [0, 1000] },
    { key: '1000-5000', label: '₹1,000 to ₹5,000', value: [1000, 5000] },
    { key: '5000-25000', label: '₹5,000 to ₹25,000', value: [5000, 25000] },
    { key: '25000-100000', label: '₹25,000 to ₹1,00,000', value: [25000, 100000] },
    { key: '100000-999999', label: 'Over ₹1,00,000', value: [100000, 999999] },
];

// A list longer than this can be narrowed by price. Shorter ones are quicker to look at.
const MANY = 24;

const BY_PRICE = [
    { value: 'price_asc', label: 'Price, low to high' },
    { value: 'price_desc', label: 'Price, high to low' },
];

/** A quiet drop-down: "Sort by Newest". */
const Choose = ({ label, value, options, onChange }) => (
    <label className='shop-choose'>
        <span>{label}</span>
        <select value={value} onChange={e => onChange(e.target.value)}>
            {options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        <svg width='10' height='6' viewBox='0 0 10 6' fill='none' stroke='currentColor' strokeWidth='1.4' aria-hidden='true'><path d='M1 1l4 4 4-4' /></svg>
    </label>
);

/**
 * What a shopper can choose about a list: its order and, once it is long,
 * price. `orders` are this page's own, its usual one first with the value ''.
 * "Top rated" is only offered when something has been reviewed.
 */
const Choosers = ({ label = 'Sort by', orders, total, products = [], choices: { sort, price, change } }) => {
    const hasReviews = sort === 'ratings' || products.some(p => p.numOfReviews > 0);
    return (
        <div className='shop-choosers'>
            {(total > MANY || price) && (
                <Choose
                    label='Price'
                    value={price?.key || ''}
                    options={[{ value: '', label: 'Any' }, ...PRICE_RANGES.map(r => ({ value: r.key, label: r.label }))]}
                    onChange={key => change({ price: key })}
                />
            )}
            <Choose
                label={label}
                value={sort}
                options={[...orders, ...BY_PRICE, ...(hasReviews ? [{ value: 'ratings', label: 'Top rated' }] : [])]}
                onChange={order => change({ sort: order })}
            />
        </div>
    );
};

export default Choosers;

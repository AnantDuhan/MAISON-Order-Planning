// Short, factual lines for product cards, built only from the product's own data.

/** "256 GB / 512 GB · 2 colours", "Sizes S–XL · 3 colours", or '' when there are no options. */
export const optionsSummary = product => {
    const parts = (product?.options || []).map(option => {
        const values = (option.values || []).map(v => v.value).filter(Boolean);
        if (!values.length) return null;
        if (option.kind === 'color') return `${values.length} ${values.length === 1 ? 'colour' : 'colours'}`;
        if (option.kind === 'size') return values.length > 2 ? `Sizes ${values[0]}–${values[values.length - 1]}` : `Sizes ${values.join(', ')}`;
        return values.length <= 3 ? values.join(' / ') : `${values.length} ${option.name.toLowerCase()} options`;
    });
    return parts.filter(Boolean).slice(0, 2).join(' · ');
};

/**
 * What there is to choose, colour aside, as a label would put it: "XS to XXL",
 * "Waist 28 to 38", "UK 5 to 11", "256 or 512 GB". '' when there is nothing.
 */
export const rangeWords = product => {
    const option = (product?.options || []).find(o => o.kind !== 'color' && o.values?.length);
    if (!option) return '';
    const values = option.values.map(v => String(v.value));

    if (option.kind === 'size') {
        // "Size (UK)" is just "UK" here, and plain "Size" goes without saying.
        const unit = option.name.replace(/\bsizes?\b/i, '').replace(/[()]/g, '').trim();
        const range = values.length > 2 ? `${values[0]} to ${values[values.length - 1]}` : values.join(' and ');
        return unit ? `${unit} ${range}` : range;
    }

    if (values.length > 3) return `${values.length} ${option.name.toLowerCase()} options`;
    // "256 GB" and "512 GB" share their unit: say it once.
    const unit = values[0].match(/\s\S+$/)?.[0] || '';
    const shared = values.every(v => v.endsWith(unit)) ? unit : '';
    const choices = values.map(v => v.slice(0, v.length - shared.length));
    return new Intl.ListFormat('en-GB', { type: 'disjunction' }).format(choices) + shared;
};

/**
 * { label, tone } — tone is 'ok' | 'low' | 'out', or 'unknown' with no label
 * when the product came without its stock (see utils/recentlyViewed.js).
 */
export const stockStatus = product => {
    if (product?.Stock == null) return { label: '', tone: 'unknown' };
    const stock = Number(product.Stock);
    if (stock <= 0) return { label: 'Sold out', tone: 'out' };
    if (stock <= 3) return { label: `Only ${stock} left`, tone: 'low' };
    return { label: 'In stock', tone: 'ok' };
};

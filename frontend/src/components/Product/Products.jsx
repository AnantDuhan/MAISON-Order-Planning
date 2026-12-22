import React, { useLayoutEffect } from 'react';
import { useNavigationType, useParams, useSearchParams } from 'react-router-dom';

import { useCategories } from '../../utils/useCategories';
import { useReturnPosition } from '../../utils/useReturnPosition';
import { PRICE_RANGES } from './Shop/Choosers';
import House from './Shop/House';
import Results from './Shop/Results';
import Room from './Shop/Room';
import './Shop/Shop.css';

const SORTS = ['newest', 'price_asc', 'price_desc', 'ratings'];

/** One room, search or page of results. It opens at the top; Back returns to where you were in it. */
const Visit = ({ children }) => {
    const arrivedBy = useNavigationType();
    useLayoutEffect(() => {
        if (arrivedBy !== 'POP') window.scrollTo({ top: 0, behavior: 'instant' });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps
    useReturnPosition();
    return <div className='shop'>{children}</div>;
};

/**
 * The shop: the whole house (/products), one of its rooms
 * (/products?category=…) or a search (/search?keyword=…). Everything a
 * shopper picks is kept in the address, so Back and shared links keep it too.
 */
const Products = () => {
    const { keyword: wordInPath } = useParams();
    const [params, setParams] = useSearchParams();
    const { categories: departments } = useCategories();

    const keyword = (wordInPath || params.get('keyword') || '').trim();
    const slug = params.get('category') || '';
    const page = Math.max(1, Number(params.get('page')) || 1);

    const change = changes => {
        const next = new URLSearchParams(params);
        Object.entries(changes).forEach(([key, value]) => (value ? next.set(key, value) : next.delete(key)));
        if (!('page' in changes)) next.delete('page');
        setParams(next, { replace: !('page' in changes) });
    };
    const choices = {
        page,
        sort: SORTS.includes(params.get('sort')) ? params.get('sort') : '',
        price: PRICE_RANGES.find(r => r.key === params.get('price')),
        change,
    };

    return (
        <Visit key={[keyword, slug, page].join('|')}>
            {keyword
                ? <Results keyword={keyword} departments={departments} choices={choices} />
                : slug
                    ? <Room slug={slug} departments={departments} choices={choices} />
                    : <House departments={departments} choices={choices} />}
        </Visit>
    );
};

export default Products;

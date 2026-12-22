import axios from 'axios';
import React, { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';

import { fetchProducts } from '../../../actions/productAction';
import MetaData from '../../layout/MetaData';
import Choosers from './Choosers';
import Doors, { countPieces } from './Doors';
import { toPictures } from './hanging';
import { Pages, Rails } from './List';
import { framingFinder } from './looks';
import { useAnswer } from './useAnswer';
import Wall, { Rail } from './Wall';

const MIN_PROBE = 3;

/**
 * Shorter versions of the search to look for, most specific first: each word
 * of three or more letters, then the longest word cut down a letter at a time
 * ("headfones" → "headfon", … "hea"), which catches most typos at the end.
 */
const probesFor = keyword => {
    const words = keyword.toLowerCase().split(/\s+/).filter(w => w.length >= MIN_PROBE);
    const probes = [...words];
    const longest = [...words].sort((a, b) => b.length - a.length)[0];
    if (longest) {
        for (let n = longest.length - 1; n >= MIN_PROBE; n -= 1) probes.push(longest.slice(0, n));
    }
    return [...new Set(probes)];
};

/** Up to four product names close to the search, or [] when nothing is. */
const useClosestMatches = keyword => {
    const [matches, setMatches] = useState([]);
    useEffect(() => {
        let active = true;
        (async () => {
            for (const probe of probesFor(keyword)) {
                try {
                    const { data } = await axios.get(`/api/v1/products/autocomplete?query=${encodeURIComponent(probe)}`);
                    if (!active) return;
                    if (data?.data?.length) {
                        setMatches(data.data.slice(0, 4));
                        return;
                    }
                } catch {
                    return;
                }
            }
        })();
        return () => {
            active = false;
        };
    }, [keyword]);
    return matches;
};

/** Nothing matched: names close to what was typed, and the newest pieces instead. */
const Nothing = ({ keyword, framingOf }) => {
    const closest = useClosestMatches(keyword);
    const { data } = useAnswer('newest', () => fetchProducts({ sort: 'newest' }));
    return (
        <div className='shop-rails'>
            <div className='shop-nothing'>
                {closest.length > 0 ? (
                    <>
                        <p>Did you mean one of these?</p>
                        <ul>{closest.map(item => <li key={item.id}><Link to={`/product/${item.id}`}>{item.name}</Link></li>)}</ul>
                    </>
                ) : <p>Try a single word, like a product type or a brand.</p>}
            </div>
            {data?.products.length > 0 && (
                <section>
                    <div className='shop-kind'><h2>The newest pieces</h2></div>
                    <Rail pictures={toPictures(data.products.slice(0, 4), framingOf)} />
                </section>
            )}
        </div>
    );
};

/** What a search found, whichever rooms it hangs in. */
const Results = ({ keyword, departments, choices }) => {
    const query = { keyword, search: true, sort: choices.sort, price: choices.price?.value, page: choices.page };
    const answer = useAnswer(JSON.stringify(query), () => fetchProducts(query));
    const products = answer.data?.products || [];
    const total = answer.data?.filteredProductsCount;
    const isNothing = answer.data && !total && !choices.price;
    const framingOf = framingFinder(departments);

    return (
        <>
            <MetaData title={`Search · "${keyword}" · Maison`} noIndex />
            <Wall colour='plaster'>
                <div className='shop-head shop-head--search'>
                    <h1>{isNothing ? 'Nothing matches' : 'Results for'} “{keyword}”</h1>
                    {!isNothing && (
                        <div className='shop-tally'>
                            <span aria-live='polite'>{answer.data ? countPieces(total) : 'Searching…'}</span>
                            <Choosers orders={[{ value: '', label: 'Most relevant' }, { value: 'newest', label: 'Newest' }]} total={total} products={products} choices={choices} />
                        </div>
                    )}
                </div>
                {isNothing
                    ? <Nothing keyword={keyword} framingOf={framingOf} />
                    : <Rails answer={answer} rails={[{ pictures: toPictures(products, framingOf) }]} blank={{ count: 3 }} choices={choices} />}
            </Wall>
            <Pages data={answer.data} choices={choices} />
            {departments.length > 0 && (
                <section className='shop-shell shop-next'>
                    <h2>Look room by room</h2>
                    <Doors label='Rooms' departments={departments} />
                </section>
            )}
        </>
    );
};

export default Results;

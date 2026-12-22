import React from 'react';
import { Link } from 'react-router-dom';

import { fetchProducts } from '../../../actions/productAction';
import { useFeature } from '../../../context/FeatureFlagsContext';
import { useNewsletterForm } from '../../../utils/useNewsletterForm';
import MetaData from '../../layout/MetaData';
import Choosers from './Choosers';
import Doors, { Arch, countPieces, useTimeOfDay } from './Doors';
import { toPictures } from './hanging';
import { Pages, Rails } from './List';
import { CLOSED_DOOR, lookOf, pathTo } from './looks';
import { useAnswer } from './useAnswer';
import Wall from './Wall';
import { capital, inWords } from './words';

// Up to this many pieces, every colour is hung as a picture of its own.
const SMALL_ROOM = 12;

// Links to the kinds of thing in a room ("T-Shirts") appear once one of them has this many.
const WORTH_A_LINK = 4;

const isKind = (product, kind) => String(product.category || '').toLowerCase() === kind.name.toLowerCase();

/** "6 pieces, 9 colours", or just the pieces where colours aren't the point. */
const countInWords = (total, products) => {
    const colours = products.map(p => (p.options || []).find(o => o.kind === 'color')?.values.length || 0);
    const sum = colours.reduce((a, b) => a + b, 0);
    const everyPieceHasOne = products.length === total && colours.every(Boolean);
    return everyPieceHasOne && sum > total ? `${countPieces(total)}, ${sum} colours` : countPieces(total);
};

/**
 * A room's rails: its pieces on one, then a rail for each kind of thing that
 * has a description of its own in Admin > Categories ("Shoes worth wearing in.").
 */
const railsFor = (products, kinds, { framing, firstRow }, options) => {
    const hung = list => ({ pictures: toPictures(list, () => framing, options), firstRow });
    const described = kinds.filter(k => k.description && products.some(p => isKind(p, k)));
    const others = products.filter(p => !described.some(k => isKind(p, k)));
    return [
        ...(others.length ? [hung(others)] : []),
        ...described.map(k => ({ title: k.name, words: k.description, ...hung(products.filter(p => isKind(p, k))) })),
    ];
};

/** "The other three are open.", or "Two others are open." when more are closed. */
const othersInWords = (open, rooms) => {
    if (!open) return '';
    if (open < rooms - 1) return open === 1 ? 'One other is open.' : `${capital(inWords(open))} others are open.`;
    return open === 1 ? 'The other one is open.' : `The other ${inWords(open)} are open.`;
};

/** The door of a department with nothing in it yet. */
const ClosedDoor = ({ openRooms, rooms }) => {
    const atThisHour = useTimeOfDay();
    const newsletterOn = useFeature('newsletter');
    const { email, setEmail, submit } = useNewsletterForm();
    return (
        <div className='shop-closed'>
            <h2>This room isn’t open yet</h2>
            <p>It’s still being furnished. {othersInWords(openRooms, rooms)}</p>
            {newsletterOn && (
                <form onSubmit={submit}>
                    <label htmlFor='shop-email'>Tell me when it opens</label>
                    <div>
                        <input id='shop-email' type='email' required autoComplete='email' placeholder='Your email address' value={email} onChange={e => setEmail(e.target.value)} />
                        <button type='submit' className='shop-button'>Tell me</button>
                    </div>
                    <small>One short email when something new arrives.</small>
                </form>
            )}
            <div className='shop-closed__door'><Arch picture={atThisHour(CLOSED_DOOR)} alt='A closed black door with a brass M' /></div>
        </div>
    );
};

/** An old or mistyped address. */
const NoSuchRoom = ({ departments }) => (
    <>
        <MetaData title='Shop · Maison' noIndex />
        <section className='shop-shell shop-front'>
            <div className='shop-front__words'>
                <h1>That room isn’t here</h1>
                <p>It may have been renamed or closed. These are the rooms there are today.</p>
            </div>
            <Doors label='Rooms' departments={departments} />
        </section>
    </>
);

/**
 * One department, or one kind of thing in it (?category=shoes), on the wall of
 * its room. `slug` is what the address asks for.
 */
const Room = ({ slug, departments, choices }) => {
    const department = departments.find(d => d.slug === slug || d.children.some(c => c.slug === slug));
    const kind = department?.children.find(c => c.slug === slug);
    const look = lookOf(department || { slug, name: '' });

    const sort = choices.sort === 'newest' ? '' : choices.sort; // the usual order here
    const query = { category: slug, sort: sort || 'newest', price: choices.price?.value, page: choices.page };
    const answer = useAnswer(JSON.stringify(query), () => fetchProducts(query));
    const { data } = answer;
    const products = data?.products || [];
    const total = data?.filteredProductsCount;

    // Until the departments are known, the room goes by the walk's words for it.
    const shown = kind || department || { name: look.room?.name || products[0]?.category || '', description: look.room?.blurb };
    // A closed room, not a kind of thing that has run out in an open one.
    const isClosed = !kind && (data ? !total && !choices.price : shown.productCount === 0);
    const isSmall = total <= SMALL_ROOM && !choices.price;

    const others = departments.filter(d => d !== department);
    const open = others.filter(d => d.productCount > 0);
    const kinds = (department?.children || []).filter(c => c.productCount > 0);

    if (departments.length > 0 && !department && total === 0) return <NoSuchRoom departments={departments} />;

    return (
        <>
            <MetaData title={`${shown.name || 'Shop'} · Maison`} description={shown.description || undefined} />
            <Wall colour={look.wall}>
                <div className='shop-head'>
                    <h1>{shown.name || '\u00A0'}</h1>
                    <nav aria-label='Rooms' className='shop-tabs'>
                        {departments.map(d => (
                            <Link key={d._id} to={pathTo(d)} aria-current={d === department ? (kind ? 'true' : 'page') : undefined}>{d.name}</Link>
                        ))}
                    </nav>
                    <p>{shown.description}</p>
                    {!isClosed && (
                        <div className='shop-tally'>
                            <span aria-live='polite'>{data ? countInWords(total, products) : 'Loading…'}</span>
                            <Choosers orders={[{ value: '', label: 'Newest' }]} total={shown.productCount} products={products} choices={{ ...choices, sort }} />
                        </div>
                    )}
                    {(kind || kinds.some(k => k.productCount >= WORTH_A_LINK)) && (
                        <nav aria-label={`In ${department.name}`} className='shop-tabs shop-tabs--kinds'>
                            <Link to={pathTo(department)} aria-current={kind ? undefined : 'page'}>All {department.name.toLowerCase()}</Link>
                            {kinds.map(k => <Link key={k._id} to={pathTo(k)} aria-current={k === kind ? 'page' : undefined}>{k.name}</Link>)}
                        </nav>
                    )}
                </div>
                {isClosed
                    ? <ClosedDoor openRooms={open.length} rooms={departments.length} />
                    : (
                        <Rails
                            answer={answer}
                            rails={railsFor(products, isSmall && !sort && !kind ? kinds : [], look, { byColour: isSmall })}
                            blank={{ count: shown.productCount, framing: look.framing, firstRow: look.firstRow }}
                            choices={choices}
                        />
                    )}
            </Wall>
            <Pages data={data} choices={choices} />
            {(isClosed ? open : others).length > 0 && (
                <section className='shop-shell shop-next'>
                    <h2>{isClosed ? 'Open today' : 'Other rooms'}</h2>
                    <Doors label={isClosed ? 'Open rooms' : 'Other rooms'} departments={isClosed ? open : others} />
                </section>
            )}
        </>
    );
};

export default Room;

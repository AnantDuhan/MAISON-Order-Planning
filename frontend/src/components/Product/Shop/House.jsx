import React from 'react';
import { Link } from 'react-router-dom';

import { fetchProducts } from '../../../actions/productAction';
import { useFeature } from '../../../context/FeatureFlagsContext';
import { categoryPlaces, loadCategories } from '../../../utils/useCategories';
import MetaData from '../../layout/MetaData';
import Choosers from './Choosers';
import Doors, { countPieces, useTimeOfDay } from './Doors';
import { toPictures } from './hanging';
import { Pages, Rails, Trouble } from './List';
import { framingFinder, lookOf, pathTo } from './looks';
import { useAnswer } from './useAnswer';
import Wall, { BlankRail, Rail } from './Wall';
import { capital, inWords, ordinal } from './words';

// Two rows. A room with more has a link to the rest.
const SHOWN_PER_ROOM = 6;

/**
 * Every department with its newest pieces: [{ department, products, total }].
 * One request does for all of them while the shop fits on a page of the API;
 * after that each room asks for its own.
 */
const askForRooms = async () => {
    const [departments, newest] = await Promise.all([loadCategories(), fetchProducts({ sort: 'newest' })]);
    const places = categoryPlaces(departments);
    const placeOf = product => places.get(String(product.category || '').toLowerCase())?.department;
    const isEverything = newest.products.length >= newest.filteredProductsCount;

    const rooms = await Promise.all(departments.map(async department => {
        if (isEverything) {
            const products = newest.products.filter(p => placeOf(p) === department.name);
            return { department, products, total: products.length };
        }
        if (!department.productCount) return { department, products: [], total: 0 };
        const { products, filteredProductsCount } = await fetchProducts({ category: department.slug, sort: 'newest' });
        return { department, products, total: filteredProductsCount };
    }));
    return { rooms, everything: newest.filteredProductsCount };
};

/** "11 pieces in three rooms. The fourth is still being furnished." */
const HouseInWords = ({ departments }) => {
    if (!departments.length) return <p>&nbsp;</p>;
    const total = departments.reduce((sum, d) => sum + d.productCount, 0);
    const open = departments.filter(d => d.productCount > 0).length;
    const closed = departments.length - open;
    if (!open) return <p>The rooms are still being furnished.</p>;
    return (
        <p>
            {countPieces(total)} in {inWords(open)} {open === 1 ? 'room' : 'rooms'}
            {closed > 0 && (
                <span className='shop-front__more'>
                    . {closed === 1 ? `The ${ordinal(departments.length)} is` : `${capital(inWords(closed))} more are`} still being furnished.
                </span>
            )}
        </p>
    );
};

/** A department with nothing in it yet: the room itself, and a way to hear when it opens. */
const UnfurnishedRoom = ({ department }) => {
    const atThisHour = useTimeOfDay();
    const newsletterOn = useFeature('newsletter');
    const { wall, unfurnished } = lookOf(department);
    return (
        <Wall colour={wall}>
            <div className='shop-unfurnished'>
                <div>
                    <h2>{department.name}</h2>
                    <p>{department.description} This room is still being furnished.</p>
                    {newsletterOn && <Link to={pathTo(department)} className='shop-button'>Tell me when it opens</Link>}
                </div>
                {unfurnished && <img src={atThisHour(unfurnished)} alt='' loading='lazy' decoding='async' />}
            </div>
        </Wall>
    );
};

const FurnishedRoom = ({ department, products, total, first }) => {
    const { wall, framing, firstRow } = lookOf(department);
    return (
        <Wall colour={wall}>
            <div className='shop-sign'>
                <h2><Link to={pathTo(department)}>{department.name}</Link></h2>
                {department.description && <p>{department.description}</p>}
                {total > SHOWN_PER_ROOM && <Link to={pathTo(department)} className='shop-sign__all'>See all {total}<span className='sr-only'> in {department.name}</span></Link>}
            </div>
            <Rail pictures={toPictures(products.slice(0, SHOWN_PER_ROOM), () => framing)} firstRow={firstRow} first={first} />
        </Wall>
    );
};

/** The house room by room. */
const RoomByRoom = () => {
    const { data, error, retry } = useAnswer('rooms', askForRooms);
    if (error) return <Wall colour='stone'><Trouble error={error} onRetry={retry} /></Wall>;
    if (!data) return <Wall colour='stone'><div className='shop-sign'><h2>&nbsp;</h2></div><BlankRail count={3} /></Wall>;

    const { rooms, everything } = data;
    const inRooms = rooms.reduce((sum, room) => sum + room.total, 0);
    return (
        <>
            {rooms.map((room, i) => (room.products.length
                ? <FurnishedRoom key={room.department._id} {...room} first={i === 0} />
                : <UnfurnishedRoom key={room.department._id} {...room} />))}
            {/* Pieces filed under a category that is hidden or gone belong to no room. */}
            {everything > inRooms && (
                <p className='shop-shell shop-pages'>
                    <Link to='/products?sort=newest' className='shop-button'>See all {countPieces(everything)}</Link>
                </p>
            )}
        </>
    );
};

/** The house on one long wall, in the order the shopper picked. */
const OneWall = ({ departments, choices }) => {
    const query = { sort: choices.sort || 'newest', price: choices.price?.value, page: choices.page };
    const answer = useAnswer(JSON.stringify(query), () => fetchProducts(query));
    const pictures = toPictures(answer.data?.products || [], framingFinder(departments));
    return (
        <>
            <Wall colour='plaster'>
                <Rails answer={answer} rails={[{ pictures }]} choices={choices} />
            </Wall>
            <Pages data={answer.data} choices={choices} />
        </>
    );
};

/** The shop's front page: a door to every department, then the departments themselves. */
const House = ({ departments, choices }) => (
    <>
        <MetaData title='Shop · Maison' />
        <section className='shop-shell shop-front'>
            <div className='shop-front__words'>
                <h1>The whole house</h1>
                <HouseInWords departments={departments} />
                <Choosers
                    label='Arrange by'
                    orders={[{ value: '', label: 'Room' }, { value: 'newest', label: 'Newest first' }]}
                    total={departments.reduce((sum, d) => sum + d.productCount, 0)}
                    choices={choices}
                />
            </div>
            <Doors label='Rooms' departments={departments} />
        </section>
        {choices.sort || choices.price || choices.page > 1 ? <OneWall departments={departments} choices={choices} /> : <RoomByRoom />}
    </>
);

export default House;

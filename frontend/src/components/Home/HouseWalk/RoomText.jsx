import React from 'react';
import { Link } from 'react-router-dom';

/** What the room's button does depends on what its department has to sell. */
const RoomAction = ({ department, canSubscribe }) => {
    if (!department) return <Link to='/products' className='btn-solid'>Shop all</Link>;
    const { slug, productCount } = department;
    if (productCount > 0) {
        return (
            <Link to={`/products?category=${encodeURIComponent(slug)}`} className='btn-solid'>
                Shop {productCount} {productCount === 1 ? 'piece' : 'pieces'}
            </Link>
        );
    }
    if (canSubscribe) return <a href='#home-newsletter' className='btn-outline'>Tell me when it opens</a>;
    return <p className='font-display text-xl italic text-brass'>Arriving soon</p>;
};

/** A room's name, a line about it and its button: the same in 3D and in the still version. */
const RoomText = ({ room, canSubscribe }) => {
    const { department } = room;
    const words = department?.description || room.blurb;
    const empty = department?.productCount === 0;
    return (
        <>
            <h2 className='heading-display text-4xl leading-none lg:text-[2.75rem]'>{department?.name || room.name}</h2>
            <p className='mb-5 mt-3 line-clamp-3 font-sans text-base leading-relaxed text-ink-soft sm:text-[1.0625rem]'>
                {empty ? `${words} This room is still being furnished.` : words}
            </p>
            <RoomAction department={department} canSubscribe={canSubscribe} />
        </>
    );
};

export default RoomText;

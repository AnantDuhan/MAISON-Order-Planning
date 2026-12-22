import React, { useLayoutEffect, useRef } from 'react';
import { Link } from 'react-router-dom';

import RoomText from './RoomText';
import accessoriesPhoto from './stills/accessories.webp';
import clothesPhoto from './stills/clothes.webp';
import electronicsPhoto from './stills/electronics.webp';
import homePhoto from './stills/home.webp';
import streetPhoto from './stills/street.webp';

const PHOTOS = {
    electronics: [electronicsPhoto, 'Ivory headphones on a round plinth in a sunlit room'],
    clothes: [clothesPhoto, 'A linen shirt with brass stitching, hanging from a brass rail'],
    accessories: [accessoriesPhoto, 'A fluted brass pendant against a sand-coloured arch in a dark room'],
    home: [homePhoto, 'A speckled ivory vase of dried twigs beside a bright archway'],
};

/**
 * The walk without the walking: the same rooms as photographs, for visitors
 * who asked for less motion, are saving data, or whose device can't do 3D.
 * `startIn` is the room they were in, if this takes over halfway.
 */
const StillRooms = ({ hero, rooms, canSubscribe, startIn }) => {
    const list = useRef(null);
    useLayoutEffect(() => {
        const room = startIn && list.current.querySelector(`[data-room='${startIn}']`);
        if (room) room.scrollIntoView({ block: 'center', behavior: 'instant' });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    return (
        <>
            <section className='editorial-shell pt-8 sm:pt-12'>
                <div className='flex flex-wrap items-center gap-10 lg:gap-14'>
                    <img
                        src={streetPhoto}
                        alt='An arched black double door with a brass M, in an ivory street front between two olive trees'
                        width='1600'
                        height='1000'
                        fetchpriority='high'
                        className='h-auto min-w-0 flex-[999_1_520px]'
                    />
                    <div className='min-w-0 flex-[1_1_340px]'>
                        {hero}
                        <div className='mt-8 flex flex-wrap gap-3'>
                            <Link to='/products' className='btn-solid'>Shop new arrivals</Link>
                            <a href='#how-we-choose' className='btn-outline'>How we choose</a>
                        </div>
                    </div>
                </div>
            </section>

            <section aria-label='The rooms' className='editorial-shell mt-20 sm:mt-24'>
                <ul ref={list} className='grid gap-x-6 gap-y-14 md:grid-cols-2'>
                    {rooms.filter(room => room.open).map(room => {
                        const [photo, alt] = PHOTOS[room.key];
                        return (
                            <li key={room.key} data-room={room.key}>
                                <img src={photo} alt={alt} width='1600' height='1000' loading='lazy' decoding='async' className='mb-6 h-auto w-full' />
                                <RoomText room={room} canSubscribe={canSubscribe} />
                            </li>
                        );
                    })}
                </ul>
            </section>
        </>
    );
};

export default StillRooms;

import { categoryPlaces } from '../../../utils/useCategories';
import { ROOMS } from '../../Home/HouseWalk/rooms';
import homeRoom from '../../Home/HouseWalk/stills/home.webp';
import accessoriesEvening from './doors/accessories-evening.webp';
import accessories from './doors/accessories.webp';
import closedEvening from './doors/closed-evening.webp';
import closed from './doors/closed.webp';
import clothesEvening from './doors/clothes-evening.webp';
import clothes from './doors/clothes.webp';
import electronicsEvening from './doors/electronics-evening.webp';
import electronics from './doors/electronics.webp';
import homeEvening from './doors/home-evening.webp';
import home from './doors/home.webp';
import homeRoomEvening from './home-room-evening.webp';

/*
 * How each department looks in the shop. A department is matched by name to its
 * room in the homepage's walk, and gets that room's wall and door here.
 * Pictures come in twos: by day, and in the evening (dark mode).
 *
 *   wall         its colour (Shop.css)
 *   framing      how its photos are framed (Shop.css)
 *   firstRow     which row its pictures start with (hanging.js), so two rooms
 *                next to each other aren't hung alike
 *   unfurnished  the room itself, shown while there is nothing in it to buy
 */
const LOOKS = {
    electronics: { wall: 'stone', framing: 'tech', door: [electronics, electronicsEvening] },
    clothes: { wall: 'linen', framing: 'worn', door: [clothes, clothesEvening] },
    accessories: { wall: 'umber', framing: 'small', firstRow: 2, door: [accessories, accessoriesEvening] },
    home: { wall: 'plaster', framing: 'small', door: [home, homeEvening], unfurnished: [homeRoom, homeRoomEvening] },
};

/** A department without a room in the walk, and any list that mixes departments. */
const PLAIN = { wall: 'plaster', framing: 'small' };

export const CLOSED_DOOR = [closed, closedEvening];

/** Where a department's room is, or one kind of thing in it. */
export const pathTo = ({ slug }) => `/products?category=${encodeURIComponent(slug)}`;

/** The look for a department, by its { slug, name }. `room` has the walk's own words for it. */
export const lookOf = department => {
    const room = department && ROOMS.find(r => r.matches.test(`${department.slug} ${department.name}`));
    return room ? { ...LOOKS[room.key], room } : PLAIN;
};

/** For a list that mixes departments: how each product's photos are framed. */
export const framingFinder = departments => {
    const places = categoryPlaces(departments);
    return product => {
        const place = places.get(String(product.category || '').toLowerCase());
        return lookOf(departments.find(d => d.name === place?.department)).framing;
    };
};

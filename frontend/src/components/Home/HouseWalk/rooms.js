/*
 * The walk through the house, as data. Positions run from 0 (out on the
 * street) to 1 (through the last doorway, into the light).
 *
 * A `window` is [starts fading in, fully in, starts fading out, gone].
 */

/** Hero text: there from the start, gone before the doors have opened. */
export const HERO_WINDOW = [-1, -1, 0.03, 0.075];
export const HINT_WINDOW = [-1, -1, 0.012, 0.04];

/*
 * One room per department. Departments are managed in Admin > Categories and
 * can be renamed, hidden or added, so a room looks for its own by name.
 * `stop` is where the camera lingers with the room's object in view.
 */
export const ROOMS = [
    {
        key: 'electronics',
        name: 'Electronics',
        blurb: 'Phones, audio and the tech you reach for every day.',
        matches: /electronic|tech|audio|gadget/i,
        side: 'left',
        stop: 0.262,
        window: [0.205, 0.232, 0.3, 0.33],
    },
    {
        key: 'clothes',
        name: 'Clothes',
        blurb: 'Everyday pieces, cut to last.',
        matches: /cloth|apparel|wear|fashion/i,
        side: 'right',
        stop: 0.452,
        window: [0.395, 0.422, 0.49, 0.52],
    },
    {
        key: 'accessories',
        name: 'Accessories',
        blurb: 'The small things you carry daily.',
        matches: /accessor|jewel/i,
        side: 'left',
        stop: 0.642,
        window: [0.585, 0.612, 0.68, 0.71],
    },
    {
        key: 'home',
        name: 'Home & Living',
        blurb: 'Objects for the rooms you live in.',
        matches: /home|living|decor|furni/i,
        side: 'right',
        stop: 0.832,
        window: [0.775, 0.802, 0.872, 0.902],
    },
];

/**
 * Gives each room its department, and returns the departments left over (Shoes,
 * say) so the page can still list them.
 *
 * Until the departments have loaded, or if they can't be, every room stays
 * open with its own words. Once they have, a room whose department is hidden
 * or gone has `open: false`: the walk passes through it without a label.
 */
export const furnishRooms = (departments, loaded) => {
    const others = [...departments];
    const rooms = ROOMS.map(room => {
        const at = others.findIndex(d => room.matches.test(`${d.slug} ${d.name}`));
        const department = at < 0 ? null : others.splice(at, 1)[0];
        return { ...room, department, open: !loaded || Boolean(department) };
    });
    return { rooms, others };
};

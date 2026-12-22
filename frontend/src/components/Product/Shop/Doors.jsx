import React from 'react';
import { Link } from 'react-router-dom';

import { useTheme } from '../../../context/ThemeContext';
import { CLOSED_DOOR, lookOf, pathTo } from './looks';

/** "1 piece", "11 pieces" */
export const countPieces = n => `${n} ${n === 1 ? 'piece' : 'pieces'}`;

/** Picks the day or evening one of a pair of pictures. */
export const useTimeOfDay = () => {
    const { theme } = useTheme();
    return pictures => pictures?.[theme === 'dark' ? 1 : 0];
};

/** An arched doorway with a picture in it. */
export const Arch = ({ picture, alt = '' }) => (
    <>
        <span className='shop-arch'>{picture && <img src={picture} alt={alt} width='400' height='600' />}</span>
        <span className='shop-arch-step' />
    </>
);

const Door = ({ department }) => {
    const atThisHour = useTimeOfDay();
    const { door } = lookOf(department);
    const isOpen = department.productCount > 0;
    return (
        <Link to={pathTo(department)} className='shop-door'>
            {/* A department with no room in the walk shows its photo from Admin > Categories. */}
            <Arch picture={isOpen ? atThisHour(door) || department.displayImage : atThisHour(CLOSED_DOOR)} />
            <b>{department.name}</b>
            <small>{isOpen ? countPieces(department.productCount) : 'Not open yet'}</small>
        </Link>
    );
};

/** A row of doors, one for each department. Blank arches until the departments are known. */
const Doors = ({ label, departments }) => (
    <nav className='shop-doors' aria-label={label}>
        {departments.length
            ? departments.map(d => <Door key={d._id} department={d} />)
            : Array.from({ length: 4 }, (_, i) => <span key={i} className='shop-door' aria-hidden='true'><Arch /><b>&nbsp;</b><small>&nbsp;</small></span>)}
    </nav>
);

export default Doors;

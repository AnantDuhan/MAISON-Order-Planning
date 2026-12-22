import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import CardMembershipIcon from '@mui/icons-material/CardMembership';
import PersonOutlineIcon from '@mui/icons-material/PersonOutlineOutlined';
import React, { useEffect, useRef, useState } from 'react';
import { FaSearch } from 'react-icons/fa';
import { useSelector } from 'react-redux';
import { useNavigate } from 'react-router';
import { Link, NavLink } from 'react-router-dom';
import axios from 'axios';

import { useLogout } from '../../../utils/useLogout';
import ThemeToggle from '../ThemeToggle';
import { useOverlay } from '../../../utils/useOverlay';
import { formatINR } from '../../../utils/priceLabel';
import { FREE_SHIPPING_THRESHOLD } from '../../../utils/delivery';
import { useMembership } from '../../../utils/useIsMember';
import { useCategories } from '../../../utils/useCategories';

const useDebounce = (value, delay) => {
    const [debouncedValue, setDebouncedValue] = useState(value);
    useEffect(() => {
        const handler = setTimeout(() => setDebouncedValue(value), delay);
        return () => clearTimeout(handler);
    }, [value, delay]);
    return debouncedValue;
};

const navLinks = [
    { to: '/products', label: 'Shop' },
    { to: '/orders', label: 'Orders' },
    { to: '/about', label: 'About' },
    { to: '/contact-us', label: 'Contact' },
];

const BagIcon = () => (
    <svg width='21' height='21' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.6' aria-hidden='true'>
        <path d='M6 7.5h12l-.9 12.5H6.9L6 7.5Z' /><path d='M9 7.5V6.4a3 3 0 0 1 6 0v1.1' />
    </svg>
);

const MainHeader = () => {
    const { isAuthenticated, user } = useSelector(state => state.user);
    const { cartItems } = useSelector(state => state.cart);
    const navigate = useNavigate();

    const [keyword, setKeyword] = useState('');
    const [suggestions, setSuggestions] = useState([]);
    const [isSuggestionsVisible, setIsSuggestionsVisible] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);
    useOverlay(menuOpen);
    // Departments for the phone menu, with their photos (shared, cached request).
    const { categories: departments } = useCategories();
    const closeMenu = () => setMenuOpen(false);
    const [scrolled, setScrolled] = useState(false);
    // Shared with the rest of the app: one request, not one per component.
    const membership = useMembership();

    const debouncedKeyword = useDebounce(keyword, 300);
    const searchRef = useRef(null);

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 8);
        window.addEventListener('scroll', onScroll);
        return () => window.removeEventListener('scroll', onScroll);
    }, []);


    // Close the menu first so the toast isn't drawn over it.
    const { signOut: handleLogout } = useLogout({ before: () => setMenuOpen(false) });

    const handleDropDownSuggestionClick = suggestion => {
        setKeyword(suggestion.name);
        navigate(`/product/${suggestion.id}`);
        setIsSuggestionsVisible(false);
    };

    useEffect(() => {
        if (debouncedKeyword && typeof debouncedKeyword === 'string' && debouncedKeyword.trim() !== '') {
            const fetchSuggestions = async () => {
                try {
                    const { data } = await axios.get(`/api/v1/products/autocomplete?query=${debouncedKeyword}`);
                    setSuggestions(data.data || []);
                    setIsSuggestionsVisible(true);
                } catch (error) {
                    console.error('Error fetching suggestions:', error);
                    setSuggestions([]);
                }
            };
            fetchSuggestions();
        } else {
            setSuggestions([]);
            setIsSuggestionsVisible(false);
        }
    }, [debouncedKeyword]);

    const searchSubmitHandler = e => {
        e.preventDefault();
        if (keyword.trim()) {
            navigate(`/search?keyword=${encodeURIComponent(keyword.trim())}`);
            setIsSuggestionsVisible(false);
            setMenuOpen(false);
        }
    };

    return (
        <header
            className={`sticky top-0 z-50 border-b transition-all duration-500 ease-luxe ${
                scrolled
                    ? 'border-line bg-canvas/85 backdrop-blur-md'
                    : 'border-transparent bg-canvas'
            }`}
        >
            {/* Announcement strip */}
            <div className='hidden bg-ink text-canvas md:block'>
                <p className='mx-auto max-w-editorial px-6 py-2 text-center font-sans text-[0.68rem] uppercase tracking-luxe lg:px-12'>
                    Complimentary shipping on orders over {formatINR(FREE_SHIPPING_THRESHOLD)} · Crafted for the considered life
                </p>
            </div>

            <nav className='mx-auto flex max-w-editorial items-center justify-between gap-3 px-5 py-5 sm:gap-6 sm:px-6 lg:px-12'>
                {/* Left: mobile toggle + nav */}
                <div className='flex flex-1 items-center gap-6'>
                    <button
                        type='button'
                        onClick={() => setMenuOpen(o => !o)}
                        aria-label='Menu'
                        className='text-ink lg:hidden'
                    >
                        <svg width='22' height='22' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.5' strokeLinecap='round'>
                            {menuOpen ? <path d='M6 6l12 12M18 6L6 18' /> : <path d='M3 7h18M3 12h18M3 17h18' />}
                        </svg>
                    </button>
                    <ul className='hidden items-center gap-6 lg:flex xl:gap-8'>
                        {navLinks.map(l => (
                            <li key={l.to}>
                                <NavLink to={l.to} className='link-reveal font-sans text-[0.82rem] uppercase tracking-luxe'>
                                    {l.label}
                                </NavLink>
                            </li>
                        ))}
                    </ul>
                </div>

                {/* Center: wordmark */}
                <Link to='/' aria-label='Maison home' className='flex flex-shrink-0 items-center leading-none'>
                    <span className='font-display text-[1.7rem] font-medium tracking-[0.18em] text-ink sm:text-[2rem]'>
                        MAISON
                    </span>
                </Link>

                {/* Right: actions */}
                <div className='flex flex-1 items-center justify-end gap-3 sm:gap-4 lg:gap-3 xl:gap-4'>
                    <form ref={searchRef} className='relative hidden md:block' onSubmit={searchSubmitHandler}>
                        <div className='flex items-center gap-2 border-b border-line focus-within:border-brass'>
                            <FaSearch className='text-ink-faint' size={13} />
                            <input
                                type='text'
                                placeholder='Search'
                                value={keyword}
                                onChange={e => setKeyword(e.target.value)}
                                onFocus={() => setIsSuggestionsVisible(true)}
                                onBlur={() => setTimeout(() => setIsSuggestionsVisible(false), 200)}
                                className='w-28 bg-transparent py-2 font-sans text-sm text-ink placeholder:text-ink-faint focus:w-44 focus:outline-none transition-all duration-500 ease-luxe'
                            />
                        </div>
                        {isSuggestionsVisible && suggestions.length > 0 && (
                            <ul className='absolute right-0 top-full z-50 mt-2 w-64 border border-line bg-surface py-2 shadow-luxe'>
                                {suggestions.map(s => (
                                    <li
                                        key={s.id}
                                        onMouseDown={() => handleDropDownSuggestionClick(s)}
                                        className='cursor-pointer px-4 py-2 font-sans text-sm text-ink-soft transition-colors hover:bg-surface-2 hover:text-brass'
                                    >
                                        {s.name}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </form>

                    {/* Phones keep only bag and account in the bar; the rest is in the menu. */}
                    <span className='hidden sm:block'>
                        <ThemeToggle />
                    </span>

                    {isAuthenticated && (
                        <Link
                            to='/membership'
                            aria-label={membership?.isActive ? 'Active membership' : 'Membership'}
                            title={membership?.isActive ? 'Active membership' : 'Membership'}
                            className={`relative hidden text-ink transition-colors hover:text-brass sm:block ${membership?.isActive ? 'text-brass' : ''}`}
                        >
                            <CardMembershipIcon fontSize='small' />
                            {membership?.isActive && <span className='absolute -right-1 -top-1 h-2 w-2 rounded-full bg-brass ring-2 ring-canvas' />}
                        </Link>
                    )}

                    <Link to='/wishlist' aria-label='Wishlist' className='hidden text-ink transition-colors hover:text-brass sm:block'>
                        <FavoriteBorderIcon fontSize='small' />
                    </Link>

                    <Link to='/cart' aria-label='Your bag' className='relative text-ink transition-colors hover:text-brass'>
                        <BagIcon />
                        {cartItems.length > 0 && (
                            <span className='absolute -right-2 -top-2 grid h-4 w-4 place-items-center rounded-full bg-brass text-[0.6rem] font-medium text-white'>
                                {cartItems.length}
                            </span>
                        )}
                    </Link>

                    {/* Admin: a quiet icon at the end, so it doesn't crowd the wordmark. In the menu on phones. */}
                    {user?.role === 'admin' && (
                        <Link
                            to='/admin/dashboard'
                            title='Admin dashboard'
                            aria-label='Admin dashboard'
                            className='hidden text-ink transition-colors hover:text-brass sm:block'
                        >
                            <svg width='19' height='19' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.6' aria-hidden='true'>
                                <rect x='3' y='3' width='7' height='9' />
                                <rect x='14' y='3' width='7' height='5' />
                                <rect x='14' y='12' width='7' height='9' />
                                <rect x='3' y='16' width='7' height='5' />
                            </svg>
                        </Link>
                    )}

                    {isAuthenticated ? (
                        <div className='flex items-center gap-3'>
                            <Link to='/account' aria-label='Account'>
                                <img
                                    src={user?.avatar?.url || user?.avatar || '/Profile.png'}
                                    alt={user?.name}
                                    className='h-8 w-8 rounded-full border border-line object-cover'
                                />
                            </Link>
                            <button
                                onClick={handleLogout}
                                className='hidden font-sans text-[0.72rem] uppercase tracking-luxe text-ink-soft transition-colors hover:text-brass lg:block'
                            >
                                Logout
                            </button>
                        </div>
                    ) : (
                        <>
                            <Link to='/login' aria-label='Login' className='text-ink transition-colors hover:text-brass sm:hidden'>
                                <PersonOutlineIcon fontSize='small' />
                            </Link>
                            <Link to='/login' className='btn-solid hidden shrink-0 !px-5 !py-2.5 !text-[0.68rem] sm:inline-flex'>
                                Login
                            </Link>
                        </>
                    )}
                </div>
            </nav>

            {/* Mobile menu */}
            {menuOpen && (
                <div className='border-t border-line bg-canvas px-6 py-6 lg:hidden'>
                    <form className='mb-5 flex items-center gap-2 border-b border-line' onSubmit={searchSubmitHandler}>
                        <FaSearch className='text-ink-faint' size={13} />
                        <input
                            type='text'
                            placeholder='Search a product'
                            value={keyword}
                            onChange={e => setKeyword(e.target.value)}
                            className='w-full bg-transparent py-2 font-sans text-sm text-ink placeholder:text-ink-faint focus:outline-none'
                        />
                    </form>
                    {departments.length > 0 && (
                        <nav aria-label='Shop by category' className='mb-6'>
                            <p className='eyebrow mb-3'>Shop by category</p>
                            <div className='grid grid-cols-2 gap-2.5'>
                                {departments.slice(0, 5).map(dept => (
                                    <Link
                                        key={dept._id}
                                        to={`/products?category=${encodeURIComponent(dept.slug)}`}
                                        onClick={closeMenu}
                                        className='relative flex h-20 items-end overflow-hidden bg-surface-2 p-2'
                                    >
                                        {dept.displayImage && (
                                            <img src={dept.displayImage} alt='' loading='lazy' decoding='async' className='absolute inset-0 h-full w-full object-cover' />
                                        )}
                                        <span className='relative bg-surface/95 px-2 py-1 font-sans text-xs text-ink'>{dept.name}</span>
                                    </Link>
                                ))}
                                <Link to='/products' onClick={closeMenu} className='flex h-20 items-center justify-center border border-line font-sans text-xs uppercase tracking-luxe text-ink'>
                                    Shop all
                                </Link>
                            </div>
                        </nav>
                    )}
                    <ul className='flex flex-col gap-4'>
                        {user?.role === 'admin' && (
                            <li>
                                <Link
                                    to='/admin/dashboard'
                                    onClick={() => setMenuOpen(false)}
                                    className='inline-flex items-center gap-2 border border-brass px-3 py-1.5 font-sans text-sm uppercase tracking-luxe text-brass'
                                >
                                    Admin Dashboard
                                </Link>
                            </li>
                        )}
                        {navLinks.map(l => (
                            <li key={l.to}>
                                <Link to={l.to} onClick={() => setMenuOpen(false)} className='font-sans text-sm uppercase tracking-luxe text-ink'>
                                    {l.label}
                                </Link>
                            </li>
                        ))}
                        {isAuthenticated && (
                            <li>
                                <Link to='/membership' onClick={() => setMenuOpen(false)} className={`flex items-center gap-2 font-sans text-sm uppercase tracking-luxe ${membership?.isActive ? 'text-brass' : 'text-ink'}`}>
                                    <CardMembershipIcon fontSize='small' />
                                    {membership?.isActive ? 'Active Membership' : 'Membership'}
                                </Link>
                            </li>
                        )}
                        <li className='sm:hidden'>
                            <Link to='/wishlist' onClick={() => setMenuOpen(false)} className='flex items-center gap-2 font-sans text-sm uppercase tracking-luxe text-ink'>
                                <FavoriteBorderIcon fontSize='small' />
                                Wishlist
                            </Link>
                        </li>
                        <li className='flex items-center gap-3 sm:hidden'>
                            <ThemeToggle />
                            <span className='font-sans text-sm uppercase tracking-luxe text-ink'>Theme</span>
                        </li>
                        {!isAuthenticated && (
                            <li>
                                <Link to='/track' onClick={closeMenu} className='font-sans text-sm uppercase tracking-luxe text-ink'>
                                    Track an order
                                </Link>
                            </li>
                        )}
                        {!isAuthenticated && (
                            <li className='mt-2 sm:hidden'>
                                <Link to='/login' onClick={closeMenu} className='btn-solid block w-full text-center'>
                                    Sign in
                                </Link>
                            </li>
                        )}
                        {isAuthenticated && (
                            <li>
                                <button onClick={handleLogout} className='font-sans text-sm uppercase tracking-luxe text-danger'>
                                    Logout
                                </button>
                            </li>
                        )}
                    </ul>
                </div>
            )}
        </header>
    );
};

export default MainHeader;

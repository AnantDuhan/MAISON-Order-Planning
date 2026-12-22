import React, { Fragment, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { toast } from 'react-toastify';

import { clearErrors, getProduct } from '../../actions/productAction';
import { clearNewsletter, newsletter } from '../../actions/subscribeAction';
import Loader from '../layout/Loader/Loader';
import MetaData from '../layout/MetaData';
import { CARD_SIZES_4_COL } from '../../utils/responsiveImage';
import HouseWalk from './HouseWalk/HouseWalk';
import { furnishRooms } from './HouseWalk/rooms';
import stitchingPhoto from './HouseWalk/stills/stitching.webp';
import ProductCard from './ProductCard';
import { useFeature } from '../../context/FeatureFlagsContext';
import { formatINR } from '../../utils/priceLabel';
import { FREE_SHIPPING_THRESHOLD } from '../../utils/delivery';
import { loadMembershipPlans, TIERS } from '../../utils/membershipTiers';
import { MEMBER_RETURN_WINDOW_DAYS, RETURN_WINDOW_DAYS } from '../../utils/returnWindow';
import { useCategories } from '../../utils/useCategories';
import { useReturnPosition } from '../../utils/useReturnPosition';

// Until the plans API answers, or if it can't.
const FALLBACK_PRICES = { 'essential-yearly': 600, 'plus-monthly': 199, 'plus-yearly': 1799 };

// "The November Edit": follows the calendar, so it never goes stale.
const editLabel = (date = new Date()) => `The ${date.toLocaleDateString('en-IN', { month: 'long' })} Edit`;

const Icon = ({ children }) => (
    <svg width='22' height='22' viewBox='0 0 24 24' fill='none' stroke='currentColor' strokeWidth='1.5' aria-hidden='true' className='shrink-0 text-brass'>
        {children}
    </svg>
);

/** What each membership costs, by plan key, from the plans API. */
const usePlanPrices = () => {
    const [prices, setPrices] = useState(FALLBACK_PRICES);
    useEffect(() => {
        let alive = true;
        loadMembershipPlans()
            .then(plans => {
                const current = plans.filter(plan => plan.amount).map(plan => [plan.key, plan.amount]);
                if (alive) setPrices({ ...FALLBACK_PRICES, ...Object.fromEntries(current) });
            })
            .catch(() => {});
        return () => { alive = false; };
    }, []);
    return prices;
};

// What New arrivals showed last. Coming Back to the page shows it straight
// away, so the page is as tall as it was when you left it.
let lastArrivals = null;

/** The four newest pieces, or null while the first ones load. */
const useNewArrivals = () => {
    const dispatch = useDispatch();
    const [arrivals, setArrivals] = useState(lastArrivals);
    useEffect(() => {
        let here = true;
        dispatch(getProduct({ sort: 'newest' })).then(products => {
            if (!here) return;
            if (products) lastArrivals = products.slice(0, 4);
            setArrivals(lastArrivals || []); // empty if it failed: the error shows as a toast
        });
        return () => { here = false; };
    }, [dispatch]);
    return arrivals;
};

const SectionHead = ({ title, link, linkLabel }) => (
    <div className='flex flex-wrap items-end justify-between gap-3'>
        <h2 className='heading-display text-4xl sm:text-5xl'>{title}</h2>
        {link && (
            <Link to={link} className='link-reveal font-sans text-xs uppercase tracking-luxe sm:text-sm'>{linkLabel}</Link>
        )}
    </div>
);

/** A department without a room of its own in the walk. */
const DepartmentRow = ({ dept }) => {
    const hasProducts = dept.productCount > 0;
    const body = (
        <>
            <span className={`font-display text-3xl ${hasProducts ? 'text-ink' : 'text-ink-faint'}`}>{dept.name}</span>
            <span className='min-w-0 flex-1 basis-64 font-sans text-base text-ink-soft'>{dept.description}</span>
            <span className='font-sans text-sm text-ink-faint'>
                {hasProducts ? `${dept.productCount} ${dept.productCount === 1 ? 'piece' : 'pieces'}` : 'Arriving soon'}
            </span>
        </>
    );
    const layout = 'flex flex-wrap items-baseline gap-x-8 gap-y-1 py-6';
    return (
        <li className='border-b border-line'>
            {hasProducts ? (
                <Link to={`/products?category=${encodeURIComponent(dept.slug)}`} className={`${layout} transition-colors duration-300 hover:bg-surface-2`}>{body}</Link>
            ) : (
                <div className={layout}>{body}</div>
            )}
        </li>
    );
};

const MembershipTier = ({ tier, price }) => (
    <div className='min-w-0 border-t border-brass-soft/40 pt-5'>
        <h3 className='font-display text-3xl font-medium leading-none'>{tier.name}</h3>
        <p className='mt-3 font-sans text-base text-brass-soft'>{price}</p>
        <ul className='mt-4 font-sans text-[0.9375rem]'>
            {tier.benefits.map(({ title }, i) => (
                <li key={title} className={`py-2.5 ${i ? 'border-t border-white/10' : ''}`}>{title}</li>
            ))}
        </ul>
    </div>
);

const Home = () => {
    const newsletterOn = useFeature('newsletter');
    const dispatch = useDispatch();
    const arrivals = useNewArrivals();
    const prices = usePlanPrices();
    const { categories, loading: categoriesLoading, error: categoriesError } = useCategories();
    useReturnPosition();

    const [email, setEmail] = useState('');

    const { error } = useSelector(state => state.products);
    const { success: subscribeSuccess, error: subscribeError } = useSelector(state => state.subscribe);

    useEffect(() => {
        if (subscribeSuccess) {
            toast.success("You're on the list.");
            dispatch(clearNewsletter());
        }
        if (subscribeError) {
            toast.error("You're already on the list.");
            dispatch(clearNewsletter());
        }
    }, [dispatch, subscribeSuccess, subscribeError]);

    useEffect(() => {
        if (error) {
            toast.error(error);
            dispatch(clearErrors());
        }
    }, [dispatch, error]);

    const submitSubscribeHandler = e => {
        e.preventDefault();
        dispatch(newsletter(email));
        setEmail('');
    };

    const { rooms, others } = useMemo(
        () => furnishRooms(categories.filter(d => !d.parent), !categoriesLoading && !categoriesError),
        [categories, categoriesLoading, categoriesError]
    );

    return (
        <Fragment>
            <MetaData title='Maison · Curated Objects for Everyday Life' />

            {/* Through the front door and four rooms, one per department (Admin > Categories) */}
            <HouseWalk
                rooms={rooms}
                canSubscribe={newsletterOn}
                hero={(
                    <>
                        <p className='eyebrow'>{editLabel()}</p>
                        <h1 className='heading-display mt-3 text-balance text-[2.6rem] leading-[1.02] sm:mt-4 sm:text-6xl landscape:text-[clamp(2.25rem,4.5vw,4rem)]'>Everyday objects, chosen well.</h1>
                        <p className='mt-4 max-w-xl font-sans text-base leading-relaxed text-ink-soft sm:mt-5 sm:text-lg'>
                            A short, considered selection of tech, clothing and things for the home — each piece picked to be used daily
                            and kept for years.
                        </p>
                    </>
                )}
            />

            {/* New arrivals */}
            {(!arrivals || arrivals.length > 0) && (
                <section id='new-arrivals' className='editorial-shell mt-16 scroll-mt-32 sm:mt-20'>
                    <SectionHead title='New arrivals' link='/products' linkLabel='Shop all' />
                    {arrivals ? (
                        <div className='mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:gap-6 lg:grid-cols-4'>
                            {arrivals.map(product => <ProductCard key={product._id} product={product} sizes={CARD_SIZES_4_COL} />)}
                        </div>
                    ) : (
                        <div className='grid min-h-[28rem] place-items-center'><Loader inline label='Setting out the new pieces' /></div>
                    )}
                </section>
            )}

            {/* Reasons to buy, all true today */}
            <section aria-label='Shopping with Maison' className='editorial-shell mt-14'>
                <ul className='grid grid-cols-1 border-y border-line sm:grid-cols-2 lg:grid-cols-4'>
                    <li className='flex items-center gap-3 py-5 pr-4'>
                        <Icon><path d='M3 7h11v9H3zM14 10h4l3 3v3h-7' /><circle cx='7' cy='17.5' r='1.5' /><circle cx='17' cy='17.5' r='1.5' /></Icon>
                        <span className='font-sans text-sm text-ink'>Free shipping over {formatINR(FREE_SHIPPING_THRESHOLD)}</span>
                    </li>
                    <li className='flex items-center gap-3 py-5 pr-4'>
                        <Icon><path d='M4 12a8 8 0 1 0 3-6.2' /><path d='M4 4v4h4' /></Icon>
                        <span className='font-sans text-sm text-ink'>{RETURN_WINDOW_DAYS}-day returns · {MEMBER_RETURN_WINDOW_DAYS} for members</span>
                    </li>
                    <li className='flex items-center gap-3 py-5 pr-4'>
                        <Icon><rect x='5' y='10' width='14' height='10' /><path d='M8 10V7a4 4 0 0 1 8 0v3' /></Icon>
                        <span className='font-sans text-sm text-ink'>Secure checkout by Cashfree</span>
                    </li>
                    <li className='flex items-center gap-3 py-5 pr-4'>
                        <Icon><path d='M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z' /></Icon>
                        <span className='font-sans text-sm text-ink'>Members: free shipping, always</span>
                    </li>
                </ul>
            </section>

            {/* Departments the walk has no room for */}
            {others.length > 0 && (
                <section className='editorial-shell mt-20 sm:mt-24'>
                    <SectionHead title='Also in the house' link='/products' linkLabel='View all' />
                    <ul className='mt-8 border-t border-line'>
                        {others.map(dept => <DepartmentRow key={dept._id} dept={dept} />)}
                    </ul>
                </section>
            )}

            {/* How we choose */}
            <section id='how-we-choose' className='editorial-shell mt-24 scroll-mt-28 sm:mt-28'>
                <div className='flex flex-wrap bg-surface-2'>
                    <div className='relative min-h-[320px] min-w-0 flex-[1_1_420px] sm:min-h-[440px]'>
                        <img src={stitchingPhoto} alt='Brass running stitch and a button on linen, close up' loading='lazy' decoding='async' className='absolute inset-0 h-full w-full object-cover' />
                    </div>
                    <div className='flex min-w-0 flex-[1_1_420px] flex-col justify-center px-6 py-12 sm:px-12 sm:py-16'>
                        <p className='eyebrow'>How we choose</p>
                        <h2 className='heading-display mt-4 text-4xl leading-tight sm:text-5xl'>Fewer things, each one worth keeping.</h2>
                        <p className='mt-5 max-w-lg font-sans text-base leading-relaxed text-ink-soft'>
                            Every piece has to pass one simple test: would we reach for it every day, and still want it years from now?
                            We look for good materials, honest build and brands that stand behind what they make — then keep the range
                            small on purpose, so choosing is easy and nothing here is filler.
                        </p>
                        <Link to='/about' className='link-reveal mt-7 self-start font-sans text-xs uppercase tracking-luxe sm:text-sm'>Read our story</Link>
                    </div>
                </div>
            </section>

            {/* Membership */}
            <section className='mt-24 bg-[#1A1816] text-[#F7F4EF] dark:border-y dark:border-line dark:bg-surface sm:mt-28' aria-label='Membership'>
                <div className='editorial-shell grid gap-x-14 gap-y-10 py-14 sm:grid-cols-2 sm:py-20 lg:grid-cols-[1.05fr_1fr_1fr]'>
                    <div className='sm:col-span-2 lg:col-span-1'>
                        <h2 className='font-display text-4xl font-medium leading-tight sm:text-5xl'>Maison Membership</h2>
                        <p className='mb-7 mt-4 max-w-md font-sans text-base leading-relaxed text-white/75'>
                            Free shipping and longer returns on every order. Plus gets you to new pieces first.
                        </p>
                        <Link to='/membership' className='btn-luxe bg-[#F7F4EF] px-8 py-4 text-[#1A1816] hover:bg-brass-soft'>Compare and join</Link>
                    </div>
                    <MembershipTier tier={TIERS.essential} price={`${formatINR(prices['essential-yearly'])} a year`} />
                    <MembershipTier tier={TIERS.plus} price={`${formatINR(prices['plus-monthly'])} a month or ${formatINR(prices['plus-yearly'])} a year`} />
                </div>
            </section>

            {/* Newsletter */}
            {newsletterOn && (
                <section className='editorial-shell mt-24 text-center sm:mt-28'>
                    <h2 className='heading-display text-4xl'>New pieces, first.</h2>
                    <p className='mt-3 font-sans text-sm text-ink-soft'>One short email when something new arrives. No spam.</p>
                    <form onSubmit={submitSubscribeHandler} className='mx-auto mt-8 flex max-w-md flex-col items-stretch gap-3 sm:flex-row sm:items-center'>
                        <label htmlFor='home-newsletter' className='sr-only'>Email address</label>
                        <input
                            id='home-newsletter'
                            type='email'
                            required
                            placeholder='Your email address'
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            className='w-full scroll-mt-64 border-b border-ink bg-transparent px-1 py-3 font-sans text-ink placeholder:text-ink-faint focus:border-brass focus:outline-none'
                        />
                        <button type='submit' className='btn-solid shrink-0'>Subscribe</button>
                    </form>
                </section>
            )}
        </Fragment>
    );
};

export default Home;

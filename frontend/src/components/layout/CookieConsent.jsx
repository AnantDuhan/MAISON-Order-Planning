import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';

import { getConsent, initAnalytics, setConsent } from '../../utils/analytics';

/**
 * Essential cookies (login session, cart) always work. Analytics cookies only
 * load after "Accept". The choice is stored locally and can be changed from
 * the "Cookie settings" link in the footer (dispatches `open-cookie-settings`).
 */
const CookieConsent = () => {
    const [open, setOpen] = useState(false);
    const bar = useRef(null);

    useEffect(() => {
        if (getConsent()) initAnalytics();
        else setOpen(true);

        const reopen = () => setOpen(true);
        window.addEventListener('open-cookie-settings', reopen);
        return () => window.removeEventListener('open-cookie-settings', reopen);
    }, []);

    // How much of the screen's bottom edge this covers, as --cookie-bar, so the
    // homepage can keep its buttons above it.
    useEffect(() => {
        const el = bar.current;
        if (!open || !el) return undefined;
        const root = document.documentElement;
        const update = () => {
            if (!el.offsetHeight) return; // hidden under a menu for a moment
            root.style.setProperty('--cookie-bar', `${el.offsetHeight + parseFloat(getComputedStyle(el).bottom)}px`);
        };
        const observer = new ResizeObserver(update);
        observer.observe(el);
        return () => {
            observer.disconnect();
            root.style.removeProperty('--cookie-bar');
        };
    }, [open]);

    const choose = value => {
        setConsent(value);
        setOpen(false);
        // GA can't be unloaded mid-session; reload so a withdrawal takes effect.
        if (value === 'rejected' && window.gtag) window.location.reload();
    };

    if (!open) return null;

    // A slim bar across phones and tablets (it used to cover a third of a
    // phone's screen), a floating row from 1024px. Hidden while a menu or sheet
    // is open. On phones it sits above any pinned bottom bar (--bottom-bar, the
    // product page's "Add to bag" bar) instead of covering it.
    return (
        <div
            ref={bar}
            role='dialog'
            aria-live='polite'
            aria-label='Cookie preferences'
            className='hide-under-overlay fixed inset-x-0 bottom-[var(--bottom-bar,0px)] z-50 flex items-center gap-3 border-t border-line bg-surface/95 px-4 py-3 shadow-lg backdrop-blur lg:bottom-6 lg:left-auto lg:right-6 lg:max-w-[49rem] lg:gap-8 lg:border lg:px-6 lg:py-3.5'
        >
            <p className='min-w-0 flex-1 font-sans text-xs leading-snug text-ink-soft lg:text-[0.8125rem] lg:leading-normal'>
                <span className='lg:hidden'>Essential cookies keep you signed in; analytics only if you allow. </span>
                <span className='hidden lg:inline'>
                    We use essential cookies to keep you signed in and remember your cart. With your
                    permission, we'd also like to use analytics cookies to understand how the store is
                    used. Read our{' '}
                </span>
                <Link to='/privacy' className='underline underline-offset-2 text-ink'>
                    <span className='lg:hidden'>Privacy</span>
                    <span className='hidden lg:inline'>Privacy Policy</span>
                </Link>
                <span className='hidden lg:inline'>.</span>
            </p>
            <div className='flex shrink-0 gap-2 lg:gap-3'>
                <button type='button' className='btn-outline !px-3 !py-2 !text-[0.62rem] lg:!px-5 lg:!py-3 lg:!text-[0.7rem]' onClick={() => choose('rejected')}>
                    <span className='lg:hidden'>Essential</span>
                    <span className='hidden lg:inline'>Essential only</span>
                </button>
                <button type='button' className='btn-solid !px-3 !py-2 !text-[0.62rem] lg:!px-5 lg:!py-3 lg:!text-[0.7rem]' onClick={() => choose('accepted')}>
                    <span className='lg:hidden'>Accept</span>
                    <span className='hidden lg:inline'>Accept all</span>
                </button>
            </div>
        </div>
    );
};

export default CookieConsent;

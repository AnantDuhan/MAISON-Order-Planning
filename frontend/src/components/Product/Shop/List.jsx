import React from 'react';

import { friendlyMessage } from '../../layout/Toast/MaisonToaster';
import Pager from '../../layout/Pager/Pager';
import { BlankRail, Rail } from './Wall';

const Note = ({ children, action, onClick }) => (
    <div className='shop-note' role='status'>
        <p>{children}</p>
        <button type='button' className='btn-outline' onClick={onClick}>{action}</button>
    </div>
);

/**
 * When the list couldn't be loaded. The server's own words are for shoppers
 * only when it refused the request ("Too many requests…"), not when it broke.
 */
export const Trouble = ({ error, onRetry }) => {
    const refusal = error.response?.status < 500 && error.response.data?.message;
    return (
        <Note action='Try again' onClick={onRetry}>
            {error.isAxiosError ? friendlyMessage(refusal || error.message) : 'Something went wrong. Please try again.'}
        </Note>
    );
};

/**
 * What hangs on the wall of a list: its rails, or blank frames while they
 * load, or why there is nothing. `answer` is from useAnswer; `rails` is
 * [{ title?, words?, pictures, firstRow }].
 */
export const Rails = ({ answer: { data, stale, error, retry }, rails, blank, choices: { price, change } }) => {
    if (error) return <Trouble error={error} onRetry={retry} />;
    if (!data) return <BlankRail {...blank} />;
    if (!data.products.length) {
        if (price) return <Note action='Show every price' onClick={() => change({ price: '' })}>Nothing here at that price.</Note>;
        if (data.filteredProductsCount) return <Note action='Back to the first page' onClick={() => change({ page: '' })}>There is nothing on this page.</Note>;
        return <p className='shop-note'>Nothing here just now.</p>;
    }
    return (
        <div className='shop-rails' aria-busy={stale}>
            {rails.map(({ title, words, pictures, firstRow }, i) => (
                <section key={title || 'all'}>
                    {title
                        ? <div className='shop-kind'><h2>{title}</h2>{words && <p>{words}</p>}</div>
                        : <h2 className='sr-only'>Pieces</h2>}
                    <Rail pictures={pictures} firstRow={firstRow} first={i === 0} />
                </section>
            ))}
        </div>
    );
};

/** Page numbers, when there is more than one page. */
export const Pages = ({ data, choices: { page, change } }) => (
    data?.filteredProductsCount > data?.resultPerPage && (
        <div className='shop-shell shop-pages'>
            <Pager
                currentPage={page}
                perPage={data.resultPerPage}
                totalItems={data.filteredProductsCount}
                onChange={next => change({ page: next > 1 ? String(next) : '' })}
            />
        </div>
    )
);

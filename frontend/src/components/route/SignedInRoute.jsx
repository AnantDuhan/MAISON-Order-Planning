import React from 'react';
import { useSelector } from 'react-redux';
import { Navigate, Outlet, useLocation } from 'react-router-dom';

import Loader from '../layout/Loader/Loader';

/**
 * Wraps the pages that belong to an account. A signed-out visitor who follows
 * a link to one (Orders in the header, an order in an email) signs in first
 * and then lands on the page they asked for.
 */
const SignedInRoute = () => {
    const { isAuthenticated, authChecked } = useSelector(state => state.user);
    const { pathname, search } = useLocation();

    if (isAuthenticated) return <Outlet />;
    // The startup session check hasn't answered yet: wait, don't redirect.
    if (!authChecked) return <Loader />;
    return <Navigate to={`/login?redirect=${encodeURIComponent(pathname + search)}`} replace />;
};

export default SignedInRoute;

import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';

import { addProductToWishlist } from '../actions/productAction';

/**
 * What every heart does. A wishlist belongs to an account, so a signed-out
 * shopper is taken to sign in and then back to the page they were on.
 */
export const useSaveToWishlist = () => {
    const dispatch = useDispatch();
    const navigate = useNavigate();
    const { pathname, search } = useLocation();
    const isAuthenticated = useSelector(state => state.user.isAuthenticated);

    return async product => {
        if (!isAuthenticated) {
            toast.info('Sign in to save pieces to your wishlist');
            navigate(`/login?redirect=${encodeURIComponent(pathname + search)}`);
            return;
        }
        const problem = await dispatch(addProductToWishlist(product._id));
        if (problem) toast.info(problem);
        else toast.success(`${product.name} saved to your wishlist`);
    };
};

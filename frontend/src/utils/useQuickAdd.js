import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { toast } from 'react-toastify';

import { addItemsToCart } from '../actions/cartAction';
import { stockStatus } from './productFacts';
import { useMembershipTier } from './useIsMember';

// The product page caps a single line at 10; cards follow the same rule.
const MAX_PER_LINE = 10;

/**
 * What the bag button on a product card or picture does.
 *   action: 'add'      puts one in the bag
 *           'options'  a size, storage… comes first, on the product page
 *           null       nothing to press: sold out, stock not known, or early
 *                      access and the shopper isn't a Plus member
 */
export const useQuickAdd = product => {
    const dispatch = useDispatch();
    const tier = useMembershipTier();
    const cartItems = useSelector(state => state.cart?.cartItems) || [];
    const [adding, setAdding] = useState(false);

    const earlyAccess = Boolean(product?.earlyAccessUntil && new Date(product.earlyAccessUntil) > new Date());
    const inStock = ['ok', 'low'].includes(stockStatus(product).tone);
    const canBuy = inStock && !(earlyAccess && tier !== 'plus');
    const action = !canBuy ? null : product.options?.length ? 'options' : 'add';

    const add = async () => {
        // The cart stores a line's total quantity, so add one to what's there.
        const line = cartItems.find(i => i.product === product._id && !i.variant);
        const inBag = line?.quantity || 0;
        if (inBag >= Math.min(MAX_PER_LINE, Number(product.Stock))) {
            toast.info(`You already have ${inBag} in your bag, the most available`);
            return;
        }
        setAdding(true);
        try {
            await dispatch(addItemsToCart(product._id, inBag + 1));
            toast.success(inBag ? `${product.name} · ${inBag + 1} in your bag` : `${product.name} added to your bag`);
        } catch (error) {
            toast.error(error.message || 'Could not add to your bag');
        } finally {
            setAdding(false);
        }
    };

    return { action, adding, add, earlyAccess };
};

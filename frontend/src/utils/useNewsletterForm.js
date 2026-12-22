import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { toast } from 'react-toastify';

import { clearNewsletter, newsletter } from '../actions/subscribeAction';

/** The newsletter form: its address, sending it, and saying how that went. */
export const useNewsletterForm = () => {
    const dispatch = useDispatch();
    const [email, setEmail] = useState('');
    const { success, error } = useSelector(state => state.subscribe);

    useEffect(() => {
        if (!success && !error) return;
        if (success) toast.success("You're on the list.");
        else toast.error(error);
        dispatch(clearNewsletter());
    }, [dispatch, success, error]);

    const submit = e => {
        e.preventDefault();
        dispatch(newsletter(email));
        setEmail('');
    };

    return { email, setEmail, submit };
};

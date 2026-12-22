import axios from 'axios';

import { ADD_PRODUCT_TO_WISHLIST_FAIL, 
    ADD_PRODUCT_TO_WISHLIST_REQUEST, 
    ADD_PRODUCT_TO_WISHLIST_SUCCESS, 
    ADMIN_PRODUCT_FAIL, 
    ADMIN_PRODUCT_REQUEST, 
    ADMIN_PRODUCT_SUCCESS, 
    ALL_PRODUCT_FAIL, 
    ALL_PRODUCT_REQUEST, 
    ALL_PRODUCT_SUCCESS, 
    ALL_REVIEW_FAIL, 
    ALL_REVIEW_REQUEST, 
    ALL_REVIEW_SUCCESS, 
    ALL_WISHLIST_PRODUCTS_FAIL, 
    ALL_WISHLIST_PRODUCTS_REQUEST, 
    ALL_WISHLIST_PRODUCTS_SUCCESS, 
    DELETE_PRODUCT_FAIL, 
    DELETE_PRODUCT_REQUEST, 
    DELETE_PRODUCT_SUCCESS, 
    DELETE_REVIEW_FAIL, 
    DELETE_REVIEW_REQUEST, 
    DELETE_REVIEW_SUCCESS, 
    NEW_PRODUCT_FAIL, 
    NEW_PRODUCT_REQUEST, 
    NEW_PRODUCT_SUCCESS, 
    NEW_REVIEW_FAIL, 
    NEW_REVIEW_REQUEST,
    NEW_REVIEW_SUCCESS, 
    PRODUCT_DETAILS_FAIL, 
    PRODUCT_DETAILS_REQUEST, 
    PRODUCT_DETAILS_SUCCESS, 
    REMOVE_PRODUCT_FROM_WISHLIST_FAIL, 
    REMOVE_PRODUCT_FROM_WISHLIST_REQUEST, 
    REMOVE_PRODUCT_FROM_WISHLIST_SUCCESS, 
    UPDATE_PRODUCT_FAIL, 
    UPDATE_PRODUCT_REQUEST, 
    UPDATE_PRODUCT_SUCCESS,
    SUMMARIZE_REVIEWS_REQUEST,
    SUMMARIZE_REVIEWS_SUCCESS,
    SUMMARIZE_REVIEWS_FAIL,
    CLEAR_ERRORS
} from '../constants/productConstants';

// Only the newest listing request may update the page, so quick filter
// clicks can't be overwritten by a slower, older response.
let latestListRequest = 0;

const SORTS = ['newest', 'price_asc', 'price_desc', 'ratings'];

/**
 * One page of products from the API: { products, filteredProductsCount,
 * resultPerPage, … }. `search: true` goes through /search (the catalogue
 * query with a keyword); otherwise /products.
 */
export const fetchProducts = async ({
    keyword = '',
    page = 1,
    price = [0, 999999],
    category = '',
    ratings = 0,
    sort = '',
    search = false,
} = {}) => {
    // Only send filters the user actually set. A "no-op" filter such as
    // ratings[gte]=0 is NOT harmless: in MongoDB a range query does not
    // match documents where the field is absent, so sending it would hide
    // every product that has no ratings/price field stored.
    const params = new URLSearchParams();

    if (keyword) params.set('keyword', keyword);
    params.set('page', page);

    const [minPrice, maxPrice] = price || [];
    if (Number(minPrice) > 0) params.set('price[gte]', minPrice);
    if (maxPrice !== undefined && maxPrice !== null && Number(maxPrice) < 400000) {
        params.set('price[lte]', maxPrice);
    }

    if (category) params.set('category', category);
    if (Number(ratings) > 0) params.set('ratings[gte]', ratings);
    if (SORTS.includes(sort)) params.set('sort', sort);

    const { data } = await axios.get(`/api/v1/${search ? 'search' : 'products'}?${params.toString()}`);
    return data;
};

/** The same, kept in the store (the home page's new arrivals). */
export const getProduct = query => async dispatch => {
    const requestId = ++latestListRequest;
    try {
        dispatch({ type: ALL_PRODUCT_REQUEST });

        const data = await fetchProducts(query);
        if (requestId !== latestListRequest) return;

        dispatch({
            type: ALL_PRODUCT_SUCCESS,
            payload: data
        });
        return data.products;
    } catch (error) {
        if (requestId !== latestListRequest) return;
        dispatch({
            type: ALL_PRODUCT_FAIL,
            payload: error.response?.data?.message || error.message || 'Could not load products'
        });
    }
};

// Get All Products For Admin
export const getAdminProduct = () => async dispatch => {
    try {
        dispatch({ type: ADMIN_PRODUCT_REQUEST });

        const { data } = await axios.get('/api/v1/admin/products');

        dispatch({
            type: ADMIN_PRODUCT_SUCCESS,
            payload: data.products
            // payload: data,
        });
    } catch (error) {
        dispatch({
            type: ADMIN_PRODUCT_FAIL,
            payload: error.response?.data?.message || 'Failed to submit review'
        });
    }
};

// Create Product
export const createProduct = productData => async dispatch => {
    try {
        dispatch({ type: NEW_PRODUCT_REQUEST });

        const config = {
            headers: { 'Content-Type': 'application/json' }
        };

        const { data } = await axios.post(`/api/v1/admin/add-product`, productData, {
            config
        });

        dispatch({
            type: NEW_PRODUCT_SUCCESS,
            payload: data
        });
    } catch (error) {
        dispatch({
            type: NEW_PRODUCT_FAIL,
            payload: (error.response?.data?.message || error.message)
        });
    }
};

// Update Product
export const updateProduct = (id, productData) => async dispatch => {
    try {
        dispatch({ type: UPDATE_PRODUCT_REQUEST });

        const { data } = await axios.put(`/api/v1/admin/product/${id}`, productData);

        dispatch({
            type: UPDATE_PRODUCT_SUCCESS,
            payload: data.success
        });
    } catch (error) {
        dispatch({
            type: UPDATE_PRODUCT_FAIL,
            payload: (error.response?.data?.message || error.message)
        });
    }
};

// Delete Product
export const deleteProduct = id => async dispatch => {
    try {
        dispatch({ type: DELETE_PRODUCT_REQUEST });

        const { data } = await axios.delete(`/api/v1/admin/product/${id}`);

        dispatch({
            type: DELETE_PRODUCT_SUCCESS,
            payload: data.success
        });
    } catch (error) {
        dispatch({
            type: DELETE_PRODUCT_FAIL,
            payload: (error.response?.data?.message || error.message)
        });
    }
};

// Get Products Details
export const getProductDetails = id => async dispatch => {
    try {
        dispatch({ type: PRODUCT_DETAILS_REQUEST });

        const { data } = await axios.get(`/api/v1/product/${id}`);

        dispatch({
            type: PRODUCT_DETAILS_SUCCESS,
            payload: data.product
        });
    } catch (error) {
        dispatch({
            type: PRODUCT_DETAILS_FAIL,
            payload: (error.response?.data?.message || error.message)
        });
    }
};

// NEW REVIEW
export const newReview = reviewData => async dispatch => {
    try {
        dispatch({ type: NEW_REVIEW_REQUEST });

        const config = {
            headers: {
                'Content-Type': 'application/json'
            }
        };

        const { data } = await axios.post(
            `/api/v1/review`,
            reviewData,
            config
        );

        dispatch({
            type: NEW_REVIEW_SUCCESS,
            payload: data.review
        });
    } catch (error) {
        dispatch({
            type: NEW_REVIEW_FAIL,
            payload: (error.response?.data?.message || error.message)
        });
    }
};

// Get All Reviews of a Product
export const getAllReviews = id => async dispatch => {
    try {
        dispatch({ type: ALL_REVIEW_REQUEST });

        const { data } = await axios.get(`/api/v1/reviews?id=${id}`);

        dispatch({
            type: ALL_REVIEW_SUCCESS,
            payload: data.reviews
        });
    } catch (error) {
        dispatch({
            type: ALL_REVIEW_FAIL,
            payload: (error.response?.data?.message || error.message)
        });
    }
};

// Delete Review of a Product
export const deleteReviews = (reviewId, productId) => async dispatch => {
    try {
        dispatch({ type: DELETE_REVIEW_REQUEST });

        // The API's route is DELETE /review/:reviewId?id=<productId>.
        const { data } = await axios.delete(`/api/v1/review/${encodeURIComponent(reviewId)}`, {
            params: { id: productId },
        });

        dispatch({
            type: DELETE_REVIEW_SUCCESS,
            payload: data.success
        });
    } catch (error) {
        dispatch({
            type: DELETE_REVIEW_FAIL,
            payload: error.response?.data?.message || 'Could not delete the review'
        });
    }
};

export const fetchWishlist = () => async dispatch => {
    try {
        dispatch({ type: ALL_WISHLIST_PRODUCTS_REQUEST });

        // Assume you have an API endpoint to fetch wishlist products
        const { data } = await axios.get('/api/v1/wishlist');

        dispatch({
            type: ALL_WISHLIST_PRODUCTS_SUCCESS,
            payload: data.wishlistProducts
        });
    } catch (error) {
        dispatch({
            type: ALL_WISHLIST_PRODUCTS_FAIL,
            payload: error.response?.data?.message || error.message
        });
    }
};

/** Resolves to what went wrong, or to nothing once the piece is saved. */
export const addProductToWishlist = (id) => async dispatch => {
    try {
        dispatch({ type: ADD_PRODUCT_TO_WISHLIST_REQUEST });

        // Assume you have an API endpoint to add a product to the wishlist
        const { data } = await axios.post(`/api/v1/wishlist/${id}`);

        dispatch({
            type: ADD_PRODUCT_TO_WISHLIST_SUCCESS,
            payload: data.wishlist
        });
    } catch (error) {
        const problem = error.response?.data?.message || error.message;
        dispatch({
            type: ADD_PRODUCT_TO_WISHLIST_FAIL,
            payload: problem
        });
        return problem;
    }
};

export const removeProductFromWishlist = id => async dispatch => {
           try {
               dispatch({ type: REMOVE_PRODUCT_FROM_WISHLIST_REQUEST });

               // Assume you have an API endpoint to remove a product from the wishlist
               const { data } = await axios.delete(`/api/v1/wishlist/${id}`);

               dispatch({
                   type: REMOVE_PRODUCT_FROM_WISHLIST_SUCCESS,
                   payload: data.wishlist
               });
           } catch (error) {
               dispatch({
                   type: REMOVE_PRODUCT_FROM_WISHLIST_FAIL,
                   payload:
                       error.response && (error.response?.data?.message || error.message)
                           ? (error.response?.data?.message || error.message)
                           : error.message
               });
           }
       };

// export const getProductsByIds = (ids) => async dispatch => {
//     try {
//         dispatch({ type: RECOMMENDED_PRODUCTS_REQUEST });

//         const { data } = await axios.post(`/api/v1/products/batch`, { ids });

//         dispatch({
//             type: RECOMMENDED_PRODUCTS_SUCCESS,
//             payload: data.products
//         });
//     } catch (error) {
//         dispatch({
//             type: RECOMMENDED_PRODUCTS_FAIL,
//             payload: (error.response?.data?.message || error.message)
//         });
//         return [];
//     }
// };

export const summarizeProductReviews = (id) => async (dispatch) => {
    try {
        dispatch({ type: SUMMARIZE_REVIEWS_REQUEST });

        // You might need to include the token for authentication
        const config = {
            headers: {
                'Content-Type': 'application/json',
                // Authorization: `Bearer ${token}` // If your route is protected
            },
        };

        const { data } = await axios.post(
            `/api/v1/products/${id}/summarize-reviews`,
            {}, 
            config
        );

        dispatch({
            type: SUMMARIZE_REVIEWS_SUCCESS,
            payload: data.success,
        });
    } catch (error) {
        dispatch({
            type: SUMMARIZE_REVIEWS_FAIL,
            payload: (error.response?.data?.message || error.message),
        });
    }
};

// Clearing Errors
export const clearErrors = () => async dispatch => {
    dispatch({ type: CLEAR_ERRORS });
};

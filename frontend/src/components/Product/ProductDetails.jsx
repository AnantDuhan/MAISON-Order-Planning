import { Button } from "@mui/material";
import { Rating } from "@mui/material";
import React, { Fragment, useEffect, useRef, useState } from "react";
import { useDispatch, useSelector } from "react-redux";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { toast } from "react-toastify";
import LoadingBar from "react-top-loading-bar";
import Loader from "../layout/Loader/Loader";
import Lightbox from "yet-another-react-lightbox";
import "yet-another-react-lightbox/styles.css";
import AutoAwesomeIcon from "@mui/icons-material/AutoAwesome";
import FavoriteBorderIcon from "@mui/icons-material/FavoriteBorder";
import FavoriteIcon from "@mui/icons-material/Favorite";

import { addItemsToCart } from "../../actions/cartAction";
import BackInStockButton from "./BackInStockButton";
import VariantPicker, { colorOption, defaultSelection, findSelectedVariant, imagesForColor } from "./VariantPicker";
import ProductGallery from "./ProductGallery";
import ReviewDialog from "./ReviewDialog";
import {
  clearErrors,
  getProductDetails,
  summarizeProductReviews,
} from "../../actions/productAction";
import {
  REALTIME_PRODUCT_UPDATE,
  SUMMARIZE_REVIEWS_RESET,
} from "../../constants/productConstants";
import MetaData from "../layout/MetaData";
import { formatINR } from "../../utils/priceLabel";
import { cleanText } from "../../utils/cleanText";
import ReviewsSection from "./ReviewsSection";
import {
  Breadcrumbs,
  DeliveryLine,
  Highlights,
  ProductInfo,
  ProductJsonLd,
  RecentlyViewed,
  RelatedProducts,
} from "./ProductExtras";

import { joinSocketRoom, leaveSocketRoom } from "../../utils/socket";
import { useFeature } from '../../context/FeatureFlagsContext';
import { useMembershipTier } from "../../utils/useIsMember";
import { useSaveToWishlist } from "../../utils/useSaveToWishlist";

const ProductDetails = () => {
  const dispatch = useDispatch();
  const { id } = useParams();

  const { product, loading, error } = useSelector(
    (state) => state.productDetails,
  );
  const { user } = useSelector((state) => state.user);
  const { wishlist } = useSelector((state) => state.wishlist);
  const {
    loading: summaryLoading,
    isSummarized,
  } = useSelector((state) => state.reviewSummary);

  const [progress, setProgress] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [open, setOpen] = useState(false);
  // Links from the review-request email: ?review=1, and &rating=N for the
  // star that was tapped. Opens the form once the product has loaded.
  const [searchParams, setSearchParams] = useSearchParams();
  const [emailRating, setEmailRating] = useState(0);
  useEffect(() => {
    if (searchParams.get("review") !== "1" || !product?._id || String(product._id) !== String(id)) return;
    const n = Number(searchParams.get("rating"));
    setEmailRating(Number.isInteger(n) && n >= 1 && n <= 5 ? n : 0);
    setOpen(true);
    setSearchParams({}, { replace: true });
  }, [searchParams, product?._id, id, setSearchParams]);
  const [lightboxIsOpen, setLightboxIsOpen] = useState(false);
  const [lightboxImageIndex, setLightboxImageIndex] = useState(0);

  const onLoaderFinished = () => setProgress(0);

  const options = {
    size: "medium",
    value: product?.ratings,
    readOnly: true,
    precision: 0.5,
  };

  const generateSummaryHandler = () => {
    dispatch(summarizeProductReviews(id));
  };

  // Options (Size, Colour…): which combination the shopper has picked.
  const [selection, setSelection] = useState({});
  const hasOptions = (product?.options || []).length > 0;
  const selectedVariant = hasOptions ? findSelectedVariant(product, selection) : null;

  // Picking a colour switches the gallery to that colour's photos.
  const chosenColor = selection[colorOption(product)?.name];
  const galleryImages = imagesForColor(product, chosenColor);

  // Options still to choose, shown in the picker after a failed "Add to bag".
  const [missing, setMissing] = useState([]);
  const pickerRef = useRef(null);
  const chooseOptions = (next) => {
    setSelection(next);
    setQuantity(1);
    setMissing((m) => m.filter((name) => !next[name]));
  };

  // Single-value options, and the first colour in stock, start selected.
  // A restock email links to ?variant=<id>, and each colour hung in the shop
  // to ?colour=<name>: open on that.
  const linkedVariant = searchParams.get("variant");
  const linkedColour = searchParams.get("colour");
  useEffect(() => {
    if (!product?._id) return;
    const linked = linkedVariant && (product.variants || []).find((v) => v._id === linkedVariant);
    const start = linked?.options ? { ...linked.options } : defaultSelection(product);
    const colour = colorOption(product);
    if (colour?.values.some(({ value }) => value === linkedColour)) start[colour.name] = linkedColour;
    setSelection(start);
    setQuantity(1);
    setMissing([]);
  }, [product?._id]);

  // Phones: a buy bar pinned to the bottom whenever the main buy button is
  // off screen — below the first screen on short phones, or scrolled past.
  const buyRowRef = useRef(null);
  const [showBuyBar, setShowBuyBar] = useState(false);
  // The pinned buy bar's height, as --bottom-bar, so other bottom bars (the
  // cookie notice) sit above it instead of covering "Add to bag".
  const bottomBarRef = useRef(null);
  useEffect(() => {
    const el = buyRowRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return undefined;
    const observer = new IntersectionObserver(
      ([entry]) => setShowBuyBar(!entry.isIntersecting),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [product?._id, loading]);

  const addToCartHandler = async () => {
    if (hasOptions && !selectedVariant) {
      const names = product.options.filter((o) => !selection[o.name]).map((o) => o.name);
      setMissing(names);
      pickerRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.info(`Please choose ${names.map((n) => n.toLowerCase()).join(' and ') || 'an option'}`);
      return;
    }
    try {
      await dispatch(addItemsToCart(id, quantity, selectedVariant?._id || null));
      toast.success(selectedVariant ? `Added to your bag · ${Object.values(selection).filter(Boolean).join(' / ')}` : `${product.name} added to your bag`);
      setProgress(progress + 80);
    } catch (error) {
      toast.error(error.message || "Could not add to your bag");
    }
  };

  const inWishlist = (wishlist || []).some((item) => (item.product || item._id) === id);
  const saveToWishlist = useSaveToWishlist();
  const wishlistHandler = () => {
    if (inWishlist) toast.info("Product is already in the wishlist");
    else saveToWishlist(product);
  };

  const reviewsOn = useFeature('reviews');
  const tier = useMembershipTier();
  const earlyAccessUntil = product?.earlyAccessUntil ? new Date(product.earlyAccessUntil) : null;
  const earlyAccessLive = Boolean(earlyAccessUntil && earlyAccessUntil > new Date());
  const lockedForMe = earlyAccessLive && tier !== 'plus';
  const opensLabel = earlyAccessUntil
    ? earlyAccessUntil.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
    : '';
  const backInStockOn = useFeature('backInStock');

  const submitReviewToggle = () => {
    open ? setOpen(false) : setOpen(true);
  };

  // The dialog posts the review itself (and shows any error in place).
  const onReviewPosted = (edited) => {
    toast.success(edited ? "Your review has been updated." : "Thank you, your review is posted.");
    dispatch(getProductDetails(id));
  };
  const myReview = (product?.reviews || []).find(
    (rev) => user && String(rev.user?._id || rev.user) === String(user._id),
  );

  const openLightbox = (index) => {
    setLightboxImageIndex(index);
    setLightboxIsOpen(true);
  };

  useEffect(() => {
    let isMounted = true;
    const timer = setTimeout(() => {
      if (isMounted) setProgress(0);
    }, 5000);

    setProgress(100);

    if (error) {
      toast.error(error);
      dispatch(clearErrors());
    }
    if (isSummarized) {
      toast.success("AI Summary Generated!");
      dispatch({ type: SUMMARIZE_REVIEWS_RESET });
    }
    dispatch(getProductDetails(id));

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [dispatch, id, error, isSummarized]);

  useEffect(() => {
    // The app's one shared socket (utils/socket.js); this page only joins
    // the product's room, and it is rejoined after any reconnect.
    const socket = joinSocketRoom(id, { kind: "product", userId: user?._id });

    const handleProductUpdate = (updatedProduct) => {
      toast.info("This product's details have been updated!");
      dispatch({ type: REALTIME_PRODUCT_UPDATE, payload: updatedProduct });
    };
    const handleReviewUpdate = () => {
      toast.info("A new review has been posted!");
      dispatch(getProductDetails(id));
    };
    const handleSummaryUpdate = () => {
      toast.info("An AI summary has been generated for this product!");
      dispatch(getProductDetails(id));
    };

    socket.on("productUpdate", handleProductUpdate);
    socket.on("reviewUpdate", handleReviewUpdate);
    socket.on("summaryUpdate", handleSummaryUpdate);

    return () => {
      socket.off("productUpdate", handleProductUpdate);
      socket.off("reviewUpdate", handleReviewUpdate);
      socket.off("summaryUpdate", handleSummaryUpdate);
      leaveSocketRoom(id);
    };
  }, [dispatch, id, user?._id]);

  // With options, stock and price follow the chosen combination.
  const inStock = selectedVariant ? selectedVariant.Stock >= 1 : product?.Stock >= 1;
  const unitsLeft = selectedVariant ? selectedVariant.Stock : product?.Stock;
  const shownPrice = selectedVariant
    ? (selectedVariant.price ?? product.price)
    : product?.priceFrom != null && product?.priceTo != null && product.priceFrom !== product.priceTo
      ? null
      : (product?.priceFrom ?? product?.price);

  // What the buy controls can do right now.
  const optionsComplete = !hasOptions || Boolean(selectedVariant);
  const canBuy = optionsComplete ? inStock : product?.Stock >= 1;
  const buyBarShown = showBuyBar && canBuy;
  useEffect(() => {
    const root = document.documentElement;
    const el = bottomBarRef.current;
    if (!buyBarShown || !el) {
      root.style.removeProperty("--bottom-bar");
      return undefined;
    }
    const update = () => root.style.setProperty("--bottom-bar", `${el.offsetHeight}px`);
    update();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(el);
    return () => {
      observer?.disconnect();
      root.style.removeProperty("--bottom-bar");
    };
  }, [buyBarShown]);

  // Desktop: the details column is pinned beside the photos. When it is taller
  // than the window, pin it by its bottom edge instead (a negative top), so the
  // accordions at the end can still be read while the photos scroll.
  const detailsColumnRef = useRef(null);
  const [detailsTop, setDetailsTop] = useState(null);
  useEffect(() => {
    const el = detailsColumnRef.current;
    if (!el) return undefined;
    const PIN_TOP = 112; // lg:top-28
    const update = () => {
      const spare = window.innerHeight - el.offsetHeight - 24;
      setDetailsTop(spare < PIN_TOP ? spare : null);
    };
    update();
    const observer = typeof ResizeObserver !== "undefined" ? new ResizeObserver(update) : null;
    observer?.observe(el);
    window.addEventListener("resize", update);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", update);
    };
  }, [product?._id]);
  const status = !product?._id
    ? null
    : optionsComplete
      ? inStock
        ? unitsLeft <= 3
          ? { text: `Only ${unitsLeft} left`, tone: "text-brass" }
          : { text: "In stock", tone: "text-success" }
        : { text: hasOptions ? "This option is sold out" : "Sold out", tone: "text-danger" }
      : product.Stock < 1
        ? { text: "Sold out", tone: "text-danger" }
        : null;
  const showNotify = backInStockOn && !canBuy;
  const priceText = product?._id
    ? shownPrice != null ? formatINR(shownPrice) : `From ${formatINR(product.priceFrom)}`
    : "";
  const priceCaption = selectedVariant
    ? Object.values(selection).filter(Boolean).join(" · ")
    : hasOptions && shownPrice == null
      ? `Price depends on ${product.options.filter((o) => !selection[o.name]).map((o) => o.name.toLowerCase()).join(" and ") || "your choice"}`
      : "";
  const reviewCount = product?.reviews?.length || 0;

  const primaryAction = (className = "") =>
    lockedForMe ? (
      <Link to="/membership" className={`btn-solid text-center ${className}`}>
        Join Plus to buy now
      </Link>
    ) : (
      <button type="button" onClick={addToCartHandler} className={`btn-solid ${className}`}>
        Add to bag
      </button>
    );

  return (
    <Fragment>
      {loading || !product?._id ? (
        <Fragment>
          <LoadingBar
            color="#A07C4B"
            progress={progress}
            onLoaderFinished={onLoaderFinished}
          />
          <Loader label="Bringing out this piece" />
        </Fragment>
      ) : (
        <Fragment>
          <MetaData
            title={product?.metaTitle || `${product?.name} · Maison`}
            description={product?.metaDescription || cleanText(product?.description)}
            image={product?.images?.[0]?.url}
            type="product"
          />
          <ProductJsonLd product={product} />

          <div className="editorial-shell pb-14 sm:pt-10">
            <div className="hidden sm:block">
              <Breadcrumbs product={product} />
            </div>
            <div className="grid gap-6 sm:gap-8 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)] lg:gap-12 xl:gap-16">
              {/* Gallery: edge to edge on phones; on desktop every photo, large, scrolling with the page */}
              <div className="-mx-6 sm:mx-0">
                <ProductGallery
                  images={galleryImages}
                  alt={chosenColor ? `${product.name} in ${chosenColor}` : product.name}
                  onOpen={openLightbox}
                />
              </div>

              <Lightbox
                open={lightboxIsOpen}
                close={() => setLightboxIsOpen(false)}
                slides={galleryImages.map((item) => ({ src: item.url }))}
                index={lightboxImageIndex}
              />

              {/* Details: stay in view on desktop while the photos scroll */}
              <div
                ref={detailsColumnRef}
                className="flex flex-col lg:sticky lg:top-[var(--details-top,7rem)] lg:self-start"
                style={detailsTop == null ? undefined : { "--details-top": `${detailsTop}px` }}
              >
                <p className="eyebrow">{product.category || "Maison"}</p>
                <h1 className="heading-display mt-2 text-[2rem] leading-[1.08] sm:text-5xl">
                  {product.name}
                </h1>

                <div className="mt-3 flex items-center gap-2 font-sans text-sm text-ink-faint">
                  {reviewCount > 0 ? (
                    <a href="#reviews" className="flex items-center gap-2 hover:text-ink">
                      <Rating name="product-rating" {...options} size="small" />
                      <span>
                        {Number(product.ratings || 0).toFixed(1)} · {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
                      </span>
                    </a>
                  ) : (
                    <span>No reviews yet</span>
                  )}
                </div>

                <div className="mt-5 flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <p className="font-display text-[2rem] font-medium leading-none text-ink sm:text-4xl">{priceText}</p>
                  {priceCaption && <p className="font-sans text-sm text-ink-faint">{priceCaption}</p>}
                </div>

                {earlyAccessLive && (
                  <div className="mt-5 border border-brass/50 bg-brass/5 px-4 py-3">
                    <p className="font-sans text-[0.68rem] uppercase tracking-luxe text-brass">Maison Plus early access</p>
                    <p className="mt-1 font-sans text-sm text-ink-soft">
                      {tier === 'plus'
                        ? `You're in early: Plus members can buy this before everyone else, until ${opensLabel}.`
                        : `Plus members can buy this now. It opens to everyone on ${opensLabel}.`}
                    </p>
                  </div>
                )}

                {hasOptions && (
                  <div ref={pickerRef} className="mt-7 scroll-mt-28">
                    <VariantPicker
                      product={product}
                      selection={selection}
                      missing={missing}
                      onChange={chooseOptions}
                    />
                  </div>
                )}

                {status && (
                  <p className={`mt-6 font-sans text-[0.72rem] uppercase tracking-luxe ${status.tone}`}>{status.text}</p>
                )}

                {/* Quantity, buy and wishlist on one row */}
                <div ref={buyRowRef} className={`${status ? "mt-3" : "mt-7"} flex items-stretch gap-2`}>
                  {canBuy && (
                    <div className="flex shrink-0 items-center border border-line bg-surface" role="group" aria-label="Quantity">
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                        disabled={quantity <= 1}
                        aria-label="One less"
                        className="h-full w-10 font-sans text-lg text-ink-soft hover:text-ink disabled:opacity-30"
                      >
                        −
                      </button>
                      <span className="w-7 text-center font-sans text-sm text-ink" aria-live="polite">{quantity}</span>
                      <button
                        type="button"
                        onClick={() => setQuantity((q) => Math.min(Math.min(10, unitsLeft || 1), q + 1))}
                        disabled={quantity >= Math.min(10, unitsLeft || 1)}
                        aria-label="One more"
                        className="h-full w-10 font-sans text-lg text-ink-soft hover:text-ink disabled:opacity-30"
                      >
                        +
                      </button>
                    </div>
                  )}
                  {canBuy ? (
                    primaryAction("min-h-[52px] flex-1")
                  ) : showNotify ? (
                    <div className="flex-1">
                      <BackInStockButton
                        productId={product._id}
                        productName={product.name}
                        variantId={selectedVariant?._id || null}
                        variantLabel={selectedVariant ? Object.values(selection).filter(Boolean).join(" / ") : ""}
                        needsVariant={hasOptions && !selectedVariant}
                        isAuthenticated={Boolean(user)}
                      />
                    </div>
                  ) : (
                    <span className="flex min-h-[52px] flex-1 items-center justify-center border border-line font-sans text-[0.72rem] uppercase tracking-luxe text-ink-faint">
                      Sold out
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={wishlistHandler}
                    aria-label={inWishlist ? "In your wishlist" : "Add to wishlist"}
                    aria-pressed={inWishlist}
                    title={inWishlist ? "In your wishlist" : "Add to wishlist"}
                    className="flex min-h-[52px] w-[52px] shrink-0 items-center justify-center border border-line bg-surface text-ink transition-colors hover:border-ink"
                  >
                    {inWishlist ? <FavoriteIcon fontSize="small" className="text-brass" /> : <FavoriteBorderIcon fontSize="small" />}
                  </button>
                </div>

                {canBuy && <DeliveryLine />}

                <Highlights items={product.highlights} />

                <ProductInfo
                  description={cleanText(product.description)}
                  specs={product.specs}
                  productId={product._id}
                />
              </div>
            </div>

            {/* Reviews */}
            <section id="reviews" className="mt-20 scroll-mt-24 sm:mt-24">
              <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
                <div>
                  <p className="eyebrow">What buyers say</p>
                  <h2 className="heading-display mt-3 text-display">Reviews</h2>
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  {user &&
                    user.role === "admin" &&
                    product.reviews &&
                    product.reviews.length > 2 && (
                      <Button
                        variant="contained"
                        onClick={generateSummaryHandler}
                        disabled={summaryLoading}
                        startIcon={<AutoAwesomeIcon />}
                        sx={{
                          backgroundColor: "#A07C4B",
                          textTransform: "uppercase",
                          letterSpacing: "0.14em",
                          fontSize: "0.72rem",
                          "&:hover": { backgroundColor: "#8a6a3f" },
                        }}
                      >
                        {summaryLoading ? "Generating…" : "Generate AI Summary"}
                      </Button>
                    )}
                  {reviewsOn && (
                    <button type="button" onClick={submitReviewToggle} className="btn-outline">
                      {myReview ? "Edit your review" : "Write a review"}
                    </button>
                  )}
                </div>
              </div>

              {reviewCount > 0 && product.aiSummary?.overall && (
                <section className="mb-10 border border-line bg-surface p-6 sm:p-8">
                  <p className="eyebrow flex items-center gap-2">
                    <AutoAwesomeIcon sx={{ fontSize: 14 }} />
                    In short · from {reviewCount} {reviewCount === 1 ? "review" : "reviews"}
                  </p>
                  <p className="mt-3 max-w-3xl font-display text-xl leading-snug text-ink sm:text-2xl">
                    {product.aiSummary.overall}
                  </p>
                  {(product.aiSummary.pros?.length > 0 || product.aiSummary.cons?.length > 0) && (
                    <div className="mt-6 grid gap-6 sm:grid-cols-2">
                      {product.aiSummary.pros?.length > 0 && (
                        <div>
                          <p className="font-sans text-[0.68rem] uppercase tracking-luxe text-success">Buyers like</p>
                          <ul className="mt-2 space-y-1.5">
                            {product.aiSummary.pros.map((pro) => (
                              <li key={pro} className="flex gap-2 font-sans text-sm leading-6 text-ink-soft">
                                <span aria-hidden="true" className="text-success">+</span>
                                {pro}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                      {product.aiSummary.cons?.length > 0 && (
                        <div>
                          <p className="font-sans text-[0.68rem] uppercase tracking-luxe text-danger">Worth knowing</p>
                          <ul className="mt-2 space-y-1.5">
                            {product.aiSummary.cons.map((con) => (
                              <li key={con} className="flex gap-2 font-sans text-sm leading-6 text-ink-soft">
                                <span aria-hidden="true" className="text-danger">−</span>
                                {con}
                              </li>
                            ))}
                          </ul>
                        </div>
                      )}
                    </div>
                  )}
                  <p className="mt-6 font-sans text-[0.68rem] text-ink-faint">Summarised by AI from customer reviews.</p>
                </section>
              )}

              <ReviewsSection reviews={product.reviews} />
            </section>

            <RelatedProducts productId={product._id} />
            <RecentlyViewed product={product} />

            {/* Room for the pinned buy bar on phones */}
            <div aria-hidden="true" className="h-20 lg:hidden" />
          </div>

          {/* Phones: price and Add to bag stay in reach while the main button is off screen */}
          {showBuyBar && canBuy && (
            <div ref={bottomBarRef} className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-surface/95 px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 backdrop-blur lg:hidden">
              <div className="mx-auto flex max-w-xl items-center gap-3">
                <div className="min-w-0 flex-1">
                  <p className="font-display text-xl leading-tight text-ink">{priceText}</p>
                  {priceCaption && <p className="truncate font-sans text-[0.7rem] text-ink-faint">{priceCaption}</p>}
                </div>
                {primaryAction("min-h-[48px] w-[11.5rem] shrink-0 !px-4")}
              </div>
            </div>
          )}

          <ReviewDialog
            open={open}
            onClose={() => setOpen(false)}
            product={product}
            user={user}
            onSubmitted={onReviewPosted}
            initialRating={emailRating}
          />
        </Fragment>
      )}
    </Fragment>
  );
};

export default ProductDetails;

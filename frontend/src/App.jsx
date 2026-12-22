import { Fragment, Suspense, lazy, useEffect, useLayoutEffect } from "react";
import { useSelector } from "react-redux";
import { Route, Routes, useLocation, useNavigationType } from "react-router-dom";

import { loadUser } from "./actions/userAction";
import Home from "./components/Home/Home";
import MainHeader from "./components/layout/Header/MainHeader";
import Footer from "./components/layout/Footer/Footer";
import store from "./store";

import BackendWaker from "./components/layout/Server-Health/BackendWaker";
import ErrorBoundary from "./components/layout/ErrorBoundary";
import Loader from "./components/layout/Loader/Loader";
import ProtectedAdminRoute from "./components/route/ProtectedAdminRoute";
import TwoFactorLogin from "./components/User/TwoFactorLogin";
import DemoBanner from "./components/layout/DemoBanner";
import Maintenance from "./components/layout/Maintenance/Maintenance";
import MaintenanceBanner from "./components/layout/Maintenance/MaintenanceBanner";
import { useFeature } from "./context/FeatureFlagsContext";
import CookieConsent from "./components/layout/CookieConsent";
import { trackPageView } from "./utils/analytics";

// Pages customers can still reach while the shop is closed for maintenance:
// sign-in (so the team can get in) and the payment return pages (so payments
// already in progress complete).
const MAINTENANCE_EXEMPT = ["/login", "/password/", "/payment", "/success"];

/* Route-level code splitting.
   Home, the headers, the footer and the waker stay eager because they are
   needed for the first paint. Everything else — the whole admin panel,
   checkout, auth and the product pages — is fetched on demand, so a shopper
   landing on the homepage no longer downloads the admin bundle. */
const Dashboard = lazy(() => import("./components/Admin/Dashboard"));
const NewProduct = lazy(() => import("./components/Admin/NewProduct"));
const OrderList = lazy(() => import("./components/Admin/OrderList"));
const ProcessOrder = lazy(() => import("./components/Admin/ProcessOrder"));
const ProductList = lazy(() => import("./components/Admin/ProductList"));
const ProductReviews = lazy(() => import("./components/Admin/ProductReviews"));
const RefundList = lazy(() => import("./components/Admin/RefundList"));
const ReturnList = lazy(() => import("./components/Admin/ReturnList"));
const UpdateProduct = lazy(() => import("./components/Admin/UpdateProduct"));
const UpdateUser = lazy(() => import("./components/Admin/UpdateUser"));
const UsersList = lazy(() => import("./components/Admin/UsersList"));
const CreateCoupon = lazy(() => import("./components/Admin/CreateCoupon"));
const CouponList = lazy(() => import("./components/Admin/CouponList"));
const Cart = lazy(() => import("./components/Cart/Cart"));
const ConfirmOrder = lazy(() => import("./components/Cart/ConfirmOrder"));
const OrderSuccess = lazy(() => import("./components/Cart/OrderSuccess"));
const Shipping = lazy(() => import("./components/Cart/Shipping"));
const CheckoutChoice = lazy(() => import("./components/Cart/CheckoutChoice"));
const Payment = lazy(() => import("./components/Cart/Payment"));
const About = lazy(() => import("./components/layout/About/About"));
const Contact = lazy(() => import("./components/layout/Contact/Contact"));
const AdminHeader = lazy(
  () => import("./components/layout/Header/AdminHeader"),
);
const NotFound = lazy(() => import("./components/layout/Not-Found/NotFound"));
const MyOrders = lazy(() => import("./components/Order/MyOrders"));
const OrderDetails = lazy(() => import("./components/Order/OrderDetails"));
const TrackOrder = lazy(() => import("./components/Order/TrackOrder"));
const ProductDetails = lazy(
  () => import("./components/Product/ProductDetails"),
);
const Products = lazy(() => import("./components/Product/Products"));
const Wishlist = lazy(() => import("./components/Product/Wishlist"));
const ForgotPassword = lazy(() => import("./components/User/ForgotPassword"));
const AddressBook = lazy(() => import("./components/User/AddressBook"));
const LoginAndRegister = lazy(
  () => import("./components/User/LoginAndRegister"),
);
const Profile = lazy(() => import("./components/User/Profile"));
const ResetPassword = lazy(() => import("./components/User/ResetPassword"));
const UpdatePassword = lazy(() => import("./components/User/UpdatePassword"));
const UpdateProfile = lazy(() => import("./components/User/UpdateProfile"));
const Membership = lazy(() => import("./components/User/Membership"));
const VerifyEmail = lazy(() => import("./components/User/VerifyEmail"));
const MagicLinkLogin = lazy(() => import("./components/User/MagicLinkLogin"));
const PrivacyPolicy = lazy(() => import("./components/layout/Legal/PrivacyPolicy"));
const TermsAndConditions = lazy(() => import("./components/layout/Legal/TermsAndConditions"));
const ShippingPolicy = lazy(() => import("./components/layout/Legal/ShippingPolicy"));
const RefundPolicy = lazy(() => import("./components/layout/Legal/RefundPolicy"));
const MembershipAnalytics = lazy(() => import("./components/Admin/MembershipAnalytics"));
const FeatureFlags = lazy(() => import("./components/Admin/FeatureFlags"));
const AdminCategories = lazy(() => import("./components/Admin/Categories"));
const AuditLog = lazy(() => import("./components/Admin/AuditLog"));
const CartRecovery = lazy(() => import("./components/Admin/CartRecovery"));
const Inventory = lazy(() => import("./components/Admin/Inventory"));
const SitePerformance = lazy(() => import("./components/Admin/SitePerformance"));
const VerifyInvoice = lazy(() => import("./components/Invoice/VerifyInvoice"));

function App() {
  const { isAuthenticated, authChecked, user } = useSelector((state) => state.user);
  const storefrontOpen = useFeature("storefront");

  const location = useLocation();
  const navigationType = useNavigationType();
  const isAdminRoute = location.pathname.startsWith("/admin");

  useEffect(() => {
    store.dispatch(loadUser());
  }, []);

  // A link to another page opens it at the top, not as far down as the page
  // it was clicked on. Back and Forward (POP) keep their place. Only a change
  // of page counts: filters and tabs change the query string.
  useLayoutEffect(() => {
    if (navigationType !== "POP") window.scrollTo({ top: 0, behavior: "instant" });
  }, [location.pathname]); // eslint-disable-line react-hooks/exhaustive-deps

  // SPA page views for analytics (no-op until the visitor consents).
  useEffect(() => {
    trackPageView(location.pathname + location.search);
  }, [location.pathname, location.search]);

  // Maintenance mode: customers see the maintenance page; signed-in admins
  // (not the demo admin) keep the full site so they can work and reopen it.
  const isStaff = user?.role === "admin" && !user?.isDemo;
  const isExemptPath = MAINTENANCE_EXEMPT.some((path) =>
    location.pathname.startsWith(path),
  );
  if (!storefrontOpen && !isStaff && !isExemptPath) {
    return (
      <BackendWaker>
        {/* Wait for the session check so admins don't flash the page. */}
        {authChecked ? <Maintenance /> : <Loader />}
      </BackendWaker>
    );
  }

  return (
    <Fragment>
      <BackendWaker>
        {!isAdminRoute && <MainHeader />}
        {isAdminRoute && (
          <Suspense fallback={null}>
            <AdminHeader />
          </Suspense>
        )}

        <DemoBanner />
        <MaintenanceBanner />

        <ErrorBoundary>
          <Suspense fallback={<Loader />}>
            <Routes>
              {/* General Routes */}
              <Route path="/" element={<Home />} exact />
              <Route path="/product/:id" element={<ProductDetails />} exact />
              <Route path="/products" element={<Products />} exact />
              <Route path="/products/:keyword" element={<Products />} exact />
              <Route path="/search" element={<Products />} />
              <Route path="/about" element={<About />} exact />
              <Route path="/contact-us" element={<Contact />} exact />
              <Route path="/cart" element={<Cart />} exact />
              {/* Checkout: signed-in shoppers, or guests (useCheckoutAccess guards each step) */}
              <Route path="/checkout" element={<CheckoutChoice />} exact />
              <Route path="/shipping" element={<Shipping />} exact />
              <Route path="/order/confirm" element={<ConfirmOrder />} exact />
              <Route path="/payment" element={<Payment />} exact />
              <Route path="/success" element={<OrderSuccess />} exact />
              <Route path="/track" element={<TrackOrder />} exact />
              <Route path="/track/:id" element={<TrackOrder />} exact />
              <Route path="/privacy" element={<PrivacyPolicy />} />
              <Route path="/terms" element={<TermsAndConditions />} />
              <Route path="/shipping-policy" element={<ShippingPolicy />} />
              <Route path="/refund-policy" element={<RefundPolicy />} />

              {/* Auth Routes */}
              <Route path="/login" element={<LoginAndRegister />} exact />
              <Route path="/login/2fa" element={<TwoFactorLogin />} />
              <Route path="/login/magic/:token" element={<MagicLinkLogin />} />
              <Route path="/verify-email/:token" element={<VerifyEmail />} />
              <Route path="/verify" element={<VerifyInvoice />} />
              <Route path="/verify/:ref" element={<VerifyInvoice />} />
              <Route
                path="/password/forgot"
                element={<ForgotPassword />}
                exact
              />
              <Route
                path="/password/reset/:token"
                element={<ResetPassword />}
                exact
              />

              {/* Authenticated User Routes */}
              {isAuthenticated && (
                <Route path="/account" element={<Profile />} exact />
              )}
              {isAuthenticated && (
                <Route path="/membership" element={<Membership />} exact />
              )}
              {isAuthenticated && (
                <Route path="/account/addresses" element={<AddressBook />} exact />
              )}
              {isAuthenticated && (
                <Route path="/me/update" element={<UpdateProfile />} exact />
              )}
              {isAuthenticated && (
                <Route
                  path="/password/update"
                  element={<UpdatePassword />}
                  exact
                />
              )}
              {isAuthenticated && (
                <Route path="/orders" element={<MyOrders />} exact />
              )}
              {isAuthenticated && (
                <Route path="/order/:id" element={<OrderDetails />} exact />
              )}
              {isAuthenticated && (
                <Route
                  path="/order/:id/return"
                  element={<OrderDetails startReturn />}
                  exact
                />
              )}
              {isAuthenticated && (
                <Route path="/wishlist" element={<Wishlist />} exact />
              )}


              {/* Admin Routes — always registered; ProtectedAdminRoute sends
                  unauthenticated users to /login and non-admins to /. */}
              <Route
                path="/admin/dashboard"
                element={
                  <ProtectedAdminRoute>
                    <Dashboard />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/inventory"
                element={
                  <ProtectedAdminRoute>
                    <Inventory />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/performance"
                element={
                  <ProtectedAdminRoute>
                    <SitePerformance />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/cart-recovery"
                element={
                  <ProtectedAdminRoute>
                    <CartRecovery />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/audit-log"
                element={
                  <ProtectedAdminRoute>
                    <AuditLog />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/categories"
                element={
                  <ProtectedAdminRoute>
                    <AdminCategories />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/features"
                element={
                  <ProtectedAdminRoute>
                    <FeatureFlags />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/memberships"
                element={
                  <ProtectedAdminRoute>
                    <MembershipAnalytics />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/products"
                element={
                  <ProtectedAdminRoute>
                    <ProductList />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/add-product"
                element={
                  <ProtectedAdminRoute>
                    <NewProduct />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/product/:id"
                element={
                  <ProtectedAdminRoute>
                    <UpdateProduct />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/orders"
                element={
                  <ProtectedAdminRoute>
                    <OrderList />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/order/:id"
                element={
                  <ProtectedAdminRoute>
                    <ProcessOrder />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/users"
                element={
                  <ProtectedAdminRoute>
                    <UsersList />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/user/:id"
                element={
                  <ProtectedAdminRoute>
                    <UpdateUser />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/reviews"
                element={
                  <ProtectedAdminRoute>
                    <ProductReviews />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/returns"
                element={
                  <ProtectedAdminRoute>
                    <ReturnList />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/refunds"
                element={
                  <ProtectedAdminRoute>
                    <RefundList />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/coupons"
                element={
                  <ProtectedAdminRoute>
                    <CouponList />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/coupon"
                element={
                  <ProtectedAdminRoute>
                    <CreateCoupon />
                  </ProtectedAdminRoute>
                }
                exact
              />
              <Route
                path="/admin/coupon/:id"
                element={
                  <ProtectedAdminRoute>
                    <CreateCoupon />
                  </ProtectedAdminRoute>
                }
                exact
              />

              {/* Catch-all Not Found Route - MUST BE LAST */}
              {/* Signed-in pages only exist once the session check finishes;
                  until then show a loader, not "page not found". */}
              <Route path="*" element={authChecked ? <NotFound /> : <Loader />} />
            </Routes>
          </Suspense>
        </ErrorBoundary>

        {!isAdminRoute && <Footer />}
        {!isAdminRoute && <CookieConsent />}
      </BackendWaker>
    </Fragment>
  );
}

export default App;

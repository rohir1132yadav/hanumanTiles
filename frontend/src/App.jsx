import { useEffect } from "react";
import { Navigate, Outlet, Route, Routes, useLocation } from "react-router-dom";
import Header from "./components/layout/Header";
import Footer from "./components/layout/Footer";
import FloatingActions from "./components/layout/FloatingActions";
import SideDock from "./components/layout/SideDock";
import HomePage from "./pages/HomePage";
import ProductsPage from "./pages/ProductsPage";
import ProductDetailPage from "./pages/ProductDetailPage";
import CategoriesPage from "./pages/CategoriesPage";
import InspirationPage from "./pages/InspirationPage";
import GalleryPage from "./pages/GalleryPage";
import AboutPage from "./pages/AboutPage";
import ContactPage from "./pages/ContactPage";
import ComparePage from "./pages/ComparePage";
import CalculatorPage from "./pages/CalculatorPage";
import NotFoundPage from "./pages/NotFoundPage";
import Cart from "./pages/Cart";
import Login from "./pages/Login";
import Register from "./pages/Register";
import Admin from "./pages/Admin";

function ScrollToTop() {
  const { pathname, hash } = useLocation();
  useEffect(() => {
    if (!hash) window.scrollTo(0, 0);
  }, [pathname, hash]);
  return null;
}

/** Header, footer and floating buttons shared by every public page. */
function SiteLayout() {
  return (
    <div className="flex min-h-screen flex-col bg-paper">
      <Header />
      <main className="flex-1">
        <Outlet />
      </main>
      <Footer />
      <SideDock />
      <FloatingActions />
    </div>
  );
}

export default function App() {
  return (
    <>
      <ScrollToTop />
      <Routes>
        <Route element={<SiteLayout />}>
          <Route path="/" element={<HomePage />} />
          <Route path="/products" element={<ProductsPage />} />
          <Route path="/products/:id" element={<ProductDetailPage />} />
          <Route path="/categories" element={<CategoriesPage />} />
          <Route path="/inspiration" element={<InspirationPage />} />
          <Route path="/gallery" element={<GalleryPage />} />
          <Route path="/about" element={<AboutPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/compare" element={<ComparePage />} />
          <Route path="/tile-calculator" element={<CalculatorPage />} />
          <Route path="/cart" element={<Cart />} />

          {/* old addresses keep working */}
          <Route path="/home" element={<Navigate to="/" replace />} />
          <Route path="/tiles" element={<Navigate to="/products?section=tiles" replace />} />
          <Route path="/marble" element={<Navigate to="/products?section=marble" replace />} />
          <Route path="/granite" element={<Navigate to="/products?section=granite" replace />} />
          <Route path="/sanitary" element={<Navigate to="/products?section=sanitary" replace />} />

          <Route path="*" element={<NotFoundPage />} />
        </Route>

        {/* pages without the website header/footer */}
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/inventory" element={<Admin />} />
      </Routes>
    </>
  );
}

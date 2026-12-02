import { Link } from "react-router-dom";
import { usePageTitle } from "../utils/usePageTitle";

export default function NotFoundPage() {
  usePageTitle("Page not found");
  return (
    <section className="bg-paper">
      <div className="container-site flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
        <p className="eyebrow">Error 404</p>
        <h1 className="mt-4 font-display text-5xl sm:text-6xl">This page has moved</h1>
        <p className="mt-5 max-w-md text-muted">The page you are looking for does not exist. Try the catalogue or head back home.</p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <Link to="/" className="btn btn-primary">
            Back to home
          </Link>
          <Link to="/products" className="btn btn-outline">
            Browse products
          </Link>
        </div>
      </div>
    </section>
  );
}

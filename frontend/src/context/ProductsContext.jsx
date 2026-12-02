import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { fetchWebsiteProducts } from "../services/products";

const ProductsContext = createContext(null);

/** Loads the website catalogue once and shares it with every page. */
export function ProductsProvider({ children }) {
  const [state, setState] = useState({ products: [], loading: true, error: "" });

  const fetchInto = useCallback(
    () =>
      fetchWebsiteProducts()
        .then((products) => setState({ products, loading: false, error: "" }))
        .catch((err) =>
          setState({
            products: [],
            loading: false,
            error: err?.response?.data?.message || "We could not load products right now. Please try again in a moment.",
          })
        ),
    []
  );

  // "Try again" buttons
  const load = useCallback(() => {
    setState((s) => ({ ...s, loading: true, error: "" }));
    return fetchInto();
  }, [fetchInto]);

  useEffect(() => {
    fetchInto();
  }, [fetchInto]);

  const value = useMemo(() => {
    const byId = new Map(state.products.map((p) => [p.id, p]));
    return { ...state, reload: load, getProduct: (id) => byId.get(String(id)) || null };
  }, [state, load]);

  return <ProductsContext.Provider value={value}>{children}</ProductsContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useProducts() {
  const ctx = useContext(ProductsContext);
  if (!ctx) throw new Error("useProducts must be used within ProductsProvider");
  return ctx;
}

import { Link, useNavigate } from "react-router-dom";
import { Trash2, Minus, Plus, ShoppingBag, ArrowLeft } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { useCart } from "../context/useCart.js";
import { Breadcrumb, EmptyState } from "../components/ui/Basics";
import { sectionLabel } from "../config/catalog";
import { SITE } from "../config/site";
import { openWhatsApp } from "../utils/whatsapp";
import { usePageTitle } from "../utils/usePageTitle";

const rupees = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;

export default function Cart() {
  usePageTitle("Enquiry Cart");
  const { items, removeFromCart, updateQuantity, clearCart, totalItems, totalPrice } = useCart();
  const navigate = useNavigate();
  const unpriced = items.some((i) => !(i.price > 0));

  const placeOrder = () => {
    const lines = items.map((i) => `• ${i.name}${i.size ? ` (${i.size})` : ""} x${i.quantity}${i.price > 0 ? ` = ${rupees(i.price * i.quantity)}` : " (price on request)"}`);
    if (totalPrice > 0) lines.push(`Total${unpriced ? " (priced items)" : ""}: ${rupees(totalPrice)}`);
    openWhatsApp(`Hello ${SITE.name}, I would like to order:\n${lines.join("\n")}\nPlease confirm availability and final price.`);
  };

  return (
    <section className="bg-paper">
      <div className="container-site py-10 lg:py-14">
        <Breadcrumb items={[{ label: "Home", to: "/" }, { label: "Enquiry Cart" }]} />

        {items.length === 0 ? (
          <EmptyState icon={ShoppingBag} className="mt-10" title="Your enquiry cart is empty" text="Add products you like and send the whole list to us on WhatsApp in one message.">
            <Link to="/products" className="btn btn-primary">
              <ArrowLeft size={16} /> Start browsing
            </Link>
          </EmptyState>
        ) : (
          <>
            <div className="mt-6 flex items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-4xl sm:text-5xl">Enquiry cart</h1>
                <p className="mt-2 text-sm text-muted">
                  {totalItems} item{totalItems !== 1 ? "s" : ""}
                </p>
              </div>
              <button type="button" onClick={clearCart} className="flex items-center gap-1.5 text-xs uppercase tracking-[0.14em] text-accent hover:underline">
                <Trash2 size={14} /> Clear all
              </button>
            </div>

            <div className="mt-10 grid gap-10 lg:grid-cols-[1fr_380px]">
              <ul className="divide-y divide-line border-y border-line">
                {items.map((item) => (
                  <li key={`${item.id}-${item.category}`} className="flex gap-4 py-6 sm:gap-6">
                    <Link to={`/products/${item.id}`} className="h-24 w-24 shrink-0 overflow-hidden bg-beige sm:h-28 sm:w-28">
                      <img src={item.img} alt={item.name} className="h-full w-full object-cover" />
                    </Link>
                    <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-center">
                      <div className="min-w-0 flex-1">
                        <p className="text-[0.65rem] uppercase tracking-[0.18em] text-muted">{sectionLabel(item.category)}</p>
                        <Link to={`/products/${item.id}`} className="mt-1 block truncate font-display text-lg text-ink hover:text-accent">
                          {item.name}
                        </Link>
                        {item.size && <p className="text-sm text-muted">{item.size}</p>}
                        <p className="mt-1 text-sm text-ink">{item.price > 0 ? rupees(item.price) : <span className="text-muted">Price on request</span>}</p>
                      </div>
                      <div className="flex items-center justify-between gap-6 sm:justify-end">
                        <div className="flex items-center border border-line bg-white">
                          <button type="button" onClick={() => updateQuantity(item.id, item.category, item.quantity - 1)} className="flex h-10 w-10 items-center justify-center hover:text-accent" aria-label="Decrease quantity">
                            <Minus size={14} />
                          </button>
                          <span className="w-9 text-center text-sm">{item.quantity}</span>
                          <button type="button" onClick={() => updateQuantity(item.id, item.category, item.quantity + 1)} className="flex h-10 w-10 items-center justify-center hover:text-accent" aria-label="Increase quantity">
                            <Plus size={14} />
                          </button>
                        </div>
                        <div className="min-w-[84px] text-right">
                          <p className="font-medium text-ink">{item.price > 0 ? rupees(item.price * item.quantity) : "—"}</p>
                          <button type="button" onClick={() => removeFromCart(item.id, item.category)} className="mt-1 text-xs text-muted hover:text-accent">
                            Remove
                          </button>
                        </div>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>

              <aside className="h-fit bg-white p-8 lg:sticky lg:top-28">
                <h2 className="font-display text-2xl">Summary</h2>
                <dl className="mt-6 space-y-3 text-sm">
                  <div className="flex justify-between text-muted">
                    <dt>
                      Items ({totalItems})
                    </dt>
                    <dd>{rupees(totalPrice)}</dd>
                  </div>
                  <div className="flex justify-between text-muted">
                    <dt>Delivery</dt>
                    <dd>Confirmed on enquiry</dd>
                  </div>
                  <div className="flex justify-between border-t border-line pt-4 font-display text-xl text-ink">
                    <dt>Estimated total</dt>
                    <dd>{rupees(totalPrice)}</dd>
                  </div>
                </dl>
                {unpriced && <p className="mt-3 text-xs text-muted">Some items are priced on request and are not included in the total.</p>}
                <button type="button" onClick={placeOrder} className="btn btn-whatsapp mt-8 w-full">
                  <FaWhatsapp size={17} /> Place order via WhatsApp
                </button>
                <button type="button" onClick={() => navigate("/products")} className="btn btn-outline mt-3 w-full">
                  Continue browsing
                </button>
              </aside>
            </div>
          </>
        )}
      </div>
    </section>
  );
}

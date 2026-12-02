import { Link } from "react-router-dom";
import { ArrowRight } from "lucide-react";
import { Breadcrumb } from "../components/ui/Basics";
import TileCalculator from "../components/product/TileCalculator";
import { usePageTitle } from "../utils/usePageTitle";

export default function CalculatorPage() {
  usePageTitle("Tile Calculator");
  return (
    <section className="bg-paper">
      <div className="container-site py-10 lg:py-14">
        <Breadcrumb items={[{ label: "Home", to: "/" }, { label: "Tile Calculator" }]} />
        <div className="mt-6 grid gap-10 lg:grid-cols-[1fr_1.6fr] lg:gap-16">
          <div>
            <p className="eyebrow">Plan your order</p>
            <h1 className="mt-3 font-display text-4xl leading-tight sm:text-5xl">How many tiles do I need?</h1>
            <p className="mt-5 text-[15px] leading-relaxed text-muted">
              Enter the length and width of your floor or wall, pick a tile size, and we will estimate the number of tiles and boxes — including extra for cutting and
              breakage.
            </p>
            <ul className="mt-8 space-y-3 border-t border-line pt-6 text-sm text-muted">
              <li>• Add 5–8% wastage for simple rooms, 10–15% for diagonal or patterned laying.</li>
              <li>• For walls, measure each wall separately and add them up.</li>
              <li>• Tiles per box are printed on the box — ask us if you are unsure.</li>
            </ul>
            <Link to="/products?section=tiles" className="link-line mt-10 text-ink">
              Browse tiles <ArrowRight size={14} />
            </Link>
          </div>
          <TileCalculator />
        </div>
      </div>
    </section>
  );
}

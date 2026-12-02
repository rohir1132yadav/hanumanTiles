import { Link } from "react-router-dom";

/** Wordmark: HANUMAN in serif, TILES spaced out, with a small red tile. */
export default function Logo({ light = false, className = "" }) {
  return (
    <Link to="/" className={`group flex items-center gap-3 ${className}`} aria-label="Hanuman Tiles — home">
      <span className={`relative block h-9 w-9 shrink-0 ${light ? "bg-paper" : "bg-ink"}`}>
        <span className="absolute right-1 top-1 h-3 w-3 bg-accent transition-transform duration-500 group-hover:rotate-90" />
        <span className={`absolute bottom-0.5 left-1.5 font-display text-2xl leading-none ${light ? "text-ink" : "text-paper"}`}>H</span>
      </span>
      <span className="flex flex-col leading-none">
        <span className={`font-display text-xl tracking-[0.06em] ${light ? "text-white" : "text-ink"}`}>HANUMAN</span>
        <span className={`mt-1 text-[0.6rem] font-medium tracking-[0.5em] ${light ? "text-beige" : "text-accent"}`}>TILES</span>
      </span>
    </Link>
  );
}

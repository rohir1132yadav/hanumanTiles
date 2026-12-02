import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUp, Send, X, Scale } from "lucide-react";
import { FaWhatsapp } from "react-icons/fa";
import { SITE } from "../../config/site";
import { openWhatsApp } from "../../utils/whatsapp";
import { useCompare } from "../../context/CompareContext";

/** WhatsApp chat bubble, back-to-top and the compare tray (call/socials are in SideDock). */
export default function FloatingActions() {
  const [showTop, setShowTop] = useState(false);
  const [chat, setChat] = useState(false);
  const [message, setMessage] = useState("");
  const { ids } = useCompare();

  useEffect(() => {
    const onScroll = () => setShowTop(window.scrollY > 700);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const send = (e) => {
    e.preventDefault();
    openWhatsApp(message.trim() || `Hello ${SITE.name}, I have an enquiry.`);
    setMessage("");
    setChat(false);
  };

  return (
    <>
      {ids.length > 0 && (
        <Link
          to="/compare"
          className="animate-drop fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-2 bg-ink px-5 py-3 text-xs font-medium uppercase tracking-[0.14em] text-white shadow-xl transition hover:bg-accent"
        >
          <Scale size={16} /> Compare ({ids.length})
        </Link>
      )}

      <div className="fixed bottom-5 right-4 z-40 flex flex-col items-end gap-3 sm:right-6">
        {showTop && (
          <button
            type="button"
            onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}
            className="animate-fade-in flex h-11 w-11 items-center justify-center border border-line bg-white text-ink shadow-md transition hover:bg-ink hover:text-white"
            aria-label="Back to top"
          >
            <ArrowUp size={18} />
          </button>
        )}
        <button
          type="button"
          onClick={() => setChat((v) => !v)}
          className="flex h-14 w-14 items-center justify-center rounded-full bg-whatsapp text-white shadow-lg transition hover:scale-105"
          aria-label={chat ? "Close WhatsApp chat" : "Chat on WhatsApp"}
          aria-expanded={chat}
        >
          {chat ? <X size={24} /> : <FaWhatsapp size={28} />}
        </button>
      </div>

      {chat && (
        <div className="animate-drop fixed bottom-24 right-4 z-40 w-[calc(100%-2rem)] max-w-xs bg-white shadow-2xl sm:right-6">
          <div className="flex items-center gap-3 bg-whatsapp px-4 py-3 text-white">
            <FaWhatsapp size={22} />
            <div>
              <p className="text-sm font-medium">{SITE.name}</p>
              <p className="text-xs text-white/80">Chat with us on WhatsApp</p>
            </div>
          </div>
          <div className="space-y-2 bg-beige-soft p-4 text-sm">
            <p className="w-fit max-w-[85%] bg-white px-3 py-2 text-body shadow-sm">Namaste! 🙏</p>
            <p className="w-fit max-w-[85%] bg-white px-3 py-2 text-body shadow-sm">Looking for tiles, marble or sanitary ware? Send us a message.</p>
          </div>
          <form onSubmit={send} className="flex border-t border-line">
            <input
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Type your message…"
              className="min-w-0 flex-1 px-4 py-3 text-sm outline-none"
              aria-label="Message"
            />
            <button type="submit" className="px-4 text-whatsapp hover:text-ink" aria-label="Send on WhatsApp">
              <Send size={18} />
            </button>
          </form>
        </div>
      )}
    </>
  );
}

export default function Contact() {
  return (
    <div id="contact" className="bg-slate-800 text-gray-300 pt-12">

      {/* MAIN FOOTER */}
      <div className="max-w-7xl mx-auto px-6 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-6 gap-10">

{/* 🗺️ GOOGLE MAP SECTION */}
      <div className="max-w-7xl mx-auto px-6 mt-">
        
        <div className="rounded overflow-hidden border border-gray-600">
          <iframe
            src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d871779.0630170222!2d81.70536675!3d26.11022130000001!2m3!1f0!2f0!3f0!3m2!1i1024!2i768!4f13.1!3m3!1m2!1s0x398fe100340fe28f%3A0x888f01ff14d712ff!2sHanuman%20Tiles!5e1!3m2!1sen!2sin!4v1769061356568!5m2!1sen!2sin"
            className="w-full h-40 border-0"
            loading="lazy"
          ></iframe>
        </div>
      </div>
        {/* LEFT - BRAND */}
        <div>
          <h2 className="text-2xl font-bold text-white">
            Hanuman Tiles
          </h2>
          <p className="text-sm mt-1">One Stop Solution</p>

          <p className="mt-4 text-sm">📍 Gyanpur Rd ,Saraiya, bhadohi, Uttar Pradesh</p>
          <p className="text-sm mt-1">📞 +91 9219975438</p>
          <p className="text-sm mt-1">✉️ info@hanumantiles.com</p>
          
        </div>
        

        {/* INFORMATION */}
        <div>
          <h3 className="text-white font-semibold mb-3">INFORMATION</h3>
          <ul className="space-y-2 text-sm">
            <li>Terms & Conditions</li>
            <li>Privacy Policy</li>
            <li>Cancellation & Return</li>
            <li>Damage & Delivery</li>
          </ul>
        </div>

        {/* USEFUL LINKS */}
        <div>
          <h3 className="text-white font-semibold mb-3">USEFUL LINKS</h3>
          <ul className="space-y-2 text-sm">
            <li>About Us</li>
            <li>FAQ</li>
            <li>Contact Us</li>
          </ul>
        </div>

        {/* CATEGORIES */}
        <div>
          <h3 className="text-white font-semibold mb-3">CATEGORIES</h3>
          <ul className="space-y-2 text-sm">
            <li>Wall Tiles</li>
            <li>Floor Tiles</li>
            <li>Bathroom Tiles</li>
            <li>Kitchen Tiles</li>
          </ul>
        </div>

        
        {/* SUBSCRIBE */}
        <div>
          <h3 className="text-white font-semibold mb-3">
            STAY IN TOUCH
          </h3>

          <p className="text-sm mb-3">
            Get monthly updates and offers.
          </p>

          <div className="flex">
            <input
              type="email"
              placeholder="Enter your email"
              className="w-full px-3 py-2 rounded-l bg-gray-200 text-black text-sm outline-none"
            />
            <button className="bg-gray-400 text-black px-4 rounded-r text-sm font-medium">
              SUBSCRIBE
            </button>
          </div>

          <div className="mt-4 flex gap-4 text-xl">
            <span>📘</span>
            <span>📷</span>
            <span>📌</span>
          </div>
        </div>
      </div>

      

      {/* BOTTOM BAR */}
      <div className="border-t border-gray-600 mt-10 py-4 px-6 flex flex-col md:flex-row justify-between items-center text-sm">
        <p>© 2026 Hanuman Tiles - All rights reserved.</p>

        <div className="flex gap-2 mt-3 md:mt-0">
          <span className="bg-white text-black px-2 py-1 rounded text-xs">VISA</span>
          <span className="bg-white text-black px-2 py-1 rounded text-xs">Mastercard</span>
          <span className="bg-white text-black px-2 py-1 rounded text-xs">UPI</span>
          <span className="bg-white text-black px-2 py-1 rounded text-xs">Paytm</span>
        </div>
      </div>
      
    </div>
  );
}
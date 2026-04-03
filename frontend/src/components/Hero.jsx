export default function Hero() {
  return (
    <div className="bg-slate-900 text-white p-10 md:p-20 text-center">
      <h1 className="text-4xl md:text-5xl font-bold text-orange-500">
        Hanuman Tiles
      </h1>
      <p className="mt-4 text-lg">
        Premium Tiles for Home, Office & Bathroom
      </p>

      <div className="mt-8 flex justify-center gap-4">
       <a
        href="https://wa.me/919219975438"
        target="_blank"
        className="bg-green-500 px-6 py-3 rounded text-white font-semibold">WhatsApp Enquiry
      </a>

        <a
          href="tel:+919219975438"
          className="border border-white px-6 py-3 rounded text-white font-semibold">Call Now
        </a>

      </div>
      
    </div>
  );
}

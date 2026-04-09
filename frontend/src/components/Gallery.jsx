import { useEffect, useState } from "react";

export default function Gallery() {
  const slides = [
  {
    img: "/images/tiles/tile1.jpg",
    title: "Premium Tiles",
    desc: "Discover a wide range of premium tiles crafted to elevate every corner of your space. Our collection blends modern aesthetics with long-lasting durability, making it perfect for homes, offices, and commercial environments. With a variety of textures, finishes, and patterns, we ensure that every design reflects elegance, sophistication, and superior quality that stands the test of time."
  },
  {
    img: "/images/tiles/tile2.jpeg",
    title: "Elegant Marble",
    desc: "Experience the timeless beauty of marble with our carefully curated selection of elegant designs. Sourced from trusted suppliers, our marble offers unmatched shine, smooth finish, and natural patterns that bring luxury into your interiors. Ideal for flooring, walls, and countertops, each piece is chosen to create a refined and graceful ambiance in any space."
  },
  {
    img: "/images/tiles/tile3.jpeg",
    title: "Granite Collection",
    desc: "Our granite collection is designed for strength, durability, and natural beauty. Perfect for high-traffic areas, granite provides resistance to wear and tear while maintaining its polished look. Available in a variety of shades and textures, it is an excellent choice for kitchens, floors, and outdoor applications where performance meets style effortlessly."
  },
  {
    img: "/images/tiles/tile4.jpeg",
    title: "Luxury Designs",
    desc: "Transform your interiors with our exclusive luxury tile designs that combine creativity with craftsmanship. From bold patterns to subtle textures, each design is created to make a statement. Whether you prefer contemporary or classic styles, our luxury collection helps you create spaces that feel unique, elegant, and visually captivating."
  },
  {
    img: "/images/tiles/tile5.jpeg",
    title: "Complete Showroom Experience",
    desc: "At our showroom, we offer more than just products—we deliver a complete design experience. Our experts guide you in selecting the perfect materials that match your vision, budget, and space. With a focus on quality, variety, and customer satisfaction, we ensure that every visit helps you move one step closer to your dream interiors."
  }
];
  const [current, setCurrent] = useState(0);

  // 🔥 Auto slide
  useEffect(() => {
    const interval = setInterval(() => {
      setCurrent((prev) => (prev + 1) % slides.length);
    }, 3000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="p-10 bg-slate-50">
      <h2 className="text-4xl font-bold text-center mb-10">
        Our Showroom Gallery
      </h2>

      {/* ✅ MAIN CONTAINER */}
      <div className="flex flex-col md:flex-row h-200 overflow-hidden rounded-xl shadow-lg">

        {/* 🔥 LEFT: IMAGE (75%) */}
        <div className="w-full md:w-3/4 relative overflow-hidden">
          {slides.map((slide, index) => (
            <img
              key={index}
              src={slide.img}
              alt="tile"
              className={`absolute w-full h-full object-cover transition-all duration-700
              ${
                index === current
                  ? "translate-x-0 opacity-100"
                  : "translate-x-full opacity-0"
              }`}
            />
          ))}
        </div>

        {/* 🔥 RIGHT: TEXT (25%) */}
        <div className="w-full md:w-1/4 bg-white p-6 flex flex-col md:flex justify-center">
          <h3 className="text-3xl font-bold mb-3">
            {slides[current].title}
          </h3>
          <p className="text-xl leading-relaxed text-gray-700 ">
            {slides[current].desc}
          </p>
        </div>

      </div>
    </div>
  );
}
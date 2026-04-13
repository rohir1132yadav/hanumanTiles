import { useRef, useEffect } from "react";

const tiles = [
  { name: "Marble Tiles", img: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c" },
  { name: "Wooden Tiles", img: "https://images.unsplash.com/photo-1618220179428-22790b461013" },
  { name: "Vitrified Tiles", img: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c" },
  { name: "Ceramic Tiles", img: "https://images.unsplash.com/photo-1582582494700-1d2f91c5b7f2" },
  { name: "Cool Tiles", img: "https://images.unsplash.com/photo-1505691938895-1758d7feb511" },
  { name: "Large Tiles", img: "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0" },
  { name: "Floor Tiles", img: "https://images.unsplash.com/photo-1615874959474-d609969a20ed" },
];

const loopTiles = [...tiles, ...tiles];

const TileSlider = () => {
  const scrollRef = useRef();
  const intervalRef = useRef(null);

  useEffect(() => {
    const slider = scrollRef.current;
    if (!slider) return;

    intervalRef.current = setInterval(() => {
      slider.scrollLeft += 1;

      if (slider.scrollLeft >= slider.scrollWidth / 2) {
        slider.scrollLeft = 0;
      }
    }, 20);

    return () => {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    };
  }, []);

  const pauseScroll = () => {
    clearInterval(intervalRef.current);
    intervalRef.current = null;
  };

  const resumeScroll = () => {
    const slider = scrollRef.current;
    if (!slider || intervalRef.current) return;

    intervalRef.current = setInterval(() => {
      slider.scrollLeft += 1;

      if (slider.scrollLeft >= slider.scrollWidth / 2) {
        slider.scrollLeft = 0;
      }
    }, 20);
  };

  return (
    <div
      className="relative  bg-gray-100 py-4 px-6"
      onMouseEnter={pauseScroll}
      onMouseLeave={resumeScroll}
    >
      <div ref={scrollRef} className="flex gap-6 overflow-hidden">
        {loopTiles.map((tile, index) => (
          <div key={index} className="min-w-[580px] ">
            <div className="rounded-xl overflow-hidden shadow hover:scale-105 transition duration-300">
              <img src={tile.img} alt={tile.name} className="h-88 w-full object-cover" />
            </div>

            <p className=" text-center mt-2 text-sm font-medium">{tile.name}</p>
          </div>
        ))}
      </div>
    </div>
  );
};

export default TileSlider;

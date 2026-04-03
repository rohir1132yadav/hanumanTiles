export default function Gallery() {
  const images = [
    "/images/tiles/tile1.jpg",
    "/images/tiles/tile2.jpeg",
    "/images/tiles/tile3.jpeg",
    "/images/tiles/tile4.jpeg",
  ];

  return (
    <div id="gallery" className="p-10 bg-slate-50">
      <h2 className="text-3xl font-bold text-center mb-10">
        Our Showroom Gallery
      </h2>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        {images.map((img, index) => (
          <div key={index} className="overflow-hidden rounded shadow">
            <img
              src={img}
              alt="Hanuman Tiles"
              className="w-full h-48 object-cover hover:scale-110 transition"
            />
          </div>
        ))}
      </div>
    </div>
  );
}

export default function Products() {
  const items = ["Floor Tiles", "Bathroom Tiles", "Wall Tiles", "Marble Tiles"];

  return (
    <div id="products" className="p-10 bg-gray-100">
      <h2 className="text-3xl font-bold text-center mb-10">
        Our Tile Categories
      </h2>

      <div className="grid grid-cols-1 md:grid-cols-4 gap-6">
        {items.map((item) => (
          <div
            key={item}
            className="bg-white shadow-lg p-6 rounded text-center hover:scale-105 transition"
          >
            <h3 className="font-bold text-xl text-slate-700">{item}</h3>
            <p className="mt-2 text-gray-500">
              Premium quality tiles for long life
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

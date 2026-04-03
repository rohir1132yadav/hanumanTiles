import ProductCard from "./ProductCard";

const products = [
  // 🟢 DESIGN TILES (Image 3)
  { name: "Emillia Beige Endless", price: 640, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c" },
  { name: "Oryan White", price: 640, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1615874959474-d609969a20ed" },
  { name: "Black Crystal", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1505691938895-1758d7feb511" },
  { name: "Bluroma Statuario Endless", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0" },
  { name: "Brilliant White", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1582582494700-1d2f91c5b7f2" },
  { name: "Gold Mural Endless", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c" },
  { name: "Kama Ocean Endless", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1505691723518-36a5ac3b2d4d" },
  { name: "Paullo Silver Endless", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1618220179428-22790b461013" },
  { name: "Rosaliya Crema", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1505691938895-1758d7feb511" },
  { name: "Selva Onyx Gold", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c" },
  { name: "White Onyx", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1615874959474-d609969a20ed" },
  { name: "Imperan Brown", price: 750, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0" },
  { name: "Imperan Fossil", price: 750, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1582582494700-1d2f91c5b7f2" },
  { name: "Basswood Brown", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1505691938895-1758d7feb511" },
  { name: "Butternut Tawny", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c" },
  { name: "Cemento Slate Ice - Matt", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1618220179428-22790b461013" },
  { name: "Sandy Crema", price: 580, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1505691723518-36a5ac3b2d4d" },
  { name: "Green Venato Statuario", price: 640, size: "600x1200 mm", img: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c" },

  // 🔵 CODE TILES (Image 2 → 2x2 tiles)
  { name: "312 134 A", price: 100, size: "2x2 ft", img: "https://images.unsplash.com/photo-1615874959474-d609969a20ed" },
  { name: "340 133 A", price: 70, size: "2x2 ft", img: "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0" },
  { name: "341 132 A", price: 101, size: "2x2 ft", img: "https://images.unsplash.com/photo-1582582494700-1d2f91c5b7f2" },
  { name: "705 133 A", price: 114, size: "2x2 ft", img: "https://images.unsplash.com/photo-1505691938895-1758d7feb511" },
  { name: "1001 Matt ZX", price: 104, size: "2x2 ft", img: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c" },
  { name: "2222 ZX", price: 100, size: "2x2 ft", img: "https://images.unsplash.com/photo-1618220179428-22790b461013" },
  { name: "2264 ZX", price: 50, size: "2x2 ft", img: "https://images.unsplash.com/photo-1505691723518-36a5ac3b2d4d" },
  { name: "2401 ZX", price: 50, size: "2x2 ft", img: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c" },
  { name: "2406 ZX", price: 66, size: "2x2 ft", img: "https://images.unsplash.com/photo-1615874959474-d609969a20ed" },
  { name: "2407 ZX", price: 50, size: "2x2 ft", img: "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0" },
  { name: "2514 ZX", price: 111, size: "2x2 ft", img: "https://images.unsplash.com/photo-1582582494700-1d2f91c5b7f2" },

  // 🟡 STAIR TILES (Image 1)
  { name: "Tile 43", price: 51, size: "Stair Tile", img: "https://images.unsplash.com/photo-1505691938895-1758d7feb511" },
  { name: "Tile 44", price: 51, size: "Stair Tile", img: "https://images.unsplash.com/photo-1600585154340-be6161a56a0c" },
  { name: "Tile 12", price: 60, size: "Stair Tile", img: "https://images.unsplash.com/photo-1618220179428-22790b461013" },
  { name: "Tile 34", price: 60, size: "Stair Tile", img: "https://images.unsplash.com/photo-1505691723518-36a5ac3b2d4d" },
  { name: "Tile 39", price: 60, size: "Stair Tile", img: "https://images.unsplash.com/photo-1600607687939-ce8a6c25118c" },
  { name: "Tile 08", price: 60, size: "Stair Tile", img: "https://images.unsplash.com/photo-1615874959474-d609969a20ed" },
  { name: "Tile 16", price: 60, size: "Stair Tile", img: "https://images.unsplash.com/photo-1600210492486-724fe5c67fb0" },
  { name: "Tile 09", price: 60, size: "Stair Tile", img: "https://images.unsplash.com/photo-1582582494700-1d2f91c5b7f2" },
];


const ProductGrid = () => {
  return (
    <div className="bg-gray-100 min-h-screen p-4">
      {/* Top */}
      <div className="mb-4">
        <p className="text-sm text-gray-500">Home &gt; Tiles</p>
        <h1 className="text-3xl font-semibold">Tiles</h1>
        <p> Tiles are slowly becoming the most popular choice for floors and walls thanks to their longevity and ease of maintenance. Hanuman Tiles has a large number of tiles available in different materials, designs, colours, shapes, sizes, and finishes.

Available in various different finishes, matte finish and glossy finish tiles are the most popular choices amongst buyers. The home tiles are also available in various sizes, ranging from large 800x1600mm, 800X2400 to small 200x300mm to plank-sized 200x1200mm.</p>
        <p className="text-gray-600 text-sm mt-1">Showing 4209 results</p>
      </div>
    <div className="flex-1">
      <div className="grid grid-cols-3 gap-6">
        {products.map((item, i) => (
          <ProductCard key={i} product={item} />
        ))}
      </div>
    </div>
    </div>
  );
};

export default ProductGrid;

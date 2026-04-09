import ProductCard from "./ProductCard";

const products = [
  {
    name: "Emillia Beige Endless",
    price: 640,
    size: "600x1200 mm",
    img: "/images/tiles/t18.jpeg",
    hoverImg: "/images/tiles/t1818.jpeg"
  },
  {
    name: "Oryan White",
    price: 640,
    size: "600x1200 mm",
    img: "/images/tiles/t4.jpeg",
    hoverImg: "/images/tiles/t44.jpeg"
  },
  {
    name: "Black Crystal",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t1.jpeg",
    hoverImg: "/images/tiles/t11.jpeg"
  },
  {
    name: "Bluroma Statuario Endless",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t24.jpeg",
    hoverImg: "/images/tiles/t2424.jpeg"
  },
  {
    name: "Brilliant White",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t3.jpeg",
    hoverImg: "/images/tiles/t33.jpeg"
  },
  {
    name: "Gold Mural Endless",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t5.jpeg",
    hoverImg: "/images/tiles/t55.jpeg"
  },
  {
    name: "Kama Ocean Endless",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t16.jpeg",
    hoverImg: "/images/tiles/t1616.jpeg"
  },
  {
    name: "Paullo Silver Endless",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t14.jpeg",
    hoverImg: "/images/tiles/t1414.jpeg"
  },
  {
    name: "Rosaliya Crema",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t8.jpeg",
    hoverImg: "/images/tiles/t88.jpeg"
  },
  {
    name: "Selva Onyx Gold",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t7.jpeg",
    hoverImg: "/images/tiles/t77.jpeg"
  },
  {
    name: "White Onyx",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t17.jpeg",
    hoverImg: "/images/tiles/t1717.jpeg"
  },
  {
    name: "Imperan Brown",
    price: 750,
    size: "600x1200 mm",
    img: "/images/tiles/t12.jpeg",
    hoverImg: "/images/tiles/t1212.jpeg"
  },
  {
    name: "Imperan Fossil",
    price: 750,
    size: "600x1200 mm",
    img: "/images/tiles/t21.jpeg",
    hoverImg: "/images/tiles/t2121.jpeg"
  },
  {
    name: "Basswood Brown",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t19.jpeg",
    hoverImg: "/images/tiles/t1919.jpeg"
  },
  {
    name: "Butternut Tawny",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t10.jpeg",
    hoverImg: "/images/tiles/t1010.jpeg"
  },
  {
    name: "Cemento Slate Ice - Matt",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t2.jpeg",
    hoverImg: "/images/tiles/t22.jpeg"
  },
  {
    name: "Sandy Crema",
    price: 580,
    size: "600x1200 mm",
    img: "/images/tiles/t20.jpeg",
    hoverImg: "/images/tiles/t2020.jpeg"
  },
  {
    name: "Green Venato Statuario",
    price: 640,
    size: "600x1200 mm",
    img: "/images/tiles/t6.jpeg",
    hoverImg: "/images/tiles/t66.jpeg"
  },

  // 🔵 2*2 FT TILES
  {
    name: "312 134 A",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t9.jpeg",
    hoverImg: "/images/tiles/2t99.jpeg"
  },
  {
    name: "340 133 A",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t10.jpeg",
    hoverImg: "/images/tiles/2t1010.jpeg"
  },
  {
    name: "341 132 A",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t2.jpeg",
    hoverImg: "/images/tiles/2t22.jpeg"
  },

   {
    name: "705 133 A",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t8.jpeg",
    hoverImg: "/images/tiles/2t88.jpeg"
  },
  {
    name: "1001 Matt ZX",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t1.jpeg",
    hoverImg: "/images/tiles/2t11.jpeg"
  },
  {
    name: "2222 ZX",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t13.jpeg",
    hoverImg: "/images/tiles/2t1313.jpeg"
  },
  {
    name: "2264 ZX",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t7.jpeg",
    hoverImg: "/images/tiles/2t77.jpeg"
  },
  {
    name: "2401 ZX",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t5.jpeg",
    hoverImg: "/images/tiles/2t55.jpeg"
  },
  {
    name: "2406 ZX",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t6.jpeg",
    hoverImg: "/images/tiles/2t66.jpeg"
  },
  {
    name: "2407 ZX",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t14.jpeg",
    hoverImg: "/images/tiles/2t1414.jpeg"
  },
  {
    name: "2514 ZX",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t3.jpeg",
    hoverImg: "/images/tiles/2t33.jpeg"
  },
  {
    name: "LEF Fabrica Creama",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t4.jpeg",
    hoverImg: "/images/tiles/2t44.jpeg"
  },
  {
    name: "LEF Vega Brown",
    price: 500,
    size: "2x2 ft",
    img: "/images/tiles/2t12.jpeg",
    hoverImg: "/images/tiles/2t1212.jpeg"
  },

  // 🟡 STAIR TILES
  {
    name: "Tile 43",
    price: 1200,
    size: "Stair Tile",
    img: "/images/tiles/ts1.jpeg",
    hoverImg: "/images/tiles/ts11.jpeg"
  },
  {
    name: "Tile 44",
    price: 1200,
    size: "Stair Tile",
    img: "/images/tiles/ts7.jpeg",
    hoverImg: "/images/tiles/ts77.jpeg"
  },
  {
    name: "Tile 12",
    price: 1200,
    size: "Stair Tile",
    img: "/images/tiles/ts6.jpeg",
    hoverImg: "/images/tiles/ts66.jpeg"
  },
  {
    name: "Tile 34",
    price: 1200,
    size: "Stair Tile",
    img: "/images/tiles/ts3.jpeg",
    hoverImg: "/images/tiles/ts33.jpeg"
  },
  {
    name: "Tile 39",
    price: 1200,
    size: "Stair Tile",
    img: "/images/tiles/ts2.jpeg",
    hoverImg: "/images/tiles/ts22.jpeg"
  },
  {
    name: "Tile 08",
    price: 1200,
    size: "Stair Tile",
    img: "/images/tiles/ts5.jpeg",
    hoverImg: "/images/tiles/ts55.jpeg"
  },
  {
    name: "Tile 16",
    price: 1200,
    size: "Stair Tile",
    img: "/images/tiles/ts4.jpeg",
    hoverImg: "/images/tiles/ts44.jpeg"
  },
  {
    name: "Tile 09",
    price: 1200,
    size: "Stair Tile",
    img: "/images/tiles/ts8.jpeg",
    hoverImg: "/images/tiles/ts88.jpeg"
  }
];

const ProductGrid = () => {
  return (
    <div className="bg-gray-100 w-full">
      {/* Header */}
      <div className="mb-4">
        <p className="text-sm text-gray-500">Home &gt; Tiles</p>
        <h1 className="text-3xl font-semibold">Tiles</h1>
        <p className="text-sm text-gray-600 mt-2">
          Tiles are becoming popular for floors and walls due to durability and easy maintenance.
        </p>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-3 gap-6">
        {products.map((item, i) => (
          <ProductCard key={i} product={item} />
        ))}
      </div>
    </div>
  );
};

export default ProductGrid;
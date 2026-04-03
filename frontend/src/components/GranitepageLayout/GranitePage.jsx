import React from "react";

/* ================= PRODUCT CARD ================= */
const ProductCard = ({ product }) => {
  return (
    <div className="bg-white rounded-lg shadow hover:shadow-lg transition p-3">
      
      {/* Image */}
      <div className="relative">
        <img
          src={product.img}
          alt={product.name}
          className="w-full h-48 object-cover rounded"
        />
      </div>

      {/* Content */}
      <div className="mt-3">
        <h3 className="font-medium text-sm">{product.name}</h3>

        <p className="text-sm mt-1">
          MRP ₹ {product.price} / Sq.ft
        </p>

        <p className="text-xs text-gray-500 mt-1">
          Size {product.size}
        </p>

        <button className="bg-green-600 text-white w-full mt-3 py-2 rounded hover:bg-green-700">
          Add to cart
        </button>
      </div>
    </div>
  );
};

/* ================= MAIN PAGE ================= */
const GranitePage = () => {

  const products = [
    { name: "Emillia Beige Endless", price: 640, size: "600x1200 mm", img: "/images/granite/g2.jpeg" },
    { name: "Oryan White", price: 640, size: "600x1200 mm", img: "/images/granite/g3.jpeg" },
    { name: "Black Crystal", price: 580, size: "600x1200 mm", img: "/images/granite/g4.jpeg" },
    { name: "Bluroma Statuario Endless", price: 580, size: "600x1200 mm", img: "/images/granite/g5.jpeg" },
    { name: "Brilliant White", price: 580, size: "600x1200 mm", img: "/images/granite/g6.jpeg" },
    { name: "Gold Mural Endless", price: 580, size: "600x1200 mm", img: "/images/granite/g7.jpeg" },
    { name: "Oryan White", price: 640, size: "600x1200 mm", img: "/images/granite/g3.jpeg" },
    { name: "Black Crystal", price: 580, size: "600x1200 mm", img: "/images/granite/g7.jpeg" },
    { name: "Bluroma Statuario Endless", price: 580, size: "600x1200 mm", img: "/images/granite/g8.jpeg" },
    { name: "Brilliant White", price: 580, size: "600x1200 mm", img: "/images/granite/g9.jpeg" },
    { name: "Gold Mural Endless", price: 580, size: "600x1200 mm", img: "/images/granite/g10.jpeg" },
    { name: "Gold Mural Endless", price: 580, size: "600x1200 mm", img: "/images/granite/g11.jpeg" },
    { name: "Oryan White", price: 640, size: "600x1200 mm", img: "/images/granite/g3.jpeg" },
    { name: "Black Crystal", price: 580, size: "600x1200 mm", img: "/images/granite/g12.jpeg" },
    { name: "Bluroma Statuario Endless", price: 580, size: "600x1200 mm", img: "/images/granite/g13.jpeg" },
    { name: "Brilliant White", price: 580, size: "600x1200 mm", img: "/images/granite/g14.jpeg" },
    { name: "Gold Mural Endless", price: 580, size: "600x1200 mm", img: "/images/granite/g15.jpeg" },
  ];

  return (
    <div className="bg-gray-100 min-h-screen p-4">
      
      {/* Top Section */}
      <div className="mb-6">
        <p className="text-sm text-gray-500">Home &gt; Granite</p>
        <h1 className="text-3xl font-semibold">Granite</h1>
        <p className="text-gray-600 text-sm mt-1">
          Showing {products.length} products
        </p>
      </div>

      {/* Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-6">
        {products.map((item, i) => (
          <ProductCard key={i} product={item} />
        ))}
      </div>

    </div>
  );
};

export default GranitePage;
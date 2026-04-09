const ProductCard = ({ product }) => {
  return (
    <div className="bg-white rounded-lg  shadow hover:shadow-lg transition p-3">

      {/* Image Section */}
      <div className="relative overflow-hidden rounded group">

        {/* Main Image */}
        <img
          src={product.img}
          alt={product.name}
          className="w-full h-150 object-cover transition duration-500 group-hover:scale-110 group-hover:opacity-0"
        />

        {/* Hover Image */}
        <img
          src={product.hoverImg || product.img}
          alt={product.name}
          className="w-full h-150 object-cover absolute top-0 left-0 opacity-0 transition duration-500 group-hover:opacity-100 group-hover:scale-110"
        />

      </div>

      {/* Content */}
      <div className="mt-3">
        <h3 className="font-medium text-sm">
          {product.name}
        </h3>

        <p className="text-sm mt-1">
          MRP ₹ {product.price} / Box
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

export default ProductCard;
const ProductCard = ({ product }) => {
  return (
    <div className="bg-white rounded-lg shadow hover:shadow-lg transition p-3">

      {/* Image */}
      <div className="relative">
        <img
          src={product.img}
          alt=""
          className="w-full h-48 object-cover rounded"
        />

        {/* overlay buttons 
        <button className="absolute left-2 bottom-2 bg-white px-2 py-1 text-xs rounded shadow">
          Find Similar
        </button>

        <button className="absolute right-2 bottom-2 bg-gray-200 px-2 py-1 text-xs rounded">
          Try in my room
        </button>
        */}
      </div>

      {/* Content */}
      <div className="mt-3">
        <h3 className="font-medium text-sm">
          {product.name}
        </h3>

        <p className="text-sm mt-1">
          MRP ₹ {product.price} / Sq.ft
        </p>

        <p className="text-xs text-gray-500 mt-1">
          Size {product.size}
        </p>

        {/* Buttons 
        <div className="flex justify-between items-center mt-3">
          <button className="border px-2 py-1 text-xs rounded">
            View in 3D
          </button>

          <span className="text-green-500 text-xs">
            ● Limited Stock
          </span>
        </div>
        */}

        <button className="bg-green-600 text-white w-full mt-3 py-2 rounded hover:bg-green-700">
          Add to cart
        </button>
      </div>
    </div>
  );
};

export default ProductCard;
import { useEffect, useState } from "react";
import API from "../services/api";
export default function Admin() {
  const [products, setProducts] = useState([]);
  const [newProduct, setNewProduct] = useState({
    name: "", price: "", totalQuantity: ""
  });

  const token = localStorage.getItem("token");

  const fetchProducts = () => {
    API.get("/products").then(res => setProducts(res.data));
  };

  useEffect(() => {
    fetchProducts();
  }, []);

  const addProduct = async () => {
    await API.post("/products", newProduct, {
      headers: { Authorization: token }
    });
    fetchProducts();
  };

  const updateStock = async (id, soldQuantity) => {
    await API.put(`/products/${id}`, { soldQuantity }, {
      headers: { Authorization: token }
    });
    fetchProducts();
  };

  return (
    <div>
      <h2>Admin Panel</h2>

      <input placeholder="name" onChange={e => setNewProduct({...newProduct, name: e.target.value})}/>
      <input placeholder="price" onChange={e => setNewProduct({...newProduct, price: e.target.value})}/>
      <input placeholder="quantity" onChange={e => setNewProduct({...newProduct, totalQuantity: e.target.value})}/>
      <button onClick={addProduct}>Add</button>

      {products.map(p => (
        <div key={p._id}>
          <h3>{p.name}</h3>
          <p>Available: {p.availableQuantity}</p>
          <button onClick={() => updateStock(p._id, p.soldQuantity + 1)}>
            Sell 1
          </button>
        </div>
      ))}
    </div>
  );
}
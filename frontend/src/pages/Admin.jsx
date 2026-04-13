import { useEffect, useState } from "react";
import API from "../services/api";

export default function Admin() {
  const [products, setProducts] = useState([]);
  const [pendingUsers, setPendingUsers] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [newTile, setNewTile] = useState({
    name: "",
    brand: "",
    type: "Ceramic",
    size: "600x600",
    pricePerPiece: "",
    totalQuantity: "",
  });
  const [stockChanges, setStockChanges] = useState({});
  const [priceChanges, setPriceChanges] = useState({});

  const filteredProducts = products.filter((p) =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const fetchProducts = async () => {
    try {
      const res = await API.get("/products");
      setProducts(res.data || []);
    } catch (error) {
      alert(error?.response?.data?.message || "Failed to load products");
    }
  };

  const fetchPendingRequests = async () => {
    try {
      const res = await API.get("/user/admin/pending");
      setPendingUsers(res?.data?.data || []);
    } catch {
      setPendingUsers([]);
    }
  };

  useEffect(() => {
    const initializeAdminPage = async () => {
      await Promise.all([fetchProducts(), fetchPendingRequests()]);
    };

    initializeAdminPage();
  }, []);

  const addTile = async (e) => {
    e.preventDefault();
    try {
      const res = await API.post("/products", {
        ...newTile,
        pricePerPiece: Number(newTile.pricePerPiece),
        totalQuantity: Number(newTile.totalQuantity),
      });
      alert(res?.data?.message || "Tile added successfully");
      setNewTile({
        name: "",
        brand: "",
        type: "Ceramic",
        size: "600x600",
        pricePerPiece: "",
        totalQuantity: "",
      });
      fetchProducts();
    } catch (error) {
      alert(error?.response?.data?.message || "Failed to add tile");
    }
  };

  const updateStock = async (id, quantityChange) => {
    try {
      const res = await API.put(`/products/${id}/stock`, { quantityChange });
      alert(res?.data?.message || "Stock updated");
      setStockChanges((prev) => ({ ...prev, [id]: "" }));
      fetchProducts();
    } catch (error) {
      alert(error?.response?.data?.message || "Failed to update stock");
    }
  };

  const updatePrice = async (id, nextPrice) => {
    try {
      const price = Number(nextPrice);
      if (!Number.isFinite(price) || price < 0) {
        alert("Enter valid price");
        return;
      }

      const res = await API.put(`/products/${id}/price`, {
        pricePerPiece: price,
      });
      alert(res?.data?.message || "Price updated");
      setPriceChanges((prev) => ({ ...prev, [id]: "" }));
      fetchProducts();
    } catch (error) {
      alert(error?.response?.data?.message || "Failed to update price");
    }
  };

  const approveUser = async (id) => {
    try {
      const res = await API.post(`/user/admin/approve/${id}`);
      alert(res?.data?.message || "Approved");
      fetchPendingRequests();
    } catch (error) {
      alert(error?.response?.data?.message || "Failed to approve");
    }
  };

  const rejectUser = async (id) => {
    try {
      const res = await API.post(`/user/admin/reject/${id}`);
      alert(res?.data?.message || "Rejected");
      fetchPendingRequests();
    } catch (error) {
      alert(error?.response?.data?.message || "Failed to reject");
    }
  };

  return (
    <div className="min-h-screen bg-slate-100 p-4 sm:p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="bg-white rounded-2xl shadow p-6">
          <h1 className="text-2xl font-bold mb-2">Tiles Stock Management</h1>
          <p className="text-slate-600 mb-5">Add tiles, track stock, and update quantities.</p>

          <div className="flex flex-col sm:flex-row gap-3 mb-4 sm:items-center sm:justify-between">
            <input
              type="text"
              placeholder="Search tile by name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full sm:max-w-sm rounded-lg border border-slate-300 px-3 py-2"
            />
            <p className="text-sm font-medium text-slate-700">
              Showing {filteredProducts.length} of {products.length} tiles
            </p>
          </div>

          <form onSubmit={addTile} className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-6">
            <input
              placeholder="Tile name"
              value={newTile.name}
              onChange={(e) => setNewTile({ ...newTile, name: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
            <input
              placeholder="Brand"
              value={newTile.brand}
              onChange={(e) => setNewTile({ ...newTile, brand: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
            <select
              value={newTile.type}
              onChange={(e) => setNewTile({ ...newTile, type: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 bg-white"
            >
              <option value="Ceramic">Ceramic</option>
              <option value="Vitrified">Vitrified</option>
              <option value="Porcelain">Porcelain</option>
            </select>
            <input
              placeholder="Size (e.g. 600x600)"
              value={newTile.size}
              onChange={(e) => setNewTile({ ...newTile, size: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
            <input
              type="number"
              min="0"
              placeholder="Price per piece"
              value={newTile.pricePerPiece}
              onChange={(e) => setNewTile({ ...newTile, pricePerPiece: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
            <input
              type="number"
              min="0"
              placeholder="Initial quantity"
              value={newTile.totalQuantity}
              onChange={(e) => setNewTile({ ...newTile, totalQuantity: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
            <button
              type="submit"
              className="md:col-span-3 bg-emerald-600 text-white rounded-lg py-2 font-semibold hover:bg-emerald-700"
            >
              Add Tile
            </button>
          </form>

          <div className="space-y-3">
            {filteredProducts.map((p) => (
              <div key={p._id} className="border border-slate-200 rounded-xl p-4">
                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                  <div>
                    <p className="font-semibold text-slate-900">{p.name}</p>
                    <p className="text-sm text-slate-600">
                      {p.brand} | {p.type} | {p.size}
                    </p>
                    <p className="text-sm text-slate-700">Price: Rs. {p.pricePerPiece}</p>
                    <p className="text-sm font-medium text-slate-900">
                      Available: {p.availableQuantity}
                    </p>
                  </div>

                  <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      updateStock(
                        p._id,
                        -Math.abs(Number(stockChanges[p._id] || 1))
                      )
                    }
                    className="px-3 py-2 rounded-lg bg-rose-600 text-white hover:bg-rose-700"
                  >
                    Sell Qty
                  </button>
                    <input
                      type="number"
                      placeholder="Qty"
                      className="w-20 rounded-lg border border-slate-300 px-2 py-2"
                      value={stockChanges[p._id] || ""}
                      onChange={(e) =>
                        setStockChanges((prev) => ({ ...prev, [p._id]: e.target.value }))
                      }
                    />
                    <button
                      type="button"
                      onClick={() => updateStock(p._id, Number(stockChanges[p._id] || 0))}
                      className="px-3 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700"
                    >
                      Add Qty
                    </button>
                  </div>
                </div>

                <div className="mt-3 flex items-center gap-2">
                  <input
                    type="number"
                    min="0"
                    placeholder="New price"
                    className="w-28 rounded-lg border border-slate-300 px-2 py-2"
                    value={priceChanges[p._id] || ""}
                    onChange={(e) =>
                      setPriceChanges((prev) => ({ ...prev, [p._id]: e.target.value }))
                    }
                  />
                  <button
                    type="button"
                    onClick={() =>
                      updatePrice(
                        p._id,
                        priceChanges[p._id] !== undefined && priceChanges[p._id] !== ""
                          ? priceChanges[p._id]
                          : p.pricePerPiece
                      )
                    }
                    className="px-3 py-2 rounded-lg bg-amber-600 text-white hover:bg-amber-700"
                  >
                    Update Price
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="bg-white rounded-2xl shadow p-6">
          <h2 className="text-xl font-bold mb-2">Pending Admin Requests</h2>
          <p className="text-slate-600 mb-5">Approve or reject admin access requests.</p>

          {pendingUsers.length === 0 && <p className="text-slate-500">No pending requests.</p>}

          <div className="space-y-3">
            {pendingUsers.map((user) => (
              <div
                key={user._id}
                className="border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3"
              >
                <div>
                  <p className="font-semibold text-slate-900">{user.name}</p>
                  <p className="text-sm text-slate-600">{user.email}</p>
                </div>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => approveUser(user._id)}
                    className="px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700"
                  >
                    Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => rejectUser(user._id)}
                    className="px-4 py-2 rounded-lg bg-rose-600 text-white hover:bg-rose-700"
                  >
                    Reject
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

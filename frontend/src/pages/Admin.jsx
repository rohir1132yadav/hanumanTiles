import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import API from "../services/api";

function Spinner() {
  return (
    <div className="flex justify-center py-12">
      <div className="w-8 h-8 border-4 border-emerald-500 border-t-transparent rounded-full animate-spin" />
    </div>
  );
}

export default function Admin() {
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [pendingUsers, setPendingUsers] = useState([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [loadingProducts, setLoadingProducts] = useState(true);
  const [loadingUsers, setLoadingUsers] = useState(true);
  const [newTile, setNewTile] = useState({
    name: "",
    brand: "",
    type: "Ceramic",
    size: "600x600",
    finish: "Glossy",
    color: "",
    pricePerPiece: "",
    totalQuantity: "",
    image: null,
  });
  const [stockChanges, setStockChanges] = useState({});
  const [priceChanges, setPriceChanges] = useState({});

  const [actionLoading, setActionLoading] = useState({});

  const filteredProducts = products.filter((p) =>
    p.name.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const fetchProducts = async () => {
    setLoadingProducts(true);
    try {
      const res = await API.get("/products");
      // ERP products are managed in the ERP at /erp, not on this page.
      setProducts((res.data || []).filter((p) => p.source !== "erp"));
    } catch (error) {
      alert(error?.response?.data?.message || "Failed to load products");
    } finally {
      setLoadingProducts(false);
    }
  };

  const fetchPendingRequests = async () => {
    setLoadingUsers(true);
    try {
      const res = await API.get("/user/admin/pending");
      setPendingUsers(res?.data?.data || []);
    } catch {
      setPendingUsers([]);
    } finally {
      setLoadingUsers(false);
    }
  };

  useEffect(() => {
    if (localStorage.getItem("role") !== "admin") {
      navigate("/login", { replace: true });
      return;
    }

    const initializeAdminPage = async () => {
      await Promise.all([fetchProducts(), fetchPendingRequests()]);
    };

    initializeAdminPage();
  }, [navigate]);

  const withActionLoading = (id, fn) => async () => {
    setActionLoading((prev) => ({ ...prev, [id]: true }));
    try {
      await fn();
    } finally {
      setActionLoading((prev) => ({ ...prev, [id]: false }));
    }
  };

  const addTile = async (e) => {
    e.preventDefault();
    try {
      const formData = new FormData();
      formData.append("name", newTile.name);
      formData.append("brand", newTile.brand);
      formData.append("type", newTile.type);
      formData.append("size", newTile.size);
      formData.append("finish", newTile.finish);
      formData.append("color", newTile.color);
      formData.append("pricePerPiece", Number(newTile.pricePerPiece));
      formData.append("totalQuantity", Number(newTile.totalQuantity));
      if (newTile.image) {
        formData.append("image", newTile.image);
      }

      const res = await API.post("/products", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      alert(res?.data?.message || "Tile added successfully");
      setNewTile({
        name: "",
        brand: "",
        type: "Ceramic",
        size: "600x600",
        finish: "Glossy",
        color: "",
        pricePerPiece: "",
        totalQuantity: "",
        image: null,
      });
      e.target.reset();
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
          <h1 className="text-2xl font-bold mb-2">Inventory Management</h1>
          <p className="text-slate-600 mb-5">Add tiles, track stock, and update prices.</p>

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
            <select
              value={newTile.finish}
              onChange={(e) => setNewTile({ ...newTile, finish: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2 bg-white"
            >
              <option value="Glossy">Glossy</option>
              <option value="Matte">Matte</option>
              <option value="Rustic">Rustic</option>
            </select>
            <input
              placeholder="Size (e.g. 600x600)"
              value={newTile.size}
              onChange={(e) => setNewTile({ ...newTile, size: e.target.value })}
              className="rounded-lg border border-slate-300 px-3 py-2"
            />
            <input
              placeholder="Color"
              value={newTile.color}
              onChange={(e) => setNewTile({ ...newTile, color: e.target.value })}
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
            <input
              type="file"
              accept="image/*"
              required
              onChange={(e) => setNewTile({ ...newTile, image: e.target.files?.[0] || null })}
              className="rounded-lg border border-slate-300 px-3 py-2 bg-white"
            />
            <button
              type="submit"
              className="md:col-span-3 bg-emerald-600 text-white rounded-lg py-2 font-semibold hover:bg-emerald-700"
            >
              Add Tile
            </button>
          </form>

          {loadingProducts ? (
            <Spinner />
          ) : (
            <div className="space-y-3">
              {filteredProducts.map((p) => (
                <div key={p._id} className="border border-slate-200 rounded-xl p-4">
                  <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                    <div className="flex gap-3">
                      {p.imageUrl && (
                        <img
                          src={p.imageUrl}
                          alt={p.name}
                          className="h-20 w-20 rounded-lg object-cover border border-slate-200"
                        />
                      )}
                      <div>
                        <p className="font-semibold text-slate-900">{p.name}</p>
                      <p className="text-sm text-slate-600">
                        {p.brand} | {p.type} | {p.size}
                      </p>
                        {(p.finish || p.color) && (
                          <p className="text-sm text-slate-600">
                            {[p.finish, p.color].filter(Boolean).join(" | ")}
                          </p>
                        )}
                      <p className="text-sm text-slate-700">Price: Rs. {p.pricePerPiece}</p>
                      <p className="text-sm font-medium text-slate-900">
                        Available: {p.availableQuantity}
                      </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={withActionLoading(`sell-${p._id}`, () =>
                        updateStock(
                          p._id,
                          -Math.abs(Number(stockChanges[p._id] || 1))
                        )
                      )}
                      disabled={actionLoading[`sell-${p._id}`]}
                      className="px-3 py-2 rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {actionLoading[`sell-${p._id}`] ? "..." : "Sell Qty"}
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
                        onClick={withActionLoading(`add-${p._id}`, () => updateStock(p._id, Number(stockChanges[p._id] || 0)))}
                        disabled={actionLoading[`add-${p._id}`]}
                        className="px-3 py-2 rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed"
                      >
                        {actionLoading[`add-${p._id}`] ? "..." : "Add Qty"}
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
                      onClick={withActionLoading(`price-${p._id}`, () =>
                        updatePrice(
                          p._id,
                          priceChanges[p._id] !== undefined && priceChanges[p._id] !== ""
                            ? priceChanges[p._id]
                            : p.pricePerPiece
                        )
                      )}
                      disabled={actionLoading[`price-${p._id}`]}
                      className="px-3 py-2 rounded-lg bg-amber-600 text-white hover:bg-amber-700 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {actionLoading[`price-${p._id}`] ? "..." : "Update Price"}
                    </button>
                  </div>
                </div>
              ))}
              {filteredProducts.length === 0 && (
                <p className="text-slate-500 text-center py-6">No products found.</p>
              )}
            </div>
          )}
        </div>

        <div className="bg-white rounded-2xl shadow p-6">
          <h2 className="text-xl font-bold mb-2">Pending Admin Requests</h2>
          <p className="text-slate-600 mb-5">Approve or reject admin access requests.</p>

          {loadingUsers ? (
            <Spinner />
          ) : pendingUsers.length === 0 ? (
            <p className="text-slate-500">No pending requests.</p>
          ) : (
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
                      onClick={withActionLoading(`approve-${user._id}`, () => approveUser(user._id))}
                      disabled={actionLoading[`approve-${user._id}`]}
                      className="px-4 py-2 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {actionLoading[`approve-${user._id}`] ? "..." : "Approve"}
                    </button>
                    <button
                      type="button"
                      onClick={withActionLoading(`reject-${user._id}`, () => rejectUser(user._id))}
                      disabled={actionLoading[`reject-${user._id}`]}
                      className="px-4 py-2 rounded-lg bg-rose-600 text-white hover:bg-rose-700 disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                      {actionLoading[`reject-${user._id}`] ? "..." : "Reject"}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

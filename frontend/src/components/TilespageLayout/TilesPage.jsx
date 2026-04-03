import Sidebar from "./Sidebar";
import ProductGrid from "./ProductGrid";

const TilesPage = () => {
  return (
    <div>

      {/* Layout */}
      <div className="flex gap-6">
        <Sidebar />
        <ProductGrid />
      </div>
    </div>
  );
};

export default TilesPage;

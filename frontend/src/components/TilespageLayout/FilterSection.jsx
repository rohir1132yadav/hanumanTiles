import { useState } from "react";

const FilterSection = ({ title, options }) => {
  const [showAll, setShowAll] = useState(false);

  const visibleOptions = showAll ? options : options.slice(0, 3);

  return (
    <div className="bg-white rounded-lg shadow mb-4 overflow-hidden">
      
      {/* Header */}
      <div className="bg-gray-200 text-center py-2 font-medium">
        {title}
      </div>

      {/* Options */}
      <div className="p-3">
        {visibleOptions.map((opt, i) => (
          <label key={i} className="flex items-center gap-2 mb-2 text-sm">
            <input type="checkbox" className="accent-green-600" />
            {opt}
          </label>
        ))}

        {/* Toggle Button */}
        {options.length > 3 && (
          <button
            onClick={() => setShowAll(!showAll)}
            className="text-blue-500 text-sm mt-1"
          >
            {showAll ? "Load Less" : "Load More"}
          </button>
        )}
      </div>
    </div>
  );
};

export default FilterSection;
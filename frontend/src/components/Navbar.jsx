import { Link } from "react-router-dom";
import { useNavigate } from "react-router-dom";
import {
  Search,
  Phone,
  ShoppingCart,
  User,
  Store,
  Download,
  Globe
} from "lucide-react";


export default function Navbar() {
  const navigate = useNavigate(); 
  const items = [
    "All Tiles",
    "Floor Tiles",
    "Wall Tiles",
    "Bathroom Tiles",
    "Kitchen Tiles",
    "Room Tiles",
    "Marble Tiles",
    "Vitrified Tiles",
    "Ceramic Tiles",
    "Flexi Tiles",
    "Subway Tiles",
    "Design Ideas",
    "Blog",
    "More",
  ];
  return (
    <div className="w-full sticky top-0 z-50">

      {/* 🔥 TOP BAR */}
      <div className="bg-black text-white px-4 md:px-8 py-3 flex items-center justify-between gap-4">

        {/* LOGO */}
        <div className="flex items-center gap-2 text-lg md:text-xl font-bold whitespace-nowrap">
          <span className="text-yellow-400">H</span>
          <span>Hanuman Tiles</span>
        </div>

        {/* SEARCH */}
        <div className="hidden md:flex flex-1 justify-center">
          <div className="flex items-center bg-white rounded-md px-3 py-2 w-full max-w-xl">
            <input
              type="text"
              placeholder="Search for tiles..."
              className="w-full outline-none text-black"
            />
            <Search className="text-green-600" size={20} />
          </div>
        </div>

        {/* RIGHT SIDE */}
        <div className="flex items-center gap-4 md:gap-6 text-sm whitespace-nowrap">

          {/* Phone */}
          <div className="hidden md:flex items-center gap-2">
            <Phone size={18} />
            <span>+91 9219975438</span>
          </div>

          {/* Language */}
          <div className="hidden md:flex items-center gap-1 cursor-pointer hover:text-orange-400">
            <Globe size={18} />
            <span>EN</span>
          </div>

          

          {/* Stores */}
          <div className="hidden md:flex items-center gap-2 cursor-pointer hover:text-orange-400">
            <Store size={18} />
            <span>Stores</span>
          </div>

          {/* Catalogue */}
          <div className="hidden md:flex items-center gap-2 cursor-pointer hover:text-orange-400">
            <Download size={18} />
            <span>Catalogue</span>
          </div>

          {/* Cart */}
          <div className="relative flex items-center gap-2 cursor-pointer hover:text-orange-400">
            <ShoppingCart size={22} />
            
            {/* Badge */}
            <span className="absolute -top-2 -right-2 bg-yellow-400 text-black text-xs px-1 rounded-full">
              0
            </span>

            <span className="hidden md:block ">Cart</span>

            
          </div>
          {/* Profile */}
          <div className="flex items-center gap-1 cursor-pointer hover:text-orange-400"
          onClick={() => {
            const role = localStorage.getItem("role");

           if (role === "admin") navigate("/admin");
           else if (role === "user") navigate("/");
           else navigate("/login");
           }}
          >
            <User size={20} />
          </div>

        </div>
      </div>

      {/* 🔥 MOBILE SEARCH */}
      <div className="md:hidden bg-black px-4 pb-3">
        <div className="flex items-center bg-white rounded-md px-3 py-2">
          <input
            type="text"
            placeholder="Search for tiles..."
            className="w-full outline-none text-black"
          />
          <Search className="text-green-600" size={20} />
        </div>
      </div>


      <div className="bg-[#2d2d2d] text-white px-6 py-3">
      <div className="flex gap-6 overflow-x-auto whitespace-nowrap scrollbar-hide">
        {items.map((item, index) => (
          <span
            key={index}
            className="cursor-pointer hover:text-yellow-400 text-sm"
          >
            {item}
          </span>
        ))}
      </div>
    </div>
  


    </div>
  );
}
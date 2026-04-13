import { Routes, Route, useLocation } from "react-router-dom";
import Navbar from "./components/Navbar";
import CategoryBar from "./components/TileSlider";
import Collection from "./components/Collection";
import TilesPage from "./components/TilespageLayout/TilesPage";
import Contact from "./components/Contact";
import MarblePage from "./components/MarblepageLayout/MarblePage";
import GranitePage from "./components/GranitepageLayout/GranitePage";
import SanitaryPage from "./components/SanitaryWareLayout/SanitaryPage";
import Gallery from "./components/Gallery";
import ChatPopup from "./components/ChatPopup";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Admin from "./pages/Admin";
import Register from "./pages/Register";

function App() {
  const location = useLocation();
  const path = location.pathname.toLowerCase();
  const isAuthPage = path === "/login" || path === "/register";
  const isAdminPage = path === "/admin";

  return (
    <>
      {!isAuthPage && !isAdminPage && <Navbar />}
      {!isAuthPage && !isAdminPage && <CategoryBar />}

      <Routes>
        <Route path="/" element={<Collection />} />
        <Route path="/tiles" element={<TilesPage />} />
        <Route path="/marble" element={<MarblePage />} />
        <Route path="/granite" element={<GranitePage />} />
        <Route path="/sanitary" element={<SanitaryPage />} />
        <Route path="/register" element={<Register />} />
        <Route path="/Register" element={<Register />} />
        <Route path="/login" element={<Login />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/home" element={<Home />} />
        <Route path="/Home" element={<Home />} />
      </Routes>

      {!isAuthPage && !isAdminPage && <Gallery />}
      {!isAuthPage && !isAdminPage && <Contact />}
      {!isAuthPage && !isAdminPage && <ChatPopup />}
    </>
  );
}

export default App;

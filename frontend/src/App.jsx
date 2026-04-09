import { Routes, Route } from "react-router-dom";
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
  return (
    <>
      
      <Routes>
        <Route path="/" element={<Navbar />} />
        <Route path="/Register" element={<Register />} />
        
        <Route path="/login" element={<Login />} />
        <Route path="/admin" element={<Admin />} />
        <Route path="/Home" element={<Home />} />
      </Routes>
      <CategoryBar />

      <Routes>
        {/* Home Page */}
        <Route path="/" element={<Collection />} />

        <Route path="/tiles" element={<TilesPage />} />
        <Route path="/marble" element={<MarblePage />} />
        <Route path="/granite" element={<GranitePage />} />
        <Route path="/sanitary" element={<SanitaryPage />} />
      </Routes>
      <Gallery />
      <Contact />
      <ChatPopup />
    </>
  );
}

export default App;



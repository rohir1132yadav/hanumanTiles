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

function App() {
  return (
    <>
      <Navbar />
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
      
    </>
  );
}

export default App;



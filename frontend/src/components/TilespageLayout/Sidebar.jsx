import FilterSection from "./FilterSection";

const Sidebar = () => {
  return (
    <div className="w-[260px]">

      <FilterSection
        title="Tile Area"
        options={[
          "Bathroom Tiles",
          "Kitchen Tiles",
          "Living Room Tiles",
          "Bedroom Tiles",
          "Parking Tiles",
          "Stair Tiles",
          "Commercial Tiles",
          "Office Tiles",
          "Hospital Tiles",
          "Terrace Tiles",
        ]}
      />

      <FilterSection
        title="Wall/Floor"
        options={["Walls", "Floors"]}
      />

      <FilterSection
        title="Color"
        options={["Aqua" , "Grey","Silver" , "Brown", "Beige" ,"White", "Black" ,"Cream" , "Blue" , "Green" ,"Yellow" , "Red" , "Pink" , "Violet" ,"Purple" , "Orange" ,"Ivory","Multicolor"]}
      />

      <FilterSection
        title="Tile Finish"
        options={[
          "Glossy",
          "Matte",
          "Carving ",
          "Anti - Skid ",
          "Anti Viral ",
          "Super Glossy",
          "Rocker/Reactive/Glint",
          "Satin Matt",
          "Decor",
          "Metallic",
          "High Gloss",
          "Sugar / Lapato",
        ]}
      />


      <FilterSection
        title="Material"
        options={[
          "Ceramin",
          "Porcelain",
          "Vetrified",
        ]}
      />

       <FilterSection
        title="Size"
        options={[
          "300mm x 300mm",
          "300mm x 450mm",
          "450mm x 450mm",
          "300mm x 600mm",
          "600mm x 600mm",
          "600mm x 1200mm",
          
          "1200mm x 1200mm",
        ]}
      />

      

      

    </div>
  );
};

export default Sidebar;
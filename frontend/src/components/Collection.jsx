import { useNavigate } from "react-router-dom";

export default function Collection() {
  const navigate = useNavigate();

  const features = [
    {
      title: "Tiles",
      desc: "We sell only trusted brands with premium finish.",
      img: "/images/tiles/tile1.jpg",
      link: "/tiles",
    },
    {
      title: "Marble",
      desc: "Direct from suppliers with unbeatable pricing.",
      img: "/images/marble/m1.png",
      link: "/marble",
    },
    {
      title: "Granite",
      desc: "Strong and durable natural stone solutions.",
      img: "/images/granite/g1.png",
      link: "/granite",
    },
    {
      title: "Sanitary Ware",
      desc: "Modern bathroom fittings and accessories.",
      img: "/images/sanitaryWare/s1.png",
      link: "/sanitary",
    },
  ];

  return (
    <div className="p-10 bg-gray-100 ">
      <h2 className="text-3xl  font-semibold text-center mb-8">
        Our Products
      </h2>

      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4   gap-6">
        {features.map((item, i) => (
          <div
            key={i}
            onClick={() => navigate(item.link)}
            className="bg-white rounded-xl shadow hover:shadow-xl transition overflow-hidden group cursor-pointer"
          >
            <div className="overflow-hidden ">
              <img
                src={item.img}
                alt={item.title}
                className="w-full h-90 object-cover group-hover:scale-110 transition duration-300"
              />
            </div>

            <div className="p-4 text-center">
              <h3 className="font-semibold text-lg">{item.title}</h3>
              <p className="text-gray-600 text-sm mt-1">
                {item.desc}
              </p>
            </div>
          </div>
        ))}
      </div>
      
    </div>
  );
}
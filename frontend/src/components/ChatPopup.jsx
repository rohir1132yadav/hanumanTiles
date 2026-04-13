import { useState, useEffect } from "react";

const autoMessages = [
  "Hi there",
  "Need help?",
  "Looking for tiles?",
  "Do you need assistance?",
];

export default function ChatPopup() {
  const [showMessage, setShowMessage] = useState(false);
  const [openChat, setOpenChat] = useState(false);
  const [input, setInput] = useState("");
  const [currentMsg, setCurrentMsg] = useState(0);

  const [messages, setMessages] = useState([
    { text: "Hello", sender: "bot" },
    { text: "How can we help you?", sender: "bot" },
  ]);

  useEffect(() => {
    const timer = setTimeout(() => {
      setShowMessage(true);
    }, 2000);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    if (!showMessage) return;

    const interval = setInterval(() => {
      setCurrentMsg((prev) => (prev + 1) % autoMessages.length);
    }, 3000);

    return () => clearInterval(interval);
  }, [showMessage]);

  const sendMessage = () => {
    if (input.trim() === "") return;

    setMessages((prev) => [...prev, { text: input, sender: "user" }]);

    const phone = "919219975438";
    const text = encodeURIComponent(input);

    window.open(`https://wa.me/${phone}?text=${text}`, "_blank");

    setInput("");
  };

  return (
    <>
      <div className="fixed bottom-5 right-5 z-50">
        <button
          onClick={() => {
            setOpenChat(!openChat);
            setShowMessage(false);
          }}
          className="bg-green-600 text-white p-4 rounded-full shadow-lg hover:scale-110 transition"
        >
          Chat
        </button>
      </div>

      {showMessage && !openChat && (
        <div className="fixed bottom-20 right-5 bg-white px-5 py-3 rounded-xl shadow-lg w-[260px] animate-slideIn">
          <p className="text-sm font-medium">{autoMessages[currentMsg]}</p>
        </div>
      )}

      {openChat && (
        <div className="fixed bottom-20 right-5 w-[320px] bg-white rounded-xl shadow-lg overflow-hidden z-50">
          <div className="bg-green-600 text-white p-3 flex justify-between">
            <span>Support</span>
            <button onClick={() => setOpenChat(false)}>X</button>
          </div>

          <div className="p-3 h-[250px] overflow-y-auto space-y-2">
            {messages.map((msg, i) => (
              <div
                key={i}
                className={`p-2 rounded-lg text-sm max-w-[80%] ${
                  msg.sender === "user"
                    ? "bg-green-500 text-white ml-auto"
                    : "bg-gray-200 text-black"
                }`}
              >
                {msg.text}
              </div>
            ))}
          </div>

          <div className="border-t p-2 flex">
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="Type a message..."
              className="flex-1 px-2 py-1 outline-none text-sm"
              onKeyDown={(e) => e.key === "Enter" && sendMessage()}
            />

            <button onClick={sendMessage} className="text-green-600 font-bold px-3">
              Send
            </button>
          </div>
        </div>
      )}
    </>
  );
}

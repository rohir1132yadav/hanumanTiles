import { useState } from "react";
import { useNavigate } from "react-router-dom";
import API from "../services/api";

export default function Login() {
  const [form, setForm] = useState({ email: "", password: "" });
  const navigate = useNavigate();

  const handleLogin = async () => {
    const res = await API.post("/auth/login", form);

    localStorage.setItem("token", res.data.token);
    localStorage.setItem("role", res.data.role);

    // 🔀 redirect based on role
    if (res.data.role === "admin") {
      navigate("/admin");
    } else {
      navigate("/");
    }
  };

  return (
    <div>
      <input placeholder="email"
        onChange={(e) => setForm({ ...form, email: e.target.value })} />

      <input type="password" placeholder="password"
        onChange={(e) => setForm({ ...form, password: e.target.value })} />

      <button onClick={handleLogin}>Login</button>
    </div>
  );
}
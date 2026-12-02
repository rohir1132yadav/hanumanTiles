import api from "../api/client.js";
import { useEffect, useState } from "react";

// Waits until the user stops typing before using the value (for search boxes).
export function useDebounced(value, delay = 350) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), delay);
    return () => clearTimeout(timer);
  }, [value, delay]);
  return debounced;
}

// Branch dropdown filled from the branches this user may see.
export function useBranches() {
  const [branches, setBranches] = useState([]);
  useEffect(() => {
    api.get("/branches").then((res) => setBranches(res.data.data)).catch(() => setBranches([]));
  }, []);
  return branches;
}

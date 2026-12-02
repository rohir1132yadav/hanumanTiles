import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";

// The ERP is served at /erp/ in production (see backend/index.js).
export default defineConfig({
  base: "/erp/",
  plugins: [react(), tailwindcss()],
  server: {
    port: 5174,
    proxy: {
      // Forward API calls to the backend while developing
      "/api": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
      // Uploaded product images are served by the backend
      "/uploads": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
      "/images": {
        target: "http://localhost:5000",
        changeOrigin: true,
      },
    },
  },
});

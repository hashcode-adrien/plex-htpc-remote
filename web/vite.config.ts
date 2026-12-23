import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  plugins: [react()],
  build: {
    // Servi par l'API .NET (UseStaticFiles) : une seule adresse, http://<pc>:5180.
    outDir: "../backend/src/PlexRemote.Api/wwwroot",
    emptyOutDir: true,
    // Application locale (réseau de la maison) : un seul paquet, pas de découpage.
    chunkSizeWarningLimit: 1000,
  },
  server: {
    port: 5173,
    strictPort: true,
    host: true,
    proxy: { "/api": "http://localhost:5180" },
  },
});

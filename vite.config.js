import { defineConfig } from "vite";

export default defineConfig({
  publicDir: "public",
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        entryFileNames: "app.bundle.js",
        assetFileNames: asset => asset.name && asset.name.endsWith(".css")
          ? "styles.css"
          : "assets/[name]-[hash][extname]"
      }
    }
  }
});

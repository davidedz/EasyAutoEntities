import { defineConfig } from "vite";

export default defineConfig({
  build: {
    target: "es2021",
    lib: {
      entry: "src/main.ts",
      formats: ["es"],
      fileName: () => "easy-entities-card.js",
    },
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

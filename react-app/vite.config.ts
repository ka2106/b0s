import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

export default defineConfig(({ mode }) => ({
  plugins: [react()],
  // На GitHub Pages React-версия живёт в /b0s/react/, локально — в корне.
  base: mode === "production" ? "/b0s/react/" : "/",
  // Собранная версия сразу ложится в react/ — именно её отдаёт GitHub Pages.
  build: {
    outDir: "../react",
    emptyOutDir: true,
  },
}));

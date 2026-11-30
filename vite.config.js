import { defineConfig } from "vite";

export default defineConfig({
  server: {
    watch: {
      // A catalog refresh can run for hours while someone is fitting a garment.
      // The dev server still serves the latest JSON on request.
      ignored: ["**/heraldry/**", "**/comparison/**", "**/ios/**"],
    },
  },
});

import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

export default defineConfig({
  cacheDir: process.env["VITE_SHOW_PORT"]
    ? ".local/vite" + process.env["VITE_SHOW_PORT"]
    : "node_modules/.vite",
  resolve: { tsconfigPaths: true },
  plugins: [
    tailwindcss(),
    tanstackStart({
      srcDirectory: "src",
      server: { entry: "server" },
    }),
    nitro(),
    viteReact(),
  ],
});

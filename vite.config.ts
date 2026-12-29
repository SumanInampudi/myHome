import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { cloudflare } from "@cloudflare/vite-plugin";

/** Lets the Text size setting scale every fixed font size. */
const textScale = {
  postcssPlugin: "evleaf-text-scale",
  Declaration: {
    "font-size"(decl: { value: string }) {
      const value = decl.value.trim();
      if (/^(\d*\.?\d+px|clamp\(.*\)|var\(--(text|h1|h2|h3)\))$/.test(value)) {
        decl.value = `calc(${value} * var(--text-scale, 1))`;
      }
    },
  },
};

export default defineConfig({
  plugins: [react(), cloudflare({ viteEnvironment: { name: "worker" } })],
  css: { postcss: { plugins: [textScale] } },
  environments: {
    worker: { build: { sourcemap: true } },
  },
});

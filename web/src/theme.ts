import { createSystem, defaultConfig, defineConfig } from "@chakra-ui/react";

// Thème sombre unique (salon, lumière tamisée), accent ambre Plex.
const config = defineConfig({
  globalCss: {
    "html, body": {
      bg: "bg",
      color: "fg",
      fontFamily: "body",
      WebkitTapHighlightColor: "transparent",
      overscrollBehaviorY: "none",
    },
    body: { minHeight: "100dvh" },
    "button, a": { touchAction: "manipulation" },
  },
  theme: {
    tokens: {
      fonts: {
        heading: { value: "'Inter Variable', system-ui, sans-serif" },
        body: { value: "'Inter Variable', system-ui, sans-serif" },
      },
      colors: {
        brand: {
          50: { value: "#fff8e6" },
          100: { value: "#fdecbf" },
          200: { value: "#fadb8a" },
          300: { value: "#f6c850" },
          400: { value: "#efb52a" },
          500: { value: "#e5a00d" },
          600: { value: "#c48508" },
          700: { value: "#9a6609" },
          800: { value: "#734d0c" },
          900: { value: "#4f360c" },
          950: { value: "#2c1d05" },
        },
      },
    },
    semanticTokens: {
      colors: {
        bg: {
          DEFAULT: { value: "#0b0b0d" },
          subtle: { value: "#121215" },
          muted: { value: "#1a1a1f" },
          emphasized: { value: "#26262d" },
          panel: { value: "#141418" },
        },
        brand: {
          solid: { value: "{colors.brand.500}" },
          contrast: { value: "#1a1200" },
          fg: { value: "{colors.brand.400}" },
          muted: { value: "{colors.brand.900}" },
          subtle: { value: "{colors.brand.950}" },
          emphasized: { value: "{colors.brand.800}" },
          focusRing: { value: "{colors.brand.500}" },
        },
      },
    },
  },
});

export const system = createSystem(defaultConfig, config);

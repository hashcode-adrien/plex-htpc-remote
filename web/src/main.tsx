import "@fontsource-variable/inter";
import { ChakraProvider } from "@chakra-ui/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { BrowserRouter } from "react-router";
import { App } from "./App";
import { Toaster } from "./toaster";
import { system } from "./theme";
import { french } from "./i18n";

// index.html est en français : titre, nom de l'icône d'accueil et manifeste anglais pour les autres langues.
if (!french) {
  document.documentElement.lang = "en";
  document.title = "Plex Remote";
  document.querySelector('meta[name="apple-mobile-web-app-title"]')?.setAttribute("content", "Plex Remote");
  document.querySelector('link[rel="manifest"]')?.setAttribute("href", "/manifest.en.webmanifest");
}

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      retry: 3,
      retryDelay: (attempt) => Math.min(1000 * 2 ** attempt, 8000),
      refetchOnWindowFocus: true,
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ChakraProvider value={system}>
      <QueryClientProvider client={queryClient}>
        <BrowserRouter>
          <App />
          <Toaster />
        </BrowserRouter>
      </QueryClientProvider>
    </ChakraProvider>
  </StrictMode>,
);

import { useSyncExternalStore } from "react";

const LANDSCAPE = "(orientation: landscape)";
const SHORT_LANDSCAPE = "(orientation: landscape) and (max-height: 500px)";

function useMedia(query: string) {
  return useSyncExternalStore(
    (notify) => {
      const list = window.matchMedia(query);
      list.addEventListener("change", notify);
      return () => list.removeEventListener("change", notify);
    },
    () => window.matchMedia(query).matches,
  );
}

/** Téléphone en paysage : écran peu haut, barre d'onglets réduite (icônes seules). */
export const useShortLandscape = () => useMedia(SHORT_LANDSCAPE);
export const useLandscape = () => useMedia(LANDSCAPE);
/** Écran portrait peu haut (iPhone SE, Safari avec barres) : télécommande resserrée. */
export const useShortHeight = () => useMedia("(max-height: 720px)");

/** Hauteur de la barre d'onglets, hors zone de sécurité du bas. */
export const tabBarHeight = (shortLandscape: boolean) => (shortLandscape ? 44 : 64);

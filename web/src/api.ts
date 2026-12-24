import { useMutation, useQuery } from "@tanstack/react-query";
import { t } from "./i18n";

export type Library = { key: string; type: "movie" | "show"; title: string };

export type Item = {
  ratingKey: string;
  type: "movie" | "show" | "season" | "episode";
  title: string;
  parentTitle: string | null;
  grandparentTitle: string | null;
  parentRatingKey: string | null;
  grandparentRatingKey: string | null;
  year: number | null;
  summary: string | null;
  tagline: string | null;
  contentRating: string | null;
  audienceRating: number | null;
  thumb: string | null;
  art: string | null;
  duration: number | null;
  viewOffset: number | null;
  watched: boolean;
  leafCount: number | null;
  viewedLeafCount: number | null;
  childCount: number | null;
  index: number | null;
  parentIndex: number | null;
  originallyAvailableAt: string | null;
  genres: string[];
  directors: string[];
  cast: string[];
  quality: string | null;
  media: MediaInfo | null;
};

export type MediaInfo = {
  resolution: string | null;
  videoCodec: string | null;
  audioCodec: string | null;
  audioChannels: number | null;
  atmos: boolean;
  hdr: "dv" | "hdr10" | "hlg" | null;
};

export type Page<T> = { total: number; items: T[] };
export type Detail = { item: Item; onDeck: Item | null };
export type NowPlaying = { item: Item; state: "playing" | "paused" | "buffering" | string; viewOffset: number; duration: number };
export type PlayerStatus = { player: { id: string; name: string; product: string } | null; nowPlaying: NowPlaying | null };
/** Volume de l'ampli Denon (échelle absolue : 0 à max, 80 = 0 dB). */
export type Volume = { level: number; max: number; muted: boolean };

export class ApiError extends Error {}

export const NETWORK_ERROR = t("Connexion à la télécommande impossible. Vérifiez le Wi-Fi.", "Cannot reach the remote. Check the Wi-Fi.");
const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Au retour sur la page (iPhone sorti de veille, onglet repris), Safari rejette les requêtes en cours (« Load failed »)
 * et le Wi-Fi peut mettre une seconde à revenir : les lectures (GET) sont retentées. Les commandes ne le sont pas
 * (une commande partie mais sans réponse serait rejouée sur la TV).
 */
async function send(path: string, init?: RequestInit, polling = false) {
  // `polling` : relevé périodique, jamais retenté ici (le suivant part dans 1,5 s) et abandonné vite s'il reste suspendu.
  const attempts = polling || (init?.method && init.method !== "GET") ? 1 : 3;
  for (let attempt = 1; ; attempt++) {
    try {
      // Délai par essai : sur iPhone (Wi-Fi qui s'endort) une requête peut rester suspendue sans jamais échouer ; l'actualisation
      // automatique n'en relance pas d'autre tant que la précédente n'est pas terminée, et l'écran paraîtrait figé.
      const signal = AbortSignal.timeout(polling ? 4000 : attempts > 1 ? 5000 : 12000);
      return await fetch(`/api${path}`, { ...init, signal, headers: init?.body ? { "Content-Type": "application/json" } : undefined });
    } catch {
      if (attempt >= attempts) throw new ApiError(NETWORK_ERROR);
      await sleep(600 * attempt);
    }
  }
}

async function request<T>(path: string, init?: RequestInit, polling = false): Promise<T> {
  const response = await send(path, init, polling);
  if (!response.ok) {
    let message = `${t("Erreur", "Error")} ${response.status}`;
    try {
      const problem = (await response.json()) as { title?: string };
      if (problem.title) message = problem.title;
    } catch {
      // réponse sans corps JSON
    }
    throw new ApiError(message);
  }
  return response.status === 204 ? (undefined as T) : ((await response.json()) as T);
}

export function imageUrl(path: string | null | undefined, width: number, height: number) {
  if (!path) return undefined;
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  return `/api/image?path=${encodeURIComponent(path)}&w=${Math.round(width * dpr)}&h=${Math.round(height * dpr)}`;
}

export const useLibraries = () => useQuery({ queryKey: ["libraries"], queryFn: () => request<Library[]>("/libraries"), staleTime: Infinity });

export const useContinue = () => useQuery({ queryKey: ["continue"], queryFn: () => request<Item[]>("/continue") });

export const useSearch = (q: string) =>
  useQuery({
    queryKey: ["search", q],
    queryFn: () => request<Item[]>(`/search?q=${encodeURIComponent(q)}`),
    enabled: q.trim().length >= 2,
    placeholderData: (previous) => previous,
  });

export const useDetail = (key: string | undefined) =>
  useQuery({ queryKey: ["item", key], queryFn: () => request<Detail>(`/items/${key}`), enabled: !!key, staleTime: 5_000 });

export const useChildren = (key: string | null | undefined) =>
  useQuery({ queryKey: ["children", key], queryFn: () => request<Item[]>(`/items/${key}/children`), enabled: !!key, staleTime: 5_000 });

export function fetchLibraryPage(key: string, sort: string, unwatched: boolean, start: number, size: number) {
  return request<Page<Item>>(`/libraries/${key}/items?sort=${encodeURIComponent(sort)}&unwatched=${unwatched}&start=${start}&size=${size}`);
}

export const usePlayer = (fast: boolean) =>
  useQuery({
    queryKey: ["player"],
    queryFn: () => request<PlayerStatus>("/player", undefined, true),
    retry: false,
    refetchInterval: fast ? 1500 : 8000,
    refetchIntervalInBackground: false,
  });

/** keyboard : touches clavier via System Bridge (Accueil, Options, Infos), sinon seuls flèches, OK et Retour. */
export const useCapabilities = () =>
  useQuery({ queryKey: ["capabilities"], queryFn: () => request<{ keyboard: boolean }>("/player/capabilities"), staleTime: 60_000 });

export const useTvCapabilities = () =>
  useQuery({ queryKey: ["tv-capabilities"], queryFn: () => request<{ powerOff: boolean }>("/tv/capabilities"), staleTime: 60_000 });

/** Script Home Assistant « Éteindre la TV » (Bravia + ampli Denon). */
export const powerOffTv = () => request<void>("/tv/power-off", { method: "POST" });

export const usePlay = () =>
  useMutation({
    mutationFn: (body: { ratingKey: string; resume: boolean }) =>
      request<void>("/player/play", { method: "POST", body: JSON.stringify(body) }),
  });

export type NavAction = "moveUp" | "moveDown" | "moveLeft" | "moveRight" | "select" | "back" | "home" | "contextMenu" | "toggleOSD";
export type PlaybackAction = "play" | "pause" | "stop" | "skipNext" | "skipPrevious" | "stepForward" | "stepBack";

export const sendNavigation = (action: NavAction) => request<void>(`/player/navigation/${action}`, { method: "POST" });
export const sendPlayback = (action: PlaybackAction) => request<void>(`/player/playback/${action}`, { method: "POST" });
export const useVolume = () =>
  useQuery({ queryKey: ["volume"], queryFn: () => request<Volume>("/volume", undefined, true), refetchInterval: 4000, retry: false });
export const sendVolume = (level: number) => request<void>("/volume", { method: "POST", body: JSON.stringify({ level }) });
/** Réglages partagés (serveur) : bornes du curseur de volume, échelle de l'ampli. */
export type Settings = { volumeMin: number; volumeMax: number };
export const useSettings = () => useQuery({ queryKey: ["settings"], queryFn: () => request<Settings>("/settings"), staleTime: 60_000 });
export const saveSettings = (settings: Settings) =>
  request<Settings>("/admin/settings", { method: "PUT", body: JSON.stringify(settings) });

/** Écran Réglages : code PIN (cookie de session HttpOnly posé par le serveur). */
export type AdminStatus = { pinSet: boolean; signedIn: boolean };
export const useAdminStatus = () => useQuery({ queryKey: ["admin"], queryFn: () => request<AdminStatus>("/admin/status"), staleTime: 0 });
const post = (path: string, body?: unknown) =>
  request<void>(path, { method: "POST", body: body === undefined ? undefined : JSON.stringify(body) });
export const createPin = (pin: string) => post("/admin/pin", { pin });
export const login = (pin: string) => post("/admin/login", { pin });
export const logout = () => post("/admin/logout");

/** HTPC Companion : config.json tel quel, compte dont le mot de passe de déverrouillage est enregistré. */
export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type HtpcConfig = { config: { [key: string]: Json }; passwordUser: string | null; apiPort: number };
export const useHtpcConfig = () =>
  useQuery({ queryKey: ["htpc-config"], queryFn: () => request<HtpcConfig>("/admin/htpc/config"), staleTime: 0, retry: 1 });
export const saveHtpcConfig = (config: { [key: string]: Json }) =>
  request<{ parts: string[] }>("/admin/htpc/config", { method: "PUT", body: JSON.stringify(config) });
export const setUnlockPassword = (password: string) =>
  request<void>("/admin/htpc/password", { method: "PUT", body: JSON.stringify({ password }) });
export type ApplyStatus = {
  status: { state: "running" | "done" | "failed"; parts: string[]; message: string | null; at: string } | null;
  log: string[];
};
export const useApplyStatus = (watching: boolean) =>
  useQuery({
    queryKey: ["htpc-apply"],
    queryFn: () => request<ApplyStatus>("/admin/htpc/apply", undefined, true),
    refetchInterval: watching ? 2000 : false,
    retry: false,
  });
export const sendMute =(muted: boolean) => request<void>("/volume/mute", { method: "POST", body: JSON.stringify({ muted }) });
export const seekTo = (offset: number) =>
  request<void>("/player/seek", { method: "POST", body: JSON.stringify({ offset: Math.round(offset) }) });

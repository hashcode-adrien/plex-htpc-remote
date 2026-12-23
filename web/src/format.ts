export function formatDuration(ms: number | null | undefined) {
  if (!ms) return "";
  const minutes = Math.round(ms / 60000);
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? `${h} h ${m.toString().padStart(2, "0")}` : `${m} min`;
}

export function formatClock(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? m.toString().padStart(2, "0") : m.toString();
  return `${h > 0 ? `${h}:` : ""}${mm}:${s.toString().padStart(2, "0")}`;
}

export function episodeCode(season: number | null, episode: number | null) {
  if (season == null || episode == null) return "";
  return `S${season.toString().padStart(2, "0")}E${episode.toString().padStart(2, "0")}`;
}

/** Retour haptique léger (Android ; ignoré par iOS Safari). */
export function tap() {
  navigator.vibrate?.(8);
}

/** Saison et épisode : numéros Plex, sinon code « S01E01 » en fin de titre. */
export function seasonEpisode(item: { title: string; parentIndex: number | null; index: number | null }) {
  if (item.parentIndex != null && item.index != null) return { season: item.parentIndex, episode: item.index };
  const m = /S(\d{1,2})E(\d{1,3})\s*$/i.exec(item.title);
  return m ? { season: Number(m[1]), episode: Number(m[2]) } : null;
}

/** Titre sans le code « S01E01 » final. */
export function cleanEpisodeTitle(title: string) {
  return title.replace(/[\s\-–]*S\d{1,2}E\d{1,3}\s*$/i, "").trim() || title;
}

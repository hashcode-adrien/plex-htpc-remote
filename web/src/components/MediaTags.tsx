import { Badge, HStack } from "@chakra-ui/react";
import { FilmStrip, MonitorPlay, SpeakerHigh, Sun } from "@phosphor-icons/react";
import type { MediaInfo } from "../api";
import { t } from "../i18n";

const RESOLUTION: Record<string, string> = { "4k": "4K", "1080": "HD 1080p", "720": "HD 720p", sd: "SD", "480": "SD", "576": "SD" };
const VIDEO: Record<string, string> = { h264: "H.264", hevc: "HEVC", av1: "AV1", vc1: "VC-1", mpeg2video: "MPEG-2", vp9: "VP9" };
const AUDIO: Record<string, string> = {
  truehd: "TrueHD",
  "dts-hd ma": "DTS-HD MA",
  "dts-hd hra": "DTS-HD HRA",
  "dts:x": "DTS:X",
  dts: "DTS",
  eac3: "DD+",
  ac3: "DD",
  aac: "AAC",
  flac: "FLAC",
  opus: "Opus",
  mp3: "MP3",
};

function layout(channels: number | null) {
  switch (channels) {
    case null:
      return null;
    case 1:
      return "Mono";
    case 2:
      return t("Stéréo", "Stereo");
    case 6:
      return "5.1";
    case 8:
      return "7.1";
    default:
      return `${channels} ${t("can.", "ch.")}`;
  }
}

/** Double D stylisé (Dolby) : deux demi-disques dos à dos. */
function DolbyMark() {
  return (
    <svg width="1.1em" height="0.8em" viewBox="0 0 22 16" aria-hidden fill="currentColor">
      <path d="M0 0h5c5.5 0 8 3.4 8 8s-2.5 8-8 8H0z" />
      <path d="M22 0h-5c-5.5 0-8 3.4-8 8s2.5 8 8 8h5z" />
    </svg>
  );
}

const isDolbyAudio = (c: string | null) => c === "truehd" || c === "eac3" || c === "ac3";

/**
 * Étiquettes techniques : résolution, codec vidéo, HDR / Dolby Vision, mode son, codec audio (logo Dolby si applicable).
 * `season` : pastille « Saison N » en tête.
 */
export function MediaTags({ media, season }: { media: MediaInfo | null; season?: number | null }) {
  const resolution = media?.resolution ? (RESOLUTION[media.resolution] ?? media.resolution.toUpperCase()) : null;
  const video = media?.videoCodec ? (VIDEO[media.videoCodec] ?? media.videoCodec.toUpperCase()) : null;
  const channels = layout(media?.audioChannels ?? null);
  const audio = media?.audioCodec ? (AUDIO[media.audioCodec] ?? media.audioCodec.toUpperCase()) : null;
  const dolby = isDolbyAudio(media?.audioCodec ?? null);
  const hdr = media?.hdr === "dv" ? "Dolby Vision" : media?.hdr === "hdr10" ? "HDR10" : media?.hdr === "hlg" ? "HLG" : null;

  return (
    <HStack gap="1" wrap="wrap">
      {season != null && (
        <Badge colorPalette="brand" variant="solid" size="sm">
          {t("Saison", "Season")} {season}
        </Badge>
      )}
      {resolution && (
        <Badge variant="subtle" size="sm">
          <MonitorPlay weight="fill" /> {resolution}
        </Badge>
      )}
      {video && (
        <Badge variant="subtle" size="sm">
          <FilmStrip weight="fill" /> {video}
        </Badge>
      )}
      {hdr && (
        <Badge variant="subtle" size="sm">
          {media?.hdr === "dv" ? <DolbyMark /> : <Sun weight="fill" />} {hdr}
        </Badge>
      )}
      {channels && (
        <Badge variant="subtle" size="sm">
          <SpeakerHigh weight="fill" /> {channels}
        </Badge>
      )}
      {audio && (
        <Badge variant="subtle" size="sm">
          {dolby && <DolbyMark />} {audio}
        </Badge>
      )}
      {media?.atmos && (
        <Badge variant="subtle" size="sm">
          <DolbyMark /> Atmos
        </Badge>
      )}
    </HStack>
  );
}

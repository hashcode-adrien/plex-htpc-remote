import { Box, Center, Flex, Grid, IconButton, Image, Slider, Spinner, Stack, Text } from "@chakra-ui/react";
import {
  ArrowUUpLeft,
  CaretDown,
  CaretLeft,
  CaretRight,
  CaretUp,
  DotsThreeOutline,
  FastForward,
  GearSix,
  House,
  Power,
  Info,
  Pause,
  Play,
  Rewind,
  SkipBack,
  SkipForward,
  SpeakerHigh,
  SpeakerLow,
  SpeakerX,
  Stop,
  WarningCircle,
} from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useNavigate } from "react-router";
import { imageUrl, NETWORK_ERROR, powerOffTv, useTvCapabilities, seekTo, sendMute, sendVolume, useCapabilities, useSettings, useVolume, sendNavigation, sendPlayback, type NavAction, type NowPlaying, type PlaybackAction, type PlayerStatus, type Volume } from "../api";
import { cleanEpisodeTitle, formatClock, seasonEpisode, tap } from "../format";
import { MediaTags } from "../components/MediaTags";
import { notifyError } from "../toaster";
import { tabBarHeight, useLandscape, useShortHeight, useShortLandscape } from "../viewport";
import { t } from "../i18n";

/**
 * Télécommande sur un seul écran, sans défilement : zone fixe entre le haut de l'écran et la barre d'onglets.
 * Portrait : lecture en cours, croix (tout l'espace restant), boutons. Paysage : lecture et boutons à gauche, croix à droite.
 */
export function RemotePage({
  status,
  loading,
  unreachable,
  reconnecting,
}: {
  status: PlayerStatus | undefined;
  loading: boolean;
  unreachable: boolean;
  /** Le dernier relevé a échoué alors que des données sont affichées : elles peuvent être périmées. */
  reconnecting: boolean;
}) {
  const queryClient = useQueryClient();
  const landscape = useLandscape();
  const shortLandscape = useShortLandscape();
  const dense = useShortHeight() || landscape;
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["player"] });

  const nav = (action: NavAction) => {
    tap();
    sendNavigation(action).catch(notifyError);
  };
  const playback = (action: PlaybackAction) => {
    tap();
    sendPlayback(action).then(refresh).catch(notifyError);
  };

  const state = loading ? (
    <Center py="4">
      <Spinner color="brand.fg" />
    </Center>
  ) : unreachable || !status?.player ? (
    <Flex gap="3" align="center" p="4" borderRadius="xl" bg="bg.muted" color="fg.muted">
      <WarningCircle size={24} />
      <Text fontSize="sm">{unreachable ? NETWORK_ERROR : t("Plex HTPC n'est pas lancé, ou n'est pas visible du serveur Plex.", "Plex HTPC is not running, or the Plex server cannot see it.")}</Text>
    </Flex>
  ) : status.nowPlaying ? (
    <NowPlayingCard nowPlaying={status.nowPlaying} onPlayback={playback} onSeeked={refresh} dense={dense} />
  ) : (
    <Text fontSize="sm" color="fg.muted" textAlign="center">
      {t("Rien en cours de lecture sur", "Nothing playing on")} {status.player.name}.
    </Text>
  );

  const notice = reconnecting ? (
    <Text fontSize="xs" color="brand.fg" textAlign="center" mb="1">
      {t("Connexion perdue, nouvelle tentative…", "Connection lost, retrying…")}
    </Text>
  ) : null;
  const keys = <SecondaryKeys onNav={nav} labels={!shortLandscape} dense={dense} />;
  const pad = (
    <Flex flex="1" minH="0" minW="0" gap="2" align="stretch">
      <DPad onNav={nav} />
      <VolumeSlider />
    </Flex>
  );

  return (
    <Flex
      position="fixed"
      top="0"
      insetX="0"
      bottom={`calc(${tabBarHeight(shortLandscape)}px + env(safe-area-inset-bottom))`}
      pt={`calc(env(safe-area-inset-top) + ${dense ? 8 : 16}px)`}
      pb={dense ? "2" : "4"}
      ps="max(16px, env(safe-area-inset-left))"
      pe="max(16px, env(safe-area-inset-right))"
      direction={landscape ? "row" : "column"}
      gap={landscape ? "6" : dense ? "3" : "5"}
      overflow="hidden"
      overscrollBehavior="none"
      maxW={landscape ? "4xl" : "md"}
      mx="auto"
    >
      {landscape ? (
        <>
          <Stack flex="1" minW="0" justify="center" gap="3">
            {notice}
            {state}
            {keys}
          </Stack>
          {pad}
        </>
      ) : (
        <>
          <Box flexShrink="0">{notice}{state}</Box>
          {pad}
          <Box flexShrink="0">{keys}</Box>
        </>
      )}
    </Flex>
  );
}

/**
 * Curseur vertical de volume de l'ampli Denon, toujours affiché (en passthrough, ni Windows ni Plex HTPC n'agissent sur
 * le son), borné par l'écran Réglages ; l'icône coupe / rétablit le son.
 * Fluide : la valeur voulue s'affiche tout de suite et reste affichée jusqu'à ce que l'ampli la confirme (un relevé parti
 * avant le réglage ne ramène plus le curseur en arrière) ; un seul envoi à la fois, toujours la dernière valeur voulue
 * (les positions intermédiaires d'un glissement rapide sont sautées).
 */
function VolumeSlider() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const volume = useVolume();
  const settings = useSettings().data;
  const [target, setTarget] = useState<number | null>(null);
  const [dragging, setDragging] = useState(false);
  const [sending, setSending] = useState(false);
  const queue = useRef<{ busy: boolean; next: number | null; last: number | null }>({ busy: false, next: null, last: null });
  const hi = Math.min(settings?.volumeMax ?? 60, volume.data?.max ?? 98);
  const lo = Math.min(settings?.volumeMin ?? 20, hi - 1);
  const actual = volume.data?.level;
  const level = target ?? actual ?? 0;
  const muted = volume.data?.muted ?? false;
  const disabled = !volume.data;

  // Valeur voulue abandonnée dès que l'ampli la confirme, sinon au bout de 5 s (réglé ailleurs entre-temps).
  useEffect(() => {
    if (target === null || dragging || sending) return;
    if (actual === target) {
      setTarget(null);
      return;
    }
    const timer = setTimeout(() => setTarget(null), 5000);
    return () => clearTimeout(timer);
  }, [target, actual, dragging, sending]);

  const pump = async () => {
    const q = queue.current;
    if (q.busy) return;
    q.busy = true;
    setSending(true);
    try {
      while (q.next !== null) {
        const value = q.next;
        q.next = null;
        if (value === q.last) continue;
        await sendVolume(value);
        q.last = value;
      }
      // Relevé éventuellement parti avant le réglage : annulé, l'état connu devient la valeur confirmée par l'ampli.
      const confirmed = q.last;
      await queryClient.cancelQueries({ queryKey: ["volume"] });
      if (confirmed !== null) queryClient.setQueryData<Volume>(["volume"], (old) => old && { ...old, level: confirmed });
    } catch (error) {
      q.next = null;
      setTarget(null);
      notifyError(error);
      void queryClient.invalidateQueries({ queryKey: ["volume"] });
    } finally {
      q.last = null;
      q.busy = false;
      setSending(false);
    }
  };
  const change = (value: number) => {
    setTarget(value);
    queue.current.next = value;
    void pump();
  };
  const Icon = muted || level === 0 ? SpeakerX : level < lo + (hi - lo) * 0.4 ? SpeakerLow : SpeakerHigh;

  return (
    <Flex direction="column" align="center" gap="2" py="1" flexShrink="0" w="12" opacity={disabled ? 0.5 : 1}>
      <IconButton
        aria-label={muted ? t("Rétablir le son", "Unmute") : t("Couper le son", "Mute")}
        variant="ghost"
        size="sm"
        borderRadius="full"
        fontSize="22px"
        color={muted ? "brand.fg" : "fg"}
        disabled={disabled}
        onClick={() => {
          tap();
          sendMute(!muted)
            .then(() => queryClient.setQueryData<Volume>(["volume"], (old) => old && { ...old, muted: !muted }))
            .catch(notifyError);
        }}
      >
        <Icon weight="fill" />
      </IconButton>
      <Slider.Root
        orientation="vertical"
        size="lg"
        colorPalette="brand"
        flex="1"
        minH="0"
        min={lo}
        max={hi}
        step={1}
        value={[Math.min(Math.max(level, lo), hi)]}
        disabled={disabled}
        onValueChange={(e) => {
          setDragging(true);
          change(e.value[0] ?? lo);
        }}
        onValueChangeEnd={(e) => {
          setDragging(false);
          change(e.value[0] ?? lo);
        }}
        aria-label={["Volume"]}
      >
        <Slider.Control>
          <Slider.Track bg="whiteAlpha.300">
            <Slider.Range />
          </Slider.Track>
          <Slider.Thumb index={0}>
            <Slider.HiddenInput />
            {(dragging || sending) && (
              <Box
                position="absolute"
                right="calc(100% + 14px)"
                top="50%"
                transform="translateY(-50%)"
                px="3"
                py="1"
                borderRadius="lg"
                bg="brand.solid"
                color="brand.contrast"
                fontSize="2xl"
                fontWeight="bold"
                fontVariantNumeric="tabular-nums"
                boxShadow="lg"
                pointerEvents="none"
                whiteSpace="nowrap"
              >
                {level}
              </Box>
            )}
          </Slider.Thumb>
        </Slider.Control>
      </Slider.Root>
      <Text fontSize="xs" color="fg.muted" fontVariantNumeric="tabular-nums">
        {disabled ? "–" : level}
      </Text>
      <IconButton aria-label={t("Réglages", "Settings")} variant="ghost" size="xs" borderRadius="full" color="fg.muted" onClick={() => navigate("/settings")}>
        <GearSix />
      </IconButton>
    </Flex>
  );
}

function NowPlayingCard({
  nowPlaying,
  onPlayback,
  onSeeked,
  dense,
}: {
  nowPlaying: NowPlaying;
  onPlayback: (a: PlaybackAction) => void;
  onSeeked: () => void;
  dense: boolean;
}) {
  const { item, state, duration } = nowPlaying;
  const playing = state === "playing";
  const position = useInterpolatedPosition(nowPlaying);
  const [dragging, setDragging] = useState<number | null>(null);
  const shown = dragging ?? position;
  const transport = dense ? "10" : "12";
  const episodeInfo = seasonEpisode(item);

  return (
    <Box borderRadius="2xl" overflow="hidden" position="relative" bg="bg.muted">
      {item.art && (
        <Image src={imageUrl(item.art, 600, 340)} alt="" position="absolute" inset="0" w="full" h="full" objectFit="cover" opacity="0.25" filter="blur(2px)" />
      )}
      <Stack position="relative" p={dense ? "3" : "4"} gap={dense ? "2" : "3"}>
        <Flex gap="3" align="center">
          <Image
            src={imageUrl(item.thumb, 64, 96)}
            alt=""
            w={dense ? "10" : "14"}
            aspectRatio={2 / 3}
            objectFit="cover"
            borderRadius="md"
            bg="bg.emphasized"
            flexShrink="0"
          />
          <Box minW="0" flex="1">
            {item.grandparentTitle ? (
              <>
                <Text fontSize="xs" color="brand.fg" fontWeight="semibold" lineClamp={1}>
                  {item.grandparentTitle}
                </Text>
                <Box my="1">
                  <MediaTags media={item.media} season={episodeInfo?.season} />
                </Box>
                <Text fontWeight="bold" lineClamp={1}>
                  {episodeInfo ? `${t("Épisode", "Episode")} ${episodeInfo.episode} - ` : ""}
                  {cleanEpisodeTitle(item.title)}
                </Text>
              </>
            ) : (
              <>
                <Text fontWeight="bold" lineClamp={1}>
                  {item.title}
                </Text>
                <Box my="1">
                  <MediaTags media={item.media} />
                </Box>
              </>
            )}
            <Text fontSize="xs" color="fg.muted">
              {state === "paused" ? t("En pause", "Paused") : state === "buffering" ? t("Chargement…", "Loading…") : t("En lecture", "Playing")}
            </Text>
          </Box>
          <IconButton aria-label={t("Arrêter", "Stop")} variant="ghost" size="sm" borderRadius="full" color="fg.muted" flexShrink="0" onClick={() => onPlayback("stop")}>
            <Stop weight="fill" />
          </IconButton>
        </Flex>

        <Box>
          <Slider.Root
            size="lg"
            py="2"
            colorPalette="brand"
            min={0}
            max={Math.max(duration, 1)}
            step={1000}
            value={[shown]}
            onValueChange={(e) => setDragging(e.value[0] ?? 0)}
            onValueChangeEnd={(e) => {
              seekTo(e.value[0] ?? 0)
                .then(onSeeked)
                .catch(notifyError)
                .finally(() => setDragging(null));
            }}
            aria-label={[t("Position de lecture", "Playback position")]}
          >
            <Slider.Control>
              <Slider.Track bg="whiteAlpha.300">
                <Slider.Range />
              </Slider.Track>
              <Slider.Thumbs />
            </Slider.Control>
          </Slider.Root>
          <Flex justify="space-between" fontSize="xs" color="fg.muted" mt="1" fontVariantNumeric="tabular-nums">
            <Text>{formatClock(shown)}</Text>
            <Text>-{formatClock(duration - shown)}</Text>
          </Flex>
        </Box>

        <Flex justify="space-between" align="center">
          <TransportButton label={t("Précédent", "Previous")} size={transport} onClick={() => onPlayback("skipPrevious")}>
            <SkipBack weight="fill" />
          </TransportButton>
          <TransportButton label={t("Reculer", "Rewind")} size={transport} onClick={() => onPlayback("stepBack")}>
            <Rewind weight="fill" />
          </TransportButton>
          <IconButton
            aria-label={playing ? "Pause" : t("Lecture", "Play")}
            colorPalette="brand"
            borderRadius="full"
            boxSize={dense ? "12" : "16"}
            fontSize={dense ? "22px" : "28px"}
            onClick={() => onPlayback(playing ? "pause" : "play")}
          >
            {playing ? <Pause weight="fill" /> : <Play weight="fill" />}
          </IconButton>
          <TransportButton label={t("Avancer", "Fast forward")} size={transport} onClick={() => onPlayback("stepForward")}>
            <FastForward weight="fill" />
          </TransportButton>
          <TransportButton label={t("Suivant", "Next")} size={transport} onClick={() => onPlayback("skipNext")}>
            <SkipForward weight="fill" />
          </TransportButton>
        </Flex>
      </Stack>
    </Box>
  );
}

/** Avance la position entre deux relevés du serveur (toutes les 1,5 s) pour une barre fluide. */
function useInterpolatedPosition({ viewOffset, state, duration }: NowPlaying) {
  const [now, setNow] = useState(() => Date.now());
  const [base, setBase] = useState({ offset: viewOffset, at: Date.now() });

  useEffect(() => setBase({ offset: viewOffset, at: Date.now() }), [viewOffset]);
  useEffect(() => {
    if (state !== "playing") return;
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [state]);

  const elapsed = state === "playing" ? Math.max(0, now - base.at) : 0;
  return Math.min(base.offset + elapsed, duration);
}

/** Croix directionnelle : occupe tout l'espace libre (unités de conteneur), carrée, 340 px au plus. */
function DPad({ onNav }: { onNav: (a: NavAction) => void }) {
  const arrow = (action: NavAction, label: string, icon: ReactNode, area: string) => (
    <IconButton
      aria-label={label}
      gridArea={area}
      variant="ghost"
      w="full"
      h="full"
      minW="0"
      fontSize="28px"
      color="fg.muted"
      borderRadius="full"
      _active={{ bg: "whiteAlpha.100", color: "fg" }}
      onClick={() => onNav(action)}
    >
      {icon}
    </IconButton>
  );

  return (
    <Center flex="1" minH="0" minW="0" css={{ containerType: "size" }}>
      <Grid
        templateAreas={`". up ." "left ok right" ". down ."`}
        templateColumns="1fr 1.2fr 1fr"
        templateRows="1fr 1.2fr 1fr"
        w="min(100cqw, 100cqh, 340px)"
        h="min(100cqw, 100cqh, 340px)"
        borderRadius="full"
        bg="bg.muted"
        boxShadow="inset 0 1px 0 rgba(255,255,255,0.06), 0 10px 30px rgba(0,0,0,0.5)"
        p="2"
      >
        {arrow("moveUp", t("Haut", "Up"), <CaretUp weight="bold" />, "up")}
        {arrow("moveLeft", t("Gauche", "Left"), <CaretLeft weight="bold" />, "left")}
        <Center gridArea="ok">
          <IconButton
            aria-label="OK"
            w="90%"
            h="90%"
            minW="0"
            borderRadius="full"
            bg="bg.emphasized"
            color="fg"
            fontWeight="bold"
            fontSize="md"
            boxShadow="0 4px 14px rgba(0,0,0,0.5)"
            _active={{ transform: "scale(0.95)", bg: "brand.solid", color: "brand.contrast" }}
            transition="transform 0.08s"
            onClick={() => onNav("select")}
          >
            OK
          </IconButton>
        </Center>
        {arrow("moveRight", t("Droite", "Right"), <CaretRight weight="bold" />, "right")}
        {arrow("moveDown", t("Bas", "Down"), <CaretDown weight="bold" />, "down")}
      </Grid>
    </Center>
  );
}

function SecondaryKeys({ onNav, labels, dense }: { onNav: (a: NavAction) => void; labels: boolean; dense: boolean }) {
  const keyboard = useCapabilities().data?.keyboard ?? false;
  const canPowerOff = useTvCapabilities().data?.powerOff ?? false;
  const [armed, setArmed] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);
  // Deux appuis (le premier arme, 3 s) : évite d'éteindre la télé par un contact accidentel.
  const powerOff = () => {
    tap();
    if (!armed) {
      setArmed(true);
      return;
    }
    setArmed(false);
    setBusy(true);
    powerOffTv().catch(notifyError).finally(() => setBusy(false));
  };
  const key = (action: NavAction, label: string, icon: ReactNode) => (
    <Stack align="center" gap="1">
      <IconButton aria-label={label} boxSize={dense ? "11" : "14"} borderRadius="full" variant="subtle" fontSize={dense ? "20px" : "22px"} onClick={() => onNav(action)}>
        {icon}
      </IconButton>
      {labels && (
        <Text fontSize="2xs" color="fg.muted">
          {label}
        </Text>
      )}
    </Stack>
  );

  return (
    <Grid templateColumns={`repeat(${canPowerOff ? 5 : 4}, 1fr)`} gap="2">
      {key("back", t("Retour", "Back"), <ArrowUUpLeft />)}
      {keyboard && key("home", t("Accueil", "Home"), <House />)}
      {keyboard && key("contextMenu", "Options", <DotsThreeOutline />)}
      {keyboard && key("toggleOSD", t("Infos", "Info"), <Info />)}
      {canPowerOff && (
        <Stack align="center" gap="1">
          <IconButton
            aria-label={armed ? t("Confirmer l'extinction", "Confirm power off") : t("Éteindre la télé", "Turn the TV off")}
            boxSize={dense ? "11" : "14"}
            borderRadius="full"
            variant={armed ? "solid" : "subtle"}
            colorPalette={armed ? "red" : undefined}
            fontSize={dense ? "20px" : "22px"}
            loading={busy}
            onClick={powerOff}
          >
            <Power />
          </IconButton>
          {labels && (
            <Text fontSize="2xs" color={armed ? "red.fg" : "fg.muted"}>
              {armed ? t("Confirmer", "Confirm") : t("Éteindre", "Power off")}
            </Text>
          )}
        </Stack>
      )}
    </Grid>
  );
}

function TransportButton({ label, size, onClick, children }: { label: string; size: string; onClick: () => void; children: ReactNode }) {
  return (
    <IconButton aria-label={label} variant="ghost" borderRadius="full" boxSize={size} fontSize="22px" onClick={onClick}>
      {children}
    </IconButton>
  );
}

import { AspectRatio, Box, Center, Flex, Image, Text } from "@chakra-ui/react";
import { Play } from "@phosphor-icons/react";
import { Link } from "react-router";
import { imageUrl, type Item } from "../api";
import { cleanEpisodeTitle, formatClock, formatDuration, seasonEpisode } from "../format";
import { t } from "../i18n";

/** Carte « Reprendre » pleine largeur : vignette avec progression, série, saison · épisode, titre, temps restant. */
export function ResumeCard({ item }: { item: Item }) {
  const episode = item.type === "episode";
  const info = episode ? seasonEpisode(item) : null;
  const offset = item.viewOffset ?? 0;
  const duration = item.duration ?? 0;
  const progress = duration ? Math.min(offset / duration, 1) : 0;
  const remaining = duration ? formatDuration(Math.max(duration - offset, 0)) : "";
  const image = episode ? item.thumb : (item.art ?? item.thumb);

  return (
    <Link to={`/item/${(episode && item.grandparentRatingKey) || item.ratingKey}`} aria-label={item.title}>
      <Flex gap="3" align="center" p="2" borderRadius="xl" bg="bg.muted" _active={{ transform: "scale(0.98)" }} transition="transform 0.12s">
        <Box w="40%" flexShrink="0" position="relative" borderRadius="lg" overflow="hidden" bg="bg.emphasized">
          <AspectRatio ratio={16 / 9}>
            {image ? <Image src={imageUrl(image, 320, 180)} alt="" objectFit="cover" /> : <Box />}
          </AspectRatio>
          <Center position="absolute" inset="0" color="white" fontSize="2xl" bg="blackAlpha.300">
            <Play weight="fill" />
          </Center>
          <Box position="absolute" insetX="0" bottom="0" h="1" bg="blackAlpha.700">
            <Box h="full" w={`${progress * 100}%`} bg="brand.solid" />
          </Box>
        </Box>
        <Box minW="0" flex="1" pe="1">
          {episode && (
            <Text fontSize="xs" color="brand.fg" fontWeight="semibold" lineClamp={1}>
              {item.grandparentTitle}
            </Text>
          )}
          <Text fontWeight="bold" lineClamp={episode ? 1 : 2}>
            {episode && info ? `${t("Saison", "Season")} ${info.season} · ${t("Épisode", "Episode")} ${info.episode}` : item.title}
          </Text>
          {episode && (
            <Text fontSize="sm" color="fg.muted" lineClamp={1}>
              {cleanEpisodeTitle(item.title)}
            </Text>
          )}
          <Text fontSize="xs" color="fg.muted" mt="1" fontVariantNumeric="tabular-nums">
            {[offset ? `${t("à", "at")} ${formatClock(offset)}` : null, remaining ? t(`reste ${remaining}`, `${remaining} left`) : null].filter(Boolean).join(" · ")}
          </Text>
        </Box>
      </Flex>
    </Link>
  );
}

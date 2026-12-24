import { AspectRatio, Badge, Box, Button, Center, Flex, HStack, IconButton, Image, Skeleton, Stack, Text, Wrap } from "@chakra-ui/react";
import { ArrowCounterClockwise, CaretLeft, Check, Play } from "@phosphor-icons/react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import { imageUrl, useChildren, useDetail, type Item } from "../api";
import { usePlayOnTv } from "../components/usePlayOnTv";
import { MediaTags } from "../components/MediaTags";
import { episodeCode, formatClock, formatDuration } from "../format";
import { t } from "../i18n";

export function DetailPage() {
  const { key } = useParams();
  const navigate = useNavigate();
  const detail = useDetail(key);
  const item = detail.data?.item;

  return (
    <Box>
      <Box position="relative">
        <AspectRatio ratio={16 / 10} maxH="60vh">
          <Box bg="bg.muted">
            {item?.art && <Image src={imageUrl(item.art, 800, 500)} alt="" w="full" h="full" objectFit="cover" />}
          </Box>
        </AspectRatio>
        <Box position="absolute" inset="0" bgGradient="to-b" gradientFrom="blackAlpha.500" gradientVia="transparent" gradientTo="bg" />
        <IconButton
          aria-label={t("Retour", "Back")}
          position="absolute"
          top="calc(env(safe-area-inset-top) + 12px)"
          left="3"
          borderRadius="full"
          bg="blackAlpha.600"
          backdropFilter="blur(12px)"
          color="white"
          onClick={() => (window.history.length > 1 ? navigate(-1) : navigate("/"))}
        >
          <CaretLeft />
        </IconButton>
      </Box>

      <Box px="4" mt={{ base: "-20", md: "-32" }} position="relative">
        {!item ? (
          <Stack gap="3">
            <Skeleton h="8" w="70%" />
            <Skeleton h="4" w="40%" />
            <Skeleton h="24" />
          </Stack>
        ) : (
          <ItemDetail item={item} onDeck={detail.data?.onDeck ?? null} />
        )}
        {detail.isError && !detail.data && <Text color="fg.error">{detail.error.message}</Text>}
      </Box>
    </Box>
  );
}

function ItemDetail({ item, onDeck }: { item: Item; onDeck: Item | null }) {
  const { play, pending } = usePlayOnTv();
  const isShow = item.type === "show";
  const target = isShow ? onDeck : item;
  const resumable = !!target?.viewOffset && target.viewOffset > 60_000;
  const meta = [
    item.type === "episode" ? episodeCode(item.parentIndex, item.index) : null,
    item.year,
    isShow ? (item.childCount ? `${item.childCount} ${t("saison", "season")}${item.childCount > 1 ? "s" : ""}` : null) : formatDuration(item.duration),
    item.contentRating,
    item.audienceRating ? `★ ${item.audienceRating.toFixed(1)}` : null,
  ].filter(Boolean);

  return (
    <Stack gap="4">
      <Flex gap="4" align="end">
        {item.type !== "episode" && (
          <Image
            src={imageUrl(item.thumb, 112, 168)}
            alt=""
            w="28"
            aspectRatio={2 / 3}
            objectFit="cover"
            borderRadius="lg"
            boxShadow="0 8px 24px rgba(0,0,0,0.6)"
            flexShrink="0"
            bg="bg.muted"
          />
        )}
        <Box minW="0">
          {item.type === "episode" && item.grandparentRatingKey && (
            <Link to={`/item/${item.grandparentRatingKey}`}>
              <Text fontSize="sm" color="brand.fg" fontWeight="semibold" lineClamp={1}>
                {item.grandparentTitle}
              </Text>
            </Link>
          )}
          <Text fontSize="2xl" fontWeight="bold" lineHeight="1.15" letterSpacing="tight">
            {item.title}
          </Text>
          <Text fontSize="sm" color="fg.muted" mt="1">
            {meta.join(" · ")}
          </Text>
          <HStack mt="2" gap="1.5" wrap="wrap">
            {item.media ? (
              <MediaTags media={item.media} season={item.type === "episode" ? item.parentIndex : null} />
            ) : (
              item.quality && (
                <Badge variant="outline" size="sm">
                  {item.quality}
                </Badge>
              )
            )}
            {item.watched && (
              <Badge colorPalette="brand" size="sm">
                <Check /> {t("Vu", "Watched")}
              </Badge>
            )}
          </HStack>
        </Box>
      </Flex>

      {target && (
        <Stack gap="2">
          <Button
            size="lg"
            h="auto"
            py="3"
            px="5"
            w="full"
            justifyContent="flex-start"
            colorPalette="brand"
            borderRadius="2xl"
            loading={pending?.ratingKey === target.ratingKey && pending.resume === resumable}
            onClick={() => play(target.ratingKey, resumable)}
          >
            <Play weight="fill" />
            <Box textAlign="start" minW="0" flex="1">
              <Text fontWeight="bold" lineClamp={1}>
                {resumable ? t("Reprendre", "Resume") : t("Lire", "Play")}
                {isShow && ` · ${t("Saison", "Season")} ${target.parentIndex ?? "?"} · ${t("Épisode", "Episode")} ${target.index ?? "?"}`}
              </Text>
              <Text fontSize="xs" fontWeight="normal" opacity="0.8" lineClamp={1}>
                {[isShow ? target.title : t("sur la TV", "on the TV"), resumable ? `${t("à", "at")} ${formatClock(target.viewOffset ?? 0)}` : null, target.duration ? t(`sur ${formatDuration(target.duration)}`, `${formatDuration(target.duration)} total`) : null]
                  .filter(Boolean)
                  .join(" · ")}
              </Text>
            </Box>
          </Button>
          {resumable && (
            <Button size="lg" variant="subtle" borderRadius="full" loading={pending?.ratingKey === target.ratingKey && !pending.resume} onClick={() => play(target.ratingKey, false)}>
              <ArrowCounterClockwise />
              {t("Depuis le début", "From the beginning")}
            </Button>
          )}
        </Stack>
      )}

      {item.tagline && (
        <Text fontStyle="italic" color="fg.muted">
          {item.tagline}
        </Text>
      )}
      {item.summary && <Text fontSize="sm" lineHeight="1.6">{item.summary}</Text>}

      {(item.genres.length > 0 || item.directors.length > 0) && (
        <Stack gap="1" fontSize="xs" color="fg.muted">
          {item.genres.length > 0 && <Text>{item.genres.join(", ")}</Text>}
          {item.directors.length > 0 && <Text>{t("Réalisation :", "Directed by")} {item.directors.join(", ")}</Text>}
          {item.cast.length > 0 && <Text lineClamp={2}>{t("Avec :", "With")} {item.cast.join(", ")}</Text>}
        </Stack>
      )}

      {isShow && <Seasons show={item} onDeck={onDeck} />}
    </Stack>
  );
}

function Seasons({ show, onDeck }: { show: Item; onDeck: Item | null }) {
  const [params, setParams] = useSearchParams();
  const seasons = useChildren(show.ratingKey).data ?? [];
  const selected = params.get("saison") ?? onDeck?.parentRatingKey ?? seasons[0]?.ratingKey;
  const episodes = useChildren(selected);

  return (
    <Box mt="2">
      <Wrap gap="2" mb="3">
        {seasons.map((s) => (
          <Button
            key={s.ratingKey}
            size="sm"
            borderRadius="full"
            variant={s.ratingKey === selected ? "solid" : "subtle"}
            colorPalette={s.ratingKey === selected ? "brand" : "gray"}
            onClick={() => setParams({ saison: s.ratingKey }, { replace: true })}
          >
            {s.title}
            {s.watched && <Check />}
          </Button>
        ))}
      </Wrap>
      <Stack gap="1">
        {episodes.isPending && selected
          ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} h="20" borderRadius="lg" />)
          : episodes.data?.map((e) => <EpisodeRow key={e.ratingKey} episode={e} />)}
      </Stack>
    </Box>
  );
}

function EpisodeRow({ episode }: { episode: Item }) {
  const { play, pending } = usePlayOnTv();
  const progress = episode.viewOffset && episode.duration ? episode.viewOffset / episode.duration : 0;

  return (
    <Flex gap="3" py="2" align="center">
      <Link to={`/item/${episode.ratingKey}`} style={{ display: "flex", gap: "12px", flex: 1, minWidth: 0, alignItems: "center" }}>
        <Box position="relative" w="32" flexShrink="0" borderRadius="md" overflow="hidden" bg="bg.muted">
          <AspectRatio ratio={16 / 9}>
            <Image src={imageUrl(episode.thumb, 128, 72)} alt="" objectFit="cover" loading="lazy" />
          </AspectRatio>
          {progress > 0 && (
            <Box position="absolute" insetX="0" bottom="0" h="3px" bg="blackAlpha.700">
              <Box h="full" w={`${progress * 100}%`} bg="brand.solid" />
            </Box>
          )}
        </Box>
        <Box minW="0">
          <Text fontSize="sm" fontWeight="medium" lineClamp={2}>
            {episode.index}. {episode.title}
          </Text>
          <HStack fontSize="xs" color="fg.muted" gap="1.5">
            <Text>{formatDuration(episode.duration)}</Text>
            {episode.watched && (
              <Center color="brand.fg">
                <Check weight="bold" />
              </Center>
            )}
          </HStack>
        </Box>
      </Link>
      <IconButton
        aria-label={`${t("Lire", "Play")} ${episode.title}`}
        borderRadius="full"
        variant="subtle"
        loading={pending?.ratingKey === episode.ratingKey}
        onClick={() => play(episode.ratingKey, progress > 0 && progress < 0.95)}
      >
        <Play weight="fill" />
      </IconButton>
    </Flex>
  );
}

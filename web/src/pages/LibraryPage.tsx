import { Box, Button, Center, Flex, Grid, Heading, HStack, NativeSelect, Skeleton, Spinner, Stack, Text } from "@chakra-ui/react";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { useParams, useSearchParams } from "react-router";
import { fetchLibraryPage, useContinue, useLibraries } from "../api";
import { Poster } from "../components/Poster";
import { ResumeCard } from "../components/ResumeCard";
import { t } from "../i18n";

const SORTS = [
  { value: "addedAt:desc", label: t("Ajout récent", "Recently added") },
  { value: "titleSort", label: t("Titre", "Title") },
  { value: "year:desc", label: t("Année", "Year") },
  { value: "audienceRating:desc", label: t("Note", "Rating") },
  { value: "lastViewedAt:desc", label: t("Vu récemment", "Recently watched") },
];
const PAGE = 60;

export function LibraryPage() {
  const { key = "" } = useParams();
  const [params, setParams] = useSearchParams();
  const sort = params.get("tri") ?? SORTS[0]!.value;
  const unwatched = params.get("nonvus") === "1";
  const library = useLibraries().data?.find((l) => l.key === key);
  const isShow = library?.type === "show";

  const items = useInfiniteQuery({
    queryKey: ["library", key, sort, unwatched],
    queryFn: ({ pageParam }) => fetchLibraryPage(key, sort, unwatched, pageParam, PAGE),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const loaded = pages.reduce((n, p) => n + p.items.length, 0);
      return loaded < last.total && last.items.length > 0 ? loaded : undefined;
    },
  });

  const continueItems = useContinue().data?.filter((i) => (isShow ? i.type === "episode" : i.type === "movie")) ?? [];

  // Chargement de la suite à l'approche du bas de la liste.
  const sentinel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting && items.hasNextPage && !items.isFetchingNextPage) void items.fetchNextPage();
      },
      { rootMargin: "800px" },
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [items]);

  const update = (name: string, value: string | null) =>
    setParams(
      (p) => {
        if (value === null) p.delete(name);
        else p.set(name, value);
        return p;
      },
      { replace: true },
    );

  const total = items.data?.pages[0]?.total;
  const all = items.data?.pages.flatMap((p) => p.items) ?? [];

  return (
    <Box px="4" pt="calc(env(safe-area-inset-top) + 16px)">
      <Flex align="baseline" justify="space-between" mb="4">
        <Heading size="2xl" fontWeight="bold" letterSpacing="tight">
          {isShow ? t("Séries", "Shows") : t("Films", "Movies")}
        </Heading>
        {total != null && (
          <Text fontSize="sm" color="fg.muted">
            {total} {isShow ? t("séries", "shows") : t("films", "movies")}
          </Text>
        )}
      </Flex>

      {continueItems.length > 0 && !unwatched && (
        <Box mb="6">
          <Text fontSize="sm" fontWeight="semibold" color="fg.muted" mb="2">
            {t("Reprendre", "Continue watching")}
          </Text>
          <Stack gap="2">
            {continueItems.map((i) => (
              <ResumeCard key={i.ratingKey} item={i} />
            ))}
          </Stack>
        </Box>
      )}

      <HStack gap="2" mb="4" wrap="wrap">
        <NativeSelect.Root size="sm" width="auto">
          <NativeSelect.Field value={sort} onChange={(e) => update("tri", e.target.value === SORTS[0]!.value ? null : e.target.value)} borderRadius="full" bg="bg.muted" borderWidth="0">
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </NativeSelect.Field>
          <NativeSelect.Indicator />
        </NativeSelect.Root>
        <Button
          size="sm"
          borderRadius="full"
          variant={unwatched ? "solid" : "subtle"}
          colorPalette={unwatched ? "brand" : "gray"}
          onClick={() => update("nonvus", unwatched ? null : "1")}
        >
          {t("Non vus", "Unwatched")}
        </Button>
      </HStack>

      <Grid templateColumns={{ base: "repeat(3, 1fr)", sm: "repeat(4, 1fr)", md: "repeat(6, 1fr)", xl: "repeat(8, 1fr)" }} gap="3" rowGap="4">
        {items.isPending
          ? Array.from({ length: 12 }, (_, i) => <Skeleton key={i} aspectRatio={2 / 3} borderRadius="lg" />)
          : all.map((item) => <Poster key={item.ratingKey} item={item} />)}
      </Grid>

      {items.isError && !items.data && (
        <Center py="8" color="fg.error">
          {items.error.message}
        </Center>
      )}
      <Box ref={sentinel} h="1px" />
      {items.isFetchingNextPage && (
        <Center py="6">
          <Spinner color="brand.fg" />
        </Center>
      )}
    </Box>
  );
}

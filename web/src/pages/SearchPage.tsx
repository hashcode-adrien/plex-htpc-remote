import { Box, Center, Flex, Grid, Heading, Image, Input, InputGroup, Spinner, Text } from "@chakra-ui/react";
import { MagnifyingGlass } from "@phosphor-icons/react";
import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router";
import { imageUrl, useSearch, type Item } from "../api";
import { Poster } from "../components/Poster";
import { episodeCode, formatDuration } from "../format";
import { t } from "../i18n";

export function SearchPage() {
  const [params, setParams] = useSearchParams();
  const [text, setText] = useState(params.get("q") ?? "");
  const [query, setQuery] = useState(text);

  // Saisie temporisée : une requête 250 ms après la dernière frappe.
  useEffect(() => {
    const timer = setTimeout(() => {
      setQuery(text);
      setParams(text ? { q: text } : {}, { replace: true });
    }, 250);
    return () => clearTimeout(timer);
  }, [text, setParams]);

  const search = useSearch(query);
  const results = query.trim().length >= 2 ? (search.data ?? []) : [];
  const titles = results.filter((i) => i.type !== "episode");
  const episodes = results.filter((i) => i.type === "episode");

  return (
    <Box px="4" pt="calc(env(safe-area-inset-top) + 16px)">
      <Heading size="2xl" fontWeight="bold" letterSpacing="tight" mb="4">
        {t("Rechercher", "Search")}
      </Heading>
      <InputGroup startElement={<MagnifyingGlass />} endElement={search.isFetching ? <Spinner size="xs" /> : undefined} mb="6">
        <Input
          autoFocus
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={t("Film, série, épisode…", "Movie, show, episode…")}
          borderRadius="full"
          bg="bg.muted"
          borderWidth="0"
          size="lg"
          fontSize="16px"
          enterKeyHint="search"
        />
      </InputGroup>

      {titles.length > 0 && (
        <Grid templateColumns={{ base: "repeat(3, 1fr)", sm: "repeat(4, 1fr)", md: "repeat(6, 1fr)" }} gap="3" rowGap="4" mb="6">
          {titles.map((i) => (
            <Poster key={i.ratingKey} item={i} />
          ))}
        </Grid>
      )}

      {episodes.length > 0 && (
        <>
          <Text fontSize="sm" fontWeight="semibold" color="fg.muted" mb="2">
            {t("Épisodes", "Episodes")}
          </Text>
          {episodes.map((i) => (
            <EpisodeLink key={i.ratingKey} item={i} />
          ))}
        </>
      )}

      {query.trim().length >= 2 && !search.isFetching && results.length === 0 && (
        <Center py="10" color="fg.muted">
          {t("Aucun résultat", "No results")}
        </Center>
      )}
    </Box>
  );
}

function EpisodeLink({ item }: { item: Item }) {
  return (
    <Link to={`/item/${item.ratingKey}`}>
      <Flex gap="3" py="2" align="center">
        <Image src={imageUrl(item.thumb, 112, 63)} alt="" w="28" h="16" objectFit="cover" borderRadius="md" bg="bg.muted" flexShrink="0" />
        <Box minW="0">
          <Text fontSize="sm" fontWeight="medium" lineClamp={1}>
            {item.title}
          </Text>
          <Text fontSize="xs" color="fg.muted" lineClamp={1}>
            {item.grandparentTitle} · {episodeCode(item.parentIndex, item.index)} · {formatDuration(item.duration)}
          </Text>
        </Box>
      </Flex>
    </Link>
  );
}

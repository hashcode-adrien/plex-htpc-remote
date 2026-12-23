import { AspectRatio, Box, Center, Image, Text } from "@chakra-ui/react";
import { Check, FilmSlate } from "@phosphor-icons/react";
import { Link } from "react-router";
import { imageUrl, type Item } from "../api";

/** Affiche d'un film ou d'une série (2:3), lien vers la fiche. */
export function Poster({ item, width = 160 }: { item: Item; width?: number }) {
  const unwatched = item.type === "show" && item.leafCount != null ? item.leafCount - (item.viewedLeafCount ?? 0) : 0;
  const progress = item.viewOffset && item.duration ? item.viewOffset / item.duration : 0;
  const src = imageUrl(item.thumb, width, width * 1.5);

  return (
    <Link to={`/item/${item.ratingKey}`} aria-label={item.title}>
      <Box>
        <AspectRatio ratio={2 / 3}>
          <Box
            borderRadius="lg"
            overflow="hidden"
            bg="bg.muted"
            position="relative"
            boxShadow="0 4px 16px rgba(0,0,0,0.45)"
            _active={{ transform: "scale(0.97)" }}
            transition="transform 0.12s"
          >
            {src ? (
              <Image src={src} alt="" loading="lazy" w="full" h="full" objectFit="cover" />
            ) : (
              <Center color="fg.subtle" fontSize="3xl">
                <FilmSlate />
              </Center>
            )}
            {item.watched && (
              <Center position="absolute" top="1.5" right="1.5" boxSize="5" borderRadius="full" bg="brand.solid" color="brand.contrast" fontSize="xs">
                <Check weight="bold" />
              </Center>
            )}
            {unwatched > 0 && !item.watched && (
              <Center position="absolute" top="1.5" right="1.5" minW="5" h="5" px="1.5" borderRadius="full" bg="brand.solid" color="brand.contrast" fontSize="2xs" fontWeight="bold">
                {unwatched}
              </Center>
            )}
            {progress > 0 && progress < 1 && (
              <Box position="absolute" insetX="0" bottom="0" h="1" bg="blackAlpha.700">
                <Box h="full" w={`${progress * 100}%`} bg="brand.solid" />
              </Box>
            )}
          </Box>
        </AspectRatio>
        <Text mt="1.5" fontSize="xs" fontWeight="medium" lineClamp={1}>
          {item.type === "episode" ? item.grandparentTitle : item.title}
        </Text>
        <Text fontSize="2xs" color="fg.muted" lineClamp={1}>
          {item.type === "episode" ? item.title : item.year}
        </Text>
      </Box>
    </Link>
  );
}

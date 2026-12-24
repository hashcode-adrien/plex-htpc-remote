import { Box, Flex, IconButton, Image, Text } from "@chakra-ui/react";
import { Pause, Play } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useNavigate } from "react-router";
import { imageUrl, sendPlayback, type NowPlaying } from "../api";
import { tap } from "../format";
import { notifyError } from "../toaster";
import { t } from "../i18n";

export function MiniPlayer({ nowPlaying }: { nowPlaying: NowPlaying }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { item, state, viewOffset, duration } = nowPlaying;
  const playing = state === "playing";

  const toggle = async () => {
    tap();
    try {
      await sendPlayback(playing ? "pause" : "play");
      await queryClient.invalidateQueries({ queryKey: ["player"] });
    } catch (e) {
      notifyError(e);
    }
  };

  return (
    <Box mx="2" mb="2" borderRadius="xl" bg="bg.emphasized/95" backdropFilter="blur(16px)" overflow="hidden" boxShadow="lg">
      <Flex align="center" gap="3" p="2" onClick={() => navigate("/remote")} cursor="pointer">
        <Image src={imageUrl(item.thumb, 40, 60)} alt="" w="10" h="15" objectFit="cover" borderRadius="md" bg="bg.muted" />
        <Box flex="1" minW="0">
          <Text fontSize="sm" fontWeight="semibold" lineClamp={1}>
            {item.grandparentTitle ?? item.title}
          </Text>
          <Text fontSize="xs" color="fg.muted" lineClamp={1}>
            {item.grandparentTitle ? item.title : state === "paused" ? t("En pause", "Paused") : t("En lecture", "Playing")}
          </Text>
        </Box>
        <IconButton
          aria-label={playing ? "Pause" : t("Lecture", "Play")}
          variant="ghost"
          size="lg"
          fontSize="24px"
          onClick={(e) => {
            e.stopPropagation();
            void toggle();
          }}
        >
          {playing ? <Pause weight="fill" /> : <Play weight="fill" />}
        </IconButton>
      </Flex>
      <Box h="2px" bg="whiteAlpha.200">
        <Box h="full" w={`${duration ? (viewOffset / duration) * 100 : 0}%`} bg="brand.solid" />
      </Box>
    </Box>
  );
}

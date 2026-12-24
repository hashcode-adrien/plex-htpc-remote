import { Box, Flex, Text } from "@chakra-ui/react";
import { FilmSlate, MagnifyingGlass, MonitorPlay, Television } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, type ReactNode } from "react";
import { Navigate, NavLink, Route, Routes, useLocation } from "react-router";
import { useLibraries, usePlayer } from "./api";
import { MiniPlayer } from "./components/MiniPlayer";
import { DetailPage } from "./pages/DetailPage";
import { LibraryPage } from "./pages/LibraryPage";
import { RemotePage } from "./pages/RemotePage";
import { SearchPage } from "./pages/SearchPage";
import { SettingsPage } from "./pages/SettingsPage";
import { tabBarHeight, useShortLandscape } from "./viewport";
import { t } from "./i18n";

export function App() {
  const location = useLocation();
  const onRemote = location.pathname === "/remote";
  const libraries = useLibraries();
  const player = usePlayer(onRemote);
  const first = libraries.data?.[0];
  const queryClient = useQueryClient();
  const playingKey = player.data?.nowPlaying?.item.ratingKey;
  // Épisode ou média changé : fiches, saisons et « À suivre » sont périmés (le serveur est mis à jour ~5 s plus tard).
  useEffect(() => {
    if (!playingKey) return;
    const refresh = () => {
      for (const key of ["item", "children", "continue"]) void queryClient.invalidateQueries({ queryKey: [key] });
    };
    refresh();
    const timer = setTimeout(refresh, 7000);
    return () => clearTimeout(timer);
  }, [playingKey, queryClient]);
  const mini = !onRemote && !!player.data?.nowPlaying;
  const compact = useShortLandscape();
  const tabH = tabBarHeight(compact);

  return (
    <Box
      minH={onRemote ? undefined : "100dvh"}
      pb={onRemote ? undefined : `calc(${tabH + (mini ? 76 : 8)}px + env(safe-area-inset-bottom))`}
      px="env(safe-area-inset-left) env(safe-area-inset-right)"
    >
      <Routes>
        <Route path="/" element={first ? <Navigate to={`/library/${first.key}`} replace /> : null} />
        <Route path="/library/:key" element={<LibraryPage />} />
        <Route path="/item/:key" element={<DetailPage />} />
        <Route path="/search" element={<SearchPage />} />
        <Route path="/settings" element={<SettingsPage />} />
        <Route path="/remote" element={<RemotePage status={player.data} loading={player.isPending && !player.isError} unreachable={player.isError && !player.data} reconnecting={player.isRefetchError} />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>

      <Box position="fixed" insetX="0" bottom="0" zIndex="sticky">
        {mini && player.data?.nowPlaying && <MiniPlayer nowPlaying={player.data.nowPlaying} />}
        <Flex
          as="nav"
          bg="bg.panel/92"
          backdropFilter="blur(16px)"
          borderTopWidth="1px"
          borderColor="whiteAlpha.100"
          pb="env(safe-area-inset-bottom)"
          justify="space-around"
        >
          {libraries.data?.map((l) => (
            <Tab key={l.key} to={`/library/${l.key}`} icon={l.type === "movie" ? <FilmSlate /> : <MonitorPlay />} compact={compact}>
              {l.type === "movie" ? t("Films", "Movies") : t("Séries", "Shows")}
            </Tab>
          ))}
          <Tab to="/search" icon={<MagnifyingGlass />} compact={compact}>
            {t("Rechercher", "Search")}
          </Tab>
          <Tab to="/remote" icon={<Television />} compact={compact}>
            {t("Télécommande", "Remote")}
          </Tab>
        </Flex>
      </Box>
    </Box>
  );
}

function Tab({ to, icon, compact, children }: { to: string; icon: ReactNode; compact: boolean; children: ReactNode }) {
  return (
    <NavLink to={to} style={{ flex: 1 }} aria-label={typeof children === "string" ? children : undefined}>
      {({ isActive }) => (
        <Flex
          direction="column"
          align="center"
          gap="1"
          h={`${tabBarHeight(compact)}px`}
          justify="center"
          color={isActive ? "brand.fg" : "fg.muted"}
          fontSize={compact ? "22px" : "26px"}
          transition="color 0.15s"
        >
          {icon}
          {!compact && (
            <Text fontSize="2xs" fontWeight="medium">
              {children}
            </Text>
          )}
        </Flex>
      )}
    </NavLink>
  );
}

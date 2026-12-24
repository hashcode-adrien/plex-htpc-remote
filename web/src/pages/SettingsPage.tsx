import { Box, Button, Center, Flex, Heading, IconButton, Input, Slider, Spinner, Stack, Text } from "@chakra-ui/react";
import { CaretLeft, CheckCircle, LockSimple, WarningCircle } from "@phosphor-icons/react";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { useNavigate } from "react-router";
import {
  ApiError,
  createPin,
  login,
  logout,
  saveHtpcConfig,
  saveSettings,
  setUnlockPassword,
  useAdminStatus,
  useApplyStatus,
  useHtpcConfig,
  useSettings,
  useVolume,
  type Json,
} from "../api";
import { ConfigEditor } from "../components/ConfigEditor";
import { notifyError } from "../toaster";
import { t } from "../i18n";

/**
 * Réglages, protégés par un code PIN (choisi à la première ouverture ; la télécommande reste libre d'accès) :
 * bornes du volume, mot de passe du déverrouillage et configuration de HTPC Companion (kiosque, économiseur…).
 */
export function SettingsPage() {
  const navigate = useNavigate();
  const status = useAdminStatus();

  return (
    <Box px="4" pt="calc(env(safe-area-inset-top) + 16px)" maxW="xl" mx="auto">
      <Flex align="center" gap="1" mb="6" ms="-2">
        <IconButton aria-label={t("Retour à la télécommande", "Back to the remote")} variant="ghost" borderRadius="full" fontSize="22px" onClick={() => navigate("/remote")}>
          <CaretLeft />
        </IconButton>
        <Heading size="2xl" fontWeight="bold" letterSpacing="tight" flex="1">
          {t("Réglages", "Settings")}
        </Heading>
        {status.data?.signedIn && <SignOut />}
      </Flex>

      {!status.data ? (
        <Center py="10">{status.isError ? <Text color="fg.muted">{status.error.message}</Text> : <Spinner color="brand.fg" />}</Center>
      ) : !status.data.pinSet ? (
        <PinForm create />
      ) : !status.data.signedIn ? (
        <PinForm />
      ) : (
        <Stack gap="4" pb="6">
          <VolumeBounds />
          <UnlockPassword />
          <HtpcCompanion />
          <ChangePin />
        </Stack>
      )}
    </Box>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack p="4" gap="2" borderRadius="2xl" bg="bg.muted">
      <Text fontWeight="semibold">{title}</Text>
      {children}
    </Stack>
  );
}

function PinInput({ value, onChange, placeholder, autoFocus }: { value: string; onChange: (v: string) => void; placeholder: string; autoFocus?: boolean }) {
  return (
    <Input
      type="password"
      inputMode="numeric"
      autoComplete="off"
      maxLength={12}
      placeholder={placeholder}
      value={value}
      autoFocus={autoFocus}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      bg="bg.emphasized"
      borderWidth="0"
      size="lg"
      letterSpacing="0.3em"
      textAlign="center"
    />
  );
}

/** Saisie du code ; `create` : premier code (deux saisies). */
function PinForm({ create }: { create?: boolean }) {
  const queryClient = useQueryClient();
  const [pin, setPin] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (create && pin !== confirm) {
      setError(t("Les deux codes sont différents.", "The two codes do not match."));
      return;
    }
    setBusy(true);
    setError(null);
    (create ? createPin(pin) : login(pin))
      .then(() => queryClient.invalidateQueries({ queryKey: ["admin"] }))
      .catch((err: unknown) => {
        setPin("");
        setConfirm("");
        setError(err instanceof Error ? err.message : t("Erreur", "Error"));
      })
      .finally(() => setBusy(false));
  };

  return (
    <form onSubmit={submit}>
      <Stack p="5" gap="4" borderRadius="2xl" bg="bg.muted" align="center" textAlign="center">
        <LockSimple size={36} />
        <Text fontSize="sm" color="fg.muted">
          {create
            ? t(
                "Choisissez un code (4 à 12 chiffres). Il sera demandé pour ouvrir les réglages, une fois par mois sur chaque téléphone.",
                "Choose a code (4 to 12 digits). It will be asked for to open the settings, once a month on each phone.",
              )
            : t("Code des réglages", "Settings code")}
        </Text>
        <PinInput value={pin} onChange={setPin} placeholder={t("Code", "Code")} autoFocus />
        {create && <PinInput value={confirm} onChange={setConfirm} placeholder={t("Confirmer le code", "Confirm the code")} />}
        {error && (
          <Text fontSize="sm" color="red.fg">
            {error}
          </Text>
        )}
        <Button type="submit" colorPalette="brand" w="full" loading={busy} disabled={pin.length < 4}>
          {create ? t("Enregistrer le code", "Save the code") : t("Ouvrir", "Open")}
        </Button>
      </Stack>
    </form>
  );
}

function SignOut() {
  const queryClient = useQueryClient();
  return (
    <Button
      size="sm"
      variant="ghost"
      onClick={() =>
        logout()
          .then(() => queryClient.invalidateQueries({ queryKey: ["admin"] }))
          .catch(notifyError)
      }
    >
      {t("Verrouiller", "Lock")}
    </Button>
  );
}

/** Bornes du curseur de volume (échelle de l'ampli), partagées par tous les téléphones. */
function VolumeBounds() {
  const queryClient = useQueryClient();
  const settings = useSettings();
  const ampMax = useVolume().data?.max ?? 98;
  const [range, setRange] = useState<number[] | null>(null);
  const [min = 20, max = 60] = range ?? (settings.data ? [settings.data.volumeMin, settings.data.volumeMax] : []);

  const save = (values: number[]) => {
    const [volumeMin = min, volumeMax = max] = values;
    saveSettings({ volumeMin, volumeMax })
      .then((s) => queryClient.setQueryData(["settings"], s))
      .catch(notifyError)
      .finally(() => setRange(null));
  };

  return (
    <Card title={t("Volume de l'ampli", "Receiver volume")}>
      <Text fontSize="sm" color="fg.muted">
        {t(
          "Le curseur de la télécommande va du minimum au maximum ; elle ne règle jamais le volume au-delà (80 = 0 dB).",
          "The slider on the remote goes from the minimum to the maximum; the remote never sets the volume beyond them (80 = 0 dB).",
        )}
      </Text>
      <Slider.Root
        mt="4"
        size="lg"
        colorPalette="brand"
        min={0}
        max={ampMax}
        step={1}
        minStepsBetweenThumbs={1}
        value={[min, max]}
        disabled={!settings.data}
        onValueChange={(e) => setRange(e.value)}
        onValueChangeEnd={(e) => save(e.value)}
        aria-label={[t("Volume minimum", "Minimum volume"), t("Volume maximum", "Maximum volume")]}
      >
        <Slider.Control>
          <Slider.Track bg="whiteAlpha.300">
            <Slider.Range />
          </Slider.Track>
          <Slider.Thumbs />
        </Slider.Control>
      </Slider.Root>
      <Flex justify="space-between" mt="2" fontVariantNumeric="tabular-nums">
        <Bound label="Minimum" value={min} />
        <Bound label="Maximum" value={max} end />
      </Flex>
    </Card>
  );
}

function Bound({ label, value, end }: { label: string; value: number; end?: boolean }) {
  return (
    <Box textAlign={end ? "end" : "start"}>
      <Text fontSize="xs" color="fg.muted">
        {label}
      </Text>
      <Text fontSize="2xl" fontWeight="bold">
        {value}
      </Text>
    </Box>
  );
}

/** Mot de passe Windows du compte de la télé, pour le déverrouillage par Home Assistant (vérifié par Windows). */
function UnlockPassword() {
  const queryClient = useQueryClient();
  const htpc = useHtpcConfig();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const user = htpc.data?.config.HtpcUser;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setUnlockPassword(password)
      .then(() => {
        setPassword("");
        return queryClient.invalidateQueries({ queryKey: ["htpc-config"] });
      })
      .catch(notifyError)
      .finally(() => setBusy(false));
  };

  return (
    <Card title={t("Déverrouillage de la session", "Session unlock")}>
      <Text fontSize="sm" color="fg.muted">
        {htpc.isError
          ? htpc.error.message
          : htpc.data?.passwordUser
            ? t(
                `Mot de passe enregistré pour ${htpc.data.passwordUser}. Le changer ici si celui de Windows change.`,
                `Password saved for ${htpc.data.passwordUser}. Change it here if the Windows password changes.`,
              )
            : t(
                `Aucun mot de passe enregistré : Home Assistant ne peut pas déverrouiller ${typeof user === "string" ? user : "la session"}.`,
                `No password saved: Home Assistant cannot unlock ${typeof user === "string" ? user : "the session"}.`,
              )}
      </Text>
      <form onSubmit={submit}>
        <Flex gap="2" mt="2">
          <Input
            type="password"
            autoComplete="new-password"
            placeholder={`${t("Mot de passe Windows", "Windows password")}${typeof user === "string" ? ` ${t("de", "for")} ${user}` : ""}`}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            bg="bg.emphasized"
            borderWidth="0"
            disabled={!htpc.data}
          />
          <Button type="submit" colorPalette="brand" loading={busy} disabled={!password}>
            {t("Enregistrer", "Save")}
          </Button>
        </Flex>
      </form>
    </Card>
  );
}

/** config.json de HTPC Companion : modifié en local, enregistré puis appliqué (Install.ps1, par le service SYSTEM). */
function HtpcCompanion() {
  const queryClient = useQueryClient();
  const htpc = useHtpcConfig();
  const [draft, setDraft] = useState<{ [key: string]: Json } | null>(null);
  const [busy, setBusy] = useState(false);
  const [since, setSince] = useState<string | null>(null);
  const apply = useApplyStatus(since !== null);
  const last = apply.data?.status;
  const current = last && since && last.at >= since ? last : null;

  // Application terminée : relevés arrêtés, configuration relue.
  useEffect(() => {
    if (current && current.state !== "running") {
      setSince(null);
      void queryClient.invalidateQueries({ queryKey: ["htpc-config"] });
    }
  }, [current, queryClient]);

  if (htpc.isError) {
    return (
      <Card title="HTPC Companion">
        <Text fontSize="sm" color="fg.muted">
          {htpc.error instanceof ApiError ? htpc.error.message : t("HTPC Companion injoignable.", "HTPC Companion cannot be reached.")}
        </Text>
      </Card>
    );
  }
  if (!htpc.data) {
    return (
      <Center py="6">
        <Spinner color="brand.fg" />
      </Center>
    );
  }

  const value = draft ?? htpc.data.config;
  const save = () => {
    if (!draft) return;
    setBusy(true);
    const started = new Date(Date.now() - 2000).toISOString();
    saveHtpcConfig(draft)
      .then(({ parts }) => {
        setDraft(null);
        if (parts.length > 0) setSince(started);
        return queryClient.invalidateQueries({ queryKey: ["htpc-config"] });
      })
      .catch(notifyError)
      .finally(() => setBusy(false));
  };
  const shown = current ?? (since ? null : last);

  return (
    <Stack gap="4">
      <Text fontSize="lg" fontWeight="bold" mt="2">
        HTPC Companion
      </Text>
      <ConfigEditor value={value} onChange={setDraft} />
      <Box position="sticky" bottom="calc(72px + env(safe-area-inset-bottom))" zIndex="docked">
        <Stack p="3" gap="2" borderRadius="2xl" bg="bg.panel/95" backdropFilter="blur(12px)" borderWidth="1px" borderColor="whiteAlpha.100">
          {since !== null ? (
            <Flex align="center" gap="2" fontSize="sm">
              <Spinner size="sm" color="brand.fg" />
              <Text>{t("Application en cours", "Applying")}{current?.parts ? ` (${current.parts.join(", ")})` : ""}…</Text>
            </Flex>
          ) : shown ? (
            <ApplyResult state={shown.state} parts={shown.parts} message={shown.message} log={apply.data?.log ?? []} />
          ) : null}
          <Flex gap="2">
            <Button flex="1" colorPalette="brand" loading={busy} disabled={!draft || since !== null} onClick={save}>
              {t("Enregistrer et appliquer", "Save and apply")}
            </Button>
            {draft && (
              <Button variant="subtle" onClick={() => setDraft(null)}>
                {t("Annuler", "Cancel")}
              </Button>
            )}
          </Flex>
        </Stack>
      </Box>
    </Stack>
  );
}

function ApplyResult({ state, parts, message, log }: { state: string; parts: string[]; message: string | null; log: string[] }) {
  const [open, setOpen] = useState(false);
  const ok = state === "done";
  return (
    <Stack gap="1" fontSize="sm">
      <Flex align="center" gap="2" color={ok ? "fg.muted" : "red.fg"}>
        {ok ? <CheckCircle weight="fill" /> : <WarningCircle weight="fill" />}
        <Text flex="1">
          {ok ? `${t("Appliqué :", "Applied:")} ${parts.join(", ")}` : state === "running" ? t("Application en cours…", "Applying…") : `${t("Échec :", "Failed:")} ${message ?? t("voir le journal", "see the log")}`}
        </Text>
        {log.length > 0 && (
          <Button size="xs" variant="ghost" onClick={() => setOpen(!open)}>
            {t("Journal", "Log")}
          </Button>
        )}
      </Flex>
      {open && (
        <Box as="pre" maxH="48" overflow="auto" p="2" borderRadius="md" bg="bg.emphasized" fontSize="2xs" whiteSpace="pre-wrap">
          {log.join("\n")}
        </Box>
      )}
    </Stack>
  );
}

function ChangePin() {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    createPin(pin)
      .then(() => {
        setPin("");
        setDone(true);
      })
      .catch(notifyError)
      .finally(() => setBusy(false));
  };
  return (
    <Card title={t("Code des réglages", "Settings code")}>
      <Text fontSize="sm" color="fg.muted">
        {done ? t("Code changé : les autres téléphones devront le saisir.", "Code changed: other phones will have to enter it.") : t("Changer le code ferme les réglages sur les autres téléphones.", "Changing the code locks the settings on the other phones.")}
      </Text>
      <form onSubmit={submit}>
        <Flex gap="2" mt="2">
          <PinInput value={pin} onChange={setPin} placeholder={t("Nouveau code", "New code")} />
          <Button type="submit" variant="subtle" loading={busy} disabled={pin.length < 4}>
            {t("Changer", "Change")}
          </Button>
        </Flex>
      </form>
    </Card>
  );
}

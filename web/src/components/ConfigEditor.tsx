import { Box, Input, NativeSelect, Stack, Switch, Text, Textarea } from "@chakra-ui/react";
import type { ReactNode } from "react";
import type { Json } from "../api";
import { t } from "../i18n";

type JsonObject = { [key: string]: Json };

/** Libellés des clés de config.json (HTPC Companion) ; « * » = n'importe quel nom (ex. application du kiosque). */
const LABELS: Record<string, string> = {
  HtpcUser: t("Compte affiché sur la télé", "Account shown on the TV"),
  Kiosk: t("Kiosque", "Kiosk"),
  "Kiosk.DefaultMode": t("Application par défaut", "Default app"),
  "Kiosk.HideTaskbar": t("Masquer la barre des tâches", "Hide the taskbar"),
  "Kiosk.Apps": t("Applications", "Apps"),
  "Kiosk.Apps.*.Processes": t("Processus (un par ligne, sans .exe)", "Processes (one per line, without .exe)"),
  "Kiosk.Apps.*.Launch": t("Lancement (chemin ou URI)", "Launch (path or URI)"),
  "Kiosk.Apps.*.PlexHtpc": t("Plex HTPC (corrige plex.ini avant le lancement)", "Plex HTPC (fixes plex.ini before launch)"),
  Plex: "Plex HTPC",
  "Plex.DisableScreensaver": t("Désactiver l'économiseur de Plex", "Disable Plex's screensaver"),
  "Plex.AudioDeviceNameMatch": t("Sortie audio (expression sur le nom)", "Audio output (pattern on the name)"),
  "Plex.PreferredAudioDeviceIds": t("Sorties audio préférées (identifiants, un par ligne)", "Preferred audio outputs (IDs, one per line)"),
  "Plex.AudioDeviceKind": t("Type de sortie audio", "Audio output type"),
  "Plex.AudioWaitSeconds": t("Attente de la sortie audio (s)", "Wait for the audio output (s)"),
  Output: t("Télé ou ampli éteints", "TV or receiver off"),
  "Output.Type": t("Détection", "Detection"),
  "Output.AudioDeviceNameMatch": t("Sortie audio (expression sur le nom)", "Audio output (pattern on the name)"),
  "Output.OnAudioDeviceIds": t("Sorties « allumé » (identifiants, un par ligne)", "Outputs meaning “on” (IDs, one per line)"),
  "Output.Host": t("Adresse de l'ampli", "Receiver address"),
  "Output.Port": t("Port de l'ampli", "Receiver port"),
  Screensaver: t("Économiseur d'écran (Aerial)", "Screensaver (Aerial)"),
  "Screensaver.Mode": t("Vidéos", "Videos"),
  "Screensaver.WindowsHdr": t("HDR de Windows", "Windows HDR"),
  "Screensaver.TimeoutSeconds": t("Délai avant l'économiseur (s)", "Delay before the screensaver (s)"),
  "Screensaver.HdrVideoFolder": t("Dossier des vidéos HDR", "HDR video folder"),
  "Screensaver.AerialVersion": t("Version d'Aerial", "Aerial version"),
  "Screensaver.AerialSha256": t("Empreinte SHA-256 d'Aerial", "Aerial SHA-256 hash"),
  "Screensaver.ProcessName": t("Processus d'Aerial", "Aerial process"),
  Power: t("Alimentation", "Power"),
  "Power.NoLockOnDisplayOff": t("Ne pas verrouiller quand l'écran s'éteint", "Do not lock when the display turns off"),
  "Power.DisplayOffMinutes": t("Extinction de l'écran (min, 0 = jamais)", "Turn the display off after (min, 0 = never)"),
  Unlock: t("Déverrouillage par Home Assistant", "Unlock from Home Assistant"),
  "Unlock.HomeAssistantIp": t("Adresse IP de Home Assistant", "Home Assistant IP address"),
  "Unlock.ApiPort": t("Port de l'API", "API port"),
  "Unlock.ArmSeconds": t("Durée de validité d'une demande (s)", "How long a request stays valid (s)"),
  "Unlock.DisconnectOtherSessions": t("Déconnecter les autres sessions", "Disconnect other sessions"),
  SystemBridge: "System Bridge",
  "SystemBridge.Port": "Port",
  "SystemBridge.ExePath": t("Programme", "Program"),
  "SystemBridge.HomeAssistantUrl": t("Adresse de Home Assistant", "Home Assistant address"),
};

const CHOICES: Record<string, { value: string; label: string }[]> = {
  "Output.Type": [
    { value: "audio", label: t("Sortie audio HDMI", "HDMI audio output") },
    { value: "denon", label: t("Ampli Denon (Telnet)", "Denon receiver (Telnet)") },
    { value: "marantz", label: t("Ampli Marantz (Telnet)", "Marantz receiver (Telnet)") },
    { value: "none", label: t("Aucune", "None") },
  ],
  "Screensaver.Mode": [
    { value: "hdr", label: t("HDR 4K (fichiers téléchargés)", "4K HDR (downloaded files)") },
    { value: "sdr", label: t("SDR (catalogue en ligne)", "SDR (online catalog)") },
  ],
  "Screensaver.WindowsHdr": [
    { value: "on", label: t("Activé", "On") },
    { value: "off", label: t("Désactivé", "Off") },
    { value: "unchanged", label: t("Inchangé", "Unchanged") },
  ],
};

function labelOf(path: string[]) {
  const exact = path.join(".");
  const wildcard = path.map((p, i) => (i === 2 && path[0] === "Kiosk" && path[1] === "Apps" ? "*" : p)).join(".");
  const last = path[path.length - 1] ?? "";
  if (last === "Enabled") return t("Activé", "Enabled");
  return LABELS[exact] ?? LABELS[wildcard] ?? last;
}

function choicesOf(path: string[], root: JsonObject) {
  const key = path.join(".");
  if (key === "Kiosk.DefaultMode") {
    const apps = (root.Kiosk as JsonObject | undefined)?.Apps as JsonObject | undefined;
    return Object.keys(apps ?? {}).map((m) => ({ value: m, label: m }));
  }
  return CHOICES[key];
}

const isObject = (v: Json): v is JsonObject => typeof v === "object" && v !== null && !Array.isArray(v);

/** Copie de `root` avec `value` à l'emplacement `path`. */
export function setIn(root: JsonObject, path: string[], value: Json): JsonObject {
  const [head, ...rest] = path;
  if (head === undefined) return root;
  const child = root[head];
  return { ...root, [head]: rest.length === 0 ? value : setIn(isObject(child ?? null) ? (child as JsonObject) : {}, rest, value) };
}

/**
 * Formulaire généré depuis config.json : une carte par section, interrupteur pour les booléens, liste déroulante pour les
 * valeurs connues, une ligne par élément pour les listes. Les clés inconnues restent modifiables (libellé = nom de la clé).
 */
export function ConfigEditor({ value, onChange }: { value: JsonObject; onChange: (next: JsonObject) => void }) {
  const general = Object.entries(value).filter(([, v]) => !isObject(v));
  const sections = Object.entries(value).filter(([, v]) => isObject(v)) as [string, JsonObject][];
  const set = (path: string[], v: Json) => onChange(setIn(value, path, v));

  return (
    <Stack gap="4">
      {general.length > 0 && (
        <Section title={t("Général", "General")}>
          {general.map(([k, v]) => (
            <Field key={k} path={[k]} value={v} root={value} onSet={set} />
          ))}
        </Section>
      )}
      {sections.map(([k, v]) => (
        <Section key={k} title={labelOf([k])}>
          <Fields path={[k]} value={v} root={value} onSet={set} />
        </Section>
      ))}
    </Stack>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <Stack p="4" gap="3" borderRadius="2xl" bg="bg.muted">
      <Text fontWeight="semibold">{title}</Text>
      {children}
    </Stack>
  );
}

type FieldProps = { path: string[]; value: Json; root: JsonObject; onSet: (path: string[], v: Json) => void };

function Fields({ path, value, root, onSet }: FieldProps & { value: JsonObject }) {
  // « Activé » en premier : il commande le reste de la section.
  const entries = Object.entries(value).sort(([a], [b]) => (a === "Enabled" ? -1 : b === "Enabled" ? 1 : 0));
  return (
    <>
      {entries.map(([k, v]) =>
        isObject(v) ? (
          <Stack key={k} gap="3" ps="3" borderStartWidth="2px" borderColor="whiteAlpha.200">
            <Text fontSize="sm" fontWeight="semibold" color="fg.muted">
              {labelOf([...path, k])}
            </Text>
            <Fields path={[...path, k]} value={v} root={root} onSet={onSet} />
          </Stack>
        ) : (
          <Field key={k} path={[...path, k]} value={v} root={root} onSet={onSet} />
        ),
      )}
    </>
  );
}

function Field({ path, value, root, onSet }: FieldProps) {
  const label = labelOf(path);
  const set = (v: Json) => onSet(path, v);

  if (typeof value === "boolean") {
    return (
      <Switch.Root colorPalette="brand" checked={value} onCheckedChange={(e) => set(e.checked)} justifyContent="space-between" w="full">
        <Switch.Label fontSize="sm">{label}</Switch.Label>
        <Switch.HiddenInput />
        <Switch.Control />
      </Switch.Root>
    );
  }

  const choices = choicesOf(path, root);
  let input: ReactNode;
  if (choices && typeof value === "string") {
    input = (
      <NativeSelect.Root size="sm">
        <NativeSelect.Field value={value} onChange={(e) => set(e.target.value)} bg="bg.emphasized" borderWidth="0">
          {!choices.some((c) => c.value === value) && <option value={value}>{value}</option>}
          {choices.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </NativeSelect.Field>
        <NativeSelect.Indicator />
      </NativeSelect.Root>
    );
  } else if (Array.isArray(value)) {
    const numbers = value.length > 0 && value.every((x) => typeof x === "number");
    input = (
      <Textarea
        size="sm"
        bg="bg.emphasized"
        borderWidth="0"
        autoresize
        fontFamily="mono"
        fontSize="xs"
        value={value.map(String).join("\n")}
        onChange={(e) => {
          const lines = e.target.value.split("\n");
          set(numbers ? lines.filter((l) => l.trim()).map(Number) : lines);
        }}
        onBlur={() => set(value.filter((x) => String(x).trim() !== ""))}
      />
    );
  } else if (typeof value === "number") {
    input = (
      <Input
        size="sm"
        bg="bg.emphasized"
        borderWidth="0"
        type="number"
        inputMode="numeric"
        value={Number.isNaN(value) ? "" : value}
        onChange={(e) => set(e.target.value === "" ? 0 : Number(e.target.value))}
      />
    );
  } else {
    input = <Input size="sm" bg="bg.emphasized" borderWidth="0" value={typeof value === "string" ? value : ""} onChange={(e) => set(e.target.value)} />;
  }

  return (
    <Box>
      <Text fontSize="sm" mb="1">
        {label}
      </Text>
      {input}
    </Box>
  );
}

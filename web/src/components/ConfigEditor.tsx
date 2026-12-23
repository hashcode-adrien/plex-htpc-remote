import { Box, Input, NativeSelect, Stack, Switch, Text, Textarea } from "@chakra-ui/react";
import type { ReactNode } from "react";
import type { Json } from "../api";

type JsonObject = { [key: string]: Json };

/** Libellés des clés de config.json (HTPC Companion) ; « * » = n'importe quel nom (ex. application du kiosque). */
const LABELS: Record<string, string> = {
  HtpcUser: "Compte affiché sur la télé",
  Kiosk: "Kiosque",
  "Kiosk.DefaultMode": "Application par défaut",
  "Kiosk.HideTaskbar": "Masquer la barre des tâches",
  "Kiosk.Apps": "Applications",
  "Kiosk.Apps.*.Processes": "Processus (un par ligne, sans .exe)",
  "Kiosk.Apps.*.Launch": "Lancement (chemin ou URI)",
  "Kiosk.Apps.*.PlexHtpc": "Plex HTPC (corrige plex.ini avant le lancement)",
  Plex: "Plex HTPC",
  "Plex.DisableScreensaver": "Désactiver l'économiseur de Plex",
  "Plex.AudioDeviceNameMatch": "Sortie audio (expression sur le nom)",
  "Plex.PreferredAudioDeviceIds": "Sorties audio préférées (identifiants, un par ligne)",
  "Plex.AudioDeviceKind": "Type de sortie audio",
  "Plex.AudioWaitSeconds": "Attente de la sortie audio (s)",
  Output: "Télé ou ampli éteints",
  "Output.Type": "Détection",
  "Output.AudioDeviceNameMatch": "Sortie audio (expression sur le nom)",
  "Output.OnAudioDeviceIds": "Sorties « allumé » (identifiants, un par ligne)",
  "Output.Host": "Adresse de l'ampli",
  "Output.Port": "Port de l'ampli",
  Screensaver: "Économiseur d'écran (Aerial)",
  "Screensaver.Mode": "Vidéos",
  "Screensaver.WindowsHdr": "HDR de Windows",
  "Screensaver.TimeoutSeconds": "Délai avant l'économiseur (s)",
  "Screensaver.HdrVideoFolder": "Dossier des vidéos HDR",
  "Screensaver.AerialVersion": "Version d'Aerial",
  "Screensaver.AerialSha256": "Empreinte SHA-256 d'Aerial",
  "Screensaver.ProcessName": "Processus d'Aerial",
  Power: "Alimentation",
  "Power.NoLockOnDisplayOff": "Ne pas verrouiller quand l'écran s'éteint",
  "Power.DisplayOffMinutes": "Extinction de l'écran (min, 0 = jamais)",
  Unlock: "Déverrouillage par Home Assistant",
  "Unlock.HomeAssistantIp": "Adresse IP de Home Assistant",
  "Unlock.ApiPort": "Port de l'API",
  "Unlock.ArmSeconds": "Durée de validité d'une demande (s)",
  "Unlock.DisconnectOtherSessions": "Déconnecter les autres sessions",
  SystemBridge: "System Bridge",
  "SystemBridge.Port": "Port",
  "SystemBridge.ExePath": "Programme",
  "SystemBridge.HomeAssistantUrl": "Adresse de Home Assistant",
};

const CHOICES: Record<string, { value: string; label: string }[]> = {
  "Output.Type": [
    { value: "audio", label: "Sortie audio HDMI" },
    { value: "denon", label: "Ampli Denon (Telnet)" },
    { value: "marantz", label: "Ampli Marantz (Telnet)" },
    { value: "none", label: "Aucune" },
  ],
  "Screensaver.Mode": [
    { value: "hdr", label: "HDR 4K (fichiers téléchargés)" },
    { value: "sdr", label: "SDR (catalogue en ligne)" },
  ],
  "Screensaver.WindowsHdr": [
    { value: "on", label: "Activé" },
    { value: "off", label: "Désactivé" },
    { value: "unchanged", label: "Inchangé" },
  ],
};

function labelOf(path: string[]) {
  const exact = path.join(".");
  const wildcard = path.map((p, i) => (i === 2 && path[0] === "Kiosk" && path[1] === "Apps" ? "*" : p)).join(".");
  const last = path[path.length - 1] ?? "";
  if (last === "Enabled") return "Activé";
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
        <Section title="Général">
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

import { createSignal } from 'zinc:ui/solid';
import { theme, fg, bg, bd } from 'zinc:editor';
import { Button, Input as Field, Switch } from 'zinc:ui/nuxt';
import { settings, setSettings, Settings, saveSettings, appearance, chooseVault, setShowSettings, sync, guard, busy, expanded } from './state';
import { registerShortcuts, panel } from './desktop';

export function SettingsPage(): i32 {
  const current = settings();
  const [section, setSection] = createSignal('Éditeur');
  const [blink, setBlink] = createSignal(current.caretBlink);
  const [smooth, setSmooth] = createSignal(current.caretSmooth);
  const [shortcut, setShortcut] = createSignal(current.shortcut);
  const [clipboardShortcut, setClipboardShortcut] = createSignal(current.clipboardShortcut);
  const [remote, setRemote] = createSignal(current.gitRemote);
  const [size, setSize] = createSignal(String(current.editorFontSize));
  const [indentWidth, setIndentWidth] = createSignal(String(current.indentWidth));
  const [indentSpaces, setIndentSpaces] = createSignal(current.indentSpaces);
  const [width, setWidth] = createSignal(String(current.panelWidthPct));
  const [dark, setDark] = createSignal(current.theme === 'dark');
  const [git, setGit] = createSignal(current.gitEnabled);
  const [frequency, setFrequency] = createSignal(current.pushFrequency);
  const [time, setTime] = createSignal(current.pushTime);
  async function save(): Promise<void> {
    await guard(async (): Promise<void> => {
      const font = Number(size()), percent = Number(width());
      if (!Number.isFinite(font) || font < 10 || font > 32 || !Number.isFinite(percent) || percent < 10 || percent > 60) throw new Error('Police : 10 à 32 px. Largeur : 10 à 60 %.');
      if (!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time())) throw new Error('Heure attendue : HH:MM');
      const indent = Number(indentWidth());
      if (!Number.isInteger(indent) || indent < 1 || indent > 8) throw new Error('Indentation : un entier entre 1 et 8.');
      const next = new Settings();
      next.caretBlink = blink(); next.caretSmooth = smooth();
      next.indentWidth = indent; next.indentSpaces = indentSpaces();
      next.vaultPath = settings().vaultPath; next.lastNote = settings().lastNote; next.lastPushAt = settings().lastPushAt;
      next.theme = dark() ? 'dark' : 'light'; next.shortcut = shortcut(); next.clipboardShortcut = clipboardShortcut();
      next.gitRemote = remote().trim(); next.gitEnabled = git(); next.pushFrequency = frequency(); next.pushTime = time();
      next.editorFontSize = font; next.panelWidthPct = percent;
      setSettings(next);
      try { await registerShortcuts(); await saveSettings(); appearance(); if (!expanded()) panel(); setShowSettings(false); }
      catch (e) { setSettings(current); throw e; }
    });
  }
  const card = (): string => `flex-col p-4 gap-4 rounded-xl border ${bg(theme().elevated)} ${bd(theme().border)}`;
  const label = (): string => `text-[12px] ${fg(theme().text)}`;
  return <View className="grow flex-col min-h-0">
    <View className="px-4 pt-4 pb-3 flex-col gap-3">
      <View className="flex-row items-center"><Text className={`grow text-[20px] font-semibold ${fg(theme().text)}`}>Réglages</Text><Button icon="x" size="xs" variant="ghost" color="neutral" onClick={() => setShowSettings(false)} /></View>
      <Text className={`text-[12px] ${fg(theme().muted)}`}>Un espace de travail à ton rythme.</Text>
      <View className="flex-row flex-wrap gap-1"><For each={['Apparence', 'Éditeur', 'Raccourcis', 'Synchro']}>{(tab: string) => <Button label={tab} size="xs" color="neutral" variant={section() === tab ? 'soft' : 'ghost'} onClick={() => setSection(tab)} />}</For></View>
    </View>
    <ScrollView className="grow min-h-0"><View className="px-4 pb-4 flex-col gap-3">
      <Show when={section() === 'Apparence'}><View className="flex-col gap-3">
        <View className={card()}><Text className={`text-[13px] font-semibold ${fg(theme().text)}`}>Apparence</Text>
          <Switch label="Thème sombre" modelValue={dark} onUpdate={setDark} />
          <View className="flex-row items-center gap-3"><Text className={`grow ${label()}`}>Largeur du panneau (%)</Text><View className="w-[80]"><Field modelValue={width} onUpdate={setWidth} /></View></View>
        </View>
        <View className={card()}><Text className={`text-[13px] font-semibold ${fg(theme().text)}`}>Dossier de notes</Text><Text className={`text-[11px] ${fg(theme().muted)}`}>{settings().vaultPath || 'Aucun dossier'}</Text><Button label="Choisir un dossier…" icon="folder" color="neutral" variant="outline" size="sm" onClick={() => { chooseVault(); }} /></View>
      </View></Show>
      <Show when={section() === 'Éditeur'}><View className="flex-col gap-3">
        <View className={card()}><Text className={`text-[13px] font-semibold ${fg(theme().text)}`}>Texte et indentation</Text>
          <View className="flex-row items-center gap-3"><Text className={`grow ${label()}`}>Taille du texte (px)</Text><View className="w-[80]"><Field modelValue={size} onUpdate={setSize} /></View></View>
          <Switch label="Tab insère des espaces" modelValue={indentSpaces} onUpdate={setIndentSpaces} />
          <View className="flex-row items-center gap-3"><Text className={`grow ${label()}`}>Espaces par niveau</Text><View className="w-[80]"><Field modelValue={indentWidth} onUpdate={setIndentWidth} /></View></View>
          <Text className={`text-[11px] ${fg(theme().muted)}`}>De 1 à 8 espaces. Désactive l’option pour insérer de vraies tabulations.</Text>
        </View>
        <View className={card()}><Text className={`text-[13px] font-semibold ${fg(theme().text)}`}>Curseur</Text>
          <Switch label="Déplacement fluide" modelValue={smooth} onUpdate={setSmooth} />
          <Text className={`text-[11px] ${fg(theme().muted)}`}>Le curseur accompagne la saisie avec un mouvement court et discret.</Text>
          <Switch label="Clignotement" modelValue={blink} onUpdate={setBlink} />
          <Text className={`text-[11px] ${fg(theme().muted)}`}>Désactivé par défaut pour garder un repère stable.</Text>
        </View>
      </View></Show>
      <Show when={section() === 'Raccourcis'}><View className={card()}>
        <Text className={`text-[13px] font-semibold ${fg(theme().text)}`}>Accès rapide</Text>
        <Text className={label()}>Afficher les notes</Text><Field modelValue={shortcut} onUpdate={setShortcut} />
        <Text className={label()}>Afficher le presse-papiers</Text><Field modelValue={clipboardShortcut} onUpdate={setClipboardShortcut} />
        <Text className={`text-[11px] ${fg(theme().muted)}`}>Ajoute Maj au raccourci des notes pour créer une note instantanément. ⌘P recherche et crée des notes dans le panneau.</Text>
      </View></Show>
      <Show when={section() === 'Synchro'}><View className={card()}>
        <Text className={`text-[13px] font-semibold ${fg(theme().text)}`}>Historique et synchronisation</Text>
        <Switch label="Historique Git automatique" modelValue={git} onUpdate={setGit} />
        <Text className={label()}>Dépôt distant</Text><Field placeholder="git@… ou https://…" modelValue={remote} onUpdate={setRemote} />
        <Text className={label()}>Fréquence d’envoi</Text>
        <View className="flex-row flex-wrap gap-1">
          <Button label="Manuel" size="xs" variant={frequency() === 'manual' ? 'soft' : 'ghost'} onClick={() => setFrequency('manual')} />
          <Button label="Après édition" size="xs" variant={frequency() === 'onsave' ? 'soft' : 'ghost'} onClick={() => setFrequency('onsave')} />
          <Button label="Chaque heure" size="xs" variant={frequency() === 'hourly' ? 'soft' : 'ghost'} onClick={() => setFrequency('hourly')} />
          <Button label="Chaque jour" size="xs" variant={frequency() === 'daily' ? 'soft' : 'ghost'} onClick={() => setFrequency('daily')} />
        </View>
        <Show when={frequency() === 'daily'}><Field placeholder="18:00" modelValue={time} onUpdate={setTime} /></Show>
        <View className="flex-row gap-2"><Button label="Point Git" color="neutral" variant="outline" size="sm" disabled={busy()} onClick={() => { sync(false); }} /><Button label="Envoyer" color="neutral" variant="outline" size="sm" disabled={busy()} onClick={() => { sync(true); }} /></View>
      </View></Show>
    </View></ScrollView>
    <View className={`p-3 flex-row justify-end gap-2 border-t ${bd(theme().border)}`}><Button label="Annuler" variant="ghost" color="neutral" size="sm" onClick={() => setShowSettings(false)} /><Button label="Enregistrer" size="sm" disabled={busy()} onClick={() => { save(); }} /></View>
  </View>;
}

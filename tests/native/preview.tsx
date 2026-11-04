import '../../native/main';
import * as s from '../../native/state';
import * as ui from 'zinc:ui';
import { organize } from '../../native/desktop';
import { openPalette, changeQuery } from '../../native/Palette';
import * as sys from 'zinc:sys';
let started = false;
const timer = setInterval(() => {
  if (started || !s.ready() || s.busy()) return;
  started = true; clearInterval(timer);
  if (sys.env('NOTES_SCENE') === 'explorer') { organize(); console.log('EXPLORER_READY'); }
  else if (sys.env('NOTES_SCENE') === 'palette') { openPalette(); changeQuery('Dev/PHP/Premier cours'); console.log('PALETTE_READY'); }
  else if (sys.env('NOTES_SCENE') === 'reading') {
    s.setReadMode(true).then(() => console.log('PREVIEW_READY'));
  } else if (sys.env('NOTES_SCENE') === 'settings') { s.setShowSettings(true); console.log('SETTINGS_READY'); }
  else if (sys.env('NOTES_SCENE') === 'clipboard') { s.setShowClipboard(true); s.refreshClips(); console.log('CLIPBOARD_READY'); }
  else console.log('EDITOR_READY');
  setTimeout(() => console.log(ui.dump()), 100);
}, 20);

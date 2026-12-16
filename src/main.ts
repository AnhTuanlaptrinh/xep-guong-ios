import { StatusBar, Style } from '@capacitor/status-bar';
import './styles.css';
import { GlassIsleApp } from './ui/app';

async function initStatusBar(): Promise<void> {
  try {
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: '#0B131E' });
  } catch {
    // Web browser fallback
  }
}

void initStatusBar();

const root = document.getElementById('app');
if (root) {
  new GlassIsleApp(root);
}

import './style.css';
import { SavannaDiorama } from './SavannaDiorama';
import { GameUI } from './ui';

let game!: SavannaDiorama;

const ui = new GameUI({
  onRetry: () => game?.resetSlice(),
  onQualityChange: (mode) => game?.setQuality(mode),
  onZoomChange: (preset) => game?.setZoomPreset(preset),
  onAnimalSelect: (id) => game?.selectAnimal(id),
  onBiomeToggle: () => game?.toggleBiome(),
  onMuteToggle: () => game?.toggleMute() ?? false,
  onBreakFreeTap: () => game?.handleBreakFreeTap(),
  onDashTrigger: () => game?.triggerDash(),
  onItemTrigger: () => game?.triggerItem(),
});

const root = document.getElementById('game-root')!;
game = new SavannaDiorama(root, ui);
game.start();

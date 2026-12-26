import './style.css';
import { SavannaDiorama } from './SavannaDiorama';
import { GameUI } from './ui';

let game!: SavannaDiorama;

const ui = new GameUI({
  onRetry: () => game?.resetSlice(),
  onQualityChange: (mode) => game?.setQuality(mode),
  onBreakFreeTap: () => game?.handleBreakFreeTap(),
});

const root = document.getElementById('game-root')!;
game = new SavannaDiorama(root, ui);
game.start();

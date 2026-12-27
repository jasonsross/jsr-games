import './style.css';
import { ZooBreakGame } from './ZooBreakGame';
import { GameUI } from './ui';

let game!: ZooBreakGame;

const ui = new GameUI({
  onStartCampaign: () => game?.startCampaign(),
  onShowMenu: () => game?.pauseForMenu(),
  onPauseChange: (paused) => game?.setPaused(paused),
  onRetry: () => game?.resetLevel(),
  onNextLevel: () => game?.nextLevel(),
  onDifficultyChange: (mode) => game?.setDifficulty(mode),
  onQualityChange: (mode) => game?.setQuality(mode),
  onZoomChange: (preset) => game?.setZoomPreset(preset),
  onAnimalSelect: (id) => game?.selectAnimal(id),
  onLevelSelect: (id) => game?.startLevel(id),
  onMuteToggle: () => game?.toggleMute() ?? false,
  onBreakFreeTap: () => game?.handleBreakFreeTap(),
  onDashTrigger: () => game?.triggerDash(),
  onItemTrigger: () => game?.triggerItem(),
});

const root = document.getElementById('game-root')!;
game = new ZooBreakGame(root, ui);
game.start();

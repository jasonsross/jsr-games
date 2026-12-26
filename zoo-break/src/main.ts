import Phaser from 'phaser';
import './style.css';
import { SavannaScene } from './SavannaScene';
import { GameUI } from './ui';

let scene!: SavannaScene;

const ui = new GameUI({
  onRetry: () => scene?.resetSlice(),
  onQualityChange: (mode) => scene?.setQuality(mode),
  onBreakFreeTap: () => scene?.handleBreakFreeTap(),
});

scene = new SavannaScene(ui);

new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game-root',
  backgroundColor: '#2c4123',
  scale: {
    mode: Phaser.Scale.RESIZE,
    width: window.innerWidth,
    height: window.innerHeight,
  },
  render: {
    antialias: true,
    powerPreference: 'high-performance',
  },
  scene: [scene],
});

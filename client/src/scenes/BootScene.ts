import Phaser from 'phaser';
import { generateAllPixelArt } from '../rendering/PixelArtAssets';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create(): void {
    generateAllPixelArt(this);
    this.game.events.emit('boot-ready');
  }
}

export default BootScene;
import Phaser from 'phaser';
import { createTextures } from '../textures';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  create(): void {
    createTextures(this);
    this.game.events.emit('boot-ready');
  }
}

import Phaser from 'phaser';
import { GameSim, type Snapshot } from '../../shared/src/index';
import { BootScene } from './scenes/BootScene';
import { ArenaScene, type ArenaData } from './scenes/ArenaScene';
import { NetClient, defaultServerUrl } from './net';
import { UI, loadName, saveName, type RunScore } from './ui';
import { sfx } from './audio';

export class App {
  ui!: UI;
  game!: Phaser.Game;
  net: NetClient | null = null;
  sim: GameSim | null = null;
  scene: ArenaScene | null = null;
  serverUrl = defaultServerUrl();
  lastMode: 'solo' | 'coop' = 'solo';
  lastHardcore = false;
  lastName = loadName() || 'Survivor';
  gameRunning = false;
  inLobby = false;
  overShown = false;

  start(): void {
    // Phaser boots immediately and Scale.RESIZE measures this element. It must
    // have a real layout size before `new Phaser.Game(...)`, otherwise Phaser
    // creates 0x0 framebuffer attachments (INCOMPLETE_ATTACHMENT).
    const root = document.getElementById('game-root');
    if (root) {
      root.classList.remove('hidden');
      const rect = root.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) {
        root.style.position = 'fixed';
        root.style.inset = '0';
        root.style.width = '100vw';
        root.style.height = '100vh';
      }
    }

    this.ui = new UI(this);
    this.ui.showMenu();

    // Use WebGL by default for pixel art shaders and light effects.
    // Fallback to Canvas for environments where WebGL framebuffers are incomplete.
    // Opt into Canvas with ?canvas=1 if needed.
    const forceCanvas =
      typeof location !== 'undefined' && new URLSearchParams(location.search).has('canvas');
    
    // Try WebGL first, fallback to Canvas if it fails
    const tryWebGL = !forceCanvas;
    let renderer = tryWebGL ? Phaser.WEBGL : Phaser.CANVAS;
    
    // Check for WebGL support
    if (tryWebGL) {
      const canvas = document.createElement('canvas');
      const gl = canvas.getContext('webgl') || canvas.getContext('experimental-webgl');
      if (!gl) {
        renderer = Phaser.CANVAS;
      }
    }

    this.game = new Phaser.Game({
      type: renderer,
      parent: 'game-root',
      backgroundColor: '#070a09',
      scale: {
        mode: Phaser.Scale.RESIZE,
        autoCenter: Phaser.Scale.CENTER_BOTH,
        width: '100%',
        height: '100%',
      },
      render: {
        antialias: false, // Pixel perfect rendering
        roundPixels: true,
        pixelArt: true,
        powerPreference: 'high-performance',
      },
      disableContextMenu: true,
      scene: [BootScene, ArenaScene],
      fps: {
        target: 60,
        forceSetTimeOut: true,
      },
    });

    // Handle WebGL context loss
    if (renderer === Phaser.WEBGL) {
      this.game.renderer.on('contextlost', () => {
        console.warn('WebGL context lost, attempting to restore...');
      });
      this.game.renderer.on('contextrestored', () => {
        console.log('WebGL context restored');
        // Re-generate textures after context restore
        this.game.scene.getScene('BootScene')?.scene.restart();
      });
    }

    this.game.events.once('boot-ready', () => {
      this.ui.showMenu();
      console.info(
        `[little-rage] renderer=${renderer === Phaser.WEBGL ? 'WebGL' : 'Canvas'} ` +
          `canvas=${this.game.canvas.width}x${this.game.canvas.height}`,
      );
      // Expose for CDP testing
      (globalThis as unknown as Record<string, unknown>).__app = this;
    });
  }

  // ------------------------------------------------------------- solo

  startSolo(name: string, hardcore = false): void {
    this.lastName = name;
    this.lastHardcore = hardcore;
    saveName(name);
    this.lastMode = 'solo';
    sfx.ensure();
    const sim = new GameSim('solo', [{ id: 'me', name }], { hardcore });
    this.sim = sim;
    this.startArena({ mode: 'solo', sim, selfId: 'me' });
  }

  // ------------------------------------------------------------- net

  private async connectNet(): Promise<NetClient | null> {
    const net = new NetClient();
    try {
      await net.connect(this.serverUrl);
    } catch (err) {
      this.ui.setMenuError(
        `Could not reach the game server (${this.serverUrl}). ${(err as Error).message ?? ''}`,
      );
      this.ui.setLobbyError('Could not reach the game server.');
      return null;
    }
    this.wireNet(net);
    this.net = net;
    return net;
  }

  async createRoom(name: string, hardcore = false): Promise<void> {
    this.lastName = name;
    this.lastHardcore = hardcore;
    saveName(name);
    sfx.ensure();
    this.ui.showLobby();
    const net = await this.connectNet();
    if (!net) {
      this.ui.showMenu();
      return;
    }
    this.inLobby = true;
    net.createRoom(name, hardcore);
  }

  async joinRoom(code: string, name: string): Promise<void> {
    this.lastName = name;
    saveName(name);
    sfx.ensure();
    this.ui.showLobby();
    const net = await this.connectNet();
    if (!net) {
      this.ui.showMenu();
      return;
    }
    this.inLobby = true;
    net.joinRoom(code, name);
  }

  private wireNet(net: NetClient): void {
    net.events.lobby = (msg) => {
      this.ui.updateLobby(msg);
    };
    net.events.started = (you) => {
      this.lastMode = 'coop';
      this.inLobby = false;
      this.startArena({ mode: 'coop', net, selfId: you });
    };
    net.events.snapshot = (s) => {
      this.scene?.onNetworkSnapshot(s);
    };
    net.events.error = (msg) => {
      if (this.gameRunning) {
        this.ui.toast(msg, true);
      } else {
        this.ui.setLobbyError(msg);
        this.ui.setMenuError(msg);
      }
    };
    net.events.closed = (reason) => {
      if (this.gameRunning) {
        this.ui.toast('Disconnected: ' + reason, true);
        window.setTimeout(() => this.toMenu(), 900);
      } else if (this.inLobby) {
        this.inLobby = false;
        this.toMenu();
        this.ui.setMenuError('Disconnected: ' + reason);
      }
    };
    net.events.leaderboard = (entries) => {
      this.ui.renderServerLeaderboard(this.ui.lbMenu, entries);
      this.ui.renderServerLeaderboard(this.ui.overLb, entries);
    };
  }

  setReady(ready: boolean): void {
    this.net?.ready(ready);
  }

  startMatch(): void {
    this.net?.start();
  }

  leaveRoom(): void {
    this.net?.leave();
    this.net?.close();
    this.net = null;
    this.inLobby = false;
    this.gameRunning = false;
    this.game.scene.stop('ArenaScene');
    this.ui.showMenu();
  }

  // ------------------------------------------------------------- game

  private startArena(data: Omit<ArenaData, 'app'>): void {
    this.ui.showGame();
    this.gameRunning = true;
    this.inLobby = false;
    this.overShown = false;
    sfx.ensure();
    this.game.scene.start('ArenaScene', { ...data, app: this } satisfies ArenaData);
  }

  chooseUpgrade(id: string): void {
    if (this.lastMode === 'solo' && this.sim) {
      this.sim.pickUpgrade('me', id);
    } else {
      // Coop upgrades are decided by a vote; clicking a card is a vote, not an
      // immediate pick.
      this.net?.vote(id);
    }
  }

  buyGun(gunId: string, slot: number, cost: number): void {
    if (this.lastMode === 'solo' && this.sim) {
      this.sim.buyGun(this.sim.players.get('me')!, gunId, slot);
    } else {
      this.net?.buyGun(gunId, slot, cost);
    }
  }

  buyMed(medId: string, cost: number): void {
    if (this.lastMode === 'solo' && this.sim) {
      this.sim.buyMed(this.sim.players.get('me')!, medId);
    } else {
      this.net?.buyMed(medId, cost);
    }
  }

  buyUpgrade(upgradeId: string, cost: number): void {
    if (this.lastMode === 'solo' && this.sim) {
      this.sim.buyUpgrade(this.sim.players.get('me')!, upgradeId);
    } else {
      this.net?.buyUpgrade(upgradeId, cost);
    }
  }

  gameOver(score: RunScore, snap: Snapshot): void {
    if (this.overShown) return;
    this.overShown = true;
    this.gameRunning = false;
    this.ui.showGameOver(score, snap, this.lastMode === 'solo');
    sfx.gameover();
    // defer stopping so we don't tear down the scene mid-update
    window.setTimeout(() => this.game.scene.stop('ArenaScene'), 0);
    if (this.lastMode === 'coop') {
      this.net?.leave();
    }
  }

  playAgain(): void {
    if (this.lastMode === 'solo') {
      this.startSolo(this.lastName, this.lastHardcore);
    } else {
      this.toMenu();
    }
  }

  toMenu(): void {
    this.gameRunning = false;
    this.inLobby = false;
    this.overShown = false;
    this.game.scene.stop('ArenaScene');
    this.net?.close();
    this.net = null;
    this.sim = null;
    this.ui.showMenu();
  }
}

export const app = new App();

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
  lastName = loadName() || 'Survivor';
  gameRunning = false;
  inLobby = false;
  overShown = false;

  start(): void {
    this.ui = new UI(this);
    this.ui.showMenu();

    // Default to the Canvas renderer. This game is server-synced (12 Hz) and only
    // draws flashlight-culled sprites, so Canvas performs well and works in every
    // browser — including headless/software-GL environments where WebGL framebuffers
    // come back incomplete (leaving Phaser's canvas black). Opt into WebGL with
    // ?webgl=1 when you know the target environment supports it reliably.
    const forceWebgl =
      typeof location !== 'undefined' && new URLSearchParams(location.search).has('webgl');
    const renderer = forceWebgl ? Phaser.WEBGL : Phaser.CANVAS;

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
        antialias: true,
        roundPixels: false,
        powerPreference: 'high-performance',
      },
      disableContextMenu: true,
      scene: [BootScene, ArenaScene],
    });

    this.game.events.once('boot-ready', () => {
      this.ui.showMenu();
    });
  }

  // ------------------------------------------------------------- solo

  startSolo(name: string): void {
    this.lastName = name;
    saveName(name);
    this.lastMode = 'solo';
    sfx.ensure();
    const sim = new GameSim('solo', [{ id: 'me', name }]);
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

  async createRoom(name: string): Promise<void> {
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
    net.createRoom(name);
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
      this.net?.pick(id);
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
      this.startSolo(this.lastName);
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

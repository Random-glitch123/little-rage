import {
  ARENA_W,
  ARENA_H,
  PERK_MAP,
  generateHardcoreWalls,
  type LobbyPlayer,
  type PlayerSnap,
  type Snapshot,
  type UpgradeCard,
  type WallRect,
  upgradeTotalLevel,
  upgradeMaxTotal,
  UPGRADE_MAP,
} from '../../shared/src/index';
import type { App } from './app';

export interface RunScore {
  name: string;
  wave: number;
  points: number;
  kills: number;
  level: number;
  at: number;
}

export interface HudState {
  self: PlayerSnap;
  snap: Snapshot;
  prompt: string | null;
  promptKind: 'buy' | 'revive' | null;
  ping: number;
  fps: number;
  upgradeTotal: number;
  upgradeMax: number;
}

const SCORES_KEY = 'little-rage-scores';
const NAME_KEY = 'little-rage-name';

export function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) || '';
  } catch {
    return '';
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    /* ignore */
  }
}

export function loadScores(): RunScore[] {
  try {
    const raw = localStorage.getItem(SCORES_KEY);
    if (!raw) return [];
    const arr = JSON.parse(raw) as RunScore[];
    if (!Array.isArray(arr)) return [];
    return arr.slice(0, 50);
  } catch {
    return [];
  }
}

export function saveScore(score: RunScore): RunScore[] {
  const all = loadScores();
  all.push(score);
  all.sort((a, b) => b.points - a.points || b.wave - a.wave);
  const top = all.slice(0, 50);
  try {
    localStorage.setItem(SCORES_KEY, JSON.stringify(top));
  } catch {
    /* ignore */
  }
  return top;
}

const TIER_COLORS: Record<string, string> = {
  instakill: '#ff4b3e',
  doublepoints: '#6dffb0',
  firesale: '#ff8a3d',
  maxammo: '#ffd24a',
  nuke: '#ffcf4a',
  bonuspoints: '#5cc8ff',
};

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) =>
    c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#39;',
  );
}

export class UI {
  app: App;
  overlay: HTMLElement;
  hud: HTMLElement;
  gameRoot: HTMLElement;

  private screenMenu!: HTMLElement;
  private screenLobby!: HTMLElement;
  private screenOver!: HTMLElement;

  private nameInput!: HTMLInputElement;
  private codeInput!: HTMLInputElement;
  private menuError!: HTMLElement;
  lbMenu!: HTMLElement;

  private lobbyCode!: HTMLElement;
  private lobbyPlayers!: HTMLElement;
  private btnReady!: HTMLButtonElement;
  private btnStart!: HTMLButtonElement;
  private lobbyError!: HTMLElement;

  private elWave!: HTMLElement;
  private elLeft!: HTMLElement;
  private elTimer!: HTMLElement;
  private elPaused!: HTMLElement;
  private elMode!: HTMLElement;
  private elEffects!: HTMLElement;
  private elHpFill!: HTMLElement;
  private elHpText!: HTMLElement;
  private elXpFill!: HTMLElement;
  private elXpText!: HTMLElement;
  private elPoints!: HTMLElement;
  private elPerks!: HTMLElement;
  private elTotal!: HTMLElement;
  private elWeapon!: HTMLElement;
  private elMag!: HTMLElement;
  private elSlots!: HTMLElement;
  private elPrompt!: HTMLElement;
  private elDowned!: HTMLElement;
  private elNet!: HTMLElement;
  private elToast!: HTMLElement;
  private elUpgrade!: HTMLElement;
  private elUpgradeTitle!: HTMLElement;
  private elUpgradeCards!: HTMLElement;
  private elUpgradeTimer!: HTMLElement;
  private elDamage!: HTMLElement;
  private elShop!: HTMLElement;
  private elShopPoints!: HTMLElement;
  private elShopGuns!: HTMLElement;
  private elShopMeds!: HTMLElement;
  private elShopUpgrades!: HTMLElement;
  private minimap!: HTMLCanvasElement;
  private mmCtx: CanvasRenderingContext2D | null = null;

  private overStats!: HTMLElement;
  overLb!: HTMLElement;
  private overTitle!: HTMLElement;
  private overSub!: HTMLElement;
  private btnAgain!: HTMLButtonElement;

  private lobbyState: { code: string; players: LobbyPlayer[]; host: string } | null = null;
  private localReady = false;
  private lastCardSignature = '';
  private hardcore = false;
  private myVote = '';
  private lobbyHardcore = false;
  private minimapMazeSeed = -1;
  private minimapWalls: WallRect[] = [];

  constructor(app: App) {
    this.app = app;
    this.overlay = document.getElementById('overlay')!;
    this.hud = document.getElementById('hud')!;
    this.gameRoot = document.getElementById('game-root')!;
    this.mount();
  }

  // ------------------------------------------------------------- mount

  private mount(): void {
    this.overlay.innerHTML = `
      <div class="screen" id="screen-menu">
        <div class="panel">
          <h1 class="title">LITTLE <em>RAGE</em></h1>
          <div class="sub">top-down zombie survival · coop up to 20</div>
          <label class="field"><span>Survivor name</span>
            <input type="text" id="in-name" maxlength="16" placeholder="Enter your name" />
          </label>
          <div class="mode-picker">
            <span class="mode-label">MODE</span>
            <button type="button" class="mode-btn active" id="btn-mode-normal">NORMAL</button>
            <button type="button" class="mode-btn danger" id="btn-mode-hardcore">HARDCORE</button>
          </div>
          <div class="mode-desc" id="mode-desc">Open arena · downed revives · shop always open</div>
          <div class="row">
            <button class="primary" id="btn-solo">Play solo</button>
          </div>
          <div class="row">
            <button id="btn-create">Create coop room</button>
          </div>
          <div class="row join">
            <input type="text" class="code" id="in-code" maxlength="4" placeholder="CODE" />
            <button id="btn-join">Join</button>
          </div>
          <div class="error" id="menu-error"></div>
          <div class="controls">
            <b>WASD</b> move · <b>Mouse</b> aim · <b>LMB</b> shoot · <b>R</b> reload · <b>E</b> buy / revive · <b>1·2</b> swap weapon
          </div>
          <div class="lb">
            <h3>Best runs</h3>
            <div class="lb-list" id="lb-menu"></div>
          </div>
          <div class="foot"><span>little rage</span><span id="server-url"></span></div>
        </div>
      </div>

      <div class="screen hidden" id="screen-lobby">
        <div class="panel">
          <div class="sub">coop lobby <b id="lobby-mode"></b></div>
          <div class="codebox"><span>CODE</span><b id="lobby-code">----</b></div>
          <div class="playerlist" id="lobby-players"></div>
          <div class="row">
            <button id="btn-ready">Ready</button>
            <button class="primary" id="btn-start">Start</button>
          </div>
          <div class="row">
            <button class="ghost" id="btn-copy">Copy code</button>
            <button class="ghost" id="btn-leave">Leave</button>
          </div>
          <div class="error" id="lobby-error"></div>
          <div class="hint">Share the 4-character code with friends. Everyone must be ready.</div>
        </div>
      </div>

      <div class="screen hidden" id="screen-over">
        <div class="panel wide">
          <div class="dead-title" id="over-title">YOU DIED</div>
          <div class="dead-sub" id="over-sub"></div>
          <div class="over-stats" id="over-stats"></div>
          <div class="lb">
            <h3>Best runs</h3>
            <div class="lb-list" id="over-lb"></div>
          </div>
          <div class="row" style="margin-top:18px">
            <button class="primary" id="btn-again">Play again</button>
            <button id="btn-menu">Main menu</button>
          </div>
        </div>
      </div>
    `;

    this.hud.innerHTML = `
      <div class="topbar">
        <div>WAVE <b id="hud-wave">1</b></div>
        <div class="left">LEFT <b id="hud-left">0</b></div>
        <div class="timer hidden" id="hud-timer"></div>
        <div class="paused hidden" id="hud-paused">UPGRADE PAUSE</div>
        <div class="mode-badge hidden" id="hud-mode">HARDCORE</div>
        <div id="hud-effects"></div>
      </div>
      <div class="leftpanel">
        <div class="hpbar"><div id="hud-hpfill"></div><span id="hud-hptext">100</span></div>
        <div class="xpbar"><div id="hud-xpfill"></div><span id="hud-xptext">LV 1</span></div>
        <div class="points"><span id="hud-points">0</span> <small>PTS</small></div>
        <div class="perks" id="hud-perks"></div>
        <div class="total" id="hud-total">TOTAL 0 / 0</div>
      </div>
      <div class="rightpanel">
        <div class="weapon" id="hud-weapon">M1911</div>
        <div class="ammo"><b id="hud-mag">8</b></div>
        <div class="slots" id="hud-slots"></div>
      </div>
      <div class="prompt hidden" id="hud-prompt"></div>
      <div class="downed hidden" id="hud-downed"></div>
      <canvas id="minimap" width="160" height="160"></canvas>
      <div class="netinfo" id="hud-net"></div>
      <div class="toastbox" id="toast"></div>
      <div class="upgrade hidden" id="upgrade">
        <div class="upgrade-title" id="upgrade-title">LEVEL UP - CHOOSE ONE</div>
        <div class="cards" id="upgrade-cards"></div>
        <div class="upgrade-timer" id="upgrade-timer"></div>
      </div>
      <div id="hud-damage" style="position:absolute;inset:0;background:radial-gradient(circle at 50% 55%, rgba(220,30,20,0.25), rgba(160,10,10,0.6));opacity:0;transition:opacity .28s ease;pointer-events:none"></div>
      <div class="shop hidden" id="shop">
        <div class="shop-title">SHOP <span class="shop-points" id="shop-points">0 PTS</span></div>
        <div class="shop-tabs">
          <button class="shop-tab active" data-tab="guns">GUNS</button>
          <button class="shop-tab" data-tab="meds">MEDS</button>
          <button class="shop-tab" data-tab="upgrades">UPGRADES</button>
        </div>
        <div class="shop-content">
          <div class="shop-panel active" id="shop-guns"></div>
          <div class="shop-panel" id="shop-meds"></div>
          <div class="shop-panel" id="shop-upgrades"></div>
        </div>
        <div class="shop-footer">
          <div class="slot-selector">
            <span>SLOT:</span>
            <button class="slot-btn active" data-slot="0">1</button>
            <button class="slot-btn" data-slot="1">2</button>
          </div>
          <button class="shop-close" id="shop-close">CLOSE (E)</button>
        </div>
      </div>
    `;

    const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

    this.screenMenu = $('screen-menu');
    this.screenLobby = $('screen-lobby');
    this.screenOver = $('screen-over');

    this.nameInput = $<HTMLInputElement>('in-name');
    this.codeInput = $<HTMLInputElement>('in-code');
    this.menuError = $('menu-error');
    this.lbMenu = $('lb-menu');
    this.nameInput.value = loadName();

    this.lobbyCode = $('lobby-code');
    this.lobbyPlayers = $('lobby-players');
    this.btnReady = $<HTMLButtonElement>('btn-ready');
    this.btnStart = $<HTMLButtonElement>('btn-start');
    this.lobbyError = $('lobby-error');

    this.elWave = $('hud-wave');
    this.elLeft = $('hud-left');
    this.elTimer = $('hud-timer');
    this.elPaused = $('hud-paused');
    this.elMode = $('hud-mode');
    this.elEffects = $('hud-effects');
    this.elHpFill = $('hud-hpfill');
    this.elHpText = $('hud-hptext');
    this.elXpFill = $('hud-xpfill');
    this.elXpText = $('hud-xptext');
    this.elPoints = $('hud-points');
    this.elPerks = $('hud-perks');
    this.elTotal = $('hud-total');
    this.elWeapon = $('hud-weapon');
    this.elMag = $('hud-mag');
    this.elSlots = $('hud-slots');
    this.elPrompt = $('hud-prompt');
    this.elDowned = $('hud-downed');
    this.elNet = $('hud-net');
    this.elToast = $('toast');
    this.elUpgrade = $('upgrade');
    this.elUpgradeTitle = $('upgrade-title');
    this.elUpgradeCards = $('upgrade-cards');
    this.elUpgradeTimer = $('upgrade-timer');
    this.elDamage = $('hud-damage');
    this.elShop = $('shop');
    this.elShopPoints = $('shop-points');
    this.elShopGuns = $('shop-guns');
    this.elShopMeds = $('shop-meds');
    this.elShopUpgrades = $('shop-upgrades');

    this.minimap = $<HTMLCanvasElement>('minimap');
    this.mmCtx = this.minimap.getContext('2d');

    this.overTitle = $('over-title');
    this.overSub = $('over-sub');
    this.overStats = $('over-stats');
    this.overLb = $('over-lb');
    this.btnAgain = $<HTMLButtonElement>('btn-again');

    $('server-url').textContent = this.app.serverUrl.replace(/^wss?:\/\//, '');

    // -------- events
    const nameVal = (): string => {
      const n = this.nameInput.value.trim().slice(0, 16) || 'Survivor';
      saveName(n);
      return n;
    };

    // -------- mode picker

    const modeDesc = $('mode-desc');
    const modeNormal = $<HTMLButtonElement>('btn-mode-normal');
    const modeHardcore = $<HTMLButtonElement>('btn-mode-hardcore');
    const setHardcore = (on: boolean): void => {
      this.hardcore = on;
      modeNormal.classList.toggle('active', !on);
      modeHardcore.classList.toggle('active', on);
      modeDesc.textContent = on
        ? 'Maze arena · permadeath · friendly fire · shop closed during waves'
        : 'Open arena · downed revives · shop always open';
    };
    modeNormal.addEventListener('click', () => setHardcore(false));
    modeHardcore.addEventListener('click', () => setHardcore(true));

    $('btn-solo').addEventListener('click', () => {
      this.menuError.textContent = '';
      this.app.startSolo(nameVal(), this.hardcore);
    });
    $('btn-create').addEventListener('click', () => {
      this.menuError.textContent = '';
      void this.app.createRoom(nameVal(), this.hardcore);
    });
    $('btn-join').addEventListener('click', () => {
      this.menuError.textContent = '';
      const code = this.codeInput.value.trim().toUpperCase();
      if (code.length !== 4) {
        this.menuError.textContent = 'Room codes are 4 characters.';
        return;
      }
      void this.app.joinRoom(code, nameVal());
    });
    this.codeInput.addEventListener('input', () => {
      this.codeInput.value = this.codeInput.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4);
    });
    this.codeInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $<HTMLButtonElement>('btn-join').click();
    });

    this.btnReady.addEventListener('click', () => {
      this.localReady = !this.localReady;
      this.app.setReady(this.localReady);
      this.btnReady.textContent = this.localReady ? 'Unready' : 'Ready';
    });
    this.btnStart.addEventListener('click', () => this.app.startMatch());
    $('btn-copy').addEventListener('click', () => {
      const code = this.lobbyState?.code ?? '';
      void navigator.clipboard?.writeText(code).then(() => this.toast('Room code copied'));
    });
    $('btn-leave').addEventListener('click', () => this.app.leaveRoom());

    this.btnAgain.addEventListener('click', () => this.app.playAgain());
    $('btn-menu').addEventListener('click', () => this.app.toMenu());

    this.nameInput.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') $<HTMLButtonElement>('btn-solo').click();
    });

    // Shop events
    this.elShop.querySelectorAll('.shop-tab').forEach((btn: Element) => {
      const hbtn = btn as HTMLElement;
      hbtn.addEventListener('click', () => this.switchShopTab(hbtn.dataset.tab!));
    });
    this.elShop.querySelectorAll('.slot-btn').forEach((btn: Element) => {
      const hbtn = btn as HTMLElement;
      hbtn.addEventListener('click', () => this.selectShopSlot(parseInt(hbtn.dataset.slot!)));
    });
    ($('shop-close') as HTMLElement).addEventListener('click', () => this.hideShop());

    this.renderLeaderboard(this.lbMenu);
  }

  // ------------------------------------------------------------- screens

  hideScreens(): void {
    this.screenMenu.classList.add('hidden');
    this.screenLobby.classList.add('hidden');
    this.screenOver.classList.add('hidden');
  }

  showMenu(): void {
    this.hideScreens();
    this.screenMenu.classList.remove('hidden');
    this.hud.classList.add('hidden');
    // Never display:none the game root: Phaser boots with Scale.RESIZE and a
    // hidden parent measures 0x0, which creates incomplete WebGL framebuffers.
    this.gameRoot.classList.remove('hidden');
    this.menuError.textContent = '';
    this.app.net?.getLeaderboard(50);
    this.nameInput.focus();
  }

  showLobby(): void {
    this.hideScreens();
    this.screenLobby.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.gameRoot.classList.remove('hidden');
    this.lobbyError.textContent = '';
    this.localReady = false;
    this.btnReady.textContent = 'Ready';
    this.app.net?.getLeaderboard(50);
  }

  showGame(): void {
    this.hideScreens();
    // The HUD stays hidden until the first real snapshot arrives. This avoids
    // ever showing the static placeholder values as if they were game state.
    this.hud.classList.add('hidden');
    this.gameRoot.classList.remove('hidden');
  }

  setMenuError(msg: string): void {
    this.menuError.textContent = msg;
  }

  setLobbyError(msg: string): void {
    this.lobbyError.textContent = msg;
  }

  // ------------------------------------------------------------- lobby

  updateLobby(msg: { code: string; host: string; hardcore?: boolean; players: LobbyPlayer[] }): void {
    this.lobbyState = { code: msg.code, players: msg.players, host: msg.host };
    this.lobbyHardcore = !!msg.hardcore;
    this.lobbyCode.textContent = msg.code;
    const lobbyMode = document.getElementById('lobby-mode');
    if (lobbyMode) {
      lobbyMode.textContent = this.lobbyHardcore ? '· HARDCORE' : '';
      lobbyMode.className = this.lobbyHardcore ? 'hardcore-tag' : '';
    }
    const me = msg.players.find((p) => p.id === this.app.net?.playerId);
    if (me) {
      this.localReady = me.ready;
      this.btnReady.textContent = me.ready ? 'Unready' : 'Ready';
      this.btnReady.classList.toggle('good', me.ready);
    }
    this.lobbyPlayers.innerHTML = msg.players
      .map(
        (p) => `
      <div class="pl ${p.ready ? 'ready' : ''}">
        <span class="dot"></span>
        <span>${esc(p.name)}</span>
        <span class="tag ${p.host ? 'host' : ''}">${p.host ? 'HOST' : p.ready ? 'READY' : 'WAITING'}</span>
      </div>`,
      )
      .join('');

    const isHost = msg.host === this.app.net?.playerId;
    const allReady = msg.players.every((p) => p.ready || p.host);
    this.btnStart.disabled = !isHost || !allReady;
    this.btnStart.textContent = isHost ? (allReady ? 'Start game' : 'Waiting…') : 'Waiting for host';
    this.btnReady.classList.toggle('hidden', isHost);
  }

  // --------------------------------------------------------------- hud

  updateHud(state: HudState): void {
    const { self, snap, prompt, ping, fps } = state;

    // Only reveal the HUD once it is populated from live simulation state.
    this.hud.classList.remove('hidden');

    this.elWave.textContent = String(snap.wave);
    this.elLeft.textContent = String(snap.zombiesLeft);

    if (snap.phase === 'intermission') {
      this.elTimer.classList.remove('hidden');
      this.elTimer.textContent = `NEXT WAVE IN ${Math.ceil(snap.interLeft)}`;
    } else {
      this.elTimer.classList.add('hidden');
    }

    this.elPaused.classList.toggle('hidden', !snap.paused);
    this.elMode.classList.toggle('hidden', !snap.hardcore);

    const fx: string[] = [];
    if (snap.effects.instakill > 0) fx.push(`<span style="color:#ff4b3e">☠ ${snap.effects.instakill}s</span>`);
    if (snap.effects.doublepoints > 0) fx.push(`<span style="color:#6dffb0">×2 ${snap.effects.doublepoints}s</span>`);
    if (snap.effects.firesale > 0) fx.push(`<span style="color:#ff8a3d">SALE ${snap.effects.firesale}s</span>`);
    this.elEffects.innerHTML = fx.join(' &nbsp; ');

    const hpPct = Math.max(0, Math.min(1, self.hp / Math.max(1, self.maxHp)));
    this.elHpFill.style.width = `${(hpPct * 100).toFixed(1)}%`;
    this.elHpFill.style.setProperty(
      '--hp-color',
      hpPct > 0.5 ? '#5cf08a' : hpPct > 0.25 ? '#ffd24a' : '#ff5a4a',
    );
    this.elHpText.textContent = `${Math.max(0, Math.ceil(self.hp))} / ${self.maxHp}`;

    const xpPct = Math.max(0, Math.min(1, self.xp / Math.max(1, self.xpNext)));
    this.elXpFill.style.width = `${(xpPct * 100).toFixed(1)}%`;
    this.elXpText.textContent = `LV ${self.level} · ${self.xp}/${self.xpNext} XP`;

    this.elPoints.textContent = String(self.points);

    const total = upgradeTotalLevel(self.upgrades ?? {});
    const max = upgradeMaxTotal(Object.keys(UPGRADE_MAP).length);
    this.elTotal.textContent = `TOTAL ${total} / ${max}`;

    this.elPerks.innerHTML = self.perks
      .map((id) => {
        const perk = PERK_MAP[id];
        if (!perk) return '';
        return `<div class="perk" title="${esc(perk.desc)}" style="background:#${perk.color.toString(16).padStart(6, '0')}">${perk.short}</div>`;
      })
      .join('');

    const weapon = self.weapons[self.slot] ?? self.weapons[0];
    if (weapon) {
      this.elWeapon.textContent = weapon.name;
      this.elMag.textContent = String(weapon.mag);
      this.elMag.classList.toggle('low', weapon.mag <= 2);
    } else {
      this.elWeapon.textContent = '—';
      this.elMag.textContent = '0';
    }

    this.elSlots.innerHTML = self.weapons
      .map((w, i) => {
        if (!w) return '';
        return `<div class="slot ${i === self.slot ? 'active' : ''}">${i + 1} ${esc(w.name)}</div>`;
      })
      .join('');

    if (prompt) {
      this.elPrompt.classList.remove('hidden');
      this.elPrompt.innerHTML = `<b>E</b>${esc(prompt)}`;
    } else {
      this.elPrompt.classList.add('hidden');
    }

    if (self.dead) {
      this.elDowned.classList.remove('hidden');
      this.elDowned.innerHTML = `YOU DIED<small>spectating</small>`;
    } else if (self.downed) {
      this.elDowned.classList.remove('hidden');
      this.elDowned.innerHTML = self.perks.includes('quickrevive')
        ? `DOWNED<small>quick revive incoming…</small>`
        : `DOWNED<small>crawl to a teammate or wait for a revive</small>`;
    } else {
      this.elDowned.classList.add('hidden');
    }

    this.elNet.textContent = `${ping}ms · ${fps} fps · ${snap.zombies.length} visible`;

    if (self.pending) {
      this.showUpgrade(
        self.pending,
        self.pauseLeft,
        snap.voteCounts ?? {},
        snap.voteTotal ?? 0,
        snap.voteVoters ?? 0,
        self.voted ?? '',
      );
    } else {
      this.hideUpgrade();
    }

    this.drawMinimap(state);
  }

  showUpgrade(
    cards: UpgradeCard[],
    left: number,
    votes: Record<string, number> = {},
    total = 0,
    voters = 0,
    serverVote = '',
  ): void {
    const sig = cards.map((c) => c.id).join(',');
    if (sig !== this.lastCardSignature) {
      this.lastCardSignature = sig;
      this.myVote = '';
      this.elUpgradeCards.innerHTML = cards
        .map(
          (c, i) => `
        <div class="card" data-id="${c.id}">
          <div class="icon">${c.icon}</div>
          <div class="name">${esc(c.name)}</div>
          <div class="desc">${esc(c.desc)}</div>
          <div class="votes" data-votes="${c.id}"></div>
          <kbd>${i + 1}</kbd>
        </div>`,
        )
        .join('');
      for (const el of Array.from(this.elUpgradeCards.querySelectorAll<HTMLElement>('.card'))) {
        el.addEventListener('click', () => {
          const id = el.dataset.id || '';
          this.myVote = id;
          this.app.chooseUpgrade(id);
        });
      }
    }

    if (serverVote) this.myVote = serverVote;

    const voting = total > 0;
    this.elUpgradeTitle.textContent = voting ? 'TEAM UPGRADE VOTE' : 'LEVEL UP — CHOOSE ONE';
    for (const el of Array.from(this.elUpgradeCards.querySelectorAll<HTMLElement>('.card'))) {
      const id = el.dataset.id || '';
      el.classList.toggle('vote-mode', voting);
      el.classList.toggle('voted', voting && id === this.myVote);
      const badge = el.querySelector<HTMLElement>('.votes');
      if (badge) {
        const count = votes[id] || 0;
        badge.textContent = voting
          ? `${count} VOTE${count === 1 ? '' : 'S'}${id === this.myVote ? ' · YOURS' : ''}`
          : '';
        badge.classList.toggle('hidden', !voting);
      }
    }

    this.elUpgrade.classList.remove('hidden');
    this.elUpgradeTimer.textContent = voting
      ? `${voters}/${total} voted · upgrade resolved in ${Math.max(0, Math.ceil(left))}s`
      : `auto-pick in ${Math.max(0, Math.ceil(left))}s`;
  }

  hideUpgrade(): void {
    this.elUpgrade.classList.add('hidden');
    this.lastCardSignature = '';
    this.myVote = '';
  }

  private shopSlot = 0;

  showShop(): void {
    this.elShop.classList.remove('hidden');
    this.elShopPoints.textContent = `${this.app.ui['elPoints']?.textContent || '0'} PTS`;
    this.switchShopTab('guns');
    this.selectShopSlot(this.shopSlot);
  }

  hideShop(): void {
    this.elShop.classList.add('hidden');
  }

  private switchShopTab(tab: string): void {
    this.elShop.querySelectorAll('.shop-tab').forEach((btn: Element) => {
      const hbtn = btn as HTMLElement;
      hbtn.classList.toggle('active', hbtn.dataset.tab === tab);
    });
    this.elShop.querySelectorAll('.shop-panel').forEach(panel => {
      panel.classList.toggle('active', panel.id === `shop-${tab}`);
    });
    this.renderShopContent(tab);
  }

  private selectShopSlot(slot: number): void {
    this.shopSlot = slot;
    this.elShop.querySelectorAll('.slot-btn').forEach((btn: Element) => {
      const hbtn = btn as HTMLElement;
      hbtn.classList.toggle('active', parseInt(hbtn.dataset.slot!) === slot);
    });
    this.renderShopContent(this.getCurrentTab());
  }

  private getCurrentTab(): string {
    const activeTab = this.elShop.querySelector('.shop-tab.active') as HTMLElement | null;
    return activeTab?.dataset.tab || 'guns';
  }

  private renderShopContent(tab: string): void {
    const self = this.app.net ? this.app.net : null;
    const points = parseInt(this.elPoints.textContent || '0');
    
    if (tab === 'guns') {
      this.renderGunShop(points);
    } else if (tab === 'meds') {
      this.renderMedShop(points);
    } else if (tab === 'upgrades') {
      this.renderUpgradeShop(points);
    }
  }

  private renderGunShop(points: number): void {
    const guns = [
      { id: 'mp40', name: 'MP-40', cost: 1500, desc: 'SMG · 32 mag · 820 range' },
      { id: 'stg', name: 'STG-44', cost: 2000, desc: 'Assault · 30 mag · 1000 range' },
      { id: 'trench', name: 'Trench Gun', cost: 1800, desc: 'Shotgun · 6 mag · 8 pellets · 520 range' },
      { id: 'mg42', name: 'MG-42', cost: 3000, desc: 'LMG · 75 mag · 1000 range' },
      { id: 'ptrs', name: 'PTRS-41', cost: 4000, desc: 'Anti-Tank · 5 mag · 1600 range' },
      { id: 'raygun', name: 'Ray Gun', cost: 5000, desc: 'Wonder · 20 mag · Splash 85' },
    ];

    this.elShopGuns.innerHTML = guns.map(gun => `
      <div class="shop-item" data-gun="${gun.id}" data-cost="${gun.cost}">
        <div class="shop-item-name">${gun.name} <span class="cost">${gun.cost} PTS</span></div>
        <div class="shop-item-desc">${gun.desc}</div>
        <button class="shop-buy-btn" data-gun="${gun.id}" ${points < gun.cost ? 'disabled' : ''}>BUY FOR SLOT ${this.shopSlot + 1}</button>
      </div>
    `).join('');

    this.elShopGuns.querySelectorAll('.shop-buy-btn').forEach((btn: Element) => {
      const hbtn = btn as HTMLElement;
      hbtn.addEventListener('click', () => {
        const gunId = hbtn.dataset.gun!;
        const cost = parseInt(hbtn.dataset.cost!);
        this.app.buyGun(gunId, this.shopSlot, cost);
      });
    });
  }

  private renderMedShop(points: number): void {
    const meds = [
      { id: 'medkit', name: 'Medkit', cost: 500, desc: 'Heal 50 HP' },
      { id: 'bandage', name: 'Bandage', cost: 200, desc: 'Heal 25 HP' },
      { id: 'stim', name: 'Adrenaline', cost: 1500, desc: 'Heal 100 HP + Speed boost' },
    ];

    this.elShopMeds.innerHTML = meds.map(med => `
      <div class="shop-item" data-med="${med.id}" data-cost="${med.cost}">
        <div class="shop-item-name">${med.name} <span class="cost">${med.cost} PTS</span></div>
        <div class="shop-item-desc">${med.desc}</div>
        <button class="shop-buy-btn" data-med="${med.id}" ${points < med.cost ? 'disabled' : ''}>BUY</button>
      </div>
    `).join('');

    this.elShopMeds.querySelectorAll('.shop-buy-btn').forEach((btn: Element) => {
      const hbtn = btn as HTMLElement;
      hbtn.addEventListener('click', () => {
        const medId = hbtn.dataset.med!;
        const cost = parseInt(hbtn.dataset.cost!);
        this.app.buyMed(medId, cost);
      });
    });
  }

  private renderUpgradeShop(points: number): void {
    const upgrades = [
      { id: 'dmg', name: 'Hollow Points', cost: 1000, desc: '+15% weapon damage', icon: '☠' },
      { id: 'firerate', name: 'Trigger Finger', cost: 1000, desc: '+12% fire rate', icon: '⚡' },
      { id: 'reload', name: 'Fast Hands', cost: 1000, desc: '+15% reload speed', icon: '↻' },
      { id: 'penetration', name: 'Armor Piercing', cost: 2000, desc: 'Bullets penetrate through zombies', icon: '⟳' },
      { id: 'speed', name: 'Light Feet', cost: 1000, desc: '+7% move speed', icon: '➤' },
      { id: 'health', name: 'Iron Skin', cost: 1500, desc: '+25 max health', icon: '✚' },
      { id: 'flash', name: 'Brighter Torch', cost: 1000, desc: '+12% flashlight radius', icon: '✦' },
      { id: 'points', name: 'Scavenger', cost: 1500, desc: '+10% points earned', icon: '$' },
      { id: 'aoe', name: 'Explosive Rounds', cost: 2500, desc: 'Bullets explode on hit', icon: '💥' },
      { id: 'deathaura', name: 'Death Touch', cost: 3000, desc: 'Zombies that get close die', icon: '☠' },
    ];

    this.elShopUpgrades.innerHTML = upgrades.map(upg => {
      const owned = this.app.sim?.players.get('me')?.upgrades?.[upg.id] || 0;
      const maxed = owned >= 20;
      return `
        <div class="shop-item" data-upg="${upg.id}" data-cost="${upg.cost}">
          <div class="shop-item-name">${upg.icon} ${upg.name} <span class="cost">${upg.cost} PTS</span> ${maxed ? '<span class="maxed">MAX</span>' : ''}</div>
          <div class="shop-item-desc">${upg.desc} ${owned > 0 ? ` (Lvl ${owned}/20)` : ''}</div>
          <button class="shop-buy-btn" data-upg="${upg.id}" ${points < upg.cost || maxed ? 'disabled' : ''}>${maxed ? 'MAXED' : 'BUY'}</button>
        </div>
      `;
    }).join('');

    this.elShopUpgrades.querySelectorAll('.shop-buy-btn').forEach((btn: Element) => {
      const hbtn = btn as HTMLElement;
      hbtn.addEventListener('click', () => {
        const upgId = hbtn.dataset.upg!;
        const cost = parseInt(hbtn.dataset.cost!);
        this.app.buyUpgrade(upgId, cost);
      });
    });
  }

  damageFlash(): void {
    this.elDamage.style.transition = 'none';
    this.elDamage.style.opacity = '1';
    requestAnimationFrame(() => {
      this.elDamage.style.transition = 'opacity .35s ease';
      this.elDamage.style.opacity = '0';
    });
  }

  hitFlash(): void {
    this.elDamage.style.transition = 'none';
    this.elDamage.style.opacity = '0.25';
    requestAnimationFrame(() => {
      this.elDamage.style.transition = 'opacity .2s ease';
      this.elDamage.style.opacity = '0';
    });
  }

  toast(text: string, bad = false): void {
    const div = document.createElement('div');
    div.className = 'toast' + (bad ? ' bad' : '');
    div.textContent = text;
    this.elToast.appendChild(div);
    window.setTimeout(() => {
      div.style.opacity = '0';
      div.style.transition = 'opacity .25s ease';
      window.setTimeout(() => div.remove(), 260);
    }, 1600);
    while (this.elToast.children.length > 4) this.elToast.firstElementChild?.remove();
  }

  // ------------------------------------------------------------- game over

  showGameOver(score: RunScore, snap: Snapshot, solo: boolean): void {
    saveScore(score);
    // Submit to server leaderboard
    if (this.app.net?.connected) {
      this.app.net.send({
        t: 'leaderboard_get',
        limit: 50,
      });
      // Also POST the score
      fetch(this.app.net.getHttpLeaderboardUrl(1), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(score),
      }).catch(() => { /* ignore */ });
    } else {
      // HTTP fallback for when not connected via WS
      fetch(`${this.app.serverUrl.replace(/^ws/, 'http').replace(/\/+$/, '')}/leaderboard`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(score),
      }).catch(() => { /* ignore */ });
    }

    this.hideScreens();
    this.screenOver.classList.remove('hidden');
    this.hud.classList.add('hidden');
    this.hideUpgrade();

    this.overTitle.textContent = solo ? 'YOU DIED' : 'TEAM ELIMINATED';
    this.overSub.textContent = `survived ${snap.wave} wave${snap.wave === 1 ? '' : 's'}`;
    this.overStats.innerHTML = `
      <div class="stat"><span>points</span><b class="accent">${score.points}</b></div>
      <div class="stat"><span>kills</span><b>${score.kills}</b></div>
      <div class="stat"><span>wave reached</span><b>${score.wave}</b></div>
      <div class="stat"><span>level</span><b>${score.level}</b></div>
    `;
    // Request leaderboard from server
    this.app.net?.getLeaderboard(50);
    this.btnAgain.textContent = solo ? 'Play again' : 'Main menu';
    this.btnAgain.onclick = () => (solo ? this.app.playAgain() : this.app.toMenu());
  }

  renderLeaderboard(container: HTMLElement): void {
    UI.renderLeaderboardEntries(container, loadScores());
  }

  renderServerLeaderboard(container: HTMLElement, entries: { name: string; wave: number; points: number; kills: number; level: number; at: number }[]): void {
    UI.renderLeaderboardEntries(container, entries);
  }

  private static renderLeaderboardEntries(container: HTMLElement, entries: { name: string; wave: number; points: number; kills: number; level: number; at: number }[]): void {
    const scores = entries.slice(0, 8);
    if (!scores.length) {
      container.innerHTML = '<div class="lb-empty">No runs yet. Survive a wave to get on the board.</div>';
      return;
    }
    container.innerHTML = scores
      .map(
        (s, i) => `
      <div class="lb-row">
        <span>${i + 1}.</span>
        <b>${esc(s.name)}</b>
        <span>w${s.wave}</span>
        <span class="pts">${s.points}</span>
      </div>`,
      )
      .join('');
  }

  // ------------------------------------------------------------- minimap

  private drawMinimap(state: HudState): void {
    const ctx = this.mmCtx;
    if (!ctx) return;
    const w = this.minimap.width;
    const h = this.minimap.height;
    const sx = w / ARENA_W;
    const sy = h / ARENA_H;
    ctx.clearRect(0, 0, w, h);

    ctx.fillStyle = 'rgba(8,14,11,0.9)';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(120,255,180,0.18)';
    ctx.strokeRect(0.5, 0.5, w - 1, h - 1);

    // hardcore maze walls
    if (state.snap.hardcore) {
      if (this.minimapMazeSeed !== state.snap.mazeSeed) {
        this.minimapMazeSeed = state.snap.mazeSeed;
        this.minimapWalls = generateHardcoreWalls(state.snap.mazeSeed);
      }
      ctx.fillStyle = 'rgba(80, 118, 96, 0.85)';
      for (const wall of this.minimapWalls) {
        ctx.fillRect(
          wall.x * sx,
          wall.y * sy,
          Math.max(1, wall.w * sx),
          Math.max(1, wall.h * sy),
        );
      }
    }

    // machines
    for (const it of state.snap.interactables) {
      ctx.fillStyle =
        it.kind === 'shop'
          ? 'rgba(255,179,71,0.8)'
          : it.kind === 'pap'
            ? 'rgba(160,120,255,0.9)'
            : 'rgba(120,200,255,0.7)';
      ctx.fillRect(it.x * sx - 1.5, it.y * sy - 1.5, 3, 3);
    }

    // zombies
    ctx.fillStyle = 'rgba(255,70,55,0.9)';
    for (const z of state.snap.zombies) {
      ctx.fillRect(z.x * sx - 1, z.y * sy - 1, 2, 2);
    }

    // players
    for (const p of state.snap.players) {
      const me = p.id === state.self.id;
      if (p.dead) continue;
      ctx.beginPath();
      ctx.arc(p.x * sx, p.y * sy, me ? 3.4 : 2.6, 0, Math.PI * 2);
      ctx.fillStyle = p.downed ? '#ff9b30' : me ? '#ffffff' : '#5cf08a';
      ctx.fill();
      if (me) {
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

    // flashlight ring
    ctx.beginPath();
    ctx.arc(state.self.x * sx, state.self.y * sy, state.self.flash * sx, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(255,240,180,0.12)';
    ctx.lineWidth = 1;
    ctx.stroke();
  }

  // ------------------------------------------------------------- util

  setCode(code: string): void {
    this.codeInput.value = code;
  }
}

export function effectColor(type: string): string {
  return TIER_COLORS[type] ?? '#ffffff';
}

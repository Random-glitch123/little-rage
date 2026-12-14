import {
  CHAT_MAX_LEN,
  FIX_KIT_COST,
  REPAIR_COST,
  TURRET_DEFS,
  TURRET_ORDER,
  TURRET_REPAIR_COST,
  TURRET_UPGRADE_MAX,
  WORKSHOP_INTERACT_RANGE,
  WORKSHOP_MAX_LEVEL,
  WORKSHOP_UPGRADE_COST,
  TECH_BRANCH_COLORS,
  TECH_BRANCH_LABELS,
  TECH_MAP,
  TECH_NODES,
  turretUpgradeCost,
  type ChatMessage,
  type GameMode,
  type LeaderboardEntry,
  type LobbyPlayer,
  type Snapshot,
  type TechState,
  type TurretSnap,
  type TurretType,
} from '../../shared/src/index';

export interface LobbyData {
  code: string;
  host: string;
  players: LobbyPlayer[];
  mode: GameMode;
  targetWaves: number;
}

export interface UICallbacks {
  create: (name: string, mode: GameMode, waves: number) => void;
  join: (code: string, name: string) => void;
  leave: () => void;
  ready: (value: boolean) => void;
  start: () => void;
  kick: (id: string) => void;
  chat: (text: string) => void;
  setMode: (mode: GameMode, waves: number) => void;
  unlockTech: (node: string) => void;
  selectBuild: (type: TurretType | null) => void;
  upgradeTurret: (id: number) => void;
  removeTurret: (id: number) => void;
  repairTurret: (id: number) => void;
  workshop: (kind: 'repair' | 'fixkit' | 'upgrade') => void;
  leaderboard: (mode: GameMode) => void;
  retry: () => void;
  quit: () => void;
}

const SAVE_NAME = 'little-rage-name';

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function fmtNum(n: number): string {
  return Math.max(0, Math.round(n)).toLocaleString('en-US');
}

const TOAST_LIFE = 3.7;

export class UI {
  private cb: UICallbacks;
  private menuRoot: HTMLElement;
  private lobbyRoot: HTMLElement;
  private hud: HTMLElement;
  private overlays: HTMLElement;
  private toasts: HTMLElement;
  private reticle: HTMLElement;

  name: string;
  mode: GameMode = 'wave';
  waves = 10;
  lbMode: GameMode = 'wave';
  leaderboard: LeaderboardEntry[] = [];

  inGame = false;
  buildOpen = false;
  buildType: TurretType | null = null;
  techOpen = false;
  gameOverOpen = false;
  private tech: TechState = { points: 0, unlocked: ['core'] };
  private selectedTech = 'core';
  private lobby: LobbyData | null = null;
  private youId = '';
  private isHost = false;
  private chatMessages: ChatMessage[] = [];
  private lastSnap: Snapshot | null = null;
  private turretPanelId: number | null = null;

  constructor(cb: UICallbacks) {
    this.cb = cb;
    this.menuRoot = document.getElementById('menu-root')!;
    this.lobbyRoot = document.getElementById('lobby-root')!;
    this.hud = document.getElementById('hud')!;
    this.overlays = document.getElementById('overlays')!;
    this.toasts = document.getElementById('toasts')!;
    this.reticle = document.getElementById('reticle')!;
    this.name = (localStorage.getItem(SAVE_NAME) || '').slice(0, 16);

    document.addEventListener('click', (ev) => this.onClick(ev));
    document.addEventListener('input', (ev) => this.onInput(ev));
    document.addEventListener('submit', (ev) => this.onSubmit(ev));
    document.addEventListener('keydown', (ev) => this.onKeyDown(ev));
    window.addEventListener('resize', () => {
      if (this.techOpen) this.fitTechGraph();
    });
  }

  // ------------------------------------------------------------- routing

  private onClick(ev: MouseEvent): void {
    const target = (ev.target as HTMLElement).closest<HTMLElement>('[data-action]');
    if (!target) return;
    const action = target.dataset.action;
    switch (action) {
      case 'menu-mode': {
        this.mode = target.dataset.mode === 'endless' ? 'endless' : 'wave';
        this.renderMenu(false);
        break;
      }
      case 'lb-mode': {
        this.lbMode = target.dataset.mode === 'endless' ? 'endless' : 'wave';
        this.leaderboard = [];
        this.renderMenu(false);
        this.cb.leaderboard(this.lbMode);
        break;
      }
      case 'create': {
        this.readName();
        this.cb.create(this.name || 'SURVIVOR', this.mode, this.waves);
        break;
      }
      case 'join': {
        this.readName();
        const code = (document.getElementById('code-input') as HTMLInputElement | null)?.value || '';
        this.cb.join(code.trim().toUpperCase(), this.name || 'SURVIVOR');
        break;
      }
      case 'leave':
        this.cb.leave();
        break;
      case 'ready': {
        const current = this.lobby?.players.find((p) => p.id === this.youId);
        this.cb.ready(!current?.ready);
        break;
      }
      case 'start':
        this.cb.start();
        break;
      case 'kick': {
        const id = target.dataset.id;
        if (id) this.cb.kick(id);
        break;
      }
      case 'lobby-mode': {
        if (!this.isHost) break;
        const mode: GameMode = target.dataset.mode === 'endless' ? 'endless' : 'wave';
        this.mode = mode;
        this.cb.setMode(mode, this.waves);
        break;
      }
      case 'toggle-build':
        this.toggleBuild();
        break;
      case 'toggle-tech':
        this.toggleTech();
        break;
      case 'close-tech':
        this.closeTech();
        break;
      case 'select-tech': {
        const node = target.dataset.node;
        if (node && TECH_MAP[node]) {
          this.selectedTech = node;
          this.updateTechOverlay();
        }
        break;
      }
      case 'unlock-tech': {
        const node = target.dataset.node;
        if (node) this.cb.unlockTech(node);
        break;
      }
      case 'select-build': {
        const type = target.dataset.type as TurretType | undefined;
        if (!type || !TURRET_DEFS[type]) break;
        this.pickBuild(type);
        break;
      }
      case 'build-close':
        this.toggleBuild(false);
        break;
      case 'upgrade-turret': {
        const id = Number(target.dataset.id);
        if (Number.isFinite(id)) this.cb.upgradeTurret(id);
        break;
      }
      case 'remove-turret': {
        const id = Number(target.dataset.id);
        if (Number.isFinite(id)) this.cb.removeTurret(id);
        break;
      }
      case 'repair-turret': {
        const id = Number(target.dataset.id);
        if (Number.isFinite(id)) this.cb.repairTurret(id);
        break;
      }
      case 'ws-repair':
        this.cb.workshop('repair');
        break;
      case 'ws-fixkit':
        this.cb.workshop('fixkit');
        break;
      case 'ws-upgrade':
        this.cb.workshop('upgrade');
        break;
      case 'retry':
        this.cb.retry();
        break;
      case 'quit':
        this.cb.quit();
        break;
      case 'focus-chat':
        this.focusChat();
        break;
      case 'hud-repair':
        this.cb.workshop('repair');
        break;
      default:
        break;
    }
  }

  private onInput(ev: Event): void {
    const el = ev.target as HTMLInputElement;
    if (el.id === 'wave-range' || el.id === 'lobby-wave-range') {
      this.waves = Math.max(5, Math.min(50, Math.round(Number(el.value) || 10)));
      const label = document.getElementById(
        el.id === 'wave-range' ? 'wave-value' : 'lobby-wave-value',
      );
      if (label) label.textContent = String(this.waves);
      if (el.id === 'lobby-wave-range' && this.isHost) this.cb.setMode(this.mode, this.waves);
    } else if (el.id === 'name-input') {
      this.name = el.value.slice(0, 16);
      localStorage.setItem(SAVE_NAME, this.name);
    } else if (el.id === 'code-input') {
      el.value = el.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
    }
  }

  private onSubmit(ev: Event): void {
    ev.preventDefault();
    const form = ev.target as HTMLFormElement;
    if (form.id === 'chat-form') {
      const input = document.getElementById('chat-input') as HTMLInputElement | null;
      const text = (input?.value || '').trim().slice(0, CHAT_MAX_LEN);
      if (text) this.cb.chat(text);
      if (input) {
        input.value = '';
        input.blur();
      }
    } else if (form.id === 'lobby-chat-form') {
      const input = document.getElementById('lobby-chat-input') as HTMLInputElement | null;
      const text = (input?.value || '').trim().slice(0, CHAT_MAX_LEN);
      if (text) this.cb.chat(text);
      if (input) input.value = '';
    }
  }

  private onKeyDown(ev: KeyboardEvent): void {
    if (ev.key === 'Escape') {
      if (this.isTyping()) {
        (document.activeElement as HTMLElement | null)?.blur();
        return;
      }
      this.escape();
    }
  }

  private readName(): void {
    const el = document.getElementById('name-input') as HTMLInputElement | null;
    if (el) this.name = el.value.trim().slice(0, 16);
    if (this.name) localStorage.setItem(SAVE_NAME, this.name);
  }

  // --------------------------------------------------------------- queries

  isTyping(): boolean {
    const el = document.activeElement;
    return (
      el instanceof HTMLInputElement &&
      (el.id === 'chat-input' || el.id === 'lobby-chat-input' || el.id === 'name-input' || el.id === 'code-input')
    );
  }

  isOverlayOpen(): boolean {
    return this.techOpen || this.gameOverOpen;
  }

  focusChat(): void {
    if (!this.inGame || this.techOpen || this.gameOverOpen) return;
    const input = document.getElementById('chat-input') as HTMLInputElement | null;
    input?.focus();
  }

  setReticle(x: number, y: number, visible: boolean): void {
    if (!visible) {
      this.reticle.classList.add('hidden');
      return;
    }
    this.reticle.classList.remove('hidden');
    this.reticle.style.left = `${Math.round(x)}px`;
    this.reticle.style.top = `${Math.round(y)}px`;
  }

  // ------------------------------------------------------------------ menu

  showMenu(error?: string): void {
    this.inGame = false;
    this.techOpen = false;
    this.gameOverOpen = false;
    this.buildOpen = false;
    this.buildType = null;
    this.lobby = null;
    this.hud.classList.add('hidden');
    this.lobbyRoot.classList.add('hidden');
    this.overlays.innerHTML = '';
    this.reticle.classList.add('hidden');
    document.getElementById('game-root')?.classList.remove('active');
    this.menuRoot.classList.remove('hidden');
    this.renderMenu(true);
    if (error) this.setMenuError(error);
    this.cb.leaderboard(this.lbMode);
  }

  private renderMenu(resetScroll: boolean): void {
    const scrollTop = resetScroll ? 0 : this.menuRoot.scrollTop;
    this.menuRoot.innerHTML = `
      <div class="menu-wrap">
        <header class="menu-title">
          <div class="title-kicker">PROCEDURAL DUNGEON DEFENSE</div>
          <h1>LITTLE <span>RAGE</span></h1>
          <div class="title-sub">HOLD THE WORKSHOP · SURVIVE THE HORDE</div>
        </header>
        <div class="menu-grid">
          <section class="panel menu-play">
            <h2>ENLIST</h2>
            <div class="field">
              <span>SURVIVOR NAME</span>
              <input id="name-input" maxlength="16" value="${escapeHtml(this.name)}" placeholder="SURVIVOR" autocomplete="off" spellcheck="false" />
            </div>
            <div class="mode-row">
              <button class="mode-btn ${this.mode === 'wave' ? 'active' : ''}" data-action="menu-mode" data-mode="wave">WAVE<br />SURVIVAL</button>
              <button class="mode-btn ${this.mode === 'endless' ? 'active' : ''}" data-action="menu-mode" data-mode="endless">ENDLESS<br />HORDE</button>
            </div>
            <div class="wave-slider ${this.mode === 'endless' ? 'hidden' : ''}">
              <div class="row"><span>WAVES TO SURVIVE</span><b id="wave-value">${this.waves}</b></div>
              <input id="wave-range" type="range" min="5" max="50" value="${this.waves}" />
            </div>
            <button class="btn primary big" data-action="create">CREATE ROOM</button>
            <div class="or">— OR JOIN AN EXISTING ROOM —</div>
            <div class="join-row">
              <input id="code-input" maxlength="4" placeholder="CODE" autocomplete="off" spellcheck="false" />
              <button class="btn" data-action="join">JOIN</button>
            </div>
            <div class="menu-note" id="menu-error"></div>
          </section>
          <section class="panel menu-board">
            <div class="board-head">
              <h2>LEADERBOARD</h2>
              <div class="tabs">
                <button class="tab ${this.lbMode === 'wave' ? 'active' : ''}" data-action="lb-mode" data-mode="wave">WAVE</button>
                <button class="tab ${this.lbMode === 'endless' ? 'active' : ''}" data-action="lb-mode" data-mode="endless">ENDLESS</button>
              </div>
            </div>
            <div id="leaderboard-list" class="board-list">${this.boardHtml()}</div>
          </section>
        </div>
        <div class="menu-controls">
          WASD MOVE · MOUSE AIM · LMB FIRE · R REPAIR · E OPERATE · B BUILD · T TECH TREE (AT WORKSHOP) · ENTER CHAT
          <br />SUPPLY CACHES ARE SCATTERED THROUGH THE FOREST — SCRAP · TECH · AMMO · MEDKITS
          <br />FRIENDLY FIRE IS ALWAYS ON · MATCH-ONLY PROGRESSION · MAX 6 SURVIVORS
        </div>
      </div>`;
    this.menuRoot.scrollTop = scrollTop;
  }

  private boardHtml(): string {
    if (!this.leaderboard.length) {
      return '<div class="board-placeholder">NO SCORES YET.<br />BE THE FIRST TO HOLD THE LINE.</div>';
    }
    return this.leaderboard
      .map((e, i) => {
        const date = new Date(e.at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
        const score =
          e.mode === 'endless'
            ? `${fmtTime(e.time)}<small>${fmtNum(e.kills)} KILLS</small>`
            : `W${e.wave}${e.victory ? ' ✓' : ''}<small>${fmtTime(e.time)} · ${fmtNum(e.kills)} KILLS</small>`;
        return `<div class="board-row ${i === 0 ? 'top1' : ''}">
          <span class="rank">${String(i + 1).padStart(2, '0')}</span>
          <span class="who">${escapeHtml(e.name)}<small>${date}${e.victory ? ' · WORKSHOP SAVED' : ''}</small></span>
          <span class="score">${score}</span>
        </div>`;
      })
      .join('');
  }

  setLeaderboard(entries: LeaderboardEntry[], mode: GameMode): void {
    if (mode !== this.lbMode) return;
    this.leaderboard = entries;
    const list = document.getElementById('leaderboard-list');
    if (list) list.innerHTML = this.boardHtml();
  }

  setMenuError(text: string): void {
    const el = document.getElementById('menu-error');
    if (el) el.textContent = text;
  }

  // ----------------------------------------------------------------- lobby

  showLobby(data: LobbyData, youId: string, isHost: boolean): void {
    this.inGame = false;
    this.lobby = data;
    this.youId = youId;
    this.isHost = isHost;
    this.mode = data.mode;
    this.waves = data.targetWaves;
    this.menuRoot.classList.add('hidden');
    this.hud.classList.add('hidden');
    this.overlays.innerHTML = '';
    this.reticle.classList.add('hidden');
    document.getElementById('game-root')?.classList.remove('active');
    this.lobbyRoot.classList.remove('hidden');
    this.renderLobby();
  }

  private renderLobby(): void {
    const data = this.lobby;
    if (!data) return;
    const you = data.players.find((p) => p.id === this.youId);
    const allReady = data.players.every((p) => p.ready || p.host);
    const rows = data.players
      .map((p) => {
        const swatch = ['#ff5a4a', '#ffb347', '#7dffb0', '#6fb8ff', '#ff7fd0', '#ffe08a'][
          data.players.indexOf(p) % 6
        ];
        const kick =
          this.isHost && p.id !== this.youId
            ? `<button class="kick" data-action="kick" data-id="${p.id}" title="Kick ${escapeHtml(p.name)}">X</button>`
            : '';
        const tags = [
          p.host ? '<span class="tag host">HOST</span>' : '',
          p.ready || p.host ? '<span class="tag ready">READY</span>' : '<span class="tag">WAITING</span>',
        ].join('');
        return `<div class="lobby-player">
          <span class="swatch" style="background:${swatch}"></span>
          <span class="pname">${escapeHtml(p.name)}</span>
          ${tags}
          ${kick}
        </div>`;
      })
      .join('');

    this.lobbyRoot.innerHTML = `
      <div class="lobby-wrap">
        <header class="lobby-head">
          <div>
            <div class="kicker">ROOM CODE</div>
            <div class="room-code">${escapeHtml(data.code)}</div>
          </div>
          <div class="lobby-mode">
            <div class="kicker">MATCH MODE</div>
            <b>${data.mode === 'endless' ? 'ENDLESS HORDE' : `WAVE SURVIVAL · ${data.targetWaves} WAVES`}</b>
            <span>${data.mode === 'endless'
              ? 'No waves. Endless clusters. Survive as long as the workshop stands.'
              : 'Survive every wave with the workshop intact to win.'}</span>
          </div>
          <button class="btn" data-action="leave">LEAVE ROOM</button>
        </header>
        <div class="lobby-grid">
          <section class="panel lobby-players-panel">
            <h2>SURVIVORS <span class="muted">${data.players.length}/6</span></h2>
            <div class="lobby-list">${rows}</div>
            <div class="lobby-actions">
              ${
                this.isHost
                  ? `<button class="btn primary" data-action="start" ${allReady ? '' : 'disabled'}>START MATCH</button>`
                  : `<button class="btn ${you?.ready ? 'active' : 'primary'}" data-action="ready">${you?.ready ? 'READY ✓' : 'I AM READY'}</button>`
              }
            </div>
            <p class="hint">${
              this.isHost
                ? 'All non-host survivors must ready up. Kicking removes them from the lobby.'
                : 'Ready up so the host can start. The host can kick players with the X button.'
            }</p>
          </section>
          <section class="panel lobby-settings">
            <h2>MATCH SETUP ${this.isHost ? '' : '<span class="muted">(HOST)</span>'}</h2>
            <div class="mode-row">
              <button class="mode-btn ${data.mode === 'wave' ? 'active' : ''}" data-action="lobby-mode" data-mode="wave" ${this.isHost ? '' : 'disabled'}>WAVE<br />SURVIVAL</button>
              <button class="mode-btn ${data.mode === 'endless' ? 'active' : ''}" data-action="lobby-mode" data-mode="endless" ${this.isHost ? '' : 'disabled'}>ENDLESS<br />HORDE</button>
            </div>
            <div class="wave-slider ${data.mode === 'endless' ? 'hidden' : ''}">
              <div class="row"><span>WAVES TO SURVIVE</span><b id="lobby-wave-value">${data.targetWaves}</b></div>
              <input id="lobby-wave-range" type="range" min="5" max="50" value="${data.targetWaves}" ${this.isHost ? '' : 'disabled'} />
            </div>
            <ul class="settings-help">
              <li>Zombies grow 15% stronger per minute, capped at 10×.</li>
              <li>Flashlights are always on. Lamps light the workshop and turrets.</li>
              <li>Earn scrap from kills. Tech points drop rarely.</li>
              <li>Two turrets per survivor, twelve in total.</li>
              <li>Friendly fire is on: teammates take 20% damage.</li>
            </ul>
          </section>
          <section class="panel lobby-chat">
            <h2>COMMS</h2>
            <div id="lobby-chat-list" class="chat-list"></div>
            <form id="lobby-chat-form">
              <div style="display:flex;gap:8px;width:100%;padding-top:8px;border-top:2px solid #2a1012">
                <input id="lobby-chat-input" maxlength="${CHAT_MAX_LEN}" placeholder="SAY SOMETHING..." style="flex:1;padding:9px 10px;font-size:7px" autocomplete="off" />
                <button class="btn small" type="submit">SEND</button>
              </div>
            </form>
          </section>
        </div>
      </div>`;
    this.renderChatList();
  }

  addChat(msg: ChatMessage): void {
    this.chatMessages.push(msg);
    if (this.chatMessages.length > 50) this.chatMessages.shift();
    for (const id of ['chat-list', 'lobby-chat-list']) {
      const list = document.getElementById(id);
      if (list) this.appendChat(list, msg);
    }
  }

  private appendChat(list: HTMLElement, msg: ChatMessage): void {
    const row = document.createElement('div');
    row.className = 'chat-msg';
    if (msg.name === 'SYSTEM') {
      row.classList.add('system');
      row.textContent = msg.text;
    } else {
      const who = document.createElement('b');
      who.textContent = msg.name;
      row.appendChild(who);
      row.appendChild(document.createTextNode(` ${msg.text}`));
    }
    list.appendChild(row);
    while (list.children.length > 50) list.removeChild(list.firstChild!);
    list.scrollTop = list.scrollHeight;
  }

  private renderChatList(): void {
    for (const id of ['chat-list', 'lobby-chat-list']) {
      const list = document.getElementById(id);
      if (!list) continue;
      list.innerHTML = '';
      for (const msg of this.chatMessages) this.appendChat(list, msg);
    }
  }

  clearChat(): void {
    this.chatMessages = [];
    this.renderChatList();
  }

  // ------------------------------------------------------------------- HUD

  showGame(): void {
    this.inGame = true;
    this.buildOpen = false;
    this.buildType = null;
    this.techOpen = false;
    this.gameOverOpen = false;
    this.menuRoot.classList.add('hidden');
    this.lobbyRoot.classList.add('hidden');
    this.overlays.innerHTML = '';
    this.hud.classList.remove('hidden');
    document.getElementById('game-root')?.classList.add('active');
    this.renderHud();
    this.renderChatList();
  }

  private renderHud(): void {
    this.hud.innerHTML = `
      <div class="hud-top">
        <div class="hud-block workshop">
          <span class="label">WORKSHOP HP</span>
          <div class="ws-bar-wrap">
            <div class="bar"><i id="ws-hp-fill"></i></div>
          </div>
          <span class="num" id="ws-hp-text">5,000 / 5,000</span>
          <span class="lvl" id="ws-level">LV 1</span>
        </div>
        <div class="hud-block center">
          <span id="hud-phase">PREP</span>
          <span id="hud-time">00:00</span>
        </div>
        <div class="hud-block strength">
          <span class="label">ZOMBIE STRENGTH</span>
          <span id="hud-strength">100%</span>
          <span id="hud-wave">WAVE 1 / 10</span>
        </div>
      </div>

      <div class="chat-panel panel">
        <div class="panel-title"><span>COMMS</span><span>ENTER TO CHAT</span></div>
        <div id="chat-list" class="chat-list"></div>
        <form id="chat-form">
          <input id="chat-input" maxlength="${CHAT_MAX_LEN}" placeholder="PRESS ENTER TO CHAT" autocomplete="off" />
        </form>
      </div>

      <div class="right-stack">
        <div id="build-panel" class="panel build-panel hidden">
          <h3>BUILD TURRET · <span id="build-counts">0/2 · 0/12</span></h3>
          <div id="build-grid" class="build-grid"></div>
        </div>
        <div id="turret-panel" class="panel turret-panel hidden"></div>
        <div class="stats-panel panel">
          <div class="stat-row"><span>HP</span><div class="bar"><i id="hp-fill"></i></div><b id="hp-text">150/150</b></div>
          <div class="stat-row"><span>AMMO</span><div class="bar ammo"><i id="ammo-fill"></i></div><b id="ammo-text">8/8</b></div>
          <div class="stat-grid">
            <div><span>WEAPON</span><b id="weapon-name">PTRS-41</b></div>
            <div><span>SCRAP</span><b id="scrap-text" class="amber">500</b></div>
            <div><span>TECH POINTS</span><b id="tech-text" class="red">0</b></div>
            <div><span>KILLS</span><b id="kills-text">0</b></div>
          </div>
          <div class="stat-buttons">
            <button class="btn" data-action="toggle-tech" id="tech-open-btn">[T] TECH TREE</button>
            <button class="btn" data-action="toggle-build">[B] BUILD TURRET</button>
            <button class="btn" data-action="hud-repair">[R] REPAIR</button>
          </div>
          <div class="workshop-actions">
            <div class="shop-head"><span>WORKSHOP LV <b id="ws-level-2">1</b></span><span id="ws-range">GET CLOSER</span></div>
            <div class="btn-row">
              <button class="btn" data-action="ws-repair" id="ws-repair-btn">REPAIR ${fmtNum(REPAIR_COST)}</button>
              <button class="btn" data-action="ws-fixkit" id="ws-fixkit-btn">FIX KIT ${fmtNum(FIX_KIT_COST)}</button>
              <button class="btn" data-action="ws-upgrade" id="ws-upgrade-btn">UPGRADE</button>
            </div>
          </div>
          <div id="build-hint" class="build-hint"></div>
        </div>
      </div>`;
    this.renderBuildGrid();
  }

  updateHUD(snap: Snapshot, tech: TechState): void {
    this.lastSnap = snap;
    if (!this.inGame) return;
    this.tech = tech;
    const self = snap.players.find((p) => p.id === this.youId) ?? null;
    const ws = snap.workshop;

    const set = (id: string, text: string): void => {
      const el = document.getElementById(id);
      if (el && el.textContent !== text) el.textContent = text;
    };
    const bar = (id: string, frac: number): void => {
      const el = document.getElementById(id) as HTMLElement | null;
      if (el) el.style.width = `${Math.max(0, Math.min(1, frac)) * 100}%`;
    };

    bar('ws-hp-fill', ws.maxHp > 0 ? ws.hp / ws.maxHp : 0);
    set('ws-hp-text', `${fmtNum(ws.hp)} / ${fmtNum(ws.maxHp)}`);
    set('ws-level', `LV ${ws.level}`);
    set('ws-level-2', String(ws.level));
    set('hud-strength', `${snap.strengthPercent}%`);
    set('hud-time', fmtTime(snap.time));
    set(
      'hud-wave',
      snap.gameMode === 'endless' ? `ENDLESS · ${snap.zombiesAlive} ALIVE` : `WAVE ${Math.min(snap.wave, snap.waveTarget)} / ${snap.waveTarget}`,
    );

    let phase = 'ACTIVE';
    if (snap.phase === 'prep') phase = `FIRST WAVE IN ${Math.ceil(snap.interLeft)}`;
    else if (snap.phase === 'intermission') phase = `NEXT WAVE IN ${Math.ceil(snap.interLeft)}`;
    else if (snap.phase === 'gameover') phase = snap.victory ? 'WORKSHOP SAVED' : 'WORKSHOP LOST';
    else if (snap.gameMode === 'endless') phase = 'ENDLESS HORDE';
    else phase = `WAVE ${Math.min(snap.wave, snap.waveTarget)} ACTIVE`;
    set('hud-phase', phase);

    if (self) {
      bar('hp-fill', self.maxHp > 0 ? self.hp / self.maxHp : 0);
      set('hp-text', `${Math.ceil(self.hp)}/${Math.round(self.maxHp)}`);
      bar('ammo-fill', self.weapon.magSize > 0 ? self.weapon.mag / self.weapon.magSize : 0);
      set(
        'ammo-text',
        self.weapon.reloading > 0 ? 'RELOADING' : `${self.weapon.mag}/${self.weapon.magSize}`,
      );
      set('weapon-name', self.weapon.name);
      set('scrap-text', fmtNum(self.scrap));
      set('kills-text', String(self.kills));
      set(
        'ws-range',
        Math.hypot(self.x - ws.x, self.y - ws.y) <= WORKSHOP_INTERACT_RANGE ? 'IN RANGE' : 'GET CLOSER',
      );
      const rangeEl = document.getElementById('ws-range');
      rangeEl?.classList.toggle('near', Math.hypot(self.x - ws.x, self.y - ws.y) <= WORKSHOP_INTERACT_RANGE);
      this.updateWorkshopButtons(snap, self.scrap, self.scrap, self.x, self.y);
      this.updateTurretPanel(snap, self);
    }
    set('tech-text', fmtNum(tech.points));
    const nearWorkshop =
      !!self && !self.dead && Math.hypot(self.x - ws.x, self.y - ws.y) <= WORKSHOP_INTERACT_RANGE;
    const techBtn = document.getElementById('tech-open-btn');
    if (techBtn) {
      techBtn.classList.toggle('locked', !nearWorkshop);
      techBtn.title = nearWorkshop ? 'Research at the workshop' : 'Return to the workshop to research';
    }
    if (this.buildOpen) this.refreshBuildStates(snap, tech, self?.scrap ?? 0);

    const hint = document.getElementById('build-hint');
    if (hint) {
      if (this.buildType) {
        hint.classList.add('show');
        hint.textContent = `${TURRET_DEFS[this.buildType].name} SELECTED · LMB PLACE · RMB / ESC CANCEL`;
      } else {
        hint.classList.remove('show');
      }
    }
    if (self?.operating) {
      if (hint) {
        hint.classList.add('show');
        hint.textContent = 'MANUAL TURRET ACTIVE · MOUSE AIM · LMB FIRE · E RELEASE';
      }
    }

    // The overlay is refreshed by updateTech() whenever a snapshot changes
    // tech points or unlocks, so there is no need to touch its DOM here.
  }

  private updateWorkshopButtons(
    snap: Snapshot,
    scrap: number,
    _scrap2: number,
    px: number,
    py: number,
  ): void {
    const ws = snap.workshop;
    const near = Math.hypot(px - ws.x, py - ws.y) <= WORKSHOP_INTERACT_RANGE;
    const repair = document.getElementById('ws-repair-btn') as HTMLButtonElement | null;
    const fixkit = document.getElementById('ws-fixkit-btn') as HTMLButtonElement | null;
    const upgrade = document.getElementById('ws-upgrade-btn') as HTMLButtonElement | null;
    const discount = this.tech.unlocked.includes('ws2') ? 0.65 : 1;
    const repairCost = Math.round(REPAIR_COST * discount);
    if (repair) {
      repair.disabled = !near || ws.hp >= ws.maxHp || scrap < repairCost;
      repair.textContent = `REPAIR ${fmtNum(repairCost)}`;
    }
    if (fixkit) {
      fixkit.disabled = !near || ws.hp >= ws.maxHp || scrap < FIX_KIT_COST;
    }
    if (upgrade) {
      const cost = WORKSHOP_UPGRADE_COST * ws.level;
      upgrade.disabled = !near || ws.level >= WORKSHOP_MAX_LEVEL || scrap < cost;
      upgrade.textContent = ws.level >= WORKSHOP_MAX_LEVEL ? 'MAX LEVEL' : `UPGRADE ${fmtNum(cost)}`;
    }
  }

  private updateTurretPanel(snap: Snapshot, self: Snapshot['players'][number]): void {
    const panel = document.getElementById('turret-panel');
    if (!panel) return;
    let nearest: TurretSnap | null = null;
    let best = 170 * 170;
    for (const t of snap.turrets) {
      const d = (t.x - self.x) ** 2 + (t.y - self.y) ** 2;
      if (d < best) {
        best = d;
        nearest = t;
      }
    }
    if (!nearest) {
      panel.classList.add('hidden');
      this.turretPanelId = null;
      return;
    }
    panel.classList.remove('hidden');
    const def = TURRET_DEFS[nearest.type];
    const rebuild = this.turretPanelId !== nearest.id;
    this.turretPanelId = nearest.id;
    if (rebuild) {
      panel.innerHTML = `
        <div class="turret-head"><span id="tp-name">${def.name} TURRET</span><b id="tp-level">LV ${nearest.level + 1}</b></div>
        <div class="turret-hp"><div class="bar"><i id="tp-hp-fill"></i></div></div>
        <div class="turret-actions">
          <button class="btn" data-action="upgrade-turret" data-id="${nearest.id}" id="tp-upgrade">UPGRADE</button>
          <button class="btn" data-action="repair-turret" data-id="${nearest.id}" id="tp-repair">REPAIR</button>
          <button class="btn" data-action="remove-turret" data-id="${nearest.id}" id="tp-remove">SELL</button>
        </div>`;
    }
    const name = document.getElementById('tp-name');
    if (name) name.textContent = `${def.name} TURRET`;
    const level = document.getElementById('tp-level');
    if (level) level.textContent = `LV ${nearest.level + 1}`;
    const hpFill = document.getElementById('tp-hp-fill') as HTMLElement | null;
    if (hpFill) hpFill.style.width = `${(nearest.hp / nearest.maxHp) * 100}%`;
    const up = document.getElementById('tp-upgrade') as HTMLButtonElement | null;
    if (up) {
      const max = nearest.level >= TURRET_UPGRADE_MAX;
      const cost = turretUpgradeCost(nearest.type, nearest.level);
      up.disabled = max || self.scrap < cost;
      up.textContent = max ? 'MAX' : `UP ${fmtNum(cost)}`;
    }
    const rep = document.getElementById('tp-repair') as HTMLButtonElement | null;
    if (rep) {
      rep.disabled = nearest.hp >= nearest.maxHp || self.scrap < TURRET_REPAIR_COST;
      rep.textContent = `FIX ${fmtNum(TURRET_REPAIR_COST)}`;
    }
  }

  // ----------------------------------------------------------------- build

  toggleBuild(force?: boolean): void {
    if (!this.inGame) return;
    this.buildOpen = typeof force === 'boolean' ? force : !this.buildOpen;
    const panel = document.getElementById('build-panel');
    if (!panel) return;
    panel.classList.toggle('hidden', !this.buildOpen);
    if (!this.buildOpen) {
      this.buildType = null;
      this.cb.selectBuild(null);
      this.refreshBuildStates(this.lastSnap, this.tech, 0);
    } else {
      this.renderBuildGrid();
      if (this.lastSnap) {
        const self = this.lastSnap.players.find((p) => p.id === this.youId);
        this.refreshBuildStates(this.lastSnap, this.tech, self?.scrap ?? 0);
      }
    }
  }

  private renderBuildGrid(): void {
    const grid = document.getElementById('build-grid');
    if (!grid) return;
    grid.innerHTML = TURRET_ORDER.map((type, i) => {
      const def = TURRET_DEFS[type];
      const unlocked = this.tech.unlocked.includes(def.unlock);
      return `<button class="build-card ${unlocked ? '' : 'locked'} ${this.buildType === type ? 'selected' : ''}" data-action="select-build" data-type="${type}" data-key="${i + 1}">
        <span class="bc-key">${i + 1}</span>
        <span class="bc-name">${def.name}</span>
        <span class="bc-cost">${unlocked ? fmtNum(def.cost) : 'LOCKED'}</span>
        <span class="bc-tag">${def.category === 'manual' ? 'MANUAL' : 'AUTO'}</span>
      </button>`;
    }).join('');
    this.refreshBuildStates(this.lastSnap, this.tech, 0);
  }

  private refreshBuildStates(snap: Snapshot | null, tech: TechState, scrap: number): void {
    const grid = document.getElementById('build-grid');
    if (!grid) return;
    let own = 0;
    let total = 0;
    if (snap) {
      total = snap.turrets.length;
      own = snap.turrets.filter((t) => t.owner === this.youId).length;
    }
    const counts = document.getElementById('build-counts');
    if (counts) counts.textContent = `${own}/2 · ${total}/12`;
    for (const card of Array.from(grid.querySelectorAll<HTMLElement>('.build-card'))) {
      const type = card.dataset.type as TurretType;
      const def = TURRET_DEFS[type];
      const unlocked = tech.unlocked.includes(def.unlock);
      const affordable = scrap >= def.cost && own < 2 && total < 12;
      card.classList.toggle('locked', !unlocked || !affordable);
      card.classList.toggle('selected', this.buildType === type);
      const cost = card.querySelector('.bc-cost');
      if (cost) {
        cost.textContent = !unlocked
          ? 'LOCKED'
          : own >= 2
            ? '2/2 BUILT'
            : total >= 12
              ? 'SERVER FULL'
              : !affordable
                ? `${fmtNum(def.cost)} SCRAP`
                : fmtNum(def.cost);
      }
    }
  }

  pickBuild(type: TurretType): void {
    if (!this.inGame) return;
    const def = TURRET_DEFS[type];
    if (!this.tech.unlocked.includes(def.unlock)) {
      this.toast('TURRET LOCKED — UNLOCK IT IN THE TECH TREE', 'error');
      return;
    }
    this.buildOpen = true;
    const panel = document.getElementById('build-panel');
    if (panel) panel.classList.remove('hidden');
    if (this.buildType === type) {
      this.buildType = null;
      this.cb.selectBuild(null);
    } else {
      this.buildType = type;
      this.cb.selectBuild(type);
    }
    const hint = document.getElementById('build-hint');
    if (hint) {
      if (this.buildType) {
        hint.classList.add('show');
        hint.textContent = `${TURRET_DEFS[this.buildType].name} SELECTED · LMB PLACE · RMB / ESC CANCEL`;
      } else {
        hint.classList.remove('show');
      }
    }
    if (this.lastSnap) {
      const self = this.lastSnap.players.find((p) => p.id === this.youId);
      this.refreshBuildStates(this.lastSnap, this.tech, self?.scrap ?? 0);
    }
  }

  syncBuildType(type: TurretType | null): void {
    this.buildType = type;
    if (this.buildOpen) {
      const grid = document.getElementById('build-grid');
      if (grid) {
        for (const card of Array.from(grid.querySelectorAll<HTMLElement>('.build-card'))) {
          card.classList.toggle('selected', card.dataset.type === type);
        }
      }
    }
  }

  setGameOverBoard(entries: LeaderboardEntry[]): void {
    const board = document.querySelector('.go-board');
    if (board) board.innerHTML = this.goBoardHtml(entries);
  }

  // ------------------------------------------------------------------ tech

  toggleTech(): void {
    if (this.techOpen) this.closeTech();
    else this.openTech();
  }

  openTech(): void {
    if (!this.inGame) return;
    const self = this.lastSnap?.players.find((p) => p.id === this.youId) ?? null;
    if (!self || self.dead) {
      this.toast('YOU MUST BE AT THE WORKSHOP TO RESEARCH', 'error');
      return;
    }
    const ws = this.lastSnap!.workshop;
    if (Math.hypot(self.x - ws.x, self.y - ws.y) > WORKSHOP_INTERACT_RANGE) {
      this.toast('MOVE CLOSER TO THE WORKSHOP TO RESEARCH', 'error');
      return;
    }
    this.techOpen = true;
    this.buildType = null;
    this.cb.selectBuild(null);
    this.renderTechOverlay();
  }

  closeTech(): void {
    this.techOpen = false;
    const el = document.getElementById('tech-overlay');
    el?.remove();
  }

  updateTech(tech: TechState): void {
    this.tech = tech;
    if (this.techOpen) this.updateTechOverlay();
  }

  private renderTechOverlay(): void {
    const nodes = TECH_NODES.map((n) => {
      const owned = this.tech.unlocked.includes(n.id);
      const avail = !owned && n.requires.every((r) => this.tech.unlocked.includes(r));
      return { n, owned, avail };
    });
    const lines = TECH_NODES.flatMap((n) =>
      n.requires.map((req) => {
        const p = TECH_MAP[req];
        if (!p) return '';
        const color = TECH_BRANCH_COLORS[n.branch];
        const owned = this.tech.unlocked.includes(n.id);
        return `<line x1="${p.x * 1060}" y1="${p.y * 560}" x2="${n.x * 1060}" y2="${n.y * 560}" stroke="${color}" stroke-opacity="${owned ? 0.8 : 0.32}" stroke-width="${owned ? 3 : 2}" stroke-dasharray="${owned ? '' : '6 5'}" />`;
      }),
    );
    const nodeHtml = nodes
      .map(({ n, owned, avail }) => {
        const cls = [
          'tech-node',
          owned ? 'owned' : avail ? 'avail' : 'denied',
          n.id === 'core' ? 'core-node' : '',
          this.selectedTech === n.id ? 'selected' : '',
        ]
          .filter(Boolean)
          .join(' ');
        const cost = owned ? 'UNLOCKED' : `${n.cost} TP`;
        return `<button class="${cls}" style="left:${n.x * 100}%;top:${n.y * 100}%;border-color:${owned ? TECH_BRANCH_COLORS[n.branch] : ''}" data-action="select-tech" data-node="${n.id}">
          <span class="tn-icon" style="color:${TECH_BRANCH_COLORS[n.branch]}">${n.icon}</span>
          <span class="tn-name">${n.name}</span>
          <span class="tn-cost">${cost}</span>
        </button>`;
      })
      .join('');

    this.overlays.innerHTML = `
      <div class="overlay" id="tech-overlay">
        <div class="tech-shell">
          <header class="tech-top">
            <div>
              <div class="kicker">TECH TREE · WORKSHOP RESEARCH</div>
              <h2>THE WORKSHOP</h2>
            </div>
            <div class="tech-points"><span>TECH POINTS</span><b id="tech-points-big">${fmtNum(this.tech.points)}</b></div>
            <button class="btn icon-btn tech-close" data-action="close-tech">X</button>
          </header>
          <div class="tech-body">
            <div class="tech-stage" id="tech-stage">
              <div class="tech-graph" id="tech-graph">
                <svg class="tech-links" viewBox="0 0 1060 560" preserveAspectRatio="none">${lines.join('')}</svg>
                ${nodeHtml}
              </div>
            </div>
          </div>
          <div id="tech-detail" class="tech-detail"></div>
          <div class="tech-legend">
            ${Object.entries(TECH_BRANCH_LABELS)
              .map(
                ([branch, label]) =>
                  `<span><i style="background:${TECH_BRANCH_COLORS[branch as keyof typeof TECH_BRANCH_COLORS]}"></i>${label}</span>`,
              )
              .join('')}
          </div>
        </div>
      </div>`;
    this.updateTechOverlay();
    window.requestAnimationFrame(() => this.fitTechGraph());
  }

  /** Scale the fixed 1060x560 research graph so every node stays on screen. */
  fitTechGraph(): void {
    const stage = document.getElementById('tech-stage');
    const graph = document.getElementById('tech-graph');
    if (!stage || !graph) return;
    const w = stage.clientWidth - 16;
    const h = stage.clientHeight - 16;
    if (w <= 0 || h <= 0) return;
    const scale = Math.max(0.01, Math.min(w / 1060, h / 560));
    graph.style.transform = `scale(${scale})`;
  }

  private updateTechOverlay(): void {
    const overlay = document.getElementById('tech-overlay');
    if (!overlay) return;
    const big = document.getElementById('tech-points-big');
    if (big && big.textContent !== fmtNum(this.tech.points)) big.textContent = fmtNum(this.tech.points);

    for (const btn of Array.from(overlay.querySelectorAll<HTMLElement>('.tech-node'))) {
      const id = btn.dataset.node;
      if (!id) continue;
      const node = TECH_MAP[id];
      const owned = this.tech.unlocked.includes(id);
      const avail = !owned && node.requires.every((r) => this.tech.unlocked.includes(r));
      btn.classList.toggle('owned', owned);
      btn.classList.toggle('avail', avail);
      btn.classList.toggle('denied', !owned && !avail);
      btn.classList.toggle('selected', this.selectedTech === id);
      btn.style.borderColor = owned ? TECH_BRANCH_COLORS[node.branch] : '';
      const cost = btn.querySelector('.tn-cost');
      const costText = owned ? 'UNLOCKED' : `${node.cost} TP`;
      if (cost && cost.textContent !== costText) cost.textContent = costText;
    }

    const node = TECH_MAP[this.selectedTech] ?? TECH_MAP.core;
    const owned = this.tech.unlocked.includes(node.id);
    const avail = !owned && node.requires.every((r) => this.tech.unlocked.includes(r));
    const canAfford = this.tech.points >= node.cost;
    const detail = document.getElementById('tech-detail');
    if (!detail) return;

    // Rebuild the detail panel only when the selected node changes. Rewriting
    // it on every snapshot destroyed the Research button mid-click.
    if (detail.dataset.node !== node.id) {
      detail.dataset.node = node.id;
      const reqs = node.requires.length
        ? node.requires.map((r) => TECH_MAP[r]?.name ?? r).join(' · ')
        : 'NONE — FOUNDATION NODE';
      detail.innerHTML = `
        <div class="td-main">
          <h3>${node.icon} ${node.name}</h3>
          <p>${node.desc}</p>
          <div class="td-req">BRANCH: ${TECH_BRANCH_LABELS[node.branch]} · REQUIRES: ${reqs} · COST: ${node.cost} TECH POINT${node.cost === 1 ? '' : 'S'}</div>
        </div>
        <button class="btn primary" data-action="unlock-tech" data-node="${node.id}" disabled>RESEARCH</button>`;
    }
    const btn = detail.querySelector<HTMLButtonElement>('button[data-action="unlock-tech"]');
    if (btn) {
      btn.disabled = owned || !avail || !canAfford;
      const label = owned
        ? 'RESEARCHED'
        : !avail
          ? 'PREREQUISITE LOCKED'
          : !canAfford
            ? 'NEED MORE TECH'
            : `RESEARCH · ${node.cost} TP`;
      if (btn.textContent !== label) btn.textContent = label;
    }
  }

  // ------------------------------------------------------------- game over

  showGameOver(snap: Snapshot, isHost: boolean, entries: LeaderboardEntry[]): void {
    if (this.gameOverOpen) return;
    this.gameOverOpen = true;
    this.techOpen = false;
    this.buildOpen = false;
    this.buildType = null;
    this.cb.selectBuild(null);
    const self = snap.players.find((p) => p.id === this.youId);
    const won = snap.victory;
    this.overlays.innerHTML = `
      <div class="overlay">
        <div class="gameover-card panel ${won ? 'won' : 'lost'}">
          <div class="kicker">MATCH COMPLETE</div>
          <h2>${won ? 'WORKSHOP SAVED' : 'THE WORKSHOP HAS FALLEN'}</h2>
          <p class="go-reason">${
            won
              ? `You survived all ${snap.waveTarget} waves. The horde is broken — for now.`
              : snap.gameMode === 'endless'
                ? `You held out for ${fmtTime(snap.time)} before the horde overwhelmed the workshop.`
                : `The workshop was destroyed on wave ${snap.wave}. The line broke.`
          }</p>
          <div class="go-stats">
            <div class="go-stat"><span>SURVIVED</span><b>${fmtTime(snap.time)}</b></div>
            <div class="go-stat"><span>${snap.gameMode === 'endless' ? 'WAVE' : 'WAVE'}</span><b>${snap.gameMode === 'endless' ? '∞' : `${snap.wave}/${snap.waveTarget}`}</b></div>
            <div class="go-stat"><span>YOUR KILLS</span><b>${fmtNum(self?.kills ?? 0)}</b></div>
            <div class="go-stat"><span>STRENGTH</span><b>${snap.strengthPercent}%</b></div>
          </div>
          <div class="go-actions">
            ${
              isHost
                ? '<button class="btn primary" data-action="retry">PLAY AGAIN</button>'
                : '<button class="btn" disabled>WAITING FOR HOST</button>'
            }
            <button class="btn" data-action="quit">MAIN MENU</button>
          </div>
          <div class="go-board">${this.goBoardHtml(entries)}</div>
        </div>
      </div>`;
    this.reticle.classList.add('hidden');
  }

  private goBoardHtml(entries: LeaderboardEntry[]): string {
    const rows = entries.slice(0, 8);
    if (!rows.length) return '<div class="board-placeholder">NO SCORES RECORDED YET.</div>';
    return rows
      .map(
        (e, i) => `<div class="board-row ${i === 0 ? 'top1' : ''}">
          <span class="rank">${String(i + 1).padStart(2, '0')}</span>
          <span class="who">${escapeHtml(e.name)}<small>${e.mode === 'endless' ? 'ENDLESS' : e.victory ? 'CLEARED' : 'FAILED'}</small></span>
          <span class="score">${e.mode === 'endless' ? fmtTime(e.time) : `W${e.wave}`}<small>${fmtNum(e.kills)} KILLS</small></span>
        </div>`,
      )
      .join('');
  }

  closeGameOver(): void {
    this.gameOverOpen = false;
    this.overlays.innerHTML = '';
  }

  // ------------------------------------------------------------- toasts etc

  toast(text: string, variant: 'danger' | 'good' | 'strength' | 'error' | 'wave' | 'info' = 'info', sub = ''): void {
    const el = document.createElement('div');
    el.className = `toast ${variant}`;
    el.textContent = text;
    if (sub) {
      const s = document.createElement('small');
      s.textContent = sub;
      el.appendChild(s);
    }
    this.toasts.appendChild(el);
    while (this.toasts.children.length > 4) this.toasts.removeChild(this.toasts.firstChild!);
    window.setTimeout(() => {
      if (el.parentElement) el.remove();
    }, TOAST_LIFE * 1000);
  }

  escape(): void {
    if (this.techOpen) {
      this.closeTech();
      return;
    }
    if (this.gameOverOpen) return;
    if (this.buildType) {
      this.buildType = null;
      this.cb.selectBuild(null);
      this.toggleBuild(false);
    }
  }

  currentMode(): GameMode {
    return this.mode;
  }

  setModeState(mode: GameMode, waves: number): void {
    this.mode = mode;
    this.waves = waves;
    if (this.lobby) {
      this.lobby.mode = mode;
      this.lobby.targetWaves = waves;
      this.renderLobby();
    }
  }
}

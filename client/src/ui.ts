import {
  CHAT_MAX_LEN,
  FIX_KIT_COST,
  MAX_WALLS,
  MEDKIT_COST,
  MEDKIT_HEAL,
  REPAIR_AMOUNT,
  REPAIR_COST,
  TURRET_DEFS,
  TURRET_ORDER,
  TURRET_PLATFORM_TOTAL,
  TURRET_REPAIR_COST,
  TURRET_REMOVE_REFUND,
  WALL_COST,
  WALL_HP,
  WORKSHOP_HP_PER_LEVEL,
  WORKSHOP_INTERACT_RANGE,
  WORKSHOP_MAX_LEVEL,
  WORKSHOP_UPGRADE_COST,
  TECH_BRANCH_COLORS,
  TECH_BRANCH_LABELS,
  TECH_MAP,
  TECH_NODES,
  activePlatformCount,
  activeTurretPlatforms,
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
  removeTurret: (id: number) => void;
  repairTurret: (id: number) => void;
  workshop: (kind: 'repair' | 'fixkit' | 'upgrade') => void;
  shopMedkit: () => void;
  shopWall: () => void;
  shopTurret: (type: TurretType) => void;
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
  workshopOpen = false;
  workshopTab: 'workshop' | 'tech' = 'workshop';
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
      if (this.workshopOpen && this.workshopTab === 'tech') this.fitTechGraph();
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
      case 'toggle-tech':
        this.toggleTech();
        break;
      case 'toggle-workshop':
        this.toggleWorkshop();
        break;
      case 'workshop-tab': {
        const tab = target.dataset.tab === 'tech' ? 'tech' : 'workshop';
        this.setWorkshopTab(tab);
        break;
      }
      case 'close-workshop':
      case 'close-tech':
        this.closeWorkshop();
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
      case 'shop-turret': {
        const type = target.dataset.type as TurretType | undefined;
        if (type && TURRET_DEFS[type]) this.cb.shopTurret(type);
        break;
      }
      case 'shop-wall':
        this.cb.shopWall();
        break;
      case 'shop-medkit':
        this.cb.shopMedkit();
        break;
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
    return this.workshopOpen || this.gameOverOpen;
  }

  focusChat(): void {
    if (!this.inGame || this.workshopOpen || this.gameOverOpen) return;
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
    this.workshopOpen = false;
    this.gameOverOpen = false;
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
          WASD MOVE · MOUSE AIM · LMB FIRE · R REPAIR · E OPERATE · T WORKSHOP CONSOLE · ENTER CHAT
          <br />SUPPLY CACHES ARE SCATTERED THROUGH THE FOREST — SCRAP · TECH · AMMO · MEDKITS
          <br />WALK INTO THE WORKSHOP TO OPEN THE WORKSHOP &amp; TECH TREE TABS · SCRAP IS SHARED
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
              <li>Waves add +25% more zombies each round. Endless spawns escalate over time.</li>
              <li>Zombie strength (+25% HP and damage) rises every 3 waves — every 3 minutes in Endless.</li>
              <li>Scrap is shared by the whole team. Tech points drop rarely.</li>
              <li>Walk into the workshop to open its Workshop and Tech Tree tabs.</li>
              <li>Turrets, medkits, repairs and walls are unlocked in the tech tree, then bought at the workshop.</li>
              <li>Turrets use turret platforms around the workshop — unlock more platforms in the tech tree.</li>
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
    this.workshopOpen = false;
    this.workshopTab = 'workshop';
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
        <div id="turret-panel" class="panel turret-panel hidden"></div>
        <div class="stats-panel panel">
          <div class="stat-row"><span>HP</span><div class="bar"><i id="hp-fill"></i></div><b id="hp-text">150/150</b></div>
          <div class="stat-row"><span>AMMO</span><div class="bar ammo"><i id="ammo-fill"></i></div><b id="ammo-text">8/8</b></div>
          <div class="stat-grid">
            <div><span>WEAPON</span><b id="weapon-name">PTRS-41</b></div>
            <div><span>TEAM SCRAP</span><b id="scrap-text" class="amber">500</b></div>
            <div><span>TECH POINTS</span><b id="tech-text" class="red">0</b></div>
            <div><span>KILLS</span><b id="kills-text">0</b></div>
          </div>
          <div class="stat-buttons">
            <button class="btn" data-action="toggle-workshop" id="workshop-open-btn">[T] WORKSHOP</button>
            <button class="btn" data-action="hud-repair" id="hud-repair-btn">[R] REPAIR</button>
          </div>
          <div id="hud-hint" class="build-hint"></div>
        </div>
      </div>`;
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
    set('hud-strength', `${snap.strengthPercent}%`);
    set('hud-time', fmtTime(snap.time));
    set(
      'hud-wave',
      snap.gameMode === 'endless'
        ? `ENDLESS · ${snap.zombiesAlive} ALIVE`
        : `WAVE ${Math.min(snap.wave, snap.waveTarget)} / ${snap.waveTarget}`,
    );

    let phase = 'ACTIVE';
    if (snap.phase === 'prep') phase = `FIRST WAVE IN ${Math.ceil(snap.interLeft)}`;
    else if (snap.phase === 'intermission') phase = `NEXT WAVE IN ${Math.ceil(snap.interLeft)}`;
    else if (snap.phase === 'gameover') phase = snap.victory ? 'WORKSHOP SAVED' : 'WORKSHOP LOST';
    else if (snap.gameMode === 'endless') phase = 'ENDLESS HORDE';
    else phase = `WAVE ${Math.min(snap.wave, snap.waveTarget)} ACTIVE`;
    set('hud-phase', phase);

    let nearWorkshop = false;
    if (self) {
      nearWorkshop =
        !self.dead && Math.hypot(self.x - ws.x, self.y - ws.y) <= WORKSHOP_INTERACT_RANGE;
      bar('hp-fill', self.maxHp > 0 ? self.hp / self.maxHp : 0);
      set('hp-text', `${Math.ceil(self.hp)}/${Math.round(self.maxHp)}`);
      bar('ammo-fill', self.weapon.magSize > 0 ? self.weapon.mag / self.weapon.magSize : 0);
      set(
        'ammo-text',
        self.weapon.reloading > 0 ? 'RELOADING' : `${self.weapon.mag}/${self.weapon.magSize}`,
      );
      set('weapon-name', self.weapon.name);
      set('scrap-text', fmtNum(snap.scrap));
      set('kills-text', String(self.kills));
      this.updateTurretPanel(snap, self);
    } else {
      document.getElementById('turret-panel')?.classList.add('hidden');
    }
    set('tech-text', fmtNum(tech.points));

    const wsBtn = document.getElementById('workshop-open-btn');
    if (wsBtn) {
      wsBtn.classList.toggle('locked', !nearWorkshop);
      wsBtn.title = nearWorkshop
        ? 'Open the workshop console and tech tree'
        : 'Walk into the workshop to use the console';
      wsBtn.textContent = nearWorkshop ? '[T] WORKSHOP CONSOLE' : '[T] WORKSHOP (GET CLOSER)';
    }
    const repairBtn = document.getElementById('hud-repair-btn') as HTMLButtonElement | null;
    if (repairBtn) repairBtn.disabled = !self || self.dead;

    const hint = document.getElementById('hud-hint');
    if (hint) {
      if (self?.operating) {
        hint.classList.add('show');
        hint.textContent = this.tech.unlocked.includes('t_auto')
          ? 'TURRETS ONLINE · PRESS E TO RELEASE LINK'
          : 'MANUAL TURRET ACTIVE · MOUSE AIM · LMB FIRE · E RELEASE';
      } else {
        hint.classList.remove('show');
      }
    }

    if (this.workshopOpen) {
      if (!self || self.dead || !nearWorkshop) {
        this.closeWorkshop();
      } else {
        const scrapBig = document.getElementById('ws-scrap-big');
        if (scrapBig) scrapBig.textContent = fmtNum(snap.scrap);
        if (this.workshopTab === 'workshop') this.refreshWorkshopOverlay(snap, self);
        else this.updateTechOverlay();
      }
    }
  }

  private updateTurretPanel(snap: Snapshot, self: Snapshot['players'][number]): void {
    const panel = document.getElementById('turret-panel');
    if (!panel) return;
    let nearest: TurretSnap | null = null;
    let best = 145 * 145;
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
    const auto = this.tech.unlocked.includes('t_auto');
    const rebuild = this.turretPanelId !== nearest.id;
    this.turretPanelId = nearest.id;
    if (rebuild) {
      panel.innerHTML = `
        <div class="turret-head"><span id="tp-name">${def.name} TURRET</span><b id="tp-hp"></b></div>
        <div class="turret-hp"><div class="bar"><i id="tp-hp-fill"></i></div></div>
        <div class="turret-actions">
          <button class="btn" data-action="repair-turret" data-id="${nearest.id}" id="tp-repair">REPAIR</button>
          <button class="btn" data-action="remove-turret" data-id="${nearest.id}" id="tp-remove">SELL</button>
        </div>`;
    }
    const name = document.getElementById('tp-name');
    if (name) {
      name.textContent = `${def.name} TURRET · ${auto ? 'AUTO' : 'MANUAL'}`;
    }
    const hpLabel = document.getElementById('tp-hp');
    if (hpLabel) hpLabel.textContent = `${Math.ceil(nearest.hp)}/${Math.round(nearest.maxHp)}`;
    const hpFill = document.getElementById('tp-hp-fill') as HTMLElement | null;
    if (hpFill) {
      hpFill.style.width = `${Math.max(0, Math.min(100, (nearest.hp / nearest.maxHp) * 100))}%`;
    }
    const rep = document.getElementById('tp-repair') as HTMLButtonElement | null;
    if (rep) {
      const unlocked = this.tech.unlocked.includes('shop_repair');
      rep.disabled = !unlocked || nearest.hp >= nearest.maxHp || snap.scrap < TURRET_REPAIR_COST;
      rep.textContent = !unlocked
        ? 'REPAIR LOCKED'
        : nearest.hp >= nearest.maxHp
          ? 'FULL HP'
          : `REPAIR ${fmtNum(TURRET_REPAIR_COST)}`;
    }
    const rem = document.getElementById('tp-remove') as HTMLButtonElement | null;
    if (rem) {
      const refund = Math.round(def.cost * TURRET_REMOVE_REFUND);
      rem.textContent = `SELL +${fmtNum(refund)}`;
    }
  }

  setGameOverBoard(entries: LeaderboardEntry[]): void {
    const board = document.querySelector('.go-board');
    if (board) board.innerHTML = this.goBoardHtml(entries);
  }

  // ------------------------------------------------------- workshop overlay

  toggleWorkshop(): void {
    if (this.workshopOpen) {
      this.closeWorkshop();
      return;
    }
    this.openWorkshop('workshop');
  }

  openWorkshop(tab: 'workshop' | 'tech' = 'workshop'): void {
    if (!this.inGame) return;
    const snap = this.lastSnap;
    const self = snap?.players.find((p) => p.id === this.youId) ?? null;
    if (!snap || !self || self.dead) {
      this.toast('YOU MUST BE ALIVE AT THE WORKSHOP', 'error');
      return;
    }
    const ws = snap.workshop;
    if (Math.hypot(self.x - ws.x, self.y - ws.y) > WORKSHOP_INTERACT_RANGE) {
      this.toast('WALK INTO THE WORKSHOP TO USE THE CONSOLE', 'error');
      return;
    }
    this.workshopOpen = true;
    this.workshopTab = tab;
    this.renderWorkshopOverlay();
  }

  closeWorkshop(): void {
    this.workshopOpen = false;
    document.getElementById('workshop-overlay')?.remove();
  }

  /** Alias kept for callers that close the workshop console. */
  closeTech(): void {
    this.closeWorkshop();
  }

  toggleTech(): void {
    if (this.workshopOpen && this.workshopTab === 'tech') {
      this.closeWorkshop();
      return;
    }
    this.openWorkshop('tech');
  }

  setWorkshopTab(tab: 'workshop' | 'tech'): void {
    if (!this.workshopOpen) {
      this.openWorkshop(tab);
      return;
    }
    if (this.workshopTab === tab) return;
    this.workshopTab = tab;
    this.renderWorkshopOverlay();
  }

  updateTech(tech: TechState): void {
    this.tech = tech;
    if (!this.workshopOpen) return;
    if (this.workshopTab === 'tech') this.updateTechOverlay();
    else if (this.lastSnap) {
      const self = this.lastSnap.players.find((p) => p.id === this.youId);
      if (self) this.refreshWorkshopOverlay(this.lastSnap, self);
    }
  }

  private renderWorkshopOverlay(): void {
    const tab = this.workshopTab;
    const body = tab === 'workshop' ? this.shopHtml() : this.techHtml();
    this.overlays.innerHTML = `
      <div class="overlay workshop-overlay" id="workshop-overlay">
        <div class="workshop-shell">
          <header class="workshop-top">
            <div class="workshop-brand">
              <div class="kicker">WORKSHOP CONSOLE</div>
              <h2>THE WORKSHOP</h2>
            </div>
            <nav class="workshop-tabs">
              <button class="wtab ${tab === 'workshop' ? 'active' : ''}" data-action="workshop-tab" data-tab="workshop">WORKSHOP</button>
              <button class="wtab ${tab === 'tech' ? 'active' : ''}" data-action="workshop-tab" data-tab="tech">TECH TREE</button>
            </nav>
            <div class="workshop-wallet">
              <div><span>TEAM SCRAP</span><b id="ws-scrap-big" class="amber">0</b></div>
              <div><span>TECH POINTS</span><b id="ws-tech-big" class="red">${fmtNum(this.tech.points)}</b></div>
            </div>
            <button class="btn icon-btn tech-close" data-action="close-workshop">X</button>
          </header>
          <div class="workshop-body" id="workshop-body">${body}</div>
        </div>
      </div>`;
    if (tab === 'workshop') {
      const snap = this.lastSnap;
      const self = snap?.players.find((p) => p.id === this.youId);
      if (snap && self) this.refreshWorkshopOverlay(snap, self);
    } else {
      this.updateTechOverlay();
      window.requestAnimationFrame(() => this.fitTechGraph());
    }
  }

  private shopHtml(): string {
    const turretCards = TURRET_ORDER.map((type) => {
      const def = TURRET_DEFS[type];
      const stats = [
        `DMG ${def.damage}`,
        `RANGE ${def.range}`,
        `RATE ${def.fireRate}/S`,
        def.splash ? `SPLASH ${def.splash}` : '',
        def.chain ? `CHAIN ${def.chain}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      return `<div class="shop-card" data-shop-card="turret" data-type="${type}">
        <div class="sc-head"><span class="sc-name">${def.name} TURRET</span><span class="sc-cost">${fmtNum(def.cost)} SCRAP</span></div>
        <p class="sc-desc">${stats}</p>
        <div class="sc-req" id="shop-req-${type}"></div>
        <button class="btn" data-action="shop-turret" data-type="${type}" id="shop-btn-${type}">BUY</button>
      </div>`;
    }).join('');
    return `
      <div class="shop-panel">
        <div class="shop-head shop-status">
          <span id="shop-status">WORKSHOP CONSOLE · SHARED SCRAP IS SPENT BY THE WHOLE TEAM</span>
          <span id="ws-range">IN RANGE</span>
        </div>
        <section class="shop-section">
          <div class="shop-section-head"><h3>DEFENCES</h3><span id="shop-pad-count"></span></div>
          <div class="shop-grid turrets-grid">${turretCards}</div>
        </section>
        <section class="shop-section">
          <div class="shop-section-head"><h3>BARRICADES</h3><span id="shop-wall-count"></span></div>
          <div class="shop-grid wall-grid">
            <div class="shop-card wall-card" data-shop-card="wall">
              <div class="sc-head"><span class="sc-name">WOODEN BARRICADE</span><span class="sc-cost">${fmtNum(WALL_COST)} SCRAP</span></div>
              <p class="sc-desc">3× SURVIVOR WIDTH (90 PX) · ${fmtNum(WALL_HP)} HP · PLACED AROUND THE WORKSHOP YARD</p>
              <div class="sc-req" id="shop-req-wall"></div>
              <button class="btn" data-action="shop-wall" id="shop-btn-wall">BUY WALL</button>
            </div>
          </div>
        </section>
        <section class="shop-section">
          <div class="shop-section-head"><h3>WORKSHOP SERVICES</h3><span>ALL PRICES PAID FROM TEAM SCRAP</span></div>
          <div class="shop-grid services-grid">
            <div class="shop-card service-card" data-shop-card="medkit">
              <div class="sc-head"><span class="sc-name">FIELD MEDKIT</span><span class="sc-cost">${fmtNum(MEDKIT_COST)} SCRAP</span></div>
              <p class="sc-desc">HEALS ${MEDKIT_HEAL} HP FOR YOUR SURVIVOR AT THE CONSOLE</p>
              <div class="sc-req" id="shop-req-medkit"></div>
              <button class="btn" data-action="shop-medkit" id="shop-btn-medkit">BUY MEDKIT</button>
            </div>
            <div class="shop-card service-card" data-shop-card="repair">
              <div class="sc-head"><span class="sc-name">WORKSHOP REPAIR</span><span class="sc-cost" id="shop-cost-repair"></span></div>
              <p class="sc-desc">RESTORES ${fmtNum(REPAIR_AMOUNT)} HP TO THE WORKSHOP</p>
              <div class="sc-req" id="shop-req-repair"></div>
              <button class="btn" data-action="ws-repair" id="ws-repair-btn">REPAIR</button>
            </div>
            <div class="shop-card service-card" data-shop-card="fixkit">
              <div class="sc-head"><span class="sc-name">FIX KIT</span><span class="sc-cost">${fmtNum(FIX_KIT_COST)} SCRAP</span></div>
              <p class="sc-desc">RESTORES 20% OF WORKSHOP MAXIMUM HP</p>
              <div class="sc-req" id="shop-req-fixkit"></div>
              <button class="btn" data-action="ws-fixkit" id="ws-fixkit-btn">USE FIX KIT</button>
            </div>
            <div class="shop-card service-card" data-shop-card="upgrade">
              <div class="sc-head"><span class="sc-name">WORKSHOP UPGRADE</span><span class="sc-cost" id="shop-cost-upgrade"></span></div>
              <p class="sc-desc">+${fmtNum(WORKSHOP_HP_PER_LEVEL)} MAX HP AND FULL REPAIR OF THE GAIN · MAX LV ${WORKSHOP_MAX_LEVEL}</p>
              <div class="sc-req" id="shop-req-upgrade"></div>
              <button class="btn" data-action="ws-upgrade" id="ws-upgrade-btn">UPGRADE</button>
            </div>
          </div>
        </section>
      </div>`;
  }

  private refreshWorkshopOverlay(snap: Snapshot, self: Snapshot['players'][number]): void {
    const set = (id: string, text: string): void => {
      const el = document.getElementById(id);
      if (el && el.textContent !== text) el.textContent = text;
    };
    const btn = (id: string): HTMLButtonElement | null =>
      document.getElementById(id) as HTMLButtonElement | null;
    const ws = snap.workshop;
    const near = !self.dead && Math.hypot(self.x - ws.x, self.y - ws.y) <= WORKSHOP_INTERACT_RANGE;
    set('ws-scrap-big', fmtNum(snap.scrap));
    set('ws-tech-big', fmtNum(this.tech.points));
    const range = document.getElementById('ws-range');
    if (range) {
      range.textContent = near ? 'IN RANGE' : 'GET CLOSER';
      range.classList.toggle('near', near);
    }

    const pads = activeTurretPlatforms(ws.x, ws.y, this.tech.unlocked);
    const activePads = activePlatformCount(this.tech.unlocked);
    const freePads = pads.filter(
      (pad) => !snap.turrets.some((t) => Math.hypot(t.x - pad.x, t.y - pad.y) < 50),
    ).length;
    set(
      'shop-pad-count',
      `${activePads}/${TURRET_PLATFORM_TOTAL} TURRET PLATFORMS · ${freePads} FREE`,
    );
    const auto = this.tech.unlocked.includes('t_auto');
    for (const type of TURRET_ORDER) {
      const def = TURRET_DEFS[type];
      const unlocked = this.tech.unlocked.includes(def.unlock);
      const b = btn(`shop-btn-${type}`);
      const req = document.getElementById(`shop-req-${type}`);
      const card = document.querySelector<HTMLElement>(
        `.shop-card[data-shop-card="turret"][data-type="${type}"]`,
      );
      if (card) card.classList.toggle('locked', !unlocked);
      if (b) {
        b.disabled = !near || !unlocked || freePads <= 0 || snap.scrap < def.cost;
        b.textContent = !unlocked
          ? 'LOCKED IN TECH TREE'
          : !near
            ? 'GET CLOSER'
            : freePads <= 0
              ? 'NO FREE PLATFORM'
              : snap.scrap < def.cost
                ? `NEED ${fmtNum(def.cost - snap.scrap)} MORE SCRAP`
                : `BUY · ${fmtNum(def.cost)} SCRAP`;
      }
      set(
        `shop-req-${type}`,
        !unlocked
          ? `LOCKED — RESEARCH ${TECH_MAP[def.unlock]?.name ?? def.unlock}`
          : auto
            ? 'AUTOMATED — FIRES ON ITS OWN'
            : 'MANUAL — PRESS E NEAR IT TO OPERATE',
      );
      if (req) req.classList.toggle('ok', unlocked);
    }

    const wallUnlocked = this.tech.unlocked.includes('shop_wall');
    const wallMaxed = snap.walls.length >= MAX_WALLS;
    const wallCard = document.querySelector<HTMLElement>('.shop-card[data-shop-card="wall"]');
    if (wallCard) wallCard.classList.toggle('locked', !wallUnlocked);
    set('shop-wall-count', `${snap.walls.length}/${MAX_WALLS} BARRICADES PLACED`);
    const wallBtn = btn('shop-btn-wall');
    if (wallBtn) {
      wallBtn.disabled = !near || !wallUnlocked || wallMaxed || snap.scrap < WALL_COST;
      wallBtn.textContent = !wallUnlocked
        ? 'LOCKED IN TECH TREE'
        : !near
          ? 'GET CLOSER'
          : wallMaxed
            ? 'WALL LIMIT REACHED'
            : snap.scrap < WALL_COST
              ? `NEED ${fmtNum(WALL_COST - snap.scrap)} MORE SCRAP`
              : `BUY WALL · ${fmtNum(WALL_COST)} SCRAP`;
    }
    set(
      'shop-req-wall',
      !wallUnlocked
        ? `LOCKED — RESEARCH ${TECH_MAP.shop_wall?.name ?? 'BARRICADES'}`
        : wallMaxed
          ? 'MAXIMUM BARRICADES PLACED'
          : 'UNLOCKED — PLACED AROUND THE WORKSHOP YARD',
    );

    // Field medkits
    const medUnlocked = this.tech.unlocked.includes('shop_medkit');
    const medFull = self.hp >= self.maxHp;
    const medCard = document.querySelector<HTMLElement>('.shop-card[data-shop-card="medkit"]');
    if (medCard) medCard.classList.toggle('locked', !medUnlocked);
    const medBtn = btn('shop-btn-medkit');
    if (medBtn) {
      medBtn.disabled = !near || !medUnlocked || medFull || snap.scrap < MEDKIT_COST;
      medBtn.textContent = !medUnlocked
        ? 'LOCKED IN TECH TREE'
        : !near
          ? 'GET CLOSER'
          : medFull
            ? 'HEALTH IS FULL'
            : snap.scrap < MEDKIT_COST
              ? `NEED ${fmtNum(MEDKIT_COST - snap.scrap)} MORE SCRAP`
              : `BUY MEDKIT · ${fmtNum(MEDKIT_COST)}`;
    }
    set(
      'shop-req-medkit',
      !medUnlocked
        ? `LOCKED — RESEARCH ${TECH_MAP.shop_medkit?.name ?? 'FIELD MEDKITS'}`
        : medFull
          ? 'YOUR SURVIVOR IS AT FULL HEALTH'
          : `UNLOCKED — HEALS ${MEDKIT_HEAL} HP`,
    );

    // Workshop repairs, fix kits and upgrades
    const repairUnlocked = this.tech.unlocked.includes('shop_repair');
    const wsFull = ws.hp >= ws.maxHp;
    const repairCost = Math.round(REPAIR_COST * (this.tech.unlocked.includes('ws2') ? 0.65 : 1));
    set('shop-cost-repair', `${fmtNum(repairCost)} SCRAP`);
    const repairCard = document.querySelector<HTMLElement>('.shop-card[data-shop-card="repair"]');
    if (repairCard) repairCard.classList.toggle('locked', !repairUnlocked);
    const repairBtn = btn('ws-repair-btn');
    if (repairBtn) {
      repairBtn.disabled = !near || !repairUnlocked || wsFull || snap.scrap < repairCost;
      repairBtn.textContent = !repairUnlocked
        ? 'LOCKED IN TECH TREE'
        : !near
          ? 'GET CLOSER'
          : wsFull
            ? 'WORKSHOP AT FULL HP'
            : snap.scrap < repairCost
              ? `NEED ${fmtNum(repairCost - snap.scrap)} MORE SCRAP`
              : `REPAIR · ${fmtNum(repairCost)}`;
    }
    set(
      'shop-req-repair',
      !repairUnlocked
        ? `LOCKED — RESEARCH ${TECH_MAP.shop_repair?.name ?? 'REPAIR CREW'}`
        : `UNLOCKED — RESTORES ${fmtNum(REPAIR_AMOUNT)} HP${this.tech.unlocked.includes('ws2') ? ' · DAMAGE CONTROL −35% COST' : ''}`,
    );

    const fixCard = document.querySelector<HTMLElement>('.shop-card[data-shop-card="fixkit"]');
    if (fixCard) fixCard.classList.toggle('locked', !repairUnlocked);
    const fixBtn = btn('ws-fixkit-btn');
    if (fixBtn) {
      fixBtn.disabled = !near || !repairUnlocked || wsFull || snap.scrap < FIX_KIT_COST;
      fixBtn.textContent = !repairUnlocked
        ? 'LOCKED IN TECH TREE'
        : !near
          ? 'GET CLOSER'
          : wsFull
            ? 'WORKSHOP AT FULL HP'
            : snap.scrap < FIX_KIT_COST
              ? `NEED ${fmtNum(FIX_KIT_COST - snap.scrap)} MORE SCRAP`
              : `USE FIX KIT · ${fmtNum(FIX_KIT_COST)}`;
    }
    set(
      'shop-req-fixkit',
      !repairUnlocked
        ? `LOCKED — RESEARCH ${TECH_MAP.shop_repair?.name ?? 'REPAIR CREW'}`
        : `UNLOCKED — RESTORES ${Math.round(0.2 * ws.maxHp)} HP (20% MAX)`,
    );

    const upCost = WORKSHOP_UPGRADE_COST * ws.level;
    const upMaxed = ws.level >= WORKSHOP_MAX_LEVEL;
    set('shop-cost-upgrade', upMaxed ? 'MAX LEVEL' : `${fmtNum(upCost)} SCRAP`);
    const upBtn = btn('ws-upgrade-btn');
    if (upBtn) {
      upBtn.disabled = !near || upMaxed || snap.scrap < upCost;
      upBtn.textContent = upMaxed
        ? 'MAX LEVEL'
        : !near
          ? 'GET CLOSER'
          : snap.scrap < upCost
            ? `NEED ${fmtNum(upCost - snap.scrap)} MORE SCRAP`
            : `UPGRADE · ${fmtNum(upCost)}`;
    }
    set(
      'shop-req-upgrade',
      upMaxed
        ? `WORKSHOP AT MAX LEVEL ${WORKSHOP_MAX_LEVEL}`
        : `LV ${ws.level} → LV ${ws.level + 1} · +${fmtNum(WORKSHOP_HP_PER_LEVEL)} MAX HP`,
    );
  }

  private techHtml(): string {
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

    return `
      <div class="tech-wrap">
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
      </div>`;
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
    const overlay = document.getElementById('workshop-overlay');
    if (!overlay || this.workshopTab !== 'tech') return;
    const big = document.getElementById('ws-tech-big');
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

    // Rebuild the detail panel only when the selected node changes so a click
    // on Research is not lost to a snapshot refresh mid-press.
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
    this.workshopOpen = false;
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
    if (this.workshopOpen) {
      this.closeWorkshop();
      return;
    }
    if (this.gameOverOpen) return;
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

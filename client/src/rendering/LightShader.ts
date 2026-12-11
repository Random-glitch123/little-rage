import Phaser from 'phaser';

export interface LightSource {
  x: number;
  y: number;
  radius: number;
  color: number;
  intensity: number;
  falloff: number;
  type: 'flashlight' | 'muzzle' | 'explosion' | 'ambient' | 'point';
  angle?: number;
  spread?: number;
  lifetime?: number;
  age: number;
  flicker?: boolean;
  intensityVariance?: number;
}

export interface LightSystemConfig {
  maxLights: number;
  darknessAlpha: number;
  enableFlashlight: boolean;
  flashlightRadius: number;
  flashlightSpread: number;
}

/**
 * Screen-space lighting overlay for the arena.
 *
 * Important: this is deliberately Graphics-only. It never uses RenderTexture,
 * BitmapMask or post-FX pipelines, so it cannot create extra WebGL
 * framebuffers. The darkness layer is semi-transparent and all lights are
 * drawn ABOVE it, which keeps the 8x8 pixel art visible.
 */
export class LightShader {
  private scene: Phaser.Scene;
  private config: LightSystemConfig;
  private lights: Map<string, LightSource> = new Map();
  private darknessGraphics!: Phaser.GameObjects.Graphics;
  private lightGraphics!: Phaser.GameObjects.Graphics;
  private nextLightId = 0;
  private auraLightId: string | null = null;

  constructor(scene: Phaser.Scene, config: Partial<LightSystemConfig> = {}) {
    this.scene = scene;
    this.config = {
      maxLights: 64,
      darknessAlpha: 0.35,
      enableFlashlight: true,
      flashlightRadius: 520,
      flashlightSpread: Math.PI / 3,
      ...config,
    };

    this.initializeGraphics();
  }

  private initializeGraphics(): void {
    this.darknessGraphics = this.scene.add
      .graphics()
      .setScrollFactor(0)
      .setDepth(900);

    this.lightGraphics = this.scene.add
      .graphics()
      .setScrollFactor(0)
      .setDepth(901);
  }

  addLight(lightData: Omit<LightSource, 'id'>): string {
    if (this.lights.size >= this.config.maxLights) {
      const oldest = this.lights.keys().next().value;
      if (oldest !== undefined) this.lights.delete(oldest);
    }

    const id = `light_${++this.nextLightId}`;
    const light: LightSource = { ...lightData, age: lightData.age ?? 0 };
    this.lights.set(id, light);
    return id;
  }

  removeLight(id: string): void {
    this.lights.delete(id);
    if (this.auraLightId === id) this.auraLightId = null;
  }

  update(dt: number): void {
    for (const [id, light] of this.lights) {
      light.age += dt;
      if (light.lifetime && light.age >= light.lifetime) {
        this.lights.delete(id);
        if (this.auraLightId === id) this.auraLightId = null;
      }
    }
  }

  render(playerX: number, playerY: number, flashlightAngle: number, flashlightEnabled: boolean): void {
    const { width, height } = this.scene.scale;
    const cam = this.scene.cameras.main;
    const wv = cam.worldView;
    const zoom = cam.zoom || 1;

    if (!wv || wv.width <= 0 || width <= 0 || height <= 0) return;

    this.darknessGraphics.clear();
    this.lightGraphics.clear();

    // Semi-transparent darkness. Never fully opaque: the pixel art must remain
    // readable even outside the flashlight cone.
    this.darknessGraphics.fillStyle(0x030504, this.config.darknessAlpha);
    this.darknessGraphics.fillRect(0, 0, width, height);

    const toScreenX = (x: number): number => (x - wv.x) * zoom;
    const toScreenY = (y: number): number => (y - wv.y) * zoom;

    for (const light of this.lights.values()) {
      this.renderLight(light, toScreenX, toScreenY, zoom, width, height);
    }

    if (this.config.enableFlashlight && flashlightEnabled) {
      this.renderFlashlightCone(
        toScreenX(playerX),
        toScreenY(playerY),
        flashlightAngle,
        this.config.flashlightRadius * zoom,
      );
    }
  }

  private renderLight(
    light: LightSource,
    toScreenX: (x: number) => number,
    toScreenY: (y: number) => number,
    zoom: number,
    viewWidth: number,
    viewHeight: number,
  ): void {
    let intensity = light.intensity;
    if (light.flicker && light.intensityVariance) {
      const flicker = (Math.sin(light.age * 50) + 1) * 0.5;
      intensity = light.intensity * (1 - light.intensityVariance + flicker * light.intensityVariance);
    }

    const sx = toScreenX(light.x);
    const sy = toScreenY(light.y);
    const radius = light.radius * intensity * zoom;
    if (radius <= 0) return;

    // Skip lights that cannot touch the viewport.
    if (
      sx + radius < 0 ||
      sy + radius < 0 ||
      sx - radius > viewWidth ||
      sy - radius > viewHeight
    ) {
      return;
    }

    const alpha = Phaser.Math.Clamp(intensity * 0.16, 0.04, 0.4);

    // Soft-ish falloff built from concentric pixel-friendly circles.
    this.lightGraphics.fillStyle(light.color, alpha * 0.45);
    this.lightGraphics.fillCircle(sx, sy, radius);
    this.lightGraphics.fillStyle(light.color, alpha * 0.75);
    this.lightGraphics.fillCircle(sx, sy, radius * 0.62);
    this.lightGraphics.fillStyle(light.color, alpha);
    this.lightGraphics.fillCircle(sx, sy, radius * 0.32);
  }

  private renderFlashlightCone(
    px: number,
    py: number,
    angle: number,
    radiusPx: number,
  ): void {
    if (radiusPx <= 0) return;

    const spread = this.config.flashlightSpread;
    const layers: Array<{ spread: number; radius: number; alpha: number; color: number }> = [
      { spread: spread * 1.25, radius: radiusPx * 1.05, alpha: 0.08, color: 0xffd99a },
      { spread: spread, radius: radiusPx, alpha: 0.13, color: 0xffe6b0 },
      { spread: spread * 0.62, radius: radiusPx * 0.82, alpha: 0.18, color: 0xfff2cc },
    ];

    for (const layer of layers) {
      const half = layer.spread / 2;
      this.lightGraphics.fillStyle(layer.color, layer.alpha);
      this.lightGraphics.beginPath();
      this.lightGraphics.moveTo(px, py);
      this.lightGraphics.lineTo(
        px + Math.cos(angle - half) * layer.radius,
        py + Math.sin(angle - half) * layer.radius,
      );
      this.lightGraphics.lineTo(
        px + Math.cos(angle + half) * layer.radius,
        py + Math.sin(angle + half) * layer.radius,
      );
      this.lightGraphics.closePath();
      this.lightGraphics.fillPath();
    }

    // Small pool of light around the survivor so the sprite never disappears
    // when the cone points away.
    this.lightGraphics.fillStyle(0xffe6b0, 0.1);
    this.lightGraphics.fillCircle(px, py, 58);
    this.lightGraphics.fillStyle(0xfff2cc, 0.12);
    this.lightGraphics.fillCircle(px, py, 28);
  }

  addMuzzleFlash(x: number, y: number, angle: number, weaponType: string): string {
    const configs: Record<string, { radius: number; intensity: number; color: number; lifetime: number }> = {
      default: { radius: 80, intensity: 1.2, color: 0xfff0b0, lifetime: 0.05 },
      shotgun: { radius: 100, intensity: 1.5, color: 0xffaa44, lifetime: 0.07 },
      raygun: { radius: 120, intensity: 2, color: 0x00ffff, lifetime: 0.08 },
      ptrs: { radius: 150, intensity: 2.5, color: 0xff4444, lifetime: 0.1 },
      mg42: { radius: 90, intensity: 1.3, color: 0xffd700, lifetime: 0.04 },
    };

    const config = configs[weaponType] || configs.default;

    return this.addLight({
      x,
      y,
      radius: config.radius,
      color: config.color,
      intensity: config.intensity,
      falloff: 0.5,
      type: 'muzzle',
      lifetime: config.lifetime,
      flicker: true,
      intensityVariance: 0.3,
      age: 0,
    });
  }

  addExplosionLight(x: number, y: number, radius: number = 200): string {
    return this.addLight({
      x,
      y,
      radius,
      color: 0xffcc00,
      intensity: 1.6,
      falloff: 0.3,
      type: 'explosion',
      lifetime: 0.3,
      flicker: true,
      intensityVariance: 0.5,
      age: 0,
    });
  }

  addDeathAuraLight(playerX: number, playerY: number, _playerId: string): string {
    // Called every frame: update the existing aura instead of leaking a new
    // light each tick.
    if (this.auraLightId) {
      const existing = this.lights.get(this.auraLightId);
      if (existing) {
        existing.x = playerX;
        existing.y = playerY;
        return this.auraLightId;
      }
    }

    const id = this.addLight({
      x: playerX,
      y: playerY,
      radius: 150,
      color: 0xff0000,
      intensity: 0.9,
      falloff: 0.8,
      type: 'point',
      age: 0,
    });
    this.auraLightId = id;
    return id;
  }

  removeDeathAuraLight(_playerId?: string): void {
    if (this.auraLightId) {
      this.lights.delete(this.auraLightId);
      this.auraLightId = null;
    }
  }

  setFlashlightEnabled(enabled: boolean): void {
    this.config.enableFlashlight = enabled;
  }

  setFlashlightRadius(radius: number): void {
    this.config.flashlightRadius = radius;
  }

  setFlashlightSpread(spread: number): void {
    this.config.flashlightSpread = spread;
  }

  getLightCount(): number {
    return this.lights.size;
  }

  destroy(): void {
    this.darknessGraphics.destroy();
    this.lightGraphics.destroy();
    this.lights.clear();
    this.auraLightId = null;
  }
}

export default LightShader;

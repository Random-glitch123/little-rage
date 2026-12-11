import Phaser from 'phaser';

export interface ParticleConfig {
  texture: string;
  count: number;
  life: number;
  speed: { min: number; max: number };
  angle: { min: number; max: number };
  scale: { start: number; end: number };
  alpha: { start: number; end: number };
  gravity?: number;
  blendMode?: Phaser.BlendModes;
}

export class ParticleSystem {
  private scene: Phaser.Scene;
  private defaultConfigs: Map<string, any> = new Map();
  private emitters: Map<string, Phaser.GameObjects.Particles.ParticleEmitter> = new Map();

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.initializeDefaultConfigs();
  }

  private initializeDefaultConfigs(): void {
    this.defaultConfigs.set('blood', {
      texture: 'particle_blood',
      count: 8,
      life: 0.5,
      speed: { min: 30, max: 80 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.8, end: 0.1 },
      alpha: { start: 0.9, end: 0 },
      gravity: 200,
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('blood_heavy', {
      texture: 'particle_blood',
      count: 20,
      life: 0.8,
      speed: { min: 50, max: 150 },
      angle: { min: 0, max: 360 },
      scale: { start: 1.2, end: 0.1 },
      alpha: { start: 1, end: 0 },
      gravity: 300,
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('muzzle_flash', {
      texture: 'particle_spark',
      count: 6,
      life: 0.15,
      speed: { min: 100, max: 300 },
      angle: { min: -30, max: 30 },
      scale: { start: 1, end: 0.2 },
      alpha: { start: 1, end: 0 },
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('spark', {
      texture: 'particle_spark',
      count: 8,
      life: 0.3,
      speed: { min: 50, max: 200 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.8, end: 0.1 },
      alpha: { start: 1, end: 0 },
      gravity: 100,
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('explosion', {
      texture: 'particle_blood',
      count: 20,
      life: 1,
      speed: { min: 100, max: 300 },
      angle: { min: 0, max: 360 },
      scale: { start: 1.5, end: 0.1 },
      alpha: { start: 1, end: 0 },
      gravity: 400,
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('fire_trail', {
      texture: 'fire_trail',
      count: 3,
      life: 0.4,
      speed: { min: 10, max: 50 },
      angle: { min: -10, max: 10 },
      scale: { start: 1, end: 0.1 },
      alpha: { start: 0.8, end: 0 },
      gravity: -50,
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('poison_cloud', {
      texture: 'poison_cloud',
      count: 1,
      life: 3,
      speed: { min: 5, max: 20 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.5, end: 1.5 },
      alpha: { start: 0.4, end: 0 },
      gravity: -20,
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('chain_lightning', {
      texture: 'chain_lightning',
      count: 1,
      life: 0.1,
      speed: { min: 0, max: 0 },
      angle: { min: 0, max: 0 },
      scale: { start: 1, end: 1 },
      alpha: { start: 1, end: 0 },
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('gravity_well', {
      texture: 'gravity_well',
      count: 1,
      life: 2,
      speed: { min: 0, max: 0 },
      angle: { min: 0, max: 0 },
      scale: { start: 0.5, end: 1 },
      alpha: { start: 0.3, end: 0.1 },
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('heal', {
      texture: 'heal_effect',
      count: 8,
      life: 1,
      speed: { min: 20, max: 60 },
      angle: { min: -90, max: -30 },
      scale: { start: 0.8, end: 1.5 },
      alpha: { start: 0.8, end: 0 },
      gravity: -100,
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('blood_spray', {
      texture: 'particle_blood',
      count: 12,
      life: 0.6,
      speed: { min: 80, max: 200 },
      angle: { min: -45, max: 45 },
      scale: { start: 1, end: 0.1 },
      alpha: { start: 1, end: 0 },
      gravity: 300,
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('gibs', {
      texture: 'particle_blood',
      count: 6,
      life: 1.5,
      speed: { min: 50, max: 150 },
      angle: { min: 0, max: 360 },
      scale: { start: 1.5, end: 0.3 },
      alpha: { start: 1, end: 0.3 },
      gravity: 500,
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('magic_sparkle', {
      texture: 'particle_spark',
      count: 10,
      life: 1,
      speed: { min: 30, max: 80 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.5, end: 1.5 },
      alpha: { start: 1, end: 0 },
      gravity: -50,
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('heal_sparkle', {
      texture: 'heal_effect',
      count: 12,
      life: 1.5,
      speed: { min: 20, max: 60 },
      angle: { min: -120, max: -60 },
      scale: { start: 0.6, end: 1.5 },
      alpha: { start: 1, end: 0 },
      gravity: -80,
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.defaultConfigs.set('death_touch', {
      texture: 'particle_blood',
      count: 1,
      life: 0.3,
      speed: { min: 0, max: 0 },
      angle: { min: 0, max: 0 },
      scale: { start: 2, end: 0.1 },
      alpha: { start: 1, end: 0 },
      blendMode: Phaser.BlendModes.NORMAL
    });
  }

  emitBurst(x: number, y: number, configName: string, overrides?: Partial<any>): Phaser.GameObjects.Particles.ParticleEmitter | null {
    const baseConfig = this.defaultConfigs.get(configName);
    if (!baseConfig) {
      console.warn(`Particle config "${configName}" not found`);
      return null;
    }

    const config = { ...baseConfig, ...overrides };
    const emitter = this.scene.add.particles(x, y, config.texture, {
      ...config,
      emitting: false
    });

    emitter.explode(config.count, x, y);

    this.scene.time.delayedCall(config.life * 1000 + 100, () => {
      emitter.destroy();
    });

    return emitter;
  }

  emitCustom(x: number, y: number, config: any): Phaser.GameObjects.Particles.ParticleEmitter {
    const emitter = this.scene.add.particles(x, y, config.texture, {
      ...config,
      emitting: false
    });
    emitter.explode(config.count, x, y);

    this.scene.time.delayedCall(config.life * 1000 + 100, () => {
      emitter.destroy();
    });

    return emitter;
  }

  createEmitter(name: string, config: any): Phaser.GameObjects.Particles.ParticleEmitter {
    if (this.emitters.has(name)) {
      this.emitters.get(name)!.destroy();
    }

    const emitter = this.scene.add.particles(0, 0, config.texture, {
      ...config,
      emitting: true
    });

    this.emitters.set(name, emitter);
    return emitter;
  }

  stopEmitter(name: string): void {
    const emitter = this.emitters.get(name);
    if (emitter) {
      emitter.stop();
      emitter.destroy();
      this.emitters.delete(name);
    }
  }

  bloodSplatter(x: number, y: number, intensity: number = 1): void {
    const count = Math.round(8 * intensity);
    this.emitCustom(x, y, {
      texture: 'particle_blood',
      count: Math.max(4, Math.min(20, count)),
      life: 0.5,
      speed: { min: 30 * intensity, max: 80 * intensity },
      angle: { min: 0, max: 360 },
      scale: { start: 0.8 * intensity, end: 0.1 },
      alpha: { start: 0.9, end: 0 },
      gravity: 200,
      blendMode: Phaser.BlendModes.NORMAL
    });
  }

  bloodSplatterHeavy(x: number, y: number): void {
    this.emitBurst(x, y, 'blood_heavy');
  }

  impactSparks(x: number, y: number, color = 0xffe9a8, count = 6): void {
    this.emitCustom(x, y, {
      texture: 'particle_spark',
      count,
      life: 0.18,
      speed: { min: 60, max: 190 },
      angle: { min: 0, max: 360 },
      scale: { start: 0.9, end: 0.1 },
      alpha: { start: 1, end: 0 },
      tint: color,
      blendMode: Phaser.BlendModes.NORMAL,
    });
  }

  bloodSpray(x: number, y: number, angle: number, intensity: number = 1): void {
    const baseAngle = angle - Math.PI / 2;
    this.emitCustom(x, y, {
      texture: 'particle_blood',
      count: Math.round(12 * intensity),
      life: 0.6,
      speed: { min: 80, max: 200 },
      angle: { min: baseAngle - 0.78, max: baseAngle + 0.78 },
      scale: { start: 1, end: 0.1 },
      alpha: { start: 1, end: 0 },
      gravity: 300,
      blendMode: Phaser.BlendModes.NORMAL
    });
  }

  muzzleFlash(x: number, y: number, angle: number, weaponType: string = 'default'): void {
    const configs: Record<string, { count: number; speed: number; scale: number; color: number }> = {
      default: { count: 6, speed: 200, scale: 1, color: 0xfff0b0 },
      shotgun: { count: 10, speed: 300, scale: 1.2, color: 0xffaa44 },
      raygun: { count: 8, speed: 150, scale: 1.5, color: 0x00ffff },
      ptrs: { count: 5, speed: 100, scale: 2, color: 0xff4444 },
      mg42: { count: 8, speed: 250, scale: 1, color: 0xffd700 }
    };

    const config = configs[weaponType] || configs.default;
    const angleRad = angle - Math.PI / 2;

    this.emitCustom(x + Math.cos(angle) * 20, y + Math.sin(angle) * 20, {
      texture: 'particle_spark',
      count: config.count,
      life: 0.1,
      speed: { min: config.speed * 0.5, max: config.speed * 1.5 },
      angle: { min: angleRad - 0.5, max: angleRad + 0.5 },
      scale: { start: config.scale, end: 0.2 },
      alpha: { start: 1, end: 0 },
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.addMuzzleFlashSprite(x + Math.cos(angle) * 26, y + Math.sin(angle) * 26, angle);
  }

  private addMuzzleFlashSprite(x: number, y: number, angle: number): void {
    const img = this.scene.add
      .image(x, y, 'muzzle_flash')
      .setDepth(31)
      .setTint(0xfff0b0)
      .setScale(2.2);
    this.scene.tweens.add({
      targets: img,
      alpha: 0,
      scale: 0.4,
      duration: 90,
      onComplete: () => img.destroy()
    });
  }

  explosion(x: number, y: number, radius: number = 1): void {
    this.emitCustom(x, y, {
      texture: 'particle_blood',
      count: Math.round(20 * radius),
      life: 1,
      speed: { min: 100, max: 300 },
      angle: { min: 0, max: 360 },
      scale: { start: 1.5 * radius, end: 0.1 },
      alpha: { start: 1, end: 0 },
      gravity: 400,
      blendMode: Phaser.BlendModes.NORMAL
    });

    this.addExplosionSprite(x, y, radius);
  }

  private addExplosionSprite(x: number, y: number, radius: number): void {
    const frames = ['explosion_0', 'explosion_1', 'explosion_2', 'explosion_3', 'explosion_4'];
    const sprite = this.scene.add.sprite(x, y, 'explosion_0').setDepth(15).setScale(radius);

    this.scene.anims.create({
      key: `explosion_${Date.now()}`,
      frames: frames.map(f => ({ key: f })),
      frameRate: 20,
      repeat: 0
    });

    sprite.play(`explosion_${Date.now()}`);
    sprite.on('animationcomplete', () => sprite.destroy());
  }

  chainLightning(x1: number, y1: number, x2: number, y2: number): void {
    const segments = 8;
    const dx = (x2 - x1) / segments;
    const dy = (y2 - y1) / segments;

    for (let i = 0; i < segments; i++) {
      const x = x1 + dx * i + (Math.random() - 0.5) * 10;
      const y = y1 + dy * i + (Math.random() - 0.5) * 10;

      this.emitCustom(x, y, {
        texture: 'chain_lightning',
        count: 1,
        life: 0.1,
        speed: { min: 0, max: 0 },
        angle: { min: 0, max: 0 },
        scale: { start: 1, end: 1 },
        alpha: { start: 1, end: 0 },
        blendMode: Phaser.BlendModes.NORMAL
      });
    }

    this.drawLightningBolt(x1, y1, x2, y2);
  }

  private drawLightningBolt(x1: number, y1: number, x2: number, y2: number): void {
    const graphics = this.scene.add.graphics().setDepth(30);
    graphics.lineStyle(2, 0x00ffff, 0.9);
    graphics.beginPath();
    graphics.moveTo(x1, y1);

    const segments = 8;
    const dx = (x2 - x1) / segments;
    const dy = (y2 - y1) / segments;

    let cx = x1, cy = y1;
    for (let i = 1; i <= segments; i++) {
      const nx = x1 + (x2 - x1) * i / segments + (Math.random() - 0.5) * 20;
      const ny = y1 + (y2 - y1) * i / segments + (Math.random() - 0.5) * 20;
      graphics.lineTo(nx, ny);
    }
    graphics.lineTo(x2, y2);
    graphics.strokePath();

    this.scene.time.delayedCall(50, () => graphics.destroy());
  }

  fireTrail(x: number, y: number, angle: number): void {
    const emitter = this.scene.add.particles(x, y, 'fire_trail', {
      lifespan: 300,
      speed: 0,
      scale: { start: 1, end: 0.2 },
      alpha: { start: 0.8, end: 0 },
      blendMode: Phaser.BlendModes.NORMAL,
      quantity: 1,
      emitZone: {
        type: 'random',
        source: new Phaser.Geom.Circle(0, 0, 2)
      } as any
    });

    emitter.startFollow({ x, y }, 0, 0);
    this.scene.time.delayedCall(500, () => {
      emitter.stop();
      emitter.destroy();
    });
  }

  poisonCloud(x: number, y: number): void {
    this.emitBurst(x, y, 'poison_cloud');
  }

  gravityWell(x: number, y: number): void {
    this.emitBurst(x, y, 'gravity_well');
  }

  healEffect(x: number, y: number): void {
    this.emitBurst(x, y, 'heal');
  }

  magicSparkle(x: number, y: number): void {
    this.emitBurst(x, y, 'magic_sparkle');
  }

  deathTouchFlash(x: number, y: number): void {
    this.emitBurst(x, y, 'death_touch');
  }

  gibs(x: number, y: number, intensity: number = 1): void {
    this.emitCustom(x, y, {
      texture: 'particle_blood',
      count: Math.round(6 * intensity),
      life: 1.5,
      speed: { min: 50, max: 150 },
      angle: { min: 0, max: 360 },
      scale: { start: 1.5, end: 0.3 },
      alpha: { start: 1, end: 0.3 },
      gravity: 500,
      blendMode: Phaser.BlendModes.NORMAL
    });
  }

  chainLightningBetween(x1: number, y1: number, x2: number, y2: number, jumps: number = 3): void {
    const points: { x: number; y: number }[] = [{ x: x1, y: y1 }];

    for (let i = 1; i <= 3; i++) {
      const t = i / (3 + 1);
      const baseX = x1 + (x2 - x1) * t;
      const baseY = y1 + (y2 - y1) * t;

      points.push({
        x: baseX + (Math.random() - 0.5) * 60,
        y: baseY + (Math.random() - 0.5) * 60
      });
    }
    points.push({ x: x2, y: y2 });

    for (let i = 0; i < points.length - 1; i++) {
      this.drawLightningBolt(points[i].x, points[i].y, points[i + 1].x, points[i + 1].y);

      if (i < points.length - 1) {
        const midX = (points[i].x + points[i + 1].x) / 2;
        const midY = (points[i].y + points[i + 1].y) / 2;
        this.emitCustom(midX, midY, {
          texture: 'chain_lightning',
          count: 1,
          life: 0.1,
          speed: { min: 0, max: 0 },
          angle: { min: 0, max: 0 },
          scale: { start: 1, end: 1 },
          alpha: { start: 1, end: 0 },
          blendMode: Phaser.BlendModes.NORMAL
        });
      }
    }
  }

  createFireTrail(x: number, y: number, angle: number, duration: number = 500): Phaser.GameObjects.Particles.ParticleEmitter {
    const emitter = this.scene.add.particles(0, 0, 'fire_trail', {
      lifespan: 300,
      speed: 0,
      scale: { start: 1, end: 0.2 },
      alpha: { start: 0.8, end: 0 },
      blendMode: Phaser.BlendModes.NORMAL,
      quantity: 1,
      emitZone: {
        type: 'random',
        source: new Phaser.Geom.Circle(0, 0, 2)
      } as any
    });

    const bullet = { x, y };
    emitter.startFollow(bullet, 0, 0);

    this.scene.time.delayedCall(duration, () => {
      emitter.stop();
      emitter.destroy();
    });

    return emitter;
  }

  createPoisonCloud(x: number, y: number): void {
    this.emitBurst(x, y, 'poison_cloud');
  }

  createGravityWell(x: number, y: number): void {
    this.emitBurst(x, y, 'gravity_well');
  }

  destroy(): void {
    for (const emitter of this.emitters.values()) {
      emitter.destroy();
    }
    this.emitters.clear();
  }
}

export default ParticleSystem;
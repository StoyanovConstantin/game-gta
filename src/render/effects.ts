import Phaser from 'phaser';
import { PROP_BREAK } from '../content/balance';
import { VISUALS, type VisualKey } from '../content/visuals';
import { angleDelta, clamp } from '../core/math';
import type { PoliceCar, VehicleState } from '../sim/types';
import { LAYER } from './depth';
import { project, type ViewTransform } from './projection';

const MAX_MARKS = 220;
const MAX_SPARKS = 140;
const MAX_SMOKE = 90;
const MAX_NITRO_SPRITES = 48;
const MARK_LIFE = 5;
const SMOKE_LIFE = 1.15;
const SMOKE_TEXTURE = 'fx:smoke-soft';
const NITRO_TEXTURE = 'fx:nitro-streak';
const SPARK_TEXTURE = 'fx:spark-streak';
const DEBRIS_TEXTURE = 'fx:debris-shard';
const RING_TEXTURE = 'fx:shock-ring';
const SMOKE_COLORS = [0xd8cfe4, 0xffb3e0, 0xb9aec9, 0x9df7ff, 0xffd9f0] as const;
const NITRO_COLORS = [0x00f0ff, 0x2a7bff, 0x9a6bff, 0xffffff] as const;
const IMPACT_COLORS = [0xffd9a0, 0xffb347, 0xff7b00] as const;
const MAX_DEBRIS = 80;
const MAX_RINGS = 24;
interface SkidMark {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: number;
  life: number;
}

interface Spark {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  color: number;
  size: number;
  /** Nitro trail particles render under cars; impact/debris sparks stay above. */
  under?: boolean;
}

interface SmokePuff {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
}

interface Debris {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
  color: number;
  rotation: number;
  spin: number;
}

interface Shockwave {
  x: number;
  y: number;
  z: number;
  life: number;
  maxLife: number;
  radius: number;
  grow: number;
  color: number;
}

interface Point {
  x: number;
  y: number;
}

/**
 * Tyre marks, sparks, prop debris, smoke and the nitro trail. Ground effects
 * that must sit under the cars (smoke, nitro) use pooled textured sprites;
 * sparks, sirens and skid marks stay as cheap batched Graphics passes.
 */
export class EffectsLayer {
  private readonly scene: Phaser.Scene;
  private readonly skid: Phaser.GameObjects.Graphics;
  private readonly skidGlow: Phaser.GameObjects.Graphics;
  private readonly lights: Phaser.GameObjects.Graphics;
  private readonly smokeSprites: Phaser.GameObjects.Image[] = [];
  private readonly nitroSprites: Phaser.GameObjects.Image[] = [];
  private readonly sparkSprites: Phaser.GameObjects.Image[] = [];
  private readonly debrisSprites: Phaser.GameObjects.Image[] = [];
  private readonly ringSprites: Phaser.GameObjects.Image[] = [];

  private readonly marks: SkidMark[] = [];
  private readonly sparks: Spark[] = [];
  private readonly smoke: SmokePuff[] = [];
  private readonly debris: Debris[] = [];
  private readonly rings: Shockwave[] = [];

  private prevLeft: Point | null = null;
  private prevRight: Point | null = null;
  private prevAngle: number | null = null;

  private maxMarks = MAX_MARKS;
  private maxSparks = MAX_SPARKS;
  private maxSmoke = MAX_SMOKE;
  private maxDebris = MAX_DEBRIS;
  private maxRings = MAX_RINGS;
  private smokeAccum = 0;
  private smokeSide = 1;
  private nitroAccum = 0;
  private lowQuality = false;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.skid = scene.add.graphics().setDepth(LAYER.decal + 20);
    // Additive halo under the solid line: same magenta/cyan, but it glows.
    this.skidGlow = scene.add
      .graphics()
      .setDepth(LAYER.decal + 19)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.lights = scene.add
      .graphics()
      .setDepth(LAYER.fx + 10)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.createParticleTextures();
  }

  /**
   * Soft white textures generated once at runtime, so the effects need no
   * external files. Tint + alpha + additive blending produce the colour.
   */
  private createParticleTextures(): void {
    if (!this.scene.textures.exists(SMOKE_TEXTURE)) {
      const size = 96;
      const texture = this.scene.textures.createCanvas(SMOKE_TEXTURE, size, size);
      if (texture) {
        const ctx = texture.getContext();
        for (let i = 0; i < 8; i++) {
          const radius = size * (0.18 + Math.random() * 0.26);
          const x = size * 0.5 + (Math.random() - 0.5) * size * 0.4;
          const y = size * 0.5 + (Math.random() - 0.5) * size * 0.4;
          const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
          gradient.addColorStop(0, 'rgba(255,255,255,0.45)');
          gradient.addColorStop(0.55, 'rgba(255,255,255,0.18)');
          gradient.addColorStop(1, 'rgba(255,255,255,0)');
          ctx.fillStyle = gradient;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        }
        texture.update();
      }
    }

    if (!this.scene.textures.exists(NITRO_TEXTURE)) {
      const width = 64;
      const height = 24;
      const texture = this.scene.textures.createCanvas(NITRO_TEXTURE, width, height);
      if (texture) {
        const ctx = texture.getContext();
        ctx.save();
        ctx.translate(width / 2, height / 2);
        ctx.scale(1, height / width);
        const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, width / 2);
        gradient.addColorStop(0, 'rgba(255,255,255,1)');
        gradient.addColorStop(0.35, 'rgba(255,255,255,0.85)');
        gradient.addColorStop(0.7, 'rgba(255,255,255,0.25)');
        gradient.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(0, 0, width / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        texture.update();
      }
    }

    if (!this.scene.textures.exists(SPARK_TEXTURE)) {
      const width = 40;
      const height = 14;
      const texture = this.scene.textures.createCanvas(SPARK_TEXTURE, width, height);
      if (texture) {
        const ctx = texture.getContext();
        ctx.save();
        ctx.translate(width / 2, height / 2);
        ctx.scale(1, height / width);
        const gradient = ctx.createRadialGradient(0, 0, 0, 0, 0, width / 2);
        gradient.addColorStop(0, 'rgba(255,255,255,1)');
        gradient.addColorStop(0.4, 'rgba(255,255,255,0.9)');
        gradient.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gradient;
        ctx.beginPath();
        ctx.arc(0, 0, width / 2, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        texture.update();
      }
    }

    if (!this.scene.textures.exists(DEBRIS_TEXTURE)) {
      const size = 16;
      const texture = this.scene.textures.createCanvas(DEBRIS_TEXTURE, size, size);
      if (texture) {
        const ctx = texture.getContext();
        ctx.fillStyle = 'rgba(255,255,255,0.95)';
        ctx.beginPath();
        ctx.moveTo(2, 3);
        ctx.lineTo(13, 1);
        ctx.lineTo(15, 9);
        ctx.lineTo(9, 15);
        ctx.lineTo(1, 11);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(0,0,0,0.25)';
        ctx.lineWidth = 1;
        ctx.stroke();
        texture.update();
      }
    }

    if (!this.scene.textures.exists(RING_TEXTURE)) {
      const size = 128;
      const texture = this.scene.textures.createCanvas(RING_TEXTURE, size, size);
      if (texture) {
        const ctx = texture.getContext();
        const gradient = ctx.createRadialGradient(
          size / 2,
          size / 2,
          size * 0.28,
          size / 2,
          size / 2,
          size * 0.5,
        );
        gradient.addColorStop(0, 'rgba(255,255,255,0)');
        gradient.addColorStop(0.55, 'rgba(255,255,255,0.06)');
        gradient.addColorStop(0.73, 'rgba(255,255,255,0.85)');
        gradient.addColorStop(0.86, 'rgba(255,255,255,0.2)');
        gradient.addColorStop(1, 'rgba(255,255,255,0)');
        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, size, size);
        texture.update();
      }
    }
  }

  private smokeSprite(index: number): Phaser.GameObjects.Image {
    let image = this.smokeSprites[index];
    if (!image) {
      image = this.scene.add
        .image(0, 0, SMOKE_TEXTURE)
        .setOrigin(0.5)
        .setDepth(LAYER.fxUnder);
      this.smokeSprites[index] = image;
    }
    return image;
  }

  private nitroSprite(index: number): Phaser.GameObjects.Image {
    let image = this.nitroSprites[index];
    if (!image) {
      image = this.scene.add
        .image(0, 0, NITRO_TEXTURE)
        .setOrigin(0.5)
        .setDepth(LAYER.fxUnder + 10)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.nitroSprites[index] = image;
    }
    return image;
  }

  private sparkSprite(index: number): Phaser.GameObjects.Image {
    let image = this.sparkSprites[index];
    if (!image) {
      image = this.scene.add
        .image(0, 0, SPARK_TEXTURE)
        .setOrigin(0.5)
        .setDepth(LAYER.fx + 4)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.sparkSprites[index] = image;
    }
    return image;
  }

  private debrisSprite(index: number): Phaser.GameObjects.Image {
    let image = this.debrisSprites[index];
    if (!image) {
      image = this.scene.add
        .image(0, 0, DEBRIS_TEXTURE)
        .setOrigin(0.5)
        .setDepth(LAYER.fx + 15);
      this.debrisSprites[index] = image;
    }
    return image;
  }

  private ringSprite(index: number): Phaser.GameObjects.Image {
    let image = this.ringSprites[index];
    if (!image) {
      image = this.scene.add
        .image(0, 0, RING_TEXTURE)
        .setOrigin(0.5)
        .setDepth(LAYER.fx + 20)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.ringSprites[index] = image;
    }
    return image;
  }

  setQuality(quality: 'low' | 'high'): void {
    this.lowQuality = quality === 'low';
    this.maxMarks = quality === 'low' ? 70 : MAX_MARKS;
    this.maxSparks = quality === 'low' ? 50 : MAX_SPARKS;
    this.maxSmoke = quality === 'low' ? 40 : MAX_SMOKE;
    this.maxDebris = quality === 'low' ? 36 : MAX_DEBRIS;
    this.maxRings = quality === 'low' ? 10 : MAX_RINGS;
    if (this.marks.length > this.maxMarks) this.marks.splice(0, this.marks.length - this.maxMarks);
    if (this.sparks.length > this.maxSparks) {
      this.sparks.splice(0, this.sparks.length - this.maxSparks);
    }
    if (this.smoke.length > this.maxSmoke) {
      this.smoke.splice(0, this.smoke.length - this.maxSmoke);
    }
    if (this.debris.length > this.maxDebris) {
      this.debris.splice(0, this.debris.length - this.maxDebris);
    }
    if (this.rings.length > this.maxRings) {
      this.rings.splice(0, this.rings.length - this.maxRings);
    }
  }

  update(dt: number, player: VehicleState, skidding: boolean, nitroActive = false): void {
    for (let i = this.smoke.length - 1; i >= 0; i--) {
      const puff = this.smoke[i]!;
      puff.life -= dt;
      if (puff.life <= 0) {
        this.smoke.splice(i, 1);
        continue;
      }
      puff.x += puff.vx * dt;
      puff.y += puff.vy * dt;
      puff.z += puff.vz * dt;
      puff.vx *= 0.985;
      puff.vy *= 0.985;
      puff.vz += 0.35 * dt;
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const spark = this.sparks[i]!;
      spark.life -= dt;
      if (spark.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.z += spark.vz * dt;
      spark.vz -= 20 * dt;
      if (spark.z <= 0) {
        spark.z = 0;
        spark.vz *= -0.35;
        spark.vx *= 0.6;
        spark.vy *= 0.6;
      }
    }

    for (let i = this.debris.length - 1; i >= 0; i--) {
      const shard = this.debris[i]!;
      shard.life -= dt;
      if (shard.life <= 0) {
        this.debris.splice(i, 1);
        continue;
      }
      shard.x += shard.vx * dt;
      shard.y += shard.vy * dt;
      shard.z += shard.vz * dt;
      shard.vz -= 24 * dt;
      shard.rotation += shard.spin * dt;
      if (shard.z <= 0) {
        shard.z = 0;
        shard.vz *= -0.28;
        shard.vx *= 0.72;
        shard.vy *= 0.72;
        shard.spin *= 0.7;
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i]!;
      ring.life -= dt;
      if (ring.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      ring.radius += ring.grow * dt;
    }

    for (let i = this.marks.length - 1; i >= 0; i--) {
      const mark = this.marks[i]!;
      mark.life -= dt;
      if (mark.life <= 0) this.marks.splice(i, 1);
    }

    const cos = Math.cos(player.angle);
    const sin = Math.sin(player.angle);
    const rearX = player.x - cos * 1.35;
    const rearY = player.y - sin * 1.35;
    const rightX = -sin * 0.78;
    const rightY = cos * 0.78;

    const left: Point = { x: rearX - rightX, y: rearY - rightY };
    const right: Point = { x: rearX + rightX, y: rearY + rightY };

    if (skidding && this.prevLeft && this.prevRight) {
      this.pushMark(this.prevLeft, left, 0xff2a85);
      this.pushMark(this.prevRight, right, 0x00f0ff);
    }

    this.prevLeft = left;
    this.prevRight = right;

    // Sharp turns leave a short-lived tyre-smoke trail behind the car.
    const speed = Math.hypot(player.vx, player.vy);
    const yaw =
      this.prevAngle !== null && dt > 0 ? Math.abs(angleDelta(this.prevAngle, player.angle)) / dt : 0;
    this.prevAngle = player.angle;

    const lateral = Math.abs(-player.vx * sin + player.vy * cos);
    const turning = speed > 6 && (yaw > 1.2 || lateral > 5);
    if (turning || (skidding && speed > 7)) {
      const intensity = clamp(0.25 + yaw / 4 + lateral / 14, 0, 1);
      this.smokeAccum += dt * (8 + 26 * intensity) * (this.lowQuality ? 0.55 : 1);

      let spawned = 0;
      while (this.smokeAccum >= 1 && spawned < 6) {
        this.smokeAccum -= 1;
        spawned += 1;
        this.smokeSide = -this.smokeSide;
        this.puffSmoke(player, this.smokeSide, intensity);
      }
    } else {
      this.smokeAccum = Math.min(this.smokeAccum, 0.9);
    }

    if (nitroActive) {
      this.nitroAccum += dt * 42 * (this.lowQuality ? 0.55 : 1);
      while (this.nitroAccum >= 1) {
        this.nitroAccum -= 1;
        if (this.sparks.length >= this.maxSparks) this.sparks.shift();
        const x = player.x - cos * 1.5 + (Math.random() - 0.5) * 0.7;
        const y = player.y - sin * 1.5 + (Math.random() - 0.5) * 0.7;
        const color = NITRO_COLORS[Math.floor(Math.random() * NITRO_COLORS.length)]!;
        this.sparks.push({
          x,
          y,
          z: 0.35 + Math.random() * 0.35,
          vx: -cos * (2 + Math.random() * 3) + (Math.random() - 0.5) * 1.5,
          vy: -sin * (2 + Math.random() * 3) + (Math.random() - 0.5) * 1.5,
          vz: 0.3 + Math.random() * 0.5,
          life: 0.22 + Math.random() * 0.16,
          maxLife: 0.38,
          color,
          size: 1.8 + Math.random() * 2.2,
          under: true,
        });
      }
    } else {
      this.nitroAccum = 0;
    }
  }

  /** Soft green sparks used by heart pickups and delivery healing. */
  healPulse(x: number, y: number): void {
    for (let i = 0; i < 9; i++) {
      if (this.sparks.length >= this.maxSparks) this.sparks.shift();
      const angle = Math.random() * Math.PI * 2;
      const push = 1 + Math.random() * 2.2;
      this.sparks.push({
        x,
        y,
        z: 0.5 + Math.random() * 1.2,
        vx: Math.cos(angle) * push,
        vy: Math.sin(angle) * push,
        vz: 1.4 + Math.random() * 2.4,
        life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8,
        color: Math.random() < 0.7 ? 0x39ff88 : 0x9df7ff,
        size: 1.4 + Math.random() * 1.8,
      });
    }
    this.pushRing(x, y, 0x39ff88, 1.4, 0.35);
  }

  /** Cyan sparks used by nitro canisters. */
  nitroPulse(x: number, y: number): void {
    for (let i = 0; i < 10; i++) {
      if (this.sparks.length >= this.maxSparks) this.sparks.shift();
      const angle = Math.random() * Math.PI * 2;
      const push = 1.2 + Math.random() * 2.6;
      this.sparks.push({
        x,
        y,
        z: 0.5 + Math.random() * 1.1,
        vx: Math.cos(angle) * push,
        vy: Math.sin(angle) * push,
        vz: 1.6 + Math.random() * 2.6,
        life: 0.4 + Math.random() * 0.35,
        maxLife: 0.75,
        color: Math.random() < 0.65 ? 0x77ffdd : 0x00f0ff,
        size: 1.4 + Math.random() * 1.9,
      });
    }
    this.pushRing(x, y, 0x77ffdd, 1.5, 0.35);
  }

  /** Smash debris for the destructible street furniture. */
  propBreak(key: VisualKey, x: number, y: number, speed: number): void {
    const def = VISUALS[key];
    const rule = PROP_BREAK[key];
    const colors = [def.mock.base, def.mock.top, def.mock.accent];

    const count = Math.max(6, Math.round((rule?.debris ?? 10) * clamp(speed / 18, 0.6, 1.4)));
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= this.maxSparks) this.sparks.shift();
      const angle = Math.random() * Math.PI * 2;
      const push = 1 + Math.random() * 4;
      this.sparks.push({
        x,
        y,
        z: 0.3 + Math.random() * 1.1,
        vx: Math.cos(angle) * push,
        vy: Math.sin(angle) * push,
        vz: 1.2 + Math.random() * 3.4,
        life: 0.4 + Math.random() * 0.5,
        maxLife: 0.9,
        color: Math.random() < 0.7 ? def.mock.accent : colors[Math.floor(Math.random() * colors.length)]!,
        size: 1.4 + Math.random() * 2.4,
      });
    }

    const shardCount = Math.max(7, Math.round((rule?.debris ?? 10) * 0.85));
    for (let i = 0; i < shardCount; i++) {
      if (this.debris.length >= this.maxDebris) this.debris.shift();
      const angle = Math.random() * Math.PI * 2;
      const push = 1.5 + Math.random() * 5;
      const maxLife = 0.65 + Math.random() * 0.6;
      this.debris.push({
        x: x + (Math.random() - 0.5) * 1.1,
        y: y + (Math.random() - 0.5) * 1.1,
        z: 0.3 + Math.random() * 1.2,
        vx: Math.cos(angle) * push,
        vy: Math.sin(angle) * push,
        vz: 2 + Math.random() * 4.5,
        life: maxLife,
        maxLife,
        size: 0.24 + Math.random() * 0.34,
        color: colors[Math.floor(Math.random() * colors.length)]!,
        rotation: Math.random() * Math.PI * 2,
        spin: (Math.random() - 0.5) * 13,
      });
    }

    for (let i = 0; i < 7; i++) {
      if (this.smoke.length >= this.maxSmoke) this.smoke.shift();
      const color = Math.random() < 0.55 ? def.mock.accent : 0xd8cfe4;
      this.pushSmoke(
        x + (Math.random() - 0.5) * 1.8,
        y + (Math.random() - 0.5) * 1.8,
        (Math.random() - 0.5) * 1.8,
        (Math.random() - 0.5) * 1.8,
        0.45 + Math.random() * 0.5,
        0.8 + Math.random() * 0.7,
        color,
      );
    }

    this.pushRing(x, y, def.mock.accent, 1.6 + Math.min(1.6, speed * 0.04), 0.4);
  }

  burst(x: number, y: number, nx: number, ny: number, strength: number): void {
    const count = Math.min(18, 4 + Math.round(strength * 0.8));
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= this.maxSparks) this.sparks.shift();

      const spread = (Math.random() - 0.5) * 9;
      const speed = 2 + Math.random() * strength * 0.55;
      const hot = Math.random();

      this.sparks.push({
        x,
        y,
        z: 0.4 + Math.random() * 0.9,
        vx: nx * speed - ny * spread,
        vy: ny * speed + nx * spread,
        vz: 1.5 + Math.random() * 3.6,
        life: 0.35 + Math.random() * 0.45,
        maxLife: 0.8,
        color:
          hot < 0.6
            ? IMPACT_COLORS[Math.floor(Math.random() * IMPACT_COLORS.length)]!
            : hot < 0.82
              ? 0xff2a85
              : 0x9df7ff,
        size: 1.4 + Math.random() * 2.2,
      });
    }

    const puffs = 2 + Math.round(Math.min(4, strength * 0.12));
    for (let i = 0; i < puffs; i++) {
      if (this.smoke.length >= this.maxSmoke) this.smoke.shift();
      this.pushSmoke(
        x + (Math.random() - 0.5) * 1.2,
        y + (Math.random() - 0.5) * 1.2,
        (Math.random() - 0.5) * 2,
        (Math.random() - 0.5) * 2,
        0.35 + Math.random() * 0.45,
        0.55 + Math.random() * 0.45,
        Math.random() < 0.7 ? 0xffd9a0 : 0xd8cfe4,
      );
    }

    this.pushRing(x, y, 0xffd9a0, 0.9 + Math.min(2.4, strength * 0.09), 0.32);
  }

  /** Red/blue roof lights that alternate. One Graphics call for all cops. */
  renderSirens(
    police: readonly PoliceCar[],
    view: ViewTransform,
    time: number,
    parked: readonly { x: number; y: number; angle: number }[] = [],
  ): void {
    const g = this.lights;
    g.clear();

    const total = police.length + parked.length;
    for (let i = 0; i < total; i++) {
      const cop = i < police.length ? police[i]! : parked[i - police.length]!;
      const cos = Math.cos(cop.angle);
      const sin = Math.sin(cop.angle);
      const wave = Math.sin(time * 12 + i * 1.7);
      const radius = Math.max(2, view.zoom * 0.5);

      for (const side of [-1, 1]) {
        const red = side < 0;
        const intensity = red ? Math.max(0, wave) : Math.max(0, -wave);
        const x = cop.x - sin * 0.56 * side;
        const y = cop.y + cos * 0.56 * side;
        // Flat top-down cars have no baked height: project onto the body so the
        // pair sits exactly on the painted lightbar, not above it.
        const point = project(view, x, y, 0);
        const tint = red ? 0xff2a44 : 0x2a7bff;
        const core = red ? 0xffd2da : 0xd6e6ff;

        // Faint bounce on the asphalt under the car.
        const ground = project(view, x, y, 0.02);
        g.fillStyle(tint, 0.025 + intensity * 0.05);
        g.fillEllipse(ground.x, ground.y, radius * 3.4, radius * 1.5);

        // Soft halos and a bright core read as a beacon without floating above
        // the car the way a vertical plume did.
        g.fillStyle(tint, 0.05 + intensity * 0.14);
        g.fillCircle(point.x, point.y, radius * (1.9 + intensity * 0.55));
        g.fillStyle(tint, 0.12 + intensity * 0.3);
        g.fillCircle(point.x, point.y, radius * (1.05 + intensity * 0.22));
        g.fillStyle(core, 0.34 + intensity * 0.55);
        g.fillCircle(point.x, point.y, radius * (0.4 + intensity * 0.1));

        if (intensity > 0.82) {
          g.fillStyle(0xffffff, (intensity - 0.82) * 2.2);
          g.fillCircle(point.x, point.y, radius * 0.24);
        }
      }
    }
  }

  render(view: ViewTransform): void {
    this.renderSmoke(view);
    this.renderNitro(view);

    const skid = this.skid;
    const skidGlow = this.skidGlow;
    skid.clear();
    skidGlow.clear();

    for (const mark of this.marks) {
      const alpha = (mark.life / MARK_LIFE) * 0.55;
      if (alpha <= 0.01) continue;
      const a = project(view, mark.x1, mark.y1);
      const b = project(view, mark.x2, mark.y2);
      const width = Math.max(1, view.zoom * 0.18);

      // Two additive halos under the same solid line keep the original
      // magenta/cyan colours and add a soft neon bleed around them.
      skidGlow.lineStyle(width * 3.4, mark.color, alpha * 0.12);
      skidGlow.lineBetween(a.x, a.y, b.x, b.y);
      skidGlow.lineStyle(width * 1.9, mark.color, alpha * 0.2);
      skidGlow.lineBetween(a.x, a.y, b.x, b.y);

      skid.lineStyle(width, mark.color, alpha);
      skid.lineBetween(a.x, a.y, b.x, b.y);
    }

    this.renderSparks(view);
    this.renderDebris(view);
    this.renderRings(view);
  }

  private renderSparks(view: ViewTransform): void {
    let index = 0;
    for (const spark of this.sparks) {
      if (spark.under) continue;

      const image = this.sparkSprite(index++);
      const point = project(view, spark.x, spark.y, spark.z);
      const alpha = Math.max(0, spark.life / spark.maxLife);
      const length = Math.max(4, spark.size * view.zoom * 0.58);
      const width = Math.max(2, length * 0.28);

      image.setVisible(true);
      image.setPosition(point.x, point.y);
      image.setDisplaySize(length, width);
      image.setRotation(Math.atan2(spark.vy, spark.vx));
      image.setTint(spark.color);
      image.setAlpha(alpha);
    }

    for (; index < this.sparkSprites.length; index++) {
      this.sparkSprites[index]!.setVisible(false);
    }
  }

  private renderDebris(view: ViewTransform): void {
    let index = 0;
    for (const shard of this.debris) {
      const image = this.debrisSprite(index++);
      const point = project(view, shard.x, shard.y, shard.z);
      const ratio = Math.max(0, shard.life / shard.maxLife);
      const size = Math.max(3, shard.size * view.zoom);

      image.setVisible(true);
      image.setPosition(point.x, point.y);
      image.setDisplaySize(size, size * 0.78);
      image.setRotation(shard.rotation);
      image.setTint(shard.color);
      image.setAlpha(Math.min(1, ratio * 2.2));
    }

    for (; index < this.debrisSprites.length; index++) {
      this.debrisSprites[index]!.setVisible(false);
    }
  }

  private renderRings(view: ViewTransform): void {
    let index = 0;
    for (const ring of this.rings) {
      const image = this.ringSprite(index++);
      const point = project(view, ring.x, ring.y, ring.z);
      const ratio = Math.max(0, ring.life / ring.maxLife);
      const size = Math.max(4, ring.radius * 2 * view.zoom);

      image.setVisible(true);
      image.setPosition(point.x, point.y);
      image.setDisplaySize(size, size);
      image.setRotation(0);
      image.setTint(ring.color);
      image.setAlpha(ratio * 0.8);
    }

    for (; index < this.ringSprites.length; index++) {
      this.ringSprites[index]!.setVisible(false);
    }
  }

  private renderSmoke(view: ViewTransform): void {
    let index = 0;
    for (const puff of this.smoke) {
      const image = this.smokeSprite(index++);
      const point = project(view, puff.x, puff.y, puff.z);
      const ratio = Math.max(0, puff.life / puff.maxLife);
      const age = 1 - ratio;
      const radius = Math.max(1, puff.size * view.zoom * (0.55 + age * 1.8));

      image.setVisible(true);
      image.setPosition(point.x, point.y);
      image.setDisplaySize(radius * 2, radius * 2);
      image.setRotation(puff.x * 0.23 + puff.y * 0.11 + age * 1.4);
      image.setTint(puff.color);
      image.setAlpha(ratio * 0.34);
    }

    for (; index < this.smokeSprites.length; index++) {
      this.smokeSprites[index]!.setVisible(false);
    }
  }

  private renderNitro(view: ViewTransform): void {
    let index = 0;
    for (const spark of this.sparks) {
      if (!spark.under) continue;
      if (index >= MAX_NITRO_SPRITES) break;

      const image = this.nitroSprite(index++);
      const point = project(view, spark.x, spark.y, spark.z);
      const alpha = Math.max(0, spark.life / spark.maxLife);
      const length = Math.max(6, spark.size * view.zoom * 0.55 * (0.65 + alpha * 0.35));
      const width = Math.max(3, length * 0.34);

      image.setVisible(true);
      image.setPosition(point.x, point.y);
      image.setDisplaySize(length, width);
      image.setRotation(Math.atan2(spark.vy, spark.vx));
      image.setTint(spark.color);
      image.setAlpha(alpha);
    }

    for (; index < this.nitroSprites.length; index++) {
      this.nitroSprites[index]!.setVisible(false);
    }
  }

  private puffSmoke(player: VehicleState, side: number, intensity: number): void {
    const cos = Math.cos(player.angle);
    const sin = Math.sin(player.angle);
    const rearX = player.x - cos * 1.25;
    const rearY = player.y - sin * 1.25;
    const rightX = -sin * 0.72;
    const rightY = cos * 0.72;

    const x = rearX + rightX * side + (Math.random() - 0.5) * 0.55;
    const y = rearY + rightY * side + (Math.random() - 0.5) * 0.55;

    this.pushSmoke(
      x,
      y,
      player.vx * 0.12 + (Math.random() - 0.5) * 1.8,
      player.vy * 0.12 + (Math.random() - 0.5) * 1.8,
      0.35 + Math.random() * 0.5,
      0.5 + intensity * 0.55 + Math.random() * 0.4,
    );
  }

  private pushSmoke(
    x: number,
    y: number,
    vx: number,
    vy: number,
    vz: number,
    size: number,
    color?: number,
  ): void {
    if (this.smoke.length >= this.maxSmoke) this.smoke.shift();

    const maxLife = SMOKE_LIFE * (0.75 + Math.random() * 0.5);
    this.smoke.push({
      x,
      y,
      z: 0.35 + Math.random() * 0.4,
      vx,
      vy,
      vz,
      life: maxLife,
      maxLife,
      size,
      color: color ?? SMOKE_COLORS[Math.floor(Math.random() * SMOKE_COLORS.length)]!,
    });
  }

  private pushRing(x: number, y: number, color: number, radius: number, life: number): void {
    if (this.rings.length >= this.maxRings) this.rings.shift();
    const start = 0.22;
    this.rings.push({
      x,
      y,
      z: 0.06,
      life,
      maxLife: life,
      radius: start,
      grow: Math.max(0.5, (radius - start) / life),
      color,
    });
  }

  private pushMark(from: Point, to: Point, color: number): void {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    if (dx * dx + dy * dy < 0.02) return;

    this.marks.push({ x1: from.x, y1: from.y, x2: to.x, y2: to.y, color, life: MARK_LIFE });
    if (this.marks.length > this.maxMarks) this.marks.shift();
  }

  /** Drops the tyre trail (used after respawn). */
  resetTrail(): void {
    this.prevLeft = null;
    this.prevRight = null;
    this.prevAngle = null;
    this.smokeAccum = 0;
  }

  clear(): void {
    this.marks.length = 0;
    this.sparks.length = 0;
    this.smoke.length = 0;
    this.debris.length = 0;
    this.rings.length = 0;
    this.resetTrail();
    this.skid.clear();
    this.skidGlow.clear();
    this.lights.clear();
    for (const image of this.smokeSprites) image.setVisible(false);
    for (const image of this.nitroSprites) image.setVisible(false);
    for (const image of this.sparkSprites) image.setVisible(false);
    for (const image of this.debrisSprites) image.setVisible(false);
    for (const image of this.ringSprites) image.setVisible(false);
  }
}

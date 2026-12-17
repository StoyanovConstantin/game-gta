import Phaser from 'phaser';
import { POLICE, PROP_BREAK, RUN, SCORING } from '../../content/balance';
import { START_PHASE, sampleDaylight, type DaylightSample } from '../../content/daylight';
import { POLICE_VEHICLE_KEYS, type VisualKey } from '../../content/visuals';
import { districtAt, districtDef, type DistrictId } from '../../content/districts';
import { RADIO, RADIO_IDS, type RadioId } from '../../content/radio';
import { skinVisual } from '../../content/skins';
import { angleDelta, lerp } from '../../core/math';
import { FixedStepper } from '../../core/time';
import { GameCamera } from '../../render/camera';
import { CityView } from '../../render/cityView';
import { LAYER } from '../../render/depth';
import { EffectsLayer } from '../../render/effects';
import { LightingRig } from '../../render/lighting';
import { EntityLayer } from '../../render/entityLayer';
import { Minimap } from '../../render/minimap';
import { TargetView } from '../../render/targetView';
import { directionFor, type VisualProvider } from '../../render/visuals';
import type { ParkedCar } from '../../sim/city';
import { setRadio } from '../../sim/loadout';
import { createStepEvents, resetStepEvents, stepSim, type StepEvents } from '../../sim/step';
import type { RunPhase, RunResult, SimState } from '../../sim/types';
import { vehicleSpeed } from '../../sim/vehicle';
import { createWorld } from '../../sim/world';
import { InputManager } from '../input';
import { VISUALS_KEY } from '../registry';
import { applyRenderScale, measureViewport } from '../renderScale';
import { worldClock } from '../worldClock';
import { getRunSession, startRunSession, type RunSession } from '../runSession';
import { TutorialService, type TutorialStep } from '../../services/tutorial';
import { uiScale } from '../ui/scale';
import { hideEndSting, showEndSting } from '../ui/endSting';
import { TouchControls } from '../ui/touchControls';
import { TouchRadio } from '../ui/touchRadio';
import { parseSafeAreaOverride, readSafeArea, type SafeArea } from '../ui/safeArea';
import type { Services } from '../services';
import { getServices } from '../services';
import { hasCoarsePointer, resolveTouchMode } from '../ui/touchMode';

const DEBUG_REFRESH_SECONDS = 0.25;
const RADIO_PANEL_WIDTH = 300;
const RADIO_PANEL_HEIGHT = 78;
/** Seconds between radio station switches; the panel shows a progress bar. */
const RADIO_SWITCH_COOLDOWN = 10;
const QUALITY_SAMPLE_SECONDS = 2;
/** Keeps a throw press alive across 0-step frames and short cooldown tails. */
const THROW_BUFFER_SECONDS = 0.35;
const INTRO_ROWS: ReadonlyArray<readonly [string, string]> = [
  ['intro.drive', 'intro.keys.drive'],
  ['intro.handbrake', 'intro.keys.handbrake'],
  ['intro.nitro', 'intro.keys.nitro'],
  ['intro.throw', 'intro.keys.throw'],
  ['intro.radio', 'intro.keys.radio'],
  ['intro.pause', 'intro.keys.pause'],
];
const TOUCH_INTRO_ROWS: ReadonlyArray<readonly [string, string]> = [
  ['intro.drive', 'intro.touch.drive'],
  ['intro.touch.brake', 'intro.touch.handbrake'],
  ['intro.nitro', 'intro.touch.nitro'],
  ['intro.throw', 'intro.touch.throw'],
  ['intro.radio', 'intro.touch.radio'],
  ['intro.pause', 'intro.touch.pause'],
];

export interface GameSceneData {
  resume?: boolean;
}

function formatTime(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(total / 60);
  const rest = total % 60;
  return `${minutes}:${rest.toString().padStart(2, '0')}`;
}

/**
 * The run: driving, deliveries, traffic, police, timer, combo and the end of
 * the race. All behaviour lives in `sim/`; this scene wires input, visuals and
 * HUD to it.
 */
export class GameScene extends Phaser.Scene {
  private services!: Services;
  private visuals!: VisualProvider;
  private cityView!: CityView;
  private entities!: EntityLayer;
  private effects!: EffectsLayer;
  private targetView!: TargetView;
  private minimap!: Minimap;
  private introPanel!: Phaser.GameObjects.Container;
  private introBg!: Phaser.GameObjects.Graphics;
  private introTitle!: Phaser.GameObjects.Text;
  private introActions: Phaser.GameObjects.Text[] = [];
  private introKeys: Phaser.GameObjects.Text[] = [];
  private introHint!: Phaser.GameObjects.Text;
  private introVisible = false;
  private controls!: InputManager;
  private gameCamera!: GameCamera;
  private sim!: SimState;
  private runSession!: RunSession;
  private parkedPolice: readonly ParkedCar[] = [];
  /** Visual key of the purchased player skin. */
  private playerVisual: VisualKey = 'veh.player';
  /** Render interpolation between the last two fixed steps. */
  private prevPlayer = { x: 0, y: 0, angle: 0 };
  private renderPlayer = { x: 0, y: 0, angle: 0 };
  private renderAlpha = 1;
  private readonly prevTraffic = new Map<number, { x: number; y: number; angle: number }>();
  private readonly prevPolice = new Map<number, { x: number; y: number; angle: number }>();
  private stepper = new FixedStepper(60);
  private stepEvents: StepEvents = createStepEvents();

  private debugText!: Phaser.GameObjects.Text;
  private nightOverlay!: Phaser.GameObjects.Rectangle;
  private hintText!: Phaser.GameObjects.Text;
  private timerText!: Phaser.GameObjects.Text;
  private bonusBg!: Phaser.GameObjects.Rectangle;
  private bonusFill!: Phaser.GameObjects.Rectangle;
  private bonusLabel!: Phaser.GameObjects.Text;
  private starsText!: Phaser.GameObjects.Text;
  private cleanText!: Phaser.GameObjects.Text;
  private cashText!: Phaser.GameObjects.Text;
  private cashSymbolText!: Phaser.GameObjects.Text;
  private speedText!: Phaser.GameObjects.Text;
  private speedUnitText!: Phaser.GameObjects.Text;
  private toastText!: Phaser.GameObjects.Text;
  private deliveryToast!: Phaser.GameObjects.Container;
  private deliveryEarned!: Phaser.GameObjects.Text;
  private deliveryBonus!: Phaser.GameObjects.Text;
  private deliveryWanted!: Phaser.GameObjects.Text;
  private toastMode: 'generic' | 'delivery' = 'generic';
  private centerText!: Phaser.GameObjects.Text;
  private pauseText!: Phaser.GameObjects.Text;
  private hpBg!: Phaser.GameObjects.Rectangle;
  private hpFill!: Phaser.GameObjects.Rectangle;
  private hpIcon!: Phaser.GameObjects.Graphics;
  private nitroBg!: Phaser.GameObjects.Rectangle;
  private nitroFill!: Phaser.GameObjects.Rectangle;
  private nitroIcon!: Phaser.GameObjects.Graphics;
  private flashRect!: Phaser.GameObjects.Rectangle;
  private tintRect!: Phaser.GameObjects.Rectangle;
  private touch: TouchControls | null = null;
  private touchRadio: TouchRadio | null = null;
  private safeOverride: SafeArea | null = null;

  private radioPanel!: Phaser.GameObjects.Container;
  private radioBg!: Phaser.GameObjects.Graphics;
  private radioName!: Phaser.GameObjects.Text;
  private radioBuff!: Phaser.GameObjects.Text;
  private radioClock?: Phaser.GameObjects.Text;
  private radioEq!: Phaser.GameObjects.Graphics;
  private radioCooldownBar!: Phaser.GameObjects.Graphics;
  private radioCooldown = 0;
  private radioBadge!: Phaser.GameObjects.Text;
  private radioKeysGfx!: Phaser.GameObjects.Graphics;
  private readonly radioKeyLabels: Phaser.GameObjects.Text[] = [];
  private readonly radioKeyZones: Phaser.GameObjects.Zone[] = [];
  private tutorial!: TutorialService;
  private tutorialStep: TutorialStep = 'done';
  private station: RadioId = 1;
  private radioPressed = false;
  private throwBuffer = 0;
  private lastHandbrake = false;
  private lastTickSecond = -1;
  private district: DistrictId = 'strip';

  private quality: 'low' | 'high' = 'high';
  private qualityAccumulator = 0;
  private renderScaleApplied = 1;
  private viewportSize = { width: 0, height: 0 };
  private viewportCheckMs = 0;
  private resizeObserver: ResizeObserver | null = null;
  private lightingEnabled = true;
  private lightingRig: LightingRig | null = null;
  private todOverride: 'day' | 'night' | null = null;
  private daylight: DaylightSample = sampleDaylight(START_PHASE);
  private daylightAccumulator = 0;

  private debugEnabled = false;
  private suspended = false;
  private platformSuspended = false;
  private portraitBlocked = false;
  private pausedByUser = false;
  /** Drops the Escape press that closed the pause overlay before the next read. */
  private justResumed = false;
  private resumeRequested = false;
  private debugAccumulator = 0;
  private lastSpeed = 0;
  private lastNitroActive = false;
  private timerUrgent = false;
  private flashAlpha = 0;
  private toastTimer = 0;
  private endTimer = -1;
  private finishFadeStarted = false;
  private finishFadeProgress = 0;
  private finished = false;
  private hasTouch = false;
  private hudScale = 1;
  private bannerHeight = 0;
  private frameDrawCalls = 0;
  private lastDrawCalls = 0;
  private lastStepMs = 0;
  private restoreDrawCounter: (() => void) | null = null;
  private unsubscribeI18n: (() => void) | null = null;

  constructor() {
    super('Game');
  }

  init(data: GameSceneData | undefined): void {
    this.resumeRequested = data?.resume === true;
  }

  create(): void {
    this.services = getServices();
    hideEndSting();
    this.visuals = this.registry.get(VISUALS_KEY) as VisualProvider;
    this.cameras.main.setBackgroundColor('#0b0813');
    this.nightOverlay = this.add
      .rectangle(0, 0, 1, 1, 0x070d20, 1)
      .setOrigin(0)
      .setDepth(LAYER.ui - 1000)
      .setScrollFactor(0)
      .setAlpha(0);

    const params = new URLSearchParams(window.location.search);
    this.safeOverride = parseSafeAreaOverride(params.get('safe'));
    const seedParam = Number(params.get('seed'));
    const seed = Number.isFinite(seedParam) && seedParam > 0 ? seedParam : Math.floor(Math.random() * 0x7fffffff);

    if (this.resumeRequested) {
      const restored = getRunSession();
      if (restored) {
        this.sim = restored.sim;
        this.runSession = restored;
      } else {
        this.sim = createWorld(seed, this.services.save.value.upgrades, this.services.save.value.radio);
        this.runSession = startRunSession(this.sim);
      }
    } else {
      this.sim = createWorld(seed, this.services.save.value.upgrades, this.services.save.value.radio);
      this.runSession = startRunSession(this.sim);
    }

    this.station = this.sim.radio;
    this.prevPlayer = { x: this.sim.player.x, y: this.sim.player.y, angle: this.sim.player.angle };
    this.renderPlayer = { ...this.prevPlayer };
    this.renderAlpha = 1;
    this.prevTraffic.clear();
    this.prevPolice.clear();
    this.parkedPolice = this.sim.city.parkedCars.filter((car) => car.key === 'veh.police');
    this.playerVisual = skinVisual(this.services.save.value.skin);
    this.quality = this.services.quality.current;
    const todParam = params.get('tod');
    this.todOverride = todParam === 'day' ? 'day' : todParam === 'night' ? 'night' : null;
    this.lightingEnabled = params.get('fx') !== '0';
    this.lightingRig = new LightingRig(this, this.quality, this.lightingEnabled);
    const phase = this.todOverride === 'day' ? 0 : this.todOverride === 'night' ? 0.5 : worldClock.phase;
    this.daylight = sampleDaylight(phase);
    this.tutorial = new TutorialService(!this.services.save.value.tutorialDone);
    this.tutorialStep = this.tutorial.current;
    this.radioPressed = false;
    this.radioCooldown = 0;
    this.throwBuffer = 0;
    this.lastHandbrake = false;
    this.lastTickSecond = -1;
    this.district = districtAt(this.sim.player.x, this.sim.player.y);
    this.qualityAccumulator = 0;
    this.renderScaleApplied = this.services.quality.renderScale;

    this.stepper = new FixedStepper(60);
    this.stepEvents = createStepEvents();
    this.finished = false;
    this.endTimer = -1;
    this.finishFadeStarted = false;
    this.finishFadeProgress = 0;
    this.flashAlpha = 0;
    this.toastTimer = 0;
    this.toastMode = 'generic';
    this.debugAccumulator = 0;
    this.lastSpeed = 0;
    this.lastNitroActive = false;
    this.timerUrgent = false;
    this.lastDrawCalls = 0;
    this.lastStepMs = 0;
    this.suspended = false;
    this.platformSuspended = false;
    this.portraitBlocked = false;
    this.introVisible = false;
    this.pausedByUser = false;
    this.justResumed = false;
    // The scene instance survives restarts, so drop the destroyed HUD text.
    this.radioClock = undefined;
    this.bannerHeight = this.services.platform.getBannerHeight();

    this.cityView = new CityView(this, this.visuals, this.quality);
    this.entities = new EntityLayer(this, this.visuals);
    this.entities.setShadowsEnabled(this.quality === 'high');
    this.effects = new EffectsLayer(this);
    this.targetView = new TargetView(this);
    this.effects.setQuality(this.quality);
    this.targetView.setQuality(this.quality);
    this.applyDaylight(this.daylight);

    this.controls = new InputManager();
    this.controls.attach();

    this.gameCamera = new GameCamera();
    this.gameCamera.snapTo(this.sim.player.x, this.sim.player.y);

    this.debugEnabled = params.get('debug') === '1';
    if (this.debugEnabled) this.patchDrawCounter();

    this.hasTouch = resolveTouchMode(params.get('touch'), hasCoarsePointer());
    // Mobile players juggle touch controls, so the whole fleet is 20 % slower.
    this.sim.policeSpeedScale = this.hasTouch ? POLICE.mobileSpeedScale : 1;

    this.createHud();
    this.minimap = new Minimap(this, this.services.save.value.upgrades.minimap);
    this.createRadioPanel();
    this.createTouchControls();
    this.createIntro();
    this.applyLanguage();
    this.applyRadioUi();
    this.services.audio.setStation(this.station);

    // Desktop mouse still throws with a click on the right half of the screen;
    // touch players use the dedicated THROW button instead.
    this.input.on(Phaser.Input.Events.POINTER_DOWN, this.onScenePointerDown);

    this.services.lifecycle.startGameplay();
    this.services.lifecycle.events.on('pause', this.onPlatformPause);
    this.services.lifecycle.events.on('resume', this.onPlatformResume);
    this.unsubscribeI18n = this.services.i18n.subscribe(() => this.applyLanguage());

    this.scale.on(Phaser.Scale.Events.RESIZE, this.layout);
    window.addEventListener('resize', this.onWindowResize);
    window.addEventListener('orientationchange', this.onOrientationChange);
    window.addEventListener('resize', this.onOrientationChange);
    window.visualViewport?.addEventListener('resize', this.onViewportChange);
    this.observeViewport();
    this.onOrientationChange();
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.onShutdown);
    this.syncViewport();
    this.layout();
    if (!this.resumeRequested) this.showIntro();

    void this.services.platform.hideBanner().then(() => {
      if (!this.scene.isActive()) return;
      this.bannerHeight = this.services.platform.getBannerHeight();
      this.layout();
    });
  }

  override update(_time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.1);
    const { width, height } = this.scale;

    // Safety net for iframes/WebViews that resize without a window event.
    this.viewportCheckMs += delta;
    if (this.viewportCheckMs >= 500) {
      this.viewportCheckMs = 0;
      this.syncViewport();
    }

    this.lastDrawCalls = this.frameDrawCalls;
    this.frameDrawCalls = 0;

    // The wheel spring and pressed-pad visuals animate even with the intro up.
    if (!this.suspended) this.touch?.update(dt);

    if (!this.suspended && !this.introVisible) {
      if (this.justResumed) {
        this.justResumed = false;
        this.controls.clearEdges();
      }
      const input = this.controls.read();
      if (input.pause) {
        this.openPause();
        return;
      }

      if (input.radio) this.switchRadio(input.radio);
      this.lastHandbrake = input.handbrake;

      if (input.throwPackage) this.throwBuffer = THROW_BUFFER_SECONDS;
      this.throwBuffer = Math.max(0, this.throwBuffer - dt);
      const stepInput = this.throwBuffer > 0 ? { ...input, throwPackage: true } : input;

      resetStepEvents(this.stepEvents);
      const stepStart = performance.now();
      const alpha = this.stepper.advance(dt, (step) => {
        this.prevPlayer.x = this.sim.player.x;
        this.prevPlayer.y = this.sim.player.y;
        this.prevPlayer.angle = this.sim.player.angle;
        this.captureEntityPoses();
        stepSim(this.sim, stepInput, step, this.stepEvents);
      });
      this.lastStepMs = performance.now() - stepStart;
      this.renderAlpha = alpha;

      this.renderPlayer.x = lerp(this.prevPlayer.x, this.sim.player.x, alpha);
      this.renderPlayer.y = lerp(this.prevPlayer.y, this.sim.player.y, alpha);
      this.renderPlayer.angle =
        this.prevPlayer.angle + angleDelta(this.prevPlayer.angle, this.sim.player.angle) * alpha;

      this.consumeEvents();
      if (this.stepEvents.thrown > 0 || this.stepEvents.throwBlocked) this.throwBuffer = 0;

      this.lastSpeed = vehicleSpeed(this.sim.player);
      this.gameCamera.update(
        dt,
        this.renderPlayer.x,
        this.renderPlayer.y,
        this.sim.player.vx,
        this.sim.player.vy,
        this.lastSpeed / Math.max(1, this.sim.spec.maxSpeed),
        height,
      );
      this.effects.update(dt, this.sim.player, this.stepEvents.skidding, this.sim.nitroActive);
      this.updateTutorial(dt);
      this.updateLoops(input.throttle);
      this.updateDistrict();
      this.updateTimerTick();
      this.updateQuality(dt);
      this.updateDaylight(dt);

      if (this.radioCooldown > 0) {
        this.radioCooldown = Math.max(0, this.radioCooldown - dt);
        this.updateRadioCooldown();
        if (this.radioCooldown === 0) {
          if (this.hasTouch) this.touchRadio?.setCooldown(0, RADIO_SWITCH_COOLDOWN);
          else this.updateRadioKeys();
        }
      }

      this.updateFinishFade(dt);

      if (this.endTimer > 0) {
        this.endTimer -= dt;
        if (this.endTimer <= 0) this.finishRun();
      }
    }

    const view = this.gameCamera.view(width, height);

    this.entities.beginFrame();
    this.cityView.render(this.sim.city, view, width, height, this.sim.player, this.sim.time);

    this.entities.sync(
      'player',
      this.playerVisual,
      { x: this.renderPlayer.x, y: this.renderPlayer.y, angle: this.renderPlayer.angle },
      view,
      directionFor(this.renderPlayer.angle),
    );

    for (const car of this.sim.traffic) {
      const pose = this.entityPose(this.prevTraffic.get(car.id), car.x, car.y, car.angle);
      this.entities.sync(
        `traffic:${car.id}`,
        car.key,
        pose,
        view,
        directionFor(pose.angle),
      );
    }

    for (const cop of this.sim.police) {
      const pose = this.entityPose(this.prevPolice.get(cop.id), cop.x, cop.y, cop.angle);
      this.entities.sync(
        `police:${cop.id}`,
        POLICE_VEHICLE_KEYS[cop.kind],
        pose,
        view,
        directionFor(pose.angle),
      );
    }

    for (const pkg of this.sim.delivery.packages) {
      this.entities.sync(
        `pkg:${pkg.id}`,
        'fx.package',
        { x: pkg.x, y: pkg.y, z: pkg.z, angle: 0 },
        view,
      );
    }

    for (const pickup of this.sim.pickups) {
      const bob = 0.9 + Math.sin(this.sim.time * 3 + pickup.id) * 0.22;
      const key =
        pickup.kind === 'heart' ? 'fx.heart' : pickup.kind === 'nitro' ? 'fx.nitro' : 'fx.star';
      this.entities.sync(
        `pickup:${pickup.id}`,
        key,
        { x: pickup.x, y: pickup.y, z: bob, angle: 0 },
        view,
      );
    }

    this.targetView.render(this.sim, view, width, height, this.hudScale);
    this.effects.render(view);
    this.effects.renderSirens(this.sim.police, view, this.sim.time, this.parkedPolice);
    this.entities.endFrame();

    this.updateHud(dt);
    this.minimap.render(this.sim);

    if (this.debugEnabled) {
      this.debugAccumulator += dt;
      if (this.debugAccumulator >= DEBUG_REFRESH_SECONDS) {
        this.debugAccumulator = 0;
        this.refreshDebug(view.zoom);
      }
    }
  }

  private captureEntityPoses(): void {
    this.prevTraffic.clear();
    for (const car of this.sim.traffic) {
      this.prevTraffic.set(car.id, { x: car.x, y: car.y, angle: car.angle });
    }
    this.prevPolice.clear();
    for (const cop of this.sim.police) {
      this.prevPolice.set(cop.id, { x: cop.x, y: cop.y, angle: cop.angle });
    }
  }

  private entityPose(
    prev: { x: number; y: number; angle: number } | undefined,
    x: number,
    y: number,
    angle: number,
  ): { x: number; y: number; angle: number } {
    if (!prev || this.renderAlpha >= 1) return { x, y, angle };
    // Respawning/recycled entities teleport: do not smear them across the map.
    if (Math.hypot(x - prev.x, y - prev.y) > 24) return { x, y, angle };
    return {
      x: lerp(prev.x, x, this.renderAlpha),
      y: lerp(prev.y, y, this.renderAlpha),
      angle: prev.angle + angleDelta(prev.angle, angle) * this.renderAlpha,
    };
  }

  private consumeEvents(): void {
    let deliveryEarned = 0;
    let deliveryBonus = 0;
    let hasDelivery = false;
    let wantedText: string | null = null;

    for (const impact of this.stepEvents.impacts) {
      if (impact.speed < 1.5) continue;
      this.effects.burst(impact.x, impact.y, impact.nx, impact.ny, impact.speed);
      this.gameCamera.shake(Math.min(16, 3 + impact.speed * 0.45));
      this.flashAlpha = Math.min(0.32, this.flashAlpha + impact.speed * 0.01);
      this.services.audio.impact(impact.speed);
    }

    for (const hit of this.stepEvents.hits) {
      this.effects.burst(hit.x, hit.y, 0, -1, 12);
      this.gameCamera.shake(4);
      this.flashAlpha = Math.min(0.22, this.flashAlpha + 0.16);
      this.services.audio.delivery(hit.style);
      deliveryEarned += hit.cash - hit.orderBonus;
      deliveryBonus += hit.orderBonus;
      hasDelivery = true;
      if (hit.heal > 0) {
        this.effects.healPulse(this.sim.player.x, this.sim.player.y);
      }
    }

    for (const miss of this.stepEvents.misses) {
      this.effects.burst(miss.x, miss.y, 0, -1, 5);
      this.services.audio.miss();
      this.showToast(this.services.i18n.t('hud.miss'), '#ff3b30');
    }

    for (const prop of this.stepEvents.propsBroken) {
      this.effects.propBreak(prop.key, prop.x, prop.y, prop.speed);
      this.gameCamera.shake(PROP_BREAK[prop.key]?.shake ?? 4);
      this.services.audio.propBreak(prop.key);
      this.flashAlpha = Math.min(0.16, this.flashAlpha + 0.05);
    }

    for (const pickup of this.stepEvents.pickups) {
      if (pickup.kind === 'heart') {
        this.effects.healPulse(pickup.x, pickup.y);
        this.services.audio.pickup('heart');
      } else if (pickup.kind === 'nitro') {
        this.effects.nitroPulse(pickup.x, pickup.y);
        this.services.audio.pickup('nitro');
        this.showToast(this.services.i18n.t('hud.nitroPickup'), '#77ffdd');
      } else {
        this.effects.burst(pickup.x, pickup.y, 0, -1, 7);
        this.services.audio.pickup('star');
        this.showToast(
          this.services.i18n.t('hud.starStart'),
          '#ffd9a0',
        );
      }
    }

    if (this.stepEvents.starResult === 'success') {
      this.services.audio.purchase();
      this.showToast(this.services.i18n.t('hud.starSuccess'), '#39ff88');
    } else if (this.stepEvents.starResult === 'fail') {
      this.services.audio.denied();
      this.showToast(this.services.i18n.t('hud.starFail'), '#ff3b30');
    }

    if (this.stepEvents.throwBlocked) {
      this.showToast(this.services.i18n.t('hud.noTarget'), '#ffd9a0');
    }

    // The wanted line appears only when this delivery raised the star level.
    if (this.stepEvents.starsChanged && this.stepEvents.starsDelta > 0) {
      this.services.audio.star();
      wantedText = this.services.i18n.t('hud.wanted', { stars: this.sim.stars });
    }

    if (hasDelivery) {
      this.showDeliveryToast(deliveryEarned, deliveryBonus, wantedText);
    } else if (wantedText) {
      this.showToast(wantedText, '#ff3b30');
    }

    if (this.stepEvents.runEnded) {
      this.onRunEnded(this.stepEvents.runEnded);
    }
  }

  private onRunEnded(reason: RunPhase): void {
    if (this.endTimer >= 0) return;

    // Gameplay is over even while the BUSTED sting and grayscale fade play out.
    this.services.lifecycle.stopGameplay();
    const key =
      reason === 'wrecked' ? 'hud.wrecked' : reason === 'busted' ? 'hud.busted' : 'hud.timeUp';
    const color = reason === 'timeup' ? '#ffd9a0' : '#ff3b30';

    showEndSting(this.services.i18n.t(key), color);
    this.flashAlpha = Math.max(this.flashAlpha, 0.18);

    // The same BUSTED sting plays for every end reason. Keep the game view on
    // screen until it finishes, fading to black-and-white meanwhile.
    const finishSeconds = this.services.audio.finish(reason);
    this.endTimer = Math.max(RUN.resultDelay, finishSeconds + 0.1);
    this.services.audio.fadeOutMusic(1.2);
    this.startFinishFade();
    this.services.audio.stopGameplayLoops();
  }

  /** Smoothly desaturates the gameplay view; menus start with a clean canvas. */
  private startFinishFade(): void {
    if (this.finishFadeStarted) return;
    this.finishFadeStarted = true;
    this.finishFadeProgress = 0;
    const canvas = this.game.canvas;
    if (canvas) canvas.style.filter = 'grayscale(0)';
  }

  private updateFinishFade(dt: number): void {
    if (!this.finishFadeStarted || this.finishFadeProgress >= 1) return;
    this.finishFadeProgress = Math.min(1, this.finishFadeProgress + dt / 1.8);
    const canvas = this.game.canvas;
    if (canvas) canvas.style.filter = `grayscale(${this.finishFadeProgress.toFixed(3)})`;
  }

  private updateTutorial(dt: number): void {
    if (!this.tutorial.isActive) {
      this.radioPressed = false;
      return;
    }

    this.tutorialStep = this.tutorial.update(
      {
        speed: this.lastSpeed,
        hasTarget: this.sim.delivery.target >= 0,
        deliveries: this.sim.stats.deliveries,
        handbrake: this.lastHandbrake,
        stars: this.sim.stars,
        radioPressed: this.radioPressed,
      },
      dt,
    );
    this.radioPressed = false;
    this.updateHint();
  }

  private updateLoops(throttle: number): void {
    const audio = this.services.audio;
    const running = this.sim.phase === 'running' && this.endTimer < 0;
    if (running && this.sim.nitroActive && !this.lastNitroActive) audio.nitro();
    this.lastNitroActive = this.sim.nitroActive;

    // The engine mix is speed-driven in km/h (idle below 35, boost above 120).
    audio.setEngine(this.lastSpeed * 3.6, throttle, running);
    // 0..1 by top speed: light slides stay on the small loop, hard high-speed
    // drifts bring in the big one.
    audio.setSkid(
      running && this.stepEvents.skidding,
      this.lastSpeed / Math.max(1, this.sim.spec.maxSpeed),
    );

    let nearest = Number.POSITIVE_INFINITY;
    let pan = 0;
    for (const cop of this.sim.police) {
      const distance = Math.hypot(cop.x - this.sim.player.x, cop.y - this.sim.player.y);
      if (distance < nearest) {
        nearest = distance;
        pan = Math.max(-1, Math.min(1, (cop.x - this.sim.player.x) / 40));
      }
    }
    const intensity = running ? Math.max(0, 1 - nearest / 140) : 0;
    audio.setSiren(intensity, pan);
  }



  private updateDistrict(): void {
    const next = districtAt(this.sim.player.x, this.sim.player.y);
    if (next === this.district) return;

    this.district = next;
    const def = districtDef(next);
    this.showToast(
      this.services.i18n.t(def.nameKey),
      `#${def.palette.accent.toString(16).padStart(6, '0')}`,
    );
  }

  private updateTimerTick(): void {
    if (this.sim.phase !== 'running' || this.sim.timer > 10) {
      this.lastTickSecond = -1;
      return;
    }

    const second = Math.ceil(this.sim.timer);
    if (second > 0 && second !== this.lastTickSecond) {
      this.lastTickSecond = second;
      // Last 10 seconds: only the countdown sample, no ticking.
      this.services.audio.countdown();
    }
  }

  private updateQuality(dt: number): void {
    if (!this.services.quality.adaptive) return;

    this.qualityAccumulator += dt;
    if (this.qualityAccumulator < QUALITY_SAMPLE_SECONDS) return;
    this.qualityAccumulator = 0;

    if (this.services.quality.sample(this.game.loop.actualFps)) {
      this.renderScaleApplied = this.services.quality.renderScale;
      applyRenderScale(this.game, this.renderScaleApplied);
    }
  }

  /** Advances the world clock and applies the sampled palette four times a second. */
  private updateDaylight(dt: number): void {
    if (this.todOverride) return;

    worldClock.update(dt);
    this.daylightAccumulator += dt;
    if (this.daylightAccumulator < 0.25) return;

    this.daylightAccumulator = 0;
    this.applyDaylight(sampleDaylight(worldClock.phase));
  }

  private applyDaylight(sample: DaylightSample): void {
    this.daylight = sample;
    this.cityView.setVariant(sample.variant);
    this.cityView.setGroundTint(sample.ground);
    this.cityView.setLights(sample.lights);
    this.entities.setLights(sample.lights);
    this.lightingRig?.update(sample.grade);
    this.nightOverlay.setAlpha(sample.darkness);
    this.radioClock?.setText(sample.clock);
  }

  private switchRadio(radio: RadioId): void {
    if (this.radioCooldown > 0) {
      this.services.audio.radioDenied();
      return;
    }
    if (!setRadio(this.sim, radio)) return;

    this.station = radio;
    this.radioPressed = true;
    this.services.save.update({ radio });
    this.services.audio.setStation(radio);
    this.services.audio.radioSwitch();
    this.applyRadioUi();
    this.radioCooldown = RADIO_SWITCH_COOLDOWN;
    this.updateRadioCooldown();

    const def = RADIO[radio];
    this.showToast(
      this.services.i18n.t('radio.nowPlaying', {
        station: this.services.i18n.t(def.nameKey),
        buff: this.services.i18n.t(def.buffKey),
      }),
      `#${def.tint.toString(16).padStart(6, '0')}`,
    );
  }

  private createIntro(): void {
    const sans = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    const mono = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    this.introBg = this.add.graphics();
    this.introTitle = this.add
      .text(0, 0, '', {
        fontFamily: sans,
        fontSize: '21px',
        fontStyle: 'bold',
        color: '#9df7ff',
      })
      .setOrigin(0.5, 0.5);

    this.introActions = INTRO_ROWS.map(() =>
      this.add
        .text(0, 0, '', {
          fontFamily: sans,
          fontSize: '16px',
          color: '#ffe9c4',
        })
        .setOrigin(0, 0.5),
    );
    this.introKeys = INTRO_ROWS.map(() =>
      this.add
        .text(0, 0, '', {
          fontFamily: mono,
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#39ff88',
        })
        .setOrigin(1, 0.5),
    );
    this.introHint = this.add
      .text(0, 0, '', {
        fontFamily: sans,
        fontSize: '13px',
        color: '#ffd9f0',
      })
      .setOrigin(0.5, 0.5);

    this.introPanel = this.add
      .container(0, 0, [
        this.introBg,
        this.introTitle,
        ...this.introActions,
        ...this.introKeys,
        this.introHint,
      ])
      .setDepth(LAYER.ui + 20)
      .setVisible(false);

    this.refreshIntroText();
  }

  private refreshIntroText(): void {
    const rows = this.hasTouch ? TOUCH_INTRO_ROWS : INTRO_ROWS;
    this.introTitle.setText(this.services.i18n.t('intro.title'));
    this.introHint.setText(this.services.i18n.t('intro.start'));
    for (let i = 0; i < rows.length; i++) {
      this.introActions[i]?.setText(this.services.i18n.t(rows[i]![0]));
      this.introKeys[i]?.setText(this.services.i18n.t(rows[i]![1]));
    }
  }

  private showIntro(): void {
    if (this.introVisible) return;
    this.introVisible = true;
    this.refreshIntroText();
    this.introPanel.setVisible(true);
    window.addEventListener('keydown', this.onIntroKey);
    window.addEventListener('pointerdown', this.onIntroPointer);
  }

  private readonly onIntroKey = (): void => {
    this.dismissIntro();
  };

  private readonly onIntroPointer = (): void => {
    this.dismissIntro();
  };

  /** Desktop-only click-to-throw on the right half; HUD taps are excluded. */
  private readonly onScenePointerDown = (
    pointer: Phaser.Input.Pointer,
    currentlyOver: Phaser.GameObjects.GameObject[],
  ): void => {
    if (this.hasTouch || pointer.wasTouch) return;
    if (!pointer.leftButtonDown()) return;
    if (currentlyOver.length > 0) return;
    if (pointer.x < this.scale.width * 0.5) return;
    this.controls.queueThrow();
  };

  private dismissIntro(): void {
    if (!this.introVisible) return;
    this.introVisible = false;
    this.introPanel.setVisible(false);
    this.controls.clearEdges();
    window.removeEventListener('keydown', this.onIntroKey);
    window.removeEventListener('pointerdown', this.onIntroPointer);
  }

  private createHud(): void {
    const mono = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    const digital = '"DSEG7", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    const sans = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';

    this.hpBg = this.add
      .rectangle(42, 18, 190, 14, 0x12081f, 0.78)
      .setOrigin(0, 0)
      .setDepth(LAYER.ui);
    this.hpBg.setStrokeStyle(1, 0xff5588, 0.55);

    this.hpFill = this.add
      .rectangle(45, 25, 184, 8, 0xff5588)
      .setOrigin(0, 0.5)
      .setDepth(LAYER.ui);

    this.hpIcon = this.add.graphics().setDepth(LAYER.ui + 1);
    this.drawHeartIcon(this.hpIcon);

    this.nitroBg = this.add
      .rectangle(42, 48, 190, 7, 0x061426, 0.85)
      .setOrigin(0, 0)
      .setDepth(LAYER.ui);
    this.nitroBg.setStrokeStyle(1, 0x77ffdd, 0.7);

    this.nitroFill = this.add
      .rectangle(44, 51, 186, 4, 0x77ffdd)
      .setOrigin(0, 0.5)
      .setDepth(LAYER.ui);

    this.nitroIcon = this.add.graphics().setDepth(LAYER.ui + 1);
    this.drawBoltIcon(this.nitroIcon);

    this.timerText = this.add
      .text(0, 0, '', {
        fontFamily: digital,
        fontSize: '42px',
        color: '#ffe9c4',
      })
      .setOrigin(0.5, 0)
      .setDepth(LAYER.ui);

    this.bonusBg = this.add
      .rectangle(0, 0, 220, 6, 0x12081f, 0.8)
      .setOrigin(0.5, 0.5)
      .setDepth(LAYER.ui)
      .setVisible(false);
    this.bonusBg.setStrokeStyle(1, 0xffd9a0, 0.6);

    this.bonusFill = this.add
      .rectangle(0, 0, 216, 3, 0xffd9a0)
      .setOrigin(0, 0.5)
      .setDepth(LAYER.ui)
      .setVisible(false);

    this.bonusLabel = this.add
      .text(0, 0, '', {
        fontFamily: mono,
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffd9a0',
      })
      .setOrigin(0, 0.5)
      .setDepth(LAYER.ui)
      .setVisible(false);

    this.starsText = this.add
      .text(0, 0, '', {
        fontFamily: sans,
        fontSize: '22px',
        color: '#ffd9a0',
      })
      .setOrigin(0.5, 0)
      .setDepth(LAYER.ui);

    this.cleanText = this.add
      .text(0, 0, '', {
        fontFamily: sans,
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#39ff88',
      })
      .setOrigin(0.5, 0)
      .setDepth(LAYER.ui)
      .setVisible(false);

    this.cashText = this.add
      .text(0, 0, '0', {
        fontFamily: digital,
        fontSize: '24px',
        color: '#39ff88',
      })
      .setOrigin(1, 0)
      .setDepth(LAYER.ui);

    this.cashSymbolText = this.add
      .text(0, 0, '$', {
        fontFamily: sans,
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#39ff88',
      })
      .setOrigin(1, 0)
      .setDepth(LAYER.ui);

    this.speedText = this.add
      .text(0, 0, '', {
        fontFamily: digital,
        fontSize: '30px',
        color: '#9df7ff',
      })
      .setOrigin(1, 1)
      .setDepth(LAYER.ui);

    this.speedUnitText = this.add
      .text(0, 0, '', {
        fontFamily: sans,
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#9df7ff',
      })
      .setOrigin(1, 1)
      .setDepth(LAYER.ui)
      .setAlpha(0.8);

    this.hintText = this.add
      .text(0, 0, '', {
        fontFamily: sans,
        fontSize: '14px',
        color: '#ffd9f0',
      })
      .setOrigin(0, 1)
      .setAlpha(0.72)
      .setDepth(LAYER.ui);

    this.toastText = this.add
      .text(0, 0, '', {
        fontFamily: sans,
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#39ff88',
        align: 'center',
        lineSpacing: 3,
      })
      .setOrigin(0.5)
      .setAlpha(0)
      .setDepth(LAYER.ui);

    this.deliveryEarned = this.add
      .text(0, 0, '', {
        fontFamily: mono,
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#39ff88',
      })
      .setOrigin(0, 0.5);
    this.deliveryBonus = this.add
      .text(0, 0, '', {
        fontFamily: mono,
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#00f0ff',
      })
      .setOrigin(0, 0.5);
    this.deliveryWanted = this.add
      .text(0, 0, '', {
        fontFamily: sans,
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ff3b30',
      })
      .setOrigin(0.5, 0);

    this.deliveryToast = this.add
      .container(0, 0, [this.deliveryEarned, this.deliveryBonus, this.deliveryWanted])
      .setDepth(LAYER.ui)
      .setAlpha(0);

    this.centerText = this.add
      .text(0, 0, '', {
        fontFamily: sans,
        fontSize: '54px',
        fontStyle: 'bold',
        color: '#ff3b30',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui)
      .setVisible(false);

    this.pauseText = this.add
      .text(0, 0, this.services.i18n.t('pause.title'), {
        fontFamily: sans,
        fontSize: '42px',
        fontStyle: 'bold',
        color: '#ff2a85',
      })
      .setOrigin(0.5)
      .setDepth(LAYER.ui)
      .setVisible(false);

    this.debugText = this.add
      .text(14, 84, '', {
        fontFamily: mono,
        fontSize: '12px',
        color: '#9df7ff',
        align: 'left',
        lineSpacing: 4,
        stroke: '#06030d',
        strokeThickness: 3,
      })
      .setOrigin(0, 0)
      .setDepth(LAYER.ui)
      .setVisible(this.debugEnabled);

    this.flashRect = this.add
      .rectangle(0, 0, 1, 1, 0xff2a85, 1)
      .setOrigin(0, 0)
      .setAlpha(0)
      .setDepth(LAYER.ui - 1);

    this.tintRect = this.add
      .rectangle(0, 0, 1, 1, 0x00f0ff, 1)
      .setOrigin(0, 0)
      .setAlpha(0)
      .setDepth(LAYER.ui - 2);
  }

  private drawHeartIcon(g: Phaser.GameObjects.Graphics): void {
    const shape: ReadonlyArray<readonly [number, number]> = [
      [0, 8],
      [-8, 0],
      [-8, -4],
      [-6, -7],
      [-3, -7],
      [0, -4],
      [3, -7],
      [6, -7],
      [8, -4],
      [8, 0],
    ];
    const points = (scale: number): Phaser.Geom.Point[] =>
      shape.map(([x, y]) => new Phaser.Geom.Point(x * scale, y * scale));

    g.fillStyle(0xff5588, 0.95);
    g.fillPoints(points(1), true);
    g.lineStyle(1, 0xffc2d4, 0.9);
    g.strokePoints(points(1), true);
    g.fillStyle(0xffe3ec, 0.55);
    g.fillCircle(-2.4, -3.2, 1.7);
  }

  private drawBoltIcon(g: Phaser.GameObjects.Graphics): void {
    const shape: ReadonlyArray<readonly [number, number]> = [
      [1, -9],
      [-5, 1],
      [-1, 1],
      [-3, 9],
      [5, -2],
      [1, -2],
    ];
    const points = (scale: number): Phaser.Geom.Point[] =>
      shape.map(([x, y]) => new Phaser.Geom.Point(x * scale, y * scale));

    g.fillStyle(0x77ffdd, 0.95);
    g.fillPoints(points(1), true);
    g.lineStyle(1, 0xd9fff7, 0.9);
    g.strokePoints(points(1), true);
    g.fillStyle(0xffffff, 0.5);
    g.fillCircle(-0.5, -3.5, 1.2);
  }

  private createRadioPanel(): void {
    const mono = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
    const sans = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';

    this.radioKeyLabels.length = 0;
    this.radioKeyZones.length = 0;
    this.radioBg = this.add.graphics();
    this.radioKeysGfx = this.add.graphics();
    this.radioEq = this.add.graphics();
    this.radioCooldownBar = this.add.graphics();

    this.radioBadge = this.add
      .text(27, 25, '1', {
        fontFamily: mono,
        fontSize: '17px',
        fontStyle: 'bold',
        color: '#9df7ff',
      })
      .setOrigin(0.5);

    this.radioName = this.add
      .text(50, 11, '', {
        fontFamily: mono,
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#ffdcf0',
      })
      .setOrigin(0, 0);

    this.radioBuff = this.add
      .text(50, 31, '', {
        fontFamily: sans,
        fontSize: '11px',
        color: '#9df7ff',
      })
      .setOrigin(0, 0);

    // Small car-clock in the top-right corner, fed by the world clock.
    this.radioClock = this.add
      .text(RADIO_PANEL_WIDTH - 12, 9, this.daylight.clock, {
        fontFamily: mono,
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#9df7ff',
      })
      .setOrigin(1, 0);

    const chipY = 48;
    const chipH = 24;
    const chipW = (RADIO_PANEL_WIDTH - 24 - 12) / 3;
    // Fingers are wider than the 24 px chip: grow the tap zone on touch.
    const chipPad = this.hasTouch ? 7 : 0;
    RADIO_IDS.forEach((id, index) => {
      const x = 12 + index * (chipW + 6);
      const label = this.add
        .text(x + chipW / 2, chipY + chipH / 2, String(id), {
          fontFamily: mono,
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#8a7aa8',
        })
        .setOrigin(0.5);
      this.radioKeyLabels.push(label);

      const zone = this.add
        .zone(x, chipY - chipPad, chipW, chipH + chipPad * 2)
        .setOrigin(0, 0)
        .setInteractive();
      zone.on('pointerdown', () => this.controls.queueRadio(id));
      this.radioKeyZones.push(zone);
    });

    this.radioPanel = this.add
      .container(0, 0, [
        this.radioBg,
        this.radioEq,
        this.radioKeysGfx,
        this.radioCooldownBar,
        this.radioBadge,
        this.radioName,
        this.radioBuff,
        this.radioClock,
        ...this.radioKeyLabels,
        ...this.radioKeyZones,
      ])
      .setDepth(LAYER.ui)
      .setSize(RADIO_PANEL_WIDTH, RADIO_PANEL_HEIGHT);

    if (this.hasTouch) {
      // Phones use the compact pill; the full panel stays hidden and is only
      // built so the shared radio state has the same set of objects.
      this.radioPanel.setVisible(false);
      for (const zone of this.radioKeyZones) zone.disableInteractive();
      this.touchRadio = new TouchRadio(this, () => {
        const next = this.station === 1 ? 2 : this.station === 2 ? 3 : 1;
        this.controls.queueRadio(next);
      });
    }
  }

  private applyRadioUi(): void {
    const def = RADIO[this.station];
    const css = `#${def.tint.toString(16).padStart(6, '0')}`;
    this.tintRect.setFillStyle(def.tint, 1).setAlpha(0.035);

    if (this.hasTouch) {
      this.touchRadio?.setStation(
        this.station,
        def.tint,
        this.services.i18n.t(def.nameKey),
      );
      return;
    }

    const bg = this.radioBg;
    bg.clear();
    bg.fillStyle(0x0a0512, 0.84);
    bg.fillRoundedRect(0, 0, RADIO_PANEL_WIDTH, RADIO_PANEL_HEIGHT, 12);
    bg.lineStyle(1.5, def.tint, 0.7);
    bg.strokeRoundedRect(0.5, 0.5, RADIO_PANEL_WIDTH - 1, RADIO_PANEL_HEIGHT - 1, 12);

    // Station number badge.
    bg.fillStyle(def.tint, 0.16);
    bg.fillRoundedRect(12, 10, 30, 30, 8);
    bg.lineStyle(1.5, def.tint, 0.9);
    bg.strokeRoundedRect(12, 10, 30, 30, 8);

    this.radioBadge.setText(String(this.station)).setColor(css);

    this.radioName.setText(this.services.i18n.t(def.nameKey));
    this.radioBuff.setText(this.services.i18n.t(def.buffKey)).setColor(css);
    this.radioClock?.setText(this.daylight.clock).setColor(css);
    this.updateRadioKeys();
    this.updateRadioEq();
  }

  private updateRadioKeys(): void {
    const g = this.radioKeysGfx;
    g.clear();

    const chipY = 48;
    const chipH = 24;
    const chipW = (RADIO_PANEL_WIDTH - 24 - 12) / 3;

    RADIO_IDS.forEach((id, index) => {
      const x = 12 + index * (chipW + 6);
      const tint = RADIO[id].tint;
      const active = this.station === id;
      const label = this.radioKeyLabels[index]!;

      if (active) {
        g.fillStyle(tint, 0.92);
        g.fillRoundedRect(x, chipY, chipW, chipH, 6);
        g.lineStyle(1.5, 0xffffff, 0.55);
        g.strokeRoundedRect(x + 0.5, chipY + 0.5, chipW - 1, chipH - 1, 6);
        label.setColor('#12081f').setAlpha(1);
      } else {
        g.fillStyle(0x12081f, 0.72);
        g.fillRoundedRect(x, chipY, chipW, chipH, 6);
        g.lineStyle(1, tint, 0.32);
        g.strokeRoundedRect(x + 0.5, chipY + 0.5, chipW - 1, chipH - 1, 6);
        label
          .setColor(`#${tint.toString(16).padStart(6, '0')}`)
          .setAlpha(0.62);
      }
    });
  }

  private updateRadioEq(): void {
    if (this.hasTouch) return;
    const def = RADIO[this.station];
    const eq = this.radioEq;
    eq.clear();

    for (let i = 0; i < 5; i++) {
      const wave = 0.5 + 0.5 * Math.sin(this.sim ? this.sim.time * (3.2 + i * 0.7) + i * 1.9 : i);
      const height = 5 + wave * 22;
      eq.fillStyle(def.tint, 0.9);
      eq.fillRect(RADIO_PANEL_WIDTH - 96 + i * 9, 41 - height, 5, height);
    }
  }

  /** Radio lockout bar; labels dim while it runs. */
  private updateRadioCooldown(): void {
    if (this.hasTouch) {
      this.touchRadio?.setCooldown(this.radioCooldown, RADIO_SWITCH_COOLDOWN);
      return;
    }

    const g = this.radioCooldownBar;
    g.clear();
    if (this.radioCooldown <= 0) return;

    const progress = 1 - this.radioCooldown / RADIO_SWITCH_COOLDOWN;
    const x = 12;
    const y = 72.5;
    const width = RADIO_PANEL_WIDTH - 24;
    const height = 3.5;
    g.fillStyle(0x05030a, 0.9);
    g.fillRect(x, y, width, height);
    g.fillStyle(RADIO[this.station].tint, 1);
    g.fillRect(x, y, Math.max(1, width * progress), height);

    RADIO_IDS.forEach((id, index) => {
      const label = this.radioKeyLabels[index];
      if (!label) return;
      const base = this.station === id ? 1 : 0.62;
      label.setAlpha(base * 0.45);
    });
  }

  private createTouchControls(): void {
    if (!this.hasTouch) return;

    this.touch = new TouchControls(this, this.controls, () => {
      if (!this.introVisible && !this.finished) this.openPause();
    }, this.services.i18n.t('hud.throw'));
  }

  /** Live language switch: only text created once needs an explicit refresh. */
  private applyLanguage(): void {
    this.pauseText.setText(this.services.i18n.t('pause.title'));
    this.refreshIntroText();
    this.updateHint();
    this.applyRadioUi();
    this.touch?.setThrowLabel(this.services.i18n.t('hud.throw'));
  }

  private updateHud(dt: number): void {
    const sim = this.sim;
    const hp = Math.max(0, Math.min(100, (sim.player.hp / sim.spec.hp) * 100));
    this.hpFill.setScale((hp / 100) * this.hudScale, this.hudScale);
    this.hpFill.setFillStyle(hp > 55 ? 0xff5588 : hp > 25 ? 0xff8fab : 0xff2a44);

    const nitro = Math.max(0, Math.min(1, sim.nitro));
    this.nitroFill.setScale(nitro * this.hudScale, this.hudScale);
    this.nitroFill.setFillStyle(sim.nitroActive ? 0xd9fff7 : 0x77ffdd);
    this.nitroFill.setAlpha(sim.nitroActive ? 0.85 + 0.15 * Math.sin(sim.time * 30) : 1);
    this.nitroBg.setStrokeStyle(1, sim.nitroActive ? 0xd9fff7 : 0x77ffdd, sim.nitroActive ? 0.95 : 0.7);

    this.timerText.setText(formatTime(sim.timer));
    const urgent = sim.timer <= 10;
    if (urgent !== this.timerUrgent) {
      this.timerUrgent = urgent;
      this.timerText.setColor(urgent ? '#ff3b30' : '#ffe9c4');
    }
    this.timerText.setScale(urgent ? 1 + 0.07 * Math.sin(sim.time * 12) : 1);

    const stars = Math.max(0, Math.min(6, sim.stars));
    this.starsText.setText('★'.repeat(stars) + '☆'.repeat(6 - stars));
    this.starsText.setColor(stars > 0 ? '#ffd9a0' : '#5a4b76');

    const bonusRatio = Math.min(1, sim.bonusTimer / SCORING.orderBonusWindow);
    const bonusVisible = sim.bonusTimer > 0;
    this.bonusBg.setVisible(bonusVisible);
    this.bonusFill.setVisible(bonusVisible);
    const multiplierVisible = bonusVisible && sim.bonusMultiplier > 0;
    this.bonusLabel.setVisible(multiplierVisible);
    if (bonusVisible) {
      this.bonusFill.setScale(bonusRatio * this.hudScale, this.hudScale);
      this.bonusFill.setFillStyle(bonusRatio > 0.35 ? 0xffd9a0 : 0xff7b00);
    }
    if (multiplierVisible) {
      this.bonusLabel.setText(`×${this.formatBonusMultiplier(sim.bonusMultiplier)}`);
    }

    if (sim.starChallenge) {
      this.cleanText.setText(
        this.services.i18n.t('hud.clean', {
          seconds: Math.max(1, Math.ceil(sim.starChallenge.timer)),
        }),
      );
      this.cleanText.setVisible(true);
    } else {
      this.cleanText.setVisible(false);
    }

    this.cashText.setText(String(sim.cash));
    this.cashSymbolText.setPosition(
      this.cashText.x - this.cashText.displayWidth - 2 * this.hudScale,
      this.cashText.y + 2 * this.hudScale,
    );

    const kmh = Math.max(0, Math.round(this.lastSpeed * 3.6));
    this.speedText.setText(String(kmh).padStart(3, '0'));
    this.speedUnitText.setText(this.services.i18n.t('hud.speedUnit'));
    this.speedUnitText.setPosition(
      this.hasTouch
        ? this.speedText.x + this.speedText.displayWidth + 4 * this.hudScale
        : this.speedText.x - this.speedText.displayWidth - 4 * this.hudScale,
      this.speedText.y,
    );

    this.updateHint();
    this.updateToast(dt);
    this.updateRadioEq();

    this.flashAlpha = Math.max(0, this.flashAlpha - dt * 1.8);
    this.flashRect.setAlpha(this.flashAlpha);
  }

  private updateHint(): void {
    const sim = this.sim;
    const compact = this.scale.height / Math.max(0.01, this.hudScale) < 560;
    const baseSize = Math.round((compact ? 12 : 14) * this.hudScale);
    const tutorialSize = Math.round((compact ? 15 : 19) * this.hudScale);

    if (this.hasTouch) {
      // Keyboard hints are noise on a phone; only tutorial prompts stay.
      const active = this.tutorial.isActive && this.tutorialStep !== 'done';
      this.hintText.setVisible(active);
      if (!active) return;
      this.hintText.setFontSize(tutorialSize);
      this.hintText.setColor('#ffe9c4');
      this.hintText.setAlpha(0.95);
      this.hintText.setText(this.services.i18n.t(`tutorial.touch.${this.tutorialStep}`));
      return;
    }
    this.hintText.setVisible(true);

    if (this.tutorial.isActive && this.tutorialStep !== 'done') {
      this.hintText.setFontSize(tutorialSize);
      this.hintText.setColor('#ffe9c4');
      this.hintText.setAlpha(0.95);
      this.hintText.setText(this.services.i18n.t(`tutorial.${this.tutorialStep}`));
      return;
    }

    this.hintText.setFontSize(baseSize);
    this.hintText.setColor('#ffd9f0');

    if (this.services.save.value.tutorialDone) {
      this.hintText.setText(this.services.i18n.t('game.hint'));
      this.hintText.setAlpha(0.45);
      return;
    }

    this.hintText.setAlpha(0.8);
    if (sim.stats.deliveries === 0) {
      this.hintText.setText(
        this.services.i18n.t(this.lastSpeed > 8 ? 'hint.throw' : 'hint.drive'),
      );
    } else if (sim.stats.deliveries < 3) {
      this.hintText.setText(this.services.i18n.t('hint.drift'));
    } else {
      this.hintText.setText(this.services.i18n.t('game.hint'));
      this.hintText.setAlpha(0.4);
    }
  }

  private updateToast(dt: number): void {
    this.toastTimer = Math.max(0, this.toastTimer - dt);
    const alpha = Math.min(1, this.toastTimer * 2.2);
    if (this.toastMode === 'delivery') {
      this.deliveryToast.setAlpha(alpha);
    } else {
      this.toastText.setAlpha(alpha);
    }
  }

  private showToast(text: string, color: string): void {
    this.toastMode = 'generic';
    this.deliveryToast.setAlpha(0);
    const compact = this.scale.height / Math.max(0.01, this.hudScale) < 560;
    const base = text.includes('\n') ? (compact ? 20 : 24) : compact ? 22 : 28;
    this.toastText.setFontSize(Math.round(base * this.hudScale));
    this.toastText.setText(text);
    this.toastText.setColor(color);
    this.toastText.setAlpha(1);
    this.toastTimer = 1.2;
  }

  private showDeliveryToast(
    earned: number,
    bonus: number,
    wanted: string | null,
  ): void {
    this.toastMode = 'delivery';
    this.toastText.setAlpha(0);
    this.deliveryEarned.setText(this.services.i18n.t('hud.earned', { cash: earned }));
    this.deliveryBonus.setText(this.services.i18n.t('hud.bonus', { cash: bonus }));
    // Hide the bonus row when there is no order bonus (first delivery).
    this.deliveryBonus.setVisible(bonus > 0);
    this.deliveryWanted.setText(wanted ?? '').setVisible(Boolean(wanted));
    this.layoutDeliveryToast();
    this.deliveryToast.setAlpha(1);
    this.toastTimer = wanted ? 2.2 : 1.7;
  }

  private formatBonusMultiplier(value: number): string {
    if (value === 0) return '0';
    return Number.isInteger(value) ? value.toFixed(1) : String(value);
  }

  private layoutDeliveryToast(): void {
    const gap = 20 * this.hudScale;
    const compact = this.scale.height / Math.max(0.01, this.hudScale) < 560;
    const bonusWidth = this.deliveryBonus.visible ? gap + this.deliveryBonus.width : 0;
    const total = this.deliveryEarned.width + bonusWidth;
    // Payoff row first, then the wanted line slightly lower and larger.
    const wantedY = this.deliveryWanted.visible ? (compact ? 36 : 48) * this.hudScale : 0;
    this.deliveryEarned.setPosition(-total / 2, 0);
    this.deliveryBonus.setPosition(-total / 2 + this.deliveryEarned.width + gap, 0);
    this.deliveryWanted.setPosition(0, wantedY);
  }

  private refreshDebug(zoom: number): void {
    const sim = this.sim;
    const player = sim.player;
    const fps = Math.round(this.game.loop.actualFps);
    const frameMs = this.game.loop.delta.toFixed(1);

    // Building type census: the short key plus how many were generated.
    const buildingCounts = new Map<string, number>();
    for (const building of sim.city.buildings) {
      const name = building.key.startsWith('lm.')
        ? `lm ${building.key.split('.').pop()!}`
        : building.key.split('.').pop()!;
      buildingCounts.set(name, (buildingCounts.get(name) ?? 0) + 1);
    }
    const buildingEntries = [...buildingCounts.entries()].sort(
      (a, b) => b[1] - a[1] || a[0].localeCompare(b[0]),
    );
    const buildingLines: string[] = [];
    let chunk = '';
    for (const [name, count] of buildingEntries) {
      const part = `${name} ${count}`;
      if (!chunk) chunk = part;
      else if (chunk.length + part.length + 3 <= 84) chunk += ` · ${part}`;
      else {
        buildingLines.push(chunk);
        chunk = part;
      }
    }
    if (chunk) buildingLines.push(chunk);

    this.debugText.setText(
      [
        `CAR  x ${player.x.toFixed(1)}  y ${player.y.toFixed(1)}  ∠ ${Math.round((player.angle * 180) / Math.PI)}°`,
        `FPS ${fps} · ${frameMs} ms`,
        `draw calls ${this.lastDrawCalls}`,
        `visible ${this.cityView.visibleCount} · sprites ${this.cityView.spriteCount}`,
        `bld types ${buildingEntries.length} · city ${sim.city.buildings.length}`,
        ...buildingLines,
        `colliders ${sim.city.colliders.count} · targets ${sim.city.targets.length}`,
        `traffic ${sim.traffic.length} · police ${sim.police.length} · pkgs ${sim.delivery.packages.length} · pickups ${sim.pickups.length}`,
        `zoom ${zoom.toFixed(1)} · step ${this.lastStepMs.toFixed(2)} ms`,
        `speed ${this.lastSpeed.toFixed(1)} m/s`,
        `hp ${Math.round(player.hp)} · heat ${Math.round(sim.heat)} · ${sim.stars}★ · ${sim.phase}`,
        `cash ${sim.cash} · combo ${sim.combo} · delivered ${sim.stats.deliveries}`,
        `radio ${sim.radio} · district ${this.district} · ${this.daylight.label} · rs ${this.renderScaleApplied.toFixed(2)}`,
      ].join('\n'),
    );
  }

  private finishRun(): void {
    if (this.finished) return;
    this.finished = true;

    const save = this.services.save;
    const current = save.value;
    const session = this.runSession;
    const delta = Math.max(0, this.sim.cash - session.bankedCash);
    const record = this.sim.cash > current.best.cash;
    const wallet = current.cash + delta;
    const firstEnd = !session.endedOnce;

    save.update({
      cash: wallet,
      best: {
        cash: Math.max(current.best.cash, this.sim.cash),
        deliveries: Math.max(current.best.deliveries, this.sim.stats.deliveries),
        combo: Math.max(current.best.combo, this.sim.stats.bestCombo),
      },
      runs: current.runs + (firstEnd ? 1 : 0),
      tutorialDone: true,
    });
    session.bankedCash = this.sim.cash;
    session.endedOnce = true;
    void save.flush();
    void this.services.leaderboard.submit(Math.max(current.best.cash, this.sim.cash));

    const result: RunResult = {
      reason: this.sim.phase,
      cash: this.sim.cash,
      deliveries: this.sim.stats.deliveries,
      bestCombo: this.sim.stats.bestCombo,
      distance: this.sim.stats.distance,
      duration: this.sim.time,
      style: this.sim.stats.styleDeliveries,
      stars: this.sim.stats.maxStars,
      record,
      wallet,
    };

    this.scene.start('Result', result);
  }

  private patchDrawCounter(): void {
    const renderer = this.game.renderer;
    if (!(renderer instanceof Phaser.Renderer.WebGL.WebGLRenderer)) return;

    const gl = renderer.gl;
    const originalElements = gl.drawElements.bind(gl);
    const originalArrays = gl.drawArrays.bind(gl);

    gl.drawElements = (mode, count, type, offset) => {
      this.frameDrawCalls++;
      originalElements(mode, count, type, offset);
    };
    gl.drawArrays = (mode, first, count) => {
      this.frameDrawCalls++;
      originalArrays(mode, first, count);
    };

    this.restoreDrawCounter = () => {
      gl.drawElements = originalElements;
      gl.drawArrays = originalArrays;
    };
  }

  private readonly layout = (): void => {
    const { width, height } = this.scale;
    this.nightOverlay.setSize(width, height);
    const baseScale = uiScale(width, height);
    const rs = Math.max(0.01, this.renderScaleApplied);
    // On touch devices the HUD is sized in CSS-like units: without this the
    // whole HUD shrinks by 1/DPR while the neon pads stay full-size.
    const s = this.hasTouch ? Math.max(baseScale, Math.min(1.3, rs)) : baseScale;
    this.hudScale = s;

    const compact = height / s < 560;
    const margin = 16 * s;
    // Banner height is reported in CSS pixels; the backbuffer may be scaled.
    const banner = this.bannerHeight * this.renderScaleApplied;

    // Safe-area insets (notch, rounded corners, home indicator). The banner
    // and the home indicator share the same bottom strip, so reserve the
    // larger of the two instead of stacking them.
    const safeCss = this.safeOverride ?? readSafeArea();
    const insetL = safeCss.left * rs;
    const insetR = safeCss.right * rs;
    const insetT = safeCss.top * rs;
    const insetB = safeCss.bottom * rs;
    const left = insetL;
    const right = width - insetR;
    const top = insetT;
    const bottom = height - Math.max(banner, insetB);
    const centerX = (left + right) / 2;
    // Phones below 700 CSS px get shorter bars and smaller top typography.
    const narrow = width / rs < 700;
    // The touch HUD puts a pause button in the top-left corner. The offset
    // accounts for the pause being sized with the CSS-like touch scale.
    const hpOffset = this.hasTouch ? 58 : 0;

    const barWidth = narrow ? 140 : 190;
    this.hpBg.setSize(barWidth, 14).setScale(s);
    this.hpBg.setPosition(left + (42 + hpOffset) * s, top + 18 * s);
    this.hpFill.setSize(barWidth - 6, 8);
    this.hpFill.setPosition(left + (45 + hpOffset) * s, top + 25 * s);
    this.hpIcon
      .setScale(s * 1.15)
      .setPosition(left + (25 + hpOffset) * s, top + 25 * s);
    this.nitroBg.setSize(barWidth, 7).setScale(s);
    this.nitroBg.setPosition(left + (42 + hpOffset) * s, top + 48 * s);
    this.nitroFill.setSize(barWidth - 4, 4);
    this.nitroFill.setPosition(left + (44 + hpOffset) * s, top + 51 * s);
    this.nitroIcon
      .setScale(s * 1.15)
      .setPosition(left + (25 + hpOffset) * s, top + 51.5 * s);

    this.timerText.setFontSize(Math.round((compact ? (narrow ? 24 : 30) : 42) * s));
    this.timerText.setPosition(centerX, top + (compact ? 10 : 12) * s);

    const bonusWidth = narrow ? 180 : 220;
    const bonusY = top + (compact ? 54 : 66) * s;
    this.bonusBg.setSize(bonusWidth, 6).setScale(s).setPosition(centerX, bonusY);
    this.bonusFill.setSize(bonusWidth - 4, 3);
    this.bonusFill.setPosition(centerX - (bonusWidth / 2 - 2) * s, bonusY);
    this.bonusLabel.setFontSize(Math.round((compact ? (narrow ? 9 : 10) : 12) * s));
    this.bonusLabel.setPosition(centerX + (bonusWidth / 2 + 4) * s, bonusY);

    const starsY = bonusY + (compact ? 24 : 28) * s;
    this.starsText.setFontSize(Math.round((compact ? (narrow ? 16 : 18) : 22) * s));
    this.starsText.setPosition(centerX, starsY);

    this.cleanText.setFontSize(Math.round((compact ? (narrow ? 11 : 12) : 14) * s));
    this.cleanText.setPosition(centerX, starsY + (compact ? 24 : 28) * s);

    this.cashText.setFontSize(Math.round((compact ? (narrow ? 18 : 20) : 24) * s));
    this.cashText.setPosition(right - margin, top + (compact ? 12 : 14) * s);
    this.cashSymbolText.setFontSize(Math.round((compact ? (narrow ? 13 : 14) : 16) * s));
    this.cashSymbolText.setPosition(right - margin, top + (compact ? 14 : 16) * s);

    this.speedText.setFontSize(Math.round((compact ? (narrow ? 22 : 24) : 30) * s));
    this.speedUnitText.setFontSize(Math.round((compact ? 11 : 12) * s));
    if (this.hasTouch) {
      this.speedText.setOrigin(0, 1);
      this.speedUnitText.setOrigin(0, 1);
    } else {
      this.speedText.setOrigin(1, 1);
      this.speedUnitText.setOrigin(1, 1);
    }

    this.hintText.setFontSize(Math.round((compact ? (narrow ? 11 : 12) : 14) * s));
    if (this.hasTouch) {
      this.hintText.setOrigin(0.5, 1);
    } else {
      this.hintText.setOrigin(0, 1);
      this.hintText.setPosition(left + margin, bottom - margin);
    }
    this.toastText.setFontSize(Math.round((compact ? (narrow ? 20 : 22) : 28) * s));
    this.toastText.setPosition(centerX, height * (compact ? 0.24 : 0.28));
    this.deliveryEarned.setFontSize(Math.round((compact ? (narrow ? 15 : 17) : 22) * s));
    this.deliveryBonus.setFontSize(Math.round((compact ? (narrow ? 15 : 17) : 22) * s));
    this.deliveryWanted.setFontSize(Math.round((compact ? (narrow ? 14 : 16) : 20) * s));
    this.deliveryToast.setPosition(centerX, height * (compact ? 0.24 : 0.28));
    this.layoutDeliveryToast();
    this.centerText.setFontSize(Math.round((compact ? 38 : 54) * s));
    this.centerText.setPosition(width / 2, height / 2);
    this.pauseText.setFontSize(Math.round(42 * s));
    this.pauseText.setPosition(width / 2, height / 2);

    this.debugText.setPosition(left + 14 * s, top + (compact ? 72 : 84) * s);
    this.debugText.setFontSize(Math.round(12 * s));

    this.minimap.layout(width, height, s, compact, insetR, insetT);
    this.radioPanel.setScale(s);

    if (this.touch) {
      // Touch pads are sized in CSS-like units: when the backbuffer is larger
      // than the viewport (high-DPI phones), use the render scale so a 36 px
      // pause button stays 36 CSS px instead of shrinking.
      const touchScale = Math.max(s, this.renderScaleApplied);
      const radioY = bottom - 16 * s - TouchRadio.HEIGHT * s;
      const speedX = left + margin + TouchRadio.WIDTH * s + 18 * s;
      this.touchRadio?.layout(left + margin, radioY, s);

      this.speedText.setPosition(speedX, bottom - 18 * s);
      this.speedUnitText.setPosition(speedX, bottom - 18 * s);

      const touchInfo = this.touch.layout({
        left,
        right,
        top,
        bottom,
        wheelBottom: radioY - 12 * touchScale,
        scale: touchScale,
        minimapLeft: this.minimap.left,
        minimapBottom: this.minimap.bottom,
      });

      // Tutorial hint sits above the THROW button, clear of the top HUD.
      this.hintText.setPosition(centerX, touchInfo.throwTop - 10 * s);
    } else {
      this.radioPanel.setPosition(left + margin, bottom - margin - 30 * s - RADIO_PANEL_HEIGHT * s);
      this.speedText.setPosition(right - margin, bottom - margin);
      this.speedUnitText.setPosition(right - margin, bottom - margin);
    }

    const introWidth = compact ? 470 : 560;
    const introHeight = compact ? 330 : 360;
    const headerHeight = 56;
    const rowGap = compact ? 34 : 38;
    const rowStart = -introHeight / 2 + (compact ? 76 : 82);

    this.introBg.clear();
    this.introBg.fillStyle(0x0a0512, 0.9);
    this.introBg.fillRoundedRect(-introWidth / 2, -introHeight / 2, introWidth, introHeight, 18);
    this.introBg.fillStyle(0x12081f, 0.96);
    this.introBg.fillRoundedRect(
      -introWidth / 2,
      -introHeight / 2,
      introWidth,
      headerHeight,
      { tl: 18, tr: 18, bl: 0, br: 0 },
    );
    this.introBg.lineStyle(1, 0x00f0ff, 0.55);
    this.introBg.strokeRoundedRect(-introWidth / 2, -introHeight / 2, introWidth, introHeight, 18);
    this.introBg.lineStyle(1, 0x00f0ff, 0.28);
    this.introBg.lineBetween(
      -introWidth / 2 + 12,
      -introHeight / 2 + headerHeight,
      introWidth / 2 - 12,
      -introHeight / 2 + headerHeight,
    );

    for (let i = 0; i < INTRO_ROWS.length; i++) {
      const y = rowStart + i * rowGap;
      if (i % 2 === 0) {
        this.introBg.fillStyle(0xffffff, 0.035);
        this.introBg.fillRect(-introWidth / 2 + 10, y - rowGap / 2 + 2, introWidth - 20, rowGap - 4);
      }
      if (i > 0) {
        this.introBg.lineStyle(1, 0xffffff, 0.07);
        this.introBg.lineBetween(
          -introWidth / 2 + 20,
          y - rowGap / 2,
          introWidth / 2 - 20,
          y - rowGap / 2,
        );
      }
      this.introActions[i]?.setPosition(-introWidth / 2 + 28, y);
      this.introKeys[i]?.setPosition(introWidth / 2 - 28, y);
    }

    this.introTitle.setPosition(0, -introHeight / 2 + headerHeight / 2 + 1);
    this.introHint.setPosition(0, introHeight / 2 - 24);
    // Short phones: shrink the tutorial panel so it never exceeds the screen.
    const introScale = Math.min(s, (height - 20) / introHeight);
    this.introPanel.setScale(introScale).setPosition(width / 2, height / 2);

    this.flashRect.setDisplaySize(width, height);
    this.tintRect.setDisplaySize(width, height);
  };

  /**
   * Keeps the backbuffer aspect equal to the real viewport. Phaser refreshes
   * `parentSize` only on the next game step, so resizing from the DOM event
   * alone used to apply the previous size and stretch everything.
   */
  private readonly onWindowResize = (): void => {
    this.syncViewport();
  };

  private readonly onViewportChange = (): void => {
    this.syncViewport();
  };

  private observeViewport(): void {
    const element = this.game.canvas?.parentElement;
    if (!element || typeof ResizeObserver === 'undefined') return;
    this.resizeObserver = new ResizeObserver(this.onViewportChange);
    this.resizeObserver.observe(element);
  }

  private syncViewport(): void {
    const viewport = measureViewport(this.game);
    if (!viewport) return;

    const same =
      Math.abs(viewport.width - this.viewportSize.width) < 1 &&
      Math.abs(viewport.height - this.viewportSize.height) < 1;
    if (same) return;

    this.viewportSize = viewport;
    applyRenderScale(this.game, this.renderScaleApplied);
    this.layout();
  }

  private readonly onPlatformPause = (): void => {
    this.platformSuspended = true;
    this.suspended = true;
    this.touch?.releaseAll();
    this.services.audio.stopGameplayLoops();
    if (!this.pausedByUser) this.pauseText.setVisible(true);
  };

  private readonly onPlatformResume = (): void => {
    this.platformSuspended = false;
    this.suspended = this.portraitBlocked;
    this.pauseText.setVisible(false);
    if (!this.suspended && !this.pausedByUser && !this.finished) {
      this.services.lifecycle.startGameplay();
    }
  };

  /**
   * Landscape-only game: while a coarse-pointer device is held in portrait the
   * CSS overlay covers the game; freeze the run so the timer does not drain.
   */
  private readonly onOrientationChange = (): void => {
    if (!hasCoarsePointer()) return;
    const portrait = window.matchMedia('(orientation: portrait)').matches;

    if (portrait && !this.portraitBlocked) {
      this.portraitBlocked = true;
      this.suspended = true;
      this.touch?.releaseAll();
      this.controls.clearQueues();
      this.services.audio.stopGameplayLoops();
    } else if (!portrait && this.portraitBlocked) {
      this.portraitBlocked = false;
      this.suspended = this.platformSuspended;
      if (!this.suspended && !this.pausedByUser && !this.finished && !this.introVisible) {
        this.services.lifecycle.startGameplay();
      }
    }
  };

  private openPause(): void {
    if (this.pausedByUser || this.finished || this.endTimer >= 0) return;

    this.pausedByUser = true;
    this.touch?.releaseAll();
    this.controls.clearQueues();
    this.controls.setSuspended(true);
    this.services.lifecycle.stopGameplay();
    this.services.lifecycle.muteFor('pause');
    this.services.audio.stopGameplayLoops();
    this.scene.launch('Pause', { cash: this.sim.cash, timer: this.sim.timer });
    this.scene.bringToTop('Pause');
    this.scene.pause();
  }

  /** Called by PauseScene after the overlay closes. */
  resumeFromPause(): void {
    if (!this.pausedByUser) return;
    this.pausedByUser = false;
    this.controls.setSuspended(false);
    this.controls.clearQueues();
    this.justResumed = true;
    this.applyQualityVisuals();
    this.services.lifecycle.unmuteFor('pause');
    this.scene.resume();
    if (!this.suspended && !this.finished) this.services.lifecycle.startGameplay();
  }

  /** Quality can be changed from the pause menu; apply it on the way back. */
  private applyQualityVisuals(): void {
    const next = this.services.quality.current;
    if (next === this.quality) return;

    this.quality = next;
    this.cityView.setQuality(next);
    this.entities.setShadowsEnabled(next === 'high');
    this.effects.setQuality(next);
    this.targetView.setQuality(next);
    this.lightingRig?.setQuality(next);
    this.renderScaleApplied = this.services.quality.renderScale;
    applyRenderScale(this.game, this.renderScaleApplied);
  }

  private readonly onShutdown = (): void => {
    this.introVisible = false;
    window.removeEventListener('keydown', this.onIntroKey);
    window.removeEventListener('pointerdown', this.onIntroPointer);
    this.input.off(Phaser.Input.Events.POINTER_DOWN, this.onScenePointerDown);
    this.touch?.destroy();
    this.touch = null;
    this.touchRadio?.destroy();
    this.touchRadio = null;
    this.controls.detach();
    this.services.lifecycle.events.off('pause', this.onPlatformPause);    this.services.lifecycle.events.off('resume', this.onPlatformResume);
    this.unsubscribeI18n?.();
    this.unsubscribeI18n = null;
    this.pausedByUser = false;
    this.suspended = false;
    this.services.lifecycle.unmuteFor('pause');
    this.services.lifecycle.stopGameplay();
    this.services.audio.stopGameplayLoops();
    this.scale.off(Phaser.Scale.Events.RESIZE, this.layout);
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('orientationchange', this.onOrientationChange);
    window.removeEventListener('resize', this.onOrientationChange);
    window.visualViewport?.removeEventListener('resize', this.onViewportChange);
    this.resizeObserver?.disconnect();
    this.resizeObserver = null;
    this.viewportSize = { width: 0, height: 0 };
    this.viewportCheckMs = 0;
    this.portraitBlocked = false;
    this.platformSuspended = false;
    this.finishFadeStarted = false;
    this.finishFadeProgress = 0;
    hideEndSting();
    const canvas = this.game.canvas;
    if (canvas) {
      canvas.style.transition = 'none';
      canvas.style.filter = '';
    }
    applyRenderScale(this.game, 1);
    this.lightingRig?.destroy();
    this.lightingRig = null;
    worldClock.flush();
    this.entities.clear();
    this.effects.clear();
    this.targetView.clear();
    this.minimap.clear();
    this.restoreDrawCounter?.();
    this.restoreDrawCounter = null;
  };
}

import type { Scene } from '@babylonjs/core/scene';

import { AudioEngine } from '@/audio/AudioEngine';
import { MenuSounds } from '@/audio/MenuSounds';
import { MENU_THEME, Music } from '@/audio/Music';
import { createSector, isEndless } from '@/chapters/endless/sector';
import { CHAPTERS, findMission, settle } from '@/campaign/campaign';
import type { MissionOutcome } from '@/campaign/campaign';
import { isEndlessOpen, settleEndless } from '@/campaign/endless';
import { createSave, exportSave, importSave, loadSave, storeSave } from '@/campaign/save';
import type { SaveData } from '@/campaign/save';
import { buyItem, equipItem, hasAffordable } from '@/campaign/shop';
import { SHIP_PARTS } from '@/contracts/parts';
import type { PartState, ShipPartId } from '@/contracts/parts';
import { InputController } from '@/core/InputController';
import { EndlessRun } from '@/gameplay/endless/EndlessRun';
import type { Mission, MissionChoice, MissionDef } from '@/gameplay/Mission';
import { AMMO_IDS, buyUpgrade, HULLS, PRIMARY_IDS, SECONDARY_IDS } from '@/gameplay/progression';
import type { Hangar } from '@/gameplay/progression';
import { upgradeCap } from '@/campaign/campaign';
import type { Page, PageContext } from '@/scenes/Page';
import {
  BoonScreen,
  BriefingScreen,
  CreditsScreen,
  DifficultyScreen,
  EndlessOverScreen,
  EndlessScreen,
  GameOverScreen,
  loadKeyboardLayout,
  LoadingScreen,
  PauseScreen,
  preloadPictures,
  ResultScreen,
  setHintSource,
  setLanguage,
  SettingsScreen,
  StarMapScreen,
  t,
  TitleScreen,
  Toast,
  UiHost,
  WorkshopScreen,
} from '@/ui';
import type { GameSettings, Screen, ShopTarget } from '@/ui';

import { causeOf, easierAfter, tipFor } from './defeat';
import { FrameGovernor } from './FrameGovernor';
import { loadLessons, storeLessons } from './lessons';
import {
  briefingView,
  endlessOverView,
  endlessView,
  missionView,
  nextMission,
  STAR_GOALS,
  starMapView,
  systemId,
  workshopView,
} from './menuViews';
import { MissionScene } from './MissionScene';
import { loadSettings, storeSettings } from './settings';
import { WorkshopScene } from './WorkshopScene';

const VERSION = '1.0';
/** Pixels per second at which the right stick scrolls through a list. */
const SCROLL_SPEED = 900;

/** The game from the first screen to the last: menus, missions, saving and settings. */
export class GameApp implements Page {
  private readonly ui: UiHost;
  private readonly menuSounds: MenuSounds;
  private readonly toast: Toast;
  private readonly input: InputController;
  private readonly governor: FrameGovernor;
  private settings: GameSettings;
  private save: SaveData;
  /** Controls that were explained already. */
  private readonly lessons = loadLessons();
  /** Defeats in a row, by mission. */
  private readonly losses = new Map<string, number>();
  private hasWarnedAboutStorage = false;
  /** A campaign exists, even if nothing was won in it yet. */
  private hasCampaign: boolean;
  private isResuming = false;
  private isGraphicsLost = false;
  private audio: AudioEngine | null = null;
  private music: Music | null = null;
  private mission: MissionScene | null = null;
  private workshop: WorkshopScreen | null = null;
  private isLoading = false;
  /** The run through the endless mode that is under way. */
  private run: EndlessRun | null = null;
  private readonly cleanup = new AbortController();

  private constructor(
    private readonly context: PageContext,
    private readonly hangarScene: WorkshopScene,
  ) {
    this.ui = new UiHost(context.overlay);
    this.menuSounds = new MenuSounds(this.ui.root, () => this.audio);
    this.toast = new Toast(context.overlay);
    this.input = new InputController(context.canvas);
    this.governor = new FrameGovernor((scale) => {
      context.setResolutionScale(scale);
    });
    this.settings = loadSettings();
    setLanguage(this.settings.language);
    void loadKeyboardLayout();
    this.applyInput();
    const saved = loadSave();
    this.hasCampaign = saved !== null;
    this.save = saved ?? createSave(this.settings.difficulty);
    this.listen();
  }

  private listen(): void {
    const { input, context } = this;
    const { signal } = this.cleanup;
    // Browsers only allow sound after a click or a key.
    for (const type of ['pointerdown', 'keydown'] as const) {
      window.addEventListener(type, () => void this.startAudio(), { signal, once: true });
    }
    document.addEventListener(
      'pointerlockchange',
      () => {
        if (!input.isInControl) this.pause();
      },
      { signal },
    );
    document.addEventListener(
      'visibilitychange',
      () => {
        if (document.hidden) this.pause();
      },
      { signal },
    );
    // Another window in front: a controller would go on flying a ship nobody looks at.
    window.addEventListener(
      'blur',
      () => {
        this.pause();
      },
      { signal },
    );
    window.addEventListener(
      'beforeunload',
      (event) => {
        // Control and W are close together, and W is the throttle.
        const isBusy = this.mission !== null && !this.isLoading && !this.isGraphicsLost;
        if (import.meta.env.PROD && isBusy) event.preventDefault();
      },
      { signal },
    );
    context.canvas.addEventListener(
      'click',
      () => {
        if (this.mission && !this.mission.isPaused) void input.capture();
      },
      { signal },
    );
    context.engine.onContextLostObservable.addOnce(() => {
      this.isGraphicsLost = true;
      this.pause();
    });
    input.onPause = () => {
      this.pause();
    };
    input.onKeyList = () => {
      this.toggleKeyList();
    };
    input.onPadFound = () => {
      this.toast.show(t('toast.padFound'));
    };
    input.onPadLost = () => {
      this.toast.show(t('toast.padLost'));
      this.pause();
    };
    input.onDeviceChanged = (device) => {
      setHintSource({ device });
      if (device !== 'mouse') void this.startAudio();
      else if (this.mission && !this.mission.isPaused) void this.takeMouse();
    };
  }

  static async create(context: PageContext): Promise<GameApp> {
    const loading = new LoadingScreen({ systemId: null, progress: 0, tip: 0 });
    const ui = new UiHost(context.overlay);
    ui.show(loading);
    const hangarScene = await WorkshopScene.create(context, context.canvas);
    loading.setProgress(0.7);
    await preloadPictures();
    loading.setProgress(1);
    ui.dispose();
    loading.dispose();
    const app = new GameApp(context, hangarScene);
    await hangarScene.show(app.save.hangar);
    const wanted = context.options.get('mission') ?? '';
    const direct = findMission(wanted);
    if (direct) await app.launch(direct);
    else if (isEndless(wanted)) await app.startRun(context.options.get('seed') ?? undefined);
    else app.showTitle();
    return app;
  }

  get scene(): Scene {
    return this.mission?.scene ?? this.hangarScene.scene;
  }

  /** The running mission, for tests and the browser console. */
  get activeMission(): MissionScene | null {
    return this.mission;
  }

  update(frameSeconds: number): void {
    this.steerMenus(frameSeconds);
    const { mission } = this;
    if (mission) {
      mission.update(frameSeconds);
      if (!this.isLoading) this.governor.update(frameSeconds);
      const { choice } = mission.mission;
      // The mission may have ended in this very frame. And the autoplay bot answers for itself.
      const isAsking = choice !== null && this.mission === mission && !mission.pilot;
      if (isAsking && !mission.isPaused) this.showChoice(mission, choice);
      return;
    }
    this.hangarScene.frame(this.workshop ? this.workshop.shipArea.getBoundingClientRect() : null);
    this.hangarScene.update(frameSeconds);
  }

  /** Game controllers: in menus they move through the buttons, in flight they fly. */
  private steerMenus(frameSeconds: number): void {
    const { input, ui, mission } = this;
    const isFlying = mission !== null && !mission.isPaused && !this.isLoading;
    if (isFlying !== input.isFlying) {
      input.isFlying = isFlying;
      input.reset();
    }
    input.poll();
    const isCursorHidden = isFlying && input.isPadInUse;
    this.context.canvas.style.cursor = isCursorHidden ? 'none' : isFlying ? 'crosshair' : '';
    if (!ui.current) return;
    const intent = input.readMenu(frameSeconds);
    if (!intent) return;
    if (intent.direction) ui.move(intent.direction);
    if (intent.tab !== 0) ui.changeTab(intent.tab);
    if (intent.scroll !== 0) ui.scroll(intent.scroll * SCROLL_SPEED * frameSeconds);
    if (intent.confirm) ui.confirm();
    else if (intent.back) ui.back();
    // The button that paused the game goes on with it, too.
    else if (intent.start && ui.current instanceof PauseScreen) ui.back();
  }

  afterRender(): void {
    this.mission?.renderOverlay();
  }

  dispose(): void {
    this.cleanup.abort();
    this.mission?.dispose();
    this.hangarScene.dispose();
    this.menuSounds.dispose();
    this.ui.dispose();
    this.toast.dispose();
    this.input.dispose();
    this.audio?.dispose();
  }

  // Menus ---------------------------------------------------------------------------------

  private open(screen: Screen | null): void {
    const previous = this.ui.current;
    this.ui.show(screen);
    this.input.forgetMenuPresses();
    previous?.dispose();
    if (previous === this.workshop) this.workshop = null;
  }

  private showTitle(): void {
    const next = nextMission(this.save);
    const hasPlayed = this.hasCampaign;
    this.open(
      new TitleScreen(
        {
          continueMission:
            hasPlayed && next
              ? { systemId: systemId(next.chapter), chapter: next.chapter, missionId: next.id }
              : null,
          hasCampaign: hasPlayed,
          isEndlessOpen: isEndlessOpen(this.save),
          endlessBest:
            this.save.endless.runs > 0
              ? { score: this.save.endless.bestScore, waves: this.save.endless.bestWave }
              : null,
          version: VERSION,
        },
        {
          onContinue: () => {
            if (next) this.showBriefing(next);
          },
          onNewGame: () => {
            this.showDifficulty();
          },
          onStarMap: () => {
            this.showStarMap();
          },
          onEndless: () => {
            this.showEndless(() => {
              this.showTitle();
            });
          },
          onSettings: () => {
            this.showSettings(() => {
              this.showTitle();
            });
          },
          onCredits: () => {
            this.open(
              new CreditsScreen({ sections: CREDITS }, () => {
                this.showTitle();
              }),
            );
          },
        },
      ),
    );
  }

  private showDifficulty(): void {
    this.open(
      new DifficultyScreen(this.settings.difficulty, {
        onChoose: (difficulty) => {
          this.settings = { ...this.settings, difficulty };
          storeSettings(this.settings);
          this.save = createSave(difficulty);
          this.hasCampaign = true;
          this.losses.clear();
          this.store();
          void this.hangarScene.show(this.save.hangar);
          this.showStarMap();
        },
        onBack: () => {
          this.showTitle();
        },
      }),
    );
  }

  private showStarMap(chapter?: number): void {
    this.open(
      new StarMapScreen(starMapView(this.save, chapter), {
        onOpenMission: (id) => {
          const def = findMission(id);
          if (def) this.showBriefing(def);
        },
        onWorkshop: () => {
          this.showWorkshop(() => {
            this.showStarMap(chapter);
          });
        },
        onEndless: () => {
          this.showEndless(() => {
            this.showStarMap(chapter);
          });
        },
        onBack: () => {
          this.showTitle();
        },
      }),
    );
  }

  private showEndless(back: () => void, run = new EndlessRun(newSeed())): void {
    this.open(
      new EndlessScreen(endlessView(this.save, run.plan.chapter), {
        onLaunch: () => {
          void this.input.capture();
          void this.startRun(run.seed);
        },
        onWorkshop: () => {
          // Back to the same run: the first jump was announced already.
          this.showWorkshop(() => {
            this.showEndless(back, run);
          });
        },
        onBack: back,
      }),
    );
  }

  private showBriefing(def: MissionDef): void {
    this.open(
      new BriefingScreen(briefingView(this.save, def), {
        onLaunch: () => {
          // The click allows capturing the mouse; after loading it would be too late.
          void this.input.capture();
          void this.launch(def);
        },
        onWorkshop: () => {
          this.showWorkshop(() => {
            this.showBriefing(def);
          });
        },
        onBack: () => {
          this.showStarMap(def.chapter);
        },
      }),
    );
  }

  private showWorkshop(back: () => void): void {
    const { hangar } = this.save;
    const refresh = (): void => {
      this.store();
      this.workshop?.setView(workshopView(this.save));
      void this.hangarScene.show(hangar);
    };
    const screen = new WorkshopScreen(workshopView(this.save), {
      onBuy: (target) => {
        const isBought =
          target.kind === 'upgrade'
            ? buyUpgrade(hangar, target.id, upgradeCap(this.save))
            : buyItem(this.save, target.id);
        // Nobody buys a second ability to leave its slot empty.
        if (isBought && target.kind === 'ability' && hangar.abilities.length < 2) {
          equipItem(hangar, 'ability', target.id, 1);
        }
        this.audio?.play(isBought ? 'uiConfirm' : 'uiDeny');
        refresh();
      },
      onEquip: (target, slot) => {
        if (target.kind !== 'upgrade') equipItem(hangar, target.kind, target.id, slot);
        this.audio?.play('uiClick');
        refresh();
      },
      onPreview: (target) => {
        void this.hangarScene.show(preview(hangar, target));
      },
      onBack: () => {
        void this.hangarScene.show(hangar);
        back();
      },
    });
    this.open(screen);
    this.workshop = screen;
  }

  private showSettings(back: () => void): void {
    this.open(this.createSettings(back));
  }

  private createSettings(back: () => void): SettingsScreen {
    return new SettingsScreen(this.settings, {
      onChange: (settings) => {
        this.settings = { ...settings };
        storeSettings(this.settings);
        setLanguage(settings.language);
        this.save.difficulty = settings.difficulty;
        this.applyVolumes();
        this.applyInput();
        this.mission?.applySettings(settings);
      },
      onRepeatHints: () => {
        this.lessons.clear();
        storeLessons(this.lessons);
      },
      onExportSave: () => exportSave(this.save),
      onImportSave: (code) => {
        const save = importSave(code);
        if (!save) return false;
        this.save = save;
        this.hasCampaign = true;
        this.store();
        void this.hangarScene.show(save.hangar);
        return true;
      },
      onBack: back,
    });
  }

  // Missions ------------------------------------------------------------------------------

  private async launch(def: MissionDef): Promise<void> {
    if (this.isLoading) return;
    this.isLoading = true;
    await this.startAudio();
    this.audio?.play('warp', { volume: 0.7 });
    const loading = new LoadingScreen({
      systemId: systemId(def.chapter),
      progress: 0,
      tip: Object.keys(this.save.stars).length + def.id.charCodeAt(2),
    });
    this.open(loading);
    this.mission?.dispose();
    this.mission = null;
    const { hangar } = this.save;
    try {
      const mission = await MissionScene.create(this.context, {
        def,
        hangar,
        settings: this.settings,
        difficulty: this.settings.difficulty,
        wallet: { scrap: hangar.scrap, cores: hangar.cores },
        overlay: this.context.overlay,
        input: this.input,
        audio: this.audio,
        music: this.music,
        lessons: this.lessons,
        onTaught: () => {
          storeLessons(this.lessons);
        },
        onProgress: (share) => {
          loading.setProgress(share);
        },
      });
      mission.onEnded = (ended) => {
        if (this.run && isEndless(def.id)) this.finishSector(this.run, mission, ended);
        else this.finish(def, mission, ended);
      };
      this.mission = mission;
      this.open(null);
    } finally {
      this.isLoading = false;
    }
    await this.input.settled();
    if (this.input.isSteeringByCursor) this.toast.show(t('toast.cursor'));
    // The window was left while loading, or the mouse is needed for something else.
    const isWatched = this.input.isInControl && !document.hidden;
    if (!isWatched && !this.context.options.has('mission')) this.pause();
  }

  private async startRun(seed = newSeed()): Promise<void> {
    this.run = new EndlessRun(seed);
    await this.launch(createSector(this.run));
  }

  /** Five waves are over: on to the next system, or the run has come to its end. */
  private finishSector(run: EndlessRun, scene: MissionScene, mission: Mission): void {
    if (mission.status === 'won') void this.launch(createSector(run));
    else this.endRun(run, scene, mission);
  }

  private endRun(run: EndlessRun, scene: MissionScene, { def, player, world }: Mission): void {
    const outcome = settleEndless(this.save, run, { scrap: player.scrap, seconds: world.time });
    this.store();
    this.run = null;
    if (scene === this.mission) this.leaveMission();
    this.open(
      new EndlessOverScreen(endlessOverView(run, outcome, def.chapter), {
        onAgain: () => {
          void this.input.capture();
          void this.startRun();
        },
        onWorkshop: () => {
          this.showWorkshop(() => {
            this.showStarMap();
          });
        },
        onStarMap: () => {
          this.showStarMap();
        },
      }),
    );
  }

  /** The game stands still until the pilot has taken one of the things on offer. */
  private showChoice(scene: MissionScene, choice: MissionChoice): void {
    scene.isPaused = true;
    this.input.release();
    const wave = String(this.run?.wave ?? 0);
    this.open(
      new BoonScreen(
        {
          place: { vi: `Đã qua đợt ${wave}`, en: `Wave ${wave} beaten` },
          title: choice.title,
          options: choice.options,
        },
        {
          onChoose: (id) => {
            this.audio?.play('uiConfirm');
            scene.mission.choose(id);
            void this.resume(scene);
          },
        },
      ),
    );
  }

  private pause(): void {
    const { mission } = this;
    if (!mission || this.isLoading || mission.isPaused || mission.mission.status !== 'running') {
      return;
    }
    mission.isPaused = true;
    // The menu needs the cursor back.
    this.input.release();
    this.showPause(mission);
  }

  private showPause(scene: MissionScene): void {
    const { mission } = scene;
    const { def } = mission;
    this.open(
      new PauseScreen(
        {
          missionId: isEndless(def.id) ? 'endless' : def.id,
          objective: mission.objective?.title ?? def.goal,
          detail: mission.objective?.detail ?? null,
          parts: partStates(mission),
        },
        {
          onResume: () => {
            void this.resume(scene);
          },
          onRestart: () => {
            void this.input.capture();
            if (isEndless(def.id)) void this.startRun();
            else void this.launch(def);
          },
          onSettings: () => {
            this.showSettings(() => {
              this.showPause(scene);
            });
          },
          onLeave: () => {
            // Whoever leaves a run keeps its score.
            if (this.run && isEndless(def.id)) {
              this.endRun(this.run, scene, mission);
              return;
            }
            this.leaveMission();
            this.showStarMap(def.chapter);
          },
        },
      ),
    );
  }

  /** Back into the fight, as soon as the mouse is caught: before that nobody could steer. */
  private async resume(scene: MissionScene): Promise<void> {
    if (this.isResuming) return;
    this.isResuming = true;
    await this.input.capture();
    this.isResuming = false;
    if (this.mission !== scene) return;
    if (this.input.isSteeringByCursor) this.toast.show(t('toast.cursor'));
    this.open(null);
    scene.isPaused = false;
  }

  /** Somebody put the controller down and reached for the mouse in the middle of a flight. */
  private async takeMouse(): Promise<void> {
    await this.input.capture();
    if (this.input.isSteeringByCursor) this.toast.show(t('toast.cursor'));
  }

  private leaveMission(): void {
    this.mission?.dispose();
    this.mission = null;
    this.input.release();
    this.music?.play(MENU_THEME);
    this.music?.setIntensity(0);
  }

  private finish(def: MissionDef, scene: MissionScene, mission: Mission): void {
    const isWon = mission.status === 'won';
    const wasEndlessOpen = isEndlessOpen(this.save);
    const outcome = settle(this.save, mission);
    this.store();
    const parts = partStates(mission);
    const { stats } = scene;
    const seconds = mission.world.time;
    this.leaveMission();
    const opensEndless = !wasEndlessOpen && isEndlessOpen(this.save);
    if (isWon) {
      this.losses.delete(def.id);
      this.showResult(def, mission, stats, seconds, outcome, opensEndless);
      return;
    }
    const losses = (this.losses.get(def.id) ?? 0) + 1;
    this.losses.set(def.id, losses);
    const cause = causeOf(mission, stats.lastDamage);
    const easier = easierAfter(losses, this.settings.difficulty);
    const canBuy = hasAffordable(this.save);
    const flyAgain = (): void => {
      void this.input.capture();
      void this.launch(def);
    };
    this.open(
      new GameOverScreen(
        {
          missionId: def.id,
          cause,
          reason: mission.player.isAlive ? mission.lossReason : null,
          tip: tipFor(cause, losses, canBuy),
          easier,
          canBuy,
          hasCheckpoint: false,
          parts,
        },
        {
          onRetry: flyAgain,
          onRestart: flyAgain,
          onEasier: () => {
            if (easier) this.setDifficulty(easier);
            flyAgain();
          },
          onWorkshop: () => {
            this.showWorkshop(() => {
              this.showBriefing(def);
            });
          },
          onStarMap: () => {
            this.showStarMap(def.chapter);
          },
        },
      ),
    );
  }

  /** The key for it works in flight only; the switch in the settings does the same. */
  private toggleKeyList(): void {
    this.settings = { ...this.settings, keyList: !this.settings.keyList };
    storeSettings(this.settings);
    this.mission?.applySettings(this.settings);
  }

  private setDifficulty(difficulty: GameSettings['difficulty']): void {
    this.settings = { ...this.settings, difficulty };
    storeSettings(this.settings);
    this.save.difficulty = difficulty;
    this.store();
  }

  private showResult(
    def: MissionDef,
    mission: Mission,
    stats: MissionScene['stats'],
    seconds: number,
    outcome: MissionOutcome,
    opensEndless: boolean,
  ): void {
    const [chapter = 1, number = 1] = def.id.split('-').map(Number);
    const next = CHAPTERS[chapter]?.[number] ?? CHAPTERS[chapter + 1]?.[0] ?? null;
    const earned = [true, !mission.wasPartBroken, mission.bonusDone && !mission.bonusFailed];
    this.audio?.play('core', { volume: 0.8 });
    const screen = new ResultScreen(
      {
        mission: missionView(this.save, chapter, number),
        systemId: systemId(chapter),
        chapter,
        seconds,
        isBestTime: false,
        kills: mission.kills,
        accuracy: Math.min(1, stats.hits / Math.max(1, stats.shots)),
        partsBroken: stats.partsBroken,
        stars: STAR_GOALS.map((goal, i) => ({
          goal: i === 2 ? def.bonus : goal,
          isEarned: earned[i] ?? false,
        })),
        reward: { scrap: outcome.scrap + outcome.reward, cores: outcome.cores },
        unlocks: [
          ...outcome.unlocked.map((id) => ({ kind: unlockKind(id), id })),
          ...(opensEndless ? [{ kind: 'mode', id: 'endless' } as const] : []),
        ],
        hasNext: next !== null,
        canBuy: hasAffordable(this.save),
      },
      {
        onNext: () => {
          if (next) this.showBriefing(next);
        },
        onWorkshop: () => {
          this.showWorkshop(() => {
            this.showStarMap(chapter);
          });
        },
        onStarMap: () => {
          this.showStarMap(chapter);
        },
        onReplay: () => {
          void this.input.capture();
          void this.launch(def);
        },
      },
    );
    this.open(screen);
  }

  // Sound and storage -----------------------------------------------------------------------

  private async startAudio(): Promise<void> {
    // Without a click the browser lets nobody hear anything, and `resume` waits for one: the
    // game must not wait with it.
    if (this.audio) {
      void this.audio.resume();
      return;
    }
    const audio = new AudioEngine(this.volumes());
    this.audio = audio;
    this.music = new Music(audio);
    this.music.play(MENU_THEME);
    void audio.resume();
    await audio.prepare();
  }

  private volumes(): { master: number; effects: number; music: number } {
    const { volumeMaster, volumeEffects, volumeMusic } = this.settings;
    return { master: volumeMaster, effects: volumeEffects, music: volumeMusic };
  }

  private applyVolumes(): void {
    this.audio?.setVolumes(this.volumes());
  }

  private store(): void {
    if (storeSave(this.save) || this.hasWarnedAboutStorage) return;
    this.hasWarnedAboutStorage = true;
    this.toast.show(t('toast.noStorage'));
  }

  private applyInput(): void {
    const { settings, input } = this;
    Object.assign(input.settings, {
      sensitivity: settings.sensitivity,
      invertPitch: settings.invertPitch,
      bindings: settings.bindings,
    });
    Object.assign(input.settings.pad, {
      deadZone: settings.padDeadZone,
      sensitivity: settings.padSensitivity,
      invertPitch: settings.padInvertPitch,
    });
    setHintSource({ bindings: settings.bindings });
  }
}

/** A new seed for every run. Only the choice of the seed is up to chance, not the run. */
function newSeed(): string {
  return Math.floor(Math.random() * 36 ** 6).toString(36);
}

function partStates(mission: Mission): Record<ShipPartId, PartState> {
  return Object.fromEntries(
    SHIP_PARTS.map((part) => [part, mission.player.parts.stateOf(part)]),
  ) as Record<ShipPartId, PartState>;
}

/** The hangar as it would look with the item under the cursor. */
function preview(hangar: Hangar, target: ShopTarget): Pick<Hangar, 'hull' | 'paint' | 'neon'> {
  const { hull, paint, neon } = hangar;
  switch (target.kind) {
    case 'hull':
      return { hull: HULLS.find((id) => id === target.id) ?? hull, paint, neon };
    case 'paint':
      return { hull, paint: target.id, neon };
    case 'neon':
      return { hull, paint, neon: target.id };
    default:
      return { hull, paint, neon };
  }
}

function unlockKind(id: string): 'weapon' | 'ammo' | 'ability' | 'hull' {
  if (HULLS.some((known) => known === id)) return 'hull';
  if (AMMO_IDS.some((known) => known === id)) return 'ammo';
  if ([...PRIMARY_IDS, ...SECONDARY_IDS].some((known) => known === id)) return 'weapon';
  return 'ability';
}

const CREDITS = [
  {
    title: { vi: 'Thiết kế và phát triển', en: 'Design and development' },
    lines: ['Spaceship team', 'Claude'],
  },
  {
    title: { vi: 'Công nghệ', en: 'Technology' },
    lines: ['Babylon.js', 'Blender', 'ARIA'],
  },
  { title: { vi: 'Phông chữ', en: 'Typeface' }, lines: ['Saira (SIL Open Font License)'] },
];

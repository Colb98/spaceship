import { bossPictureUrl, glyph, latePicture, PICTURES, systemColour, systemPicture } from '../art';
import { backButton, button } from '../controls';
import { el, svg } from '../dom';
import { t, tId } from '../i18n';
import { ScenePicture } from '../ScenePicture';
import { Screen } from '../Screen';
import type { StarMapActions, StarMapView, SystemView } from '../viewModels';
import { chapterPanel, nextOf } from './ChapterPanel';

/** Places of the ten systems on the chart, percent of its width and height. */
const PLACES: readonly (readonly [number, number])[] = [
  [11, 74],
  [30, 81],
  [51, 75],
  [72, 81],
  [88, 63],
  [69, 51],
  [47, 55],
  [24, 45],
  [43, 25],
  // The dark hole in the picture.
  [77.6, 19.5],
];
const SHARDS = 9;

/** Chart of the ten star systems with the missions of the selected one. */
export class StarMapScreen extends Screen {
  private selected: number;
  private readonly scene = new ScenePicture('chapter-scene');

  constructor(
    private view: StarMapView,
    private readonly actions: StarMapActions,
  ) {
    super('map');
    this.selected = view.selectedChapter;
    // With the mouse and with the keys alike: whatever has the focus is what is looked at.
    this.root.addEventListener('focusin', ({ target }) => {
      const system = this.system;
      if (!system || !(target instanceof HTMLElement)) return;
      this.showScene(system, target.dataset.mission);
    });
  }

  private get system(): SystemView | undefined {
    return this.view.systems.find(({ chapter }) => chapter === this.selected);
  }

  setView(view: StarMapView): void {
    this.view = view;
    this.selected = view.selectedChapter;
    this.refresh();
  }

  override back(): void {
    this.actions.onBack();
  }

  protected build(): (Node | null)[] {
    const { view, system } = this;
    if (system) {
      this.showScene(system);
      this.root.style.setProperty('--light', systemColour(system.id));
    }
    return [
      this.buildChart(),
      el(
        'header',
        'screen-head',
        el('h1', 'head-title', t('map.title')),
        el(
          'div',
          'shards',
          el('span', 'shards-label', t('map.shards')),
          ...Array.from({ length: SHARDS }, (_, i) =>
            glyph('keyShard', i < view.keyShards ? 'is-found' : ''),
          ),
        ),
      ),
      system ? chapterPanel(view, system, this.scene, this.actions) : null,
      el('footer', 'screen-foot', backButton(this.actions.onBack)),
    ];
  }

  private buildChart(): HTMLElement {
    const { systems } = this.view;
    const image = el('img', 'chart-picture');
    image.src = PICTURES.galaxy;
    image.alt = '';
    const reached = systems.filter((system) => system.progress !== 'locked').length;
    const open = route(PLACES, reached);
    const chart = el(
      'div',
      'chart',
      image,
      el('div', 'chart-shade'),
      svg(
        'svg',
        { class: 'chart-route', viewBox: '0 0 100 100', preserveAspectRatio: 'none' },
        svg('path', { class: 'route', d: route(PLACES) }),
        svg('path', { class: 'route route-glow', d: open }),
        svg('path', { class: 'route route-open', d: open }),
        svg('path', { class: 'route route-pulse', d: open }),
      ),
    );
    for (const [index, system] of systems.entries()) {
      const place = PLACES[index];
      if (place) chart.append(this.buildNode(system, place));
    }
    return chart;
  }

  private buildNode(system: SystemView, [x, y]: readonly [number, number]): HTMLElement {
    const isLocked = system.progress === 'locked';
    const earned = system.missions.reduce((sum, mission) => sum + mission.stars, 0);
    const node = button(
      [
        el(
          'span',
          'node-picture',
          systemPicture(isLocked ? 'unknown' : system.id),
          el('span', 'node-ring'),
          system.progress === 'done' ? this.buildEmblem(system) : null,
        ),
        el(
          'span',
          'node-text',
          el(
            'span',
            'node-name',
            el('span', 'node-number', String(system.chapter)),
            tId('system', system.id),
          ),
          isLocked
            ? null
            : el(
                'span',
                'node-stars',
                glyph('star'),
                `${String(earned)}/${String(system.missions.length * 3)}`,
              ),
        ),
      ],
      {
        key: `system-${String(system.chapter)}`,
        className: `map-node is-${system.progress}`,
        // The first press shows a chapter, the second goes to its missions.
        isFirst: system.chapter === this.selected && system.progress !== 'open',
        onClick: () => {
          if (system.chapter === this.selected) this.enterMissions();
          else this.select(system.chapter);
        },
      },
    );
    node.classList.toggle('is-selected', system.chapter === this.selected);
    node.style.left = `${String(x)}%`;
    node.style.top = `${String(y)}%`;
    return node;
  }

  /** What is left of its boss, pinned to a chapter that is beaten. */
  private buildEmblem({ chapter, id }: SystemView): HTMLElement {
    const url = bossPictureUrl(chapter);
    const emblem = el(
      'span',
      'node-emblem',
      url ? latePicture(url, 'emblem-picture') : glyph('boss'),
    );
    emblem.style.setProperty('--light', systemColour(id));
    return emblem;
  }

  /** The picture above the missions: the one in focus, or what the chapter is about as a whole. */
  private showScene(system: SystemView, missionId?: string): void {
    // Region of a locked or beaten chapter: its first mission, for the last one shows the boss.
    const first = `${String(system.chapter)}-1`;
    const main = system.progress === 'open' ? (nextOf(system)?.id ?? first) : first;
    this.scene.show(missionId ?? main, system.id);
    this.root.classList.toggle('is-mission-shown', missionId !== undefined);
  }

  private select(chapter: number): void {
    this.selected = chapter;
    this.refresh();
    // On to what has to be done next. A beaten chapter first shows its trophy.
    if (this.system?.progress === 'open') this.enterMissions();
  }

  private enterMissions(): void {
    const { system } = this;
    const mission = system && nextOf(system);
    if (mission && mission.progress !== 'locked') this.focusKey(`mission-${mission.id}`);
  }
}

/** Smooth curve through the first `count` places. */
function route(places: readonly (readonly [number, number])[], count = places.length): string {
  const at = (i: number): readonly [number, number] =>
    places[Math.min(places.length - 1, Math.max(0, i))] ?? [0, 0];
  const [startX, startY] = at(0);
  let path = `M${String(startX)} ${String(startY)}`;
  for (let i = 0; i + 1 < count; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const control = [
      p1[0] + (p2[0] - p0[0]) / 6,
      p1[1] + (p2[1] - p0[1]) / 6,
      p2[0] - (p3[0] - p1[0]) / 6,
      p2[1] - (p3[1] - p1[1]) / 6,
      p2[0],
      p2[1],
    ];
    path += ` C${control.map((value) => value.toFixed(2)).join(' ')}`;
  }
  return path;
}

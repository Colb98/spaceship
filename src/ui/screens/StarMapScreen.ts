import { glyph, PICTURES, systemPicture } from '../art';
import { backButton, button, stars, wallet } from '../controls';
import { el, svg } from '../dom';
import { t, tId } from '../i18n';
import { Screen } from '../Screen';
import type { MissionView, StarMapActions, StarMapView, SystemView } from '../viewModels';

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
  [79.5, 19.5],
];
const SHARDS = 9;

/** Chart of the ten star systems with the missions of the selected one. */
export class StarMapScreen extends Screen {
  private selected: number;

  constructor(
    private view: StarMapView,
    private readonly actions: StarMapActions,
  ) {
    super('map');
    this.selected = view.selectedChapter;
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
    const { view } = this;
    const system = view.systems.find((entry) => entry.chapter === this.selected);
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
      system ? this.buildSystem(system) : null,
      el('footer', 'screen-foot', backButton(this.actions.onBack)),
    ];
  }

  private buildChart(): HTMLElement {
    const { systems } = this.view;
    const image = el('img', 'chart-picture');
    image.src = PICTURES.galaxy;
    image.alt = '';
    const reached = systems.filter((system) => system.progress !== 'locked').length;
    const chart = el(
      'div',
      'chart',
      image,
      el('div', 'chart-shade'),
      svg(
        'svg',
        { class: 'chart-route', viewBox: '0 0 100 100', preserveAspectRatio: 'none' },
        svg('path', { class: 'route', d: route(PLACES) }),
        svg('path', { class: 'route route-open', d: route(PLACES, reached) }),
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
        onClick: () => {
          this.select(system.chapter);
        },
      },
    );
    node.classList.toggle('is-selected', system.chapter === this.selected);
    node.style.left = `${String(x)}%`;
    node.style.top = `${String(y)}%`;
    return node;
  }

  private buildSystem(system: SystemView): HTMLElement {
    const isLocked = system.progress === 'locked';
    const previous = this.view.systems.find((entry) => entry.chapter === system.chapter - 1);
    const status = { locked: 'map.locked', open: 'map.open', done: 'map.finished' } as const;
    const firstOpen =
      system.missions.find((mission) => mission.progress === 'open') ?? system.missions[0];
    return el(
      'aside',
      `map-panel is-${system.progress}`,
      wallet(this.view.scrap, this.view.cores),
      el(
        'div',
        'map-system',
        el(
          'div',
          'map-system-line',
          t('common.chapter', { n: system.chapter }),
          el('span', 'map-status', t(status[system.progress])),
        ),
        el('h2', 'map-system-name', tId('system', system.id)),
        el('p', 'map-mood', tId('systemMood', system.id)),
      ),
      el(
        'dl',
        'map-facts',
        el('dt', '', t('map.newRule')),
        el('dd', '', tId('systemRule', system.id)),
        el('dt', '', t('map.unlock')),
        el('dd', '', tId('systemUnlock', system.id)),
      ),
      isLocked
        ? el(
            'p',
            'map-locked',
            t('map.lockedHint', { name: previous ? tId('system', previous.id) : '' }),
          )
        : el(
            'div',
            'mission-list',
            ...system.missions.map((mission) => this.buildMission(mission, mission === firstOpen)),
          ),
      el(
        'div',
        'map-workshop button-row',
        button([glyph('engine'), el('span', 'button-text', t('map.workshop'))], {
          key: 'workshop',
          className: `button${this.view.canBuy ? ' is-inviting' : ''}`,
          onClick: this.actions.onWorkshop,
        }),
        this.view.endless
          ? button([glyph('gate'), el('span', 'button-text', t('title.endless'))], {
              key: 'endless',
              onClick: () => {
                this.actions.onEndless?.();
              },
            })
          : null,
      ),
    );
  }

  private buildMission(mission: MissionView, isFirst: boolean): HTMLElement {
    const isLocked = mission.progress === 'locked';
    const isBoss = mission.type === 'boss';
    const item = button(
      [
        glyph(mission.type, 'mission-glyph'),
        el(
          'span',
          'mission-text',
          el('span', 'mission-name', tId('mission', mission.id)),
          el('span', 'mission-type', tId('missionType', mission.type)),
        ),
        ...(isLocked ? [lockMark()] : [stars(mission.stars)]),
      ],
      {
        key: `mission-${mission.id}`,
        className: `mission is-${mission.progress}${isBoss ? ' is-boss' : ''}`,
        isDisabled: isLocked,
        isFirst,
        onClick: () => {
          this.actions.onOpenMission(mission.id);
        },
      },
    );
    item.dataset.left = `system-${String(this.selected)}`;
    return item;
  }

  private select(chapter: number): void {
    this.selected = chapter;
    this.refresh();
    const system = this.view.systems.find((entry) => entry.chapter === chapter);
    const next = system?.missions.find((mission) => mission.progress === 'open');
    if (next) this.focusKey(`mission-${next.id}`);
  }
}

/** Small padlock drawn in place, in the text colour. */
export function lockMark(): SVGSVGElement {
  return svg(
    'svg',
    { class: 'lock-mark', viewBox: '0 0 16 16', 'aria-hidden': 'true' },
    svg('path', {
      d: 'M5 7V5a3 3 0 0 1 6 0v2',
      fill: 'none',
      stroke: 'currentColor',
      'stroke-width': 1.6,
    }),
    svg('path', { d: 'M3 7h10v5.5l-1.5 1.5h-7L3 12.5z', fill: 'currentColor' }),
  );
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

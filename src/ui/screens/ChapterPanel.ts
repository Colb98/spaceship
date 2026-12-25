import { bossPictureUrl, glyph, itemPicture, latePicture, missionPictureUrl } from '../art';
import { button, lockMark, stars, wallet } from '../controls';
import { el } from '../dom';
import { formatTime, t, tId } from '../i18n';
import type { ScenePicture } from '../ScenePicture';
import type { MissionView, StarMapActions, StarMapView, SystemView, Unlock } from '../viewModels';

/** In place of the name of a boss that nobody has met yet. */
const UNKNOWN = '???';

/** The last mission of a chapter is called like the boss in it. */
const bossName = ({ missions }: SystemView): string => tId('mission', missions.at(-1)?.id ?? '');

/** Everything about the selected chapter, at the right of the star map. */
export function chapterPanel(
  view: StarMapView,
  system: SystemView,
  scene: ScenePicture,
  actions: StarMapActions,
): HTMLElement {
  const content = {
    locked: () => lockedChapter(view, system),
    open: () => openChapter(system, actions),
    done: () => [missionList(system, actions)],
  }[system.progress]();
  return el(
    'aside',
    `map-panel is-${system.progress}`,
    el(
      'div',
      'chapter-picture',
      scene.root,
      system.progress === 'open' ? null : bossFigure(system),
      el('div', 'chapter-shade'),
      wallet(view.scrap, view.cores),
      chapterHead(system),
    ),
    el('div', 'chapter-body', ...content, footButtons(view, actions)),
  );
}

/** The first mission of a chapter that is still to be won, or the first of all. */
export function nextOf(system: SystemView): MissionView | undefined {
  return system.missions.find(({ progress }) => progress === 'open') ?? system.missions[0];
}

function chapterHead(system: SystemView): HTMLElement {
  const status = { locked: 'map.locked', open: 'map.open', done: 'map.finished' } as const;
  const lastLine = {
    locked: () => el('p', 'map-teaser', tId('systemTeaser', system.id)),
    open: () => el('p', 'map-mood', tId('systemMood', system.id)),
    done: () =>
      el(
        'p',
        'map-trophy',
        el('b', '', bossName(system)),
        el('span', 'map-defeated', t('map.defeated')),
      ),
  }[system.progress]();
  return el(
    'div',
    'map-system',
    el(
      'div',
      'map-system-line',
      t('common.chapter', { n: system.chapter }),
      el('span', 'map-status', t(status[system.progress])),
    ),
    el('h2', 'map-system-name', tId('system', system.id)),
    lastLine,
  );
}

/** The boss in front of its region: a black shape against the light, or in colour once beaten. */
function bossFigure(system: SystemView): HTMLElement {
  const url = bossPictureUrl(system.chapter);
  const isDone = system.progress === 'done';
  return el(
    'div',
    `boss-figure ${isDone ? 'is-trophy' : 'is-shadow'}`,
    el('div', 'boss-light'),
    url ? latePicture(url, 'boss-picture') : isDone ? null : glyph('boss', 'boss-picture'),
  );
}

// Content by progress -------------------------------------------------------------------------

function lockedChapter(view: StarMapView, system: SystemView): HTMLElement[] {
  return [
    el(
      'dl',
      'map-prizes',
      el('dt', '', t('map.boss')),
      el('dd', 'map-unknown', system.isBossKnown ? bossName(system) : UNKNOWN),
      el('dt', '', t('map.unlock')),
      el('dd', '', unlockRow(system.unlocks)),
    ),
    el(
      'div',
      'film-strip',
      ...system.missions.map((mission) => el('span', 'film-frame', thumbnail(mission))),
    ),
    el('p', 'map-locked', lockMark(), routeHint(view, system)),
  ];
}

function openChapter(system: SystemView, actions: StarMapActions): HTMLElement[] {
  return [
    el(
      'dl',
      'map-facts',
      el('dt', '', t('map.newRule')),
      el('dd', '', tId('systemRule', system.id)),
      el('dt', '', t('map.unlock')),
      el('dd', '', unlockRow(system.unlocks)),
    ),
    missionList(system, actions),
  ];
}

/** What has to be done to get there. A boss nobody has met is not named here either. */
function routeHint(view: StarMapView, system: SystemView): string {
  const previous = view.systems.find(({ chapter }) => chapter === system.chapter - 1);
  if (!previous) return '';
  return previous.isBossKnown
    ? t('map.routeBoss', { name: bossName(previous) })
    : t('map.lockedHint', { name: tId('system', previous.id) });
}

function unlockRow(unlocks: readonly Unlock[]): HTMLElement {
  return el(
    'ul',
    'unlock-row',
    ...unlocks.map((unlock) =>
      el('li', '', unlockPicture(unlock), el('span', '', tId(unlock.kind, unlock.id))),
    ),
  );
}

/** Picture of something that is won. Hulls and rules of the game have only an icon. */
export function unlockPicture({ kind, id }: Unlock): HTMLElement {
  if (kind === 'hull') return glyph('hull');
  if (kind === 'mode') return glyph('gate');
  return itemPicture(kind === 'level' ? 'reactor' : id);
}

// Missions ------------------------------------------------------------------------------------

function missionList(system: SystemView, actions: StarMapActions): HTMLElement {
  // In a chapter that is over nothing has to be done: there the planet keeps the focus.
  const next = system.progress === 'open' ? nextOf(system) : undefined;
  return el(
    'div',
    'mission-list',
    ...system.missions.map((mission) =>
      missionRow(mission, system, mission === next, actions.onOpenMission),
    ),
  );
}

function missionRow(
  mission: MissionView,
  system: SystemView,
  isFirst: boolean,
  onOpen: (id: string) => void,
): HTMLElement {
  const isLocked = mission.progress === 'locked';
  const isBoss = mission.type === 'boss';
  const isSecret = isBoss && !system.isBossKnown;
  const { bestSeconds } = mission;
  const item = button(
    [
      thumbnail(mission),
      el(
        'span',
        'mission-text',
        el('span', 'mission-name', isSecret ? UNKNOWN : tId('mission', mission.id)),
        el(
          'span',
          'mission-type',
          glyph(mission.type, 'mission-glyph'),
          tId('missionType', mission.type),
        ),
      ),
      ...(isLocked
        ? []
        : [
            el(
              'span',
              'mission-record',
              stars(mission.stars),
              bestSeconds ? bestTime(bestSeconds) : null,
            ),
          ]),
    ],
    {
      key: `mission-${mission.id}`,
      className: `mission is-${mission.progress}${isBoss ? ' is-boss' : ''}`,
      isDisabled: isLocked,
      isFirst,
      onClick: () => {
        onOpen(mission.id);
      },
    },
  );
  item.dataset.mission = mission.id;
  item.dataset.left = `system-${String(system.chapter)}`;
  return item;
}

function bestTime(seconds: number): HTMLElement {
  const node = el('span', 'mission-time', formatTime(seconds));
  node.title = t('map.bestTime');
  return node;
}

/** Small picture of a mission, dark behind a lock while there is no way to it. */
function thumbnail(mission: MissionView): HTMLElement {
  const url = missionPictureUrl(mission.id);
  return el(
    'span',
    `thumb is-${mission.progress}`,
    url ? latePicture(url, 'thumb-picture') : glyph(mission.type),
    mission.progress === 'locked' ? lockMark() : null,
  );
}

function footButtons(view: StarMapView, actions: StarMapActions): HTMLElement {
  return el(
    'div',
    'map-workshop button-row',
    button([glyph('engine'), el('span', 'button-text', t('map.workshop'))], {
      key: 'workshop',
      className: `button${view.canBuy ? ' is-inviting' : ''}`,
      onClick: actions.onWorkshop,
    }),
    view.endless
      ? button([glyph('gate'), el('span', 'button-text', t('title.endless'))], {
          key: 'endless',
          onClick: () => {
            actions.onEndless?.();
          },
        })
      : null,
  );
}

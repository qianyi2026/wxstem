/**
 * 叠宝石 · 浏览器试玩版（无 Cocos）
 *
 * - 规则全部复用 core 的纯 TS（StackGame / economy / ads / save / shop）；
 * - 广告三态复用 platform 的 MockPlatform；
 * - 渲染层是手写 DOM，存档落 localStorage；
 * - 产品要求：file:// 双击可玩，因此构建成单个 IIFE。
 */
import {
  DEFAULT_AD_RULES,
  SAVE_KEY,
  SHOP_ITEMS,
  SavePersister,
  StackGame,
  clearItemRewardCount,
  completeLevel,
  consumeItem,
  createDefaultSave,
  degradeCost,
  emptyRunAdUsage,
  evaluateAd,
  failSlotHint,
  itemCount,
  parseSave,
  purchaseItem,
  recordAdUse,
  shouldConfirmLeave,
  starStates,
  starsForRun,
  COLLECTION_ITEMS,
  collectionStars,
  collectionSummary,
  collectionUnlockedCount,
  recordCollectionRun,
  validateLevel,
} from '../../core/src/index';
import type { ItemKind, LevelConfig, RewardPlacement, RunAdUsage, SaveDataV1 } from '../../core/src/index';
import { MockPlatform } from '../../platform/src/index';
import type { RewardedStatus, StorageLike } from '../../platform/src/index';
import { LEVELS } from './generated/levels';
import { ABSTRACT_URLS, COLLECTION_LOCKED_URLS, TRINKET_URLS } from './generated/assets';

type Screen = 'home' | 'levels' | 'game' | 'result' | 'shop' | 'settings' | 'collection';
type AdMode = RewardedStatus;
type TileSkin = 'trinket' | 'abstract';

interface RunResult {
  readonly won: boolean;
  readonly stars: number;
  readonly coins: number;
  readonly itemReward: number;
  readonly moves: number;
  /** 本局首次解锁的图鉴编号（用于结算提示条） */
  readonly newItems: readonly string[];
  /** 结算后图鉴总解锁数（N/9） */
  readonly collectionUnlocked: number;
}

interface AppState {
  save: SaveDataV1;
  screen: Screen;
  game: StackGame | null;
  level: LevelConfig | null;
  levelIndex: number;
  runAds: RunAdUsage;
  runRevived: boolean;
  runItemUsed: boolean;
  result: RunResult | null;
  adMode: AdMode;
  /** 图案皮肤：拟物「口袋杂货」（默认）/ 抽象几何（降级备份） */
  tileSkin: TileSkin;
  busy: boolean;
  /** 简化动效（设置开关；与 prefers-reduced-motion 取或） */
  simpleMotion: boolean;
  /** 本帧需要播「升起」动画的方块（上层被取走后露出的） */
  revealIds: string[];
  /** 本次刚入槽的方块，用于槽位落位反馈 */
  dropBlockId: string | null;
  /** 设置页「清除全部数据」的二次确认态 */
  pendingClear: boolean;
}

const MAX_LEVEL = 40;
const AD_MODE_KEY = 'demo_web_ad_mode';
const SIMPLE_KEY = 'demo_web_simple';
const SKIN_KEY = 'demo_web_skin';
const AD_MODE_TEXT: Record<AdMode, string> = {
  watched: '必看成功',
  closed: '中途关闭',
  unavailable: '无填充',
};

const storage: StorageLike = {
  async get<T>(key: string): Promise<T | null> {
    const raw = localStorage.getItem(key);
    return raw === null ? null : (JSON.parse(raw) as T);
  },
  async set<T>(key: string, value: T): Promise<void> {
    localStorage.setItem(key, JSON.stringify(value));
  },
  async remove(key: string): Promise<void> {
    localStorage.removeItem(key);
  },
};

const persister = new SavePersister((save) => storage.set(SAVE_KEY, save));

const state: AppState = {
  save: createDefaultSave(todayKey()),
  screen: 'home',
  game: null,
  level: null,
  levelIndex: 1,
  runAds: emptyRunAdUsage(),
  runRevived: false,
  runItemUsed: false,
  result: null,
  adMode: readAdMode(),
  tileSkin: readSkin(),
  busy: false,
  simpleMotion: localStorage.getItem(SIMPLE_KEY) === '1',
  revealIds: [],
  dropBlockId: null,
  pendingClear: false,
};

let saveFailedOnce = false;

// ---------------- DOM 小工具 ----------------

type Child = Node | string | null | undefined | false;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, unknown> = {},
  children: Child[] = [],
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined) {
      continue;
    }
    if (key === 'class') {
      node.className = String(value);
    } else if (key === 'text') {
      node.textContent = String(value);
    } else if (key === 'html') {
      node.innerHTML = String(value);
    } else if (key === 'style') {
      for (const [prop, val] of Object.entries(value as Record<string, string>)) {
        if (prop.startsWith('--')) {
          node.style.setProperty(prop, val);
        } else {
          Object.assign(node.style, { [prop]: val });
        }
      }
    } else if (key.startsWith('on') && typeof value === 'function') {
      node.addEventListener(key.slice(2).toLowerCase(), value as EventListener);
    } else {
      node.setAttribute(key, String(value));
    }
  }
  for (const child of children) {
    if (child) {
      node.append(typeof child === 'string' ? document.createTextNode(child) : child);
    }
  }
  return node;
}

function todayKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function readAdMode(): AdMode {
  const saved = localStorage.getItem(AD_MODE_KEY);
  return saved === 'closed' || saved === 'unavailable' || saved === 'watched' ? saved : 'watched';
}

function readSkin(): TileSkin {
  return localStorage.getItem(SKIN_KEY) === 'abstract' ? 'abstract' : 'trinket';
}

/** 图案 1..9 → 当前皮肤下的 SVG（两套槽位一一对应） */
function patternUrl(pattern: number): string {
  const table = state.tileSkin === 'abstract' ? ABSTRACT_URLS : TRINKET_URLS;
  return table[(pattern - 1) % table.length];
}

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

let lastScreen: Screen | null = null;

/** 系统级降级：prefers-reduced-motion */
function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** 两条降级路径取或：系统设置或页内「简化动效」开关 */
function motionSimplified(): boolean {
  return state.simpleMotion || prefersReducedMotion();
}

function applyMotionPref(): void {
  document.body.classList.toggle('simple', motionSimplified());
}

function fitScreen(): void {
  const phone = document.getElementById('phone');
  if (!phone) {
    return;
  }
  const scale = Math.min(window.innerWidth / 375, window.innerHeight / 667, 430 / 375);
  phone.style.transform = `scale(${scale})`;
}

function beep(freq: number, duration = 0.07): void {
  if (!state.save.settings.sound) {
    return;
  }
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    audioCtx ??= new Ctx();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.06, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, audioCtx.currentTime + duration);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch {
    // 无音频环境静默降级
  }
}

let audioCtx: AudioContext | null = null;

function vibrate(): void {
  if (state.save.settings.vibrate && typeof navigator.vibrate === 'function') {
    navigator.vibrate(12);
  }
}

function toast(message: string): void {
  const phone = document.getElementById('phone');
  if (!phone) {
    return;
  }
  const node = el('div', { class: 'toast', text: message });
  phone.append(node);
  setTimeout(() => node.remove(), 1800);
}

async function persist(): Promise<boolean> {
  const ok = await persister.persist(state.save);
  if (!ok && !saveFailedOnce) {
    saveFailedOnce = true;
    toast('存档保存失败，本次改动仅保留在内存');
  }
  if (ok) {
    saveFailedOnce = false;
  }
  return ok;
}

// ---------------- 路由与渲染 ----------------

function render(): void {
  const app = document.getElementById('app');
  if (!app) {
    return;
  }
  const changingScreen = state.screen !== lastScreen;
  app.replaceChildren(renderScreen());
  const first = app.firstElementChild as HTMLElement | null;
  if (first && changingScreen && !motionSimplified()) {
    first.classList.add('page-enter');
  }
  lastScreen = state.screen;
  // 一次性动画标记在渲染后清掉，避免下次重绘重复播放
  state.revealIds = [];
  state.dropBlockId = null;
  fitScreen();
}

function renderScreen(): HTMLElement {
  switch (state.screen) {
    case 'levels':
      return renderLevels();
    case 'game':
      return renderGame();
    case 'result':
      return renderResult();
    case 'shop':
      return renderShop();
    case 'settings':
      return renderSettings();
    case 'collection':
      return renderCollection();
    default:
      return renderHome();
  }
}

function topbar(title: string, onBack?: () => void): HTMLElement {
  return el('div', { class: 'topbar' }, [
    el('button', { class: 'btn ghost sm', text: '返回', onclick: onBack ?? (() => go('home')) }),
    el('h1', { text: title }),
    el('span', { class: 'muted', text: `金币 ${state.save.coins}` }),
  ]);
}

function go(screen: Screen): void {
  state.screen = screen;
  render();
}

function renderHome(): HTMLElement {
  const locked = state.save.unlockedLevel;
  return el('div', { class: 'screen' }, [
    el('div', { class: 'hero' }, [
      el('div', { class: 'logo' }, [el('img', { src: patternUrl(2), alt: 'logo' })]),
      el('div', { class: 'title', text: '叠宝石' }),
      el('div', { class: 'subtitle', text: '叠起你的小收藏' }),
    ]),
    el('div', { class: 'coinbar', style: { justifyContent: 'center', marginTop: '18px' } }, [
      el('span', { class: 'dot' }),
      el('span', { text: `金币 ${state.save.coins}` }),
      el('span', { class: 'muted', text: `· 解锁 ${locked}/${MAX_LEVEL}` }),
    ]),
    el('div', { class: 'menu' }, [
      el('button', { class: 'btn', text: `继续第 ${locked} 关`, onclick: () => startLevel(locked) }),
      el('button', { class: 'btn ghost', text: '选择关卡', onclick: () => go('levels') }),
      el('button', { class: 'btn ghost', text: '金币商店', onclick: () => go('shop') }),
      el('button', { class: 'btn ghost', text: '图鉴', onclick: () => go('collection') }),
      el('button', { class: 'btn ghost', text: '设置', onclick: () => go('settings') }),
    ]),
    el('div', { class: 'footnote', text: `广告模拟：${AD_MODE_TEXT[state.adMode]}（设置页可切换）` }),
  ]);
}

function renderLevels(): HTMLElement {
  const cells: HTMLElement[] = [];
  for (let index = 1; index <= MAX_LEVEL; index += 1) {
    const unlocked = index <= state.save.unlockedLevel;
    const stars = state.save.levelStars[index - 1] ?? 0;
    const cleared = state.save.levelFirstClear[index - 1] === true;
    cells.push(
      el(
        'div',
        {
          class: `lv${unlocked ? '' : ' locked'}${cleared ? ' cleared' : ''}`,
          onclick: unlocked ? () => startLevel(index) : undefined,
        },
        [
          el('span', { text: String(index) }),
          el('span', { class: 'stars', text: unlocked ? '★'.repeat(stars) + '☆'.repeat(3 - stars) : '🔒' }),
        ],
      ),
    );
  }
  return el('div', { class: 'screen' }, [topbar('选择关卡'), el('div', { class: 'levels' }, cells)]);
}

function renderGame(): HTMLElement {
  const game = state.game;
  const level = state.level;
  if (!game || !level) {
    return renderHome();
  }
  const board = el('div', { class: 'board-wrap' });
  const cols = level.cols;
  const rows = level.rows;
  for (const block of level.blocks) {
    const placed = game.placementOf(block.id);
    if (!placed) {
      continue;
    }
    const clickable = game.isClickable(block.id);
    const cellW = 100 / cols;
    const cellH = 100 / rows;
    const size = 0.9;
    const offsetX = 0.05;
    const offsetY = 0.05;
    const style: Record<string, string> = {
      left: `${(placed.col + offsetX) * cellW}%`,
      top: `${(placed.row + offsetY) * cellH}%`,
      width: `${cellW * size}%`,
      height: `${cellH * size}%`,
      '--tx': `${placed.layer * 4}px`,
      '--ty': `${-placed.layer * 4}px`,
      zIndex: String(placed.layer * 100 + placed.row * 10 + placed.col),
    };
    {
      const isRevealed = state.revealIds.includes(block.id);
      board.append(
        el(
          'div',
          {
            class: `block${clickable ? '' : ' blocked'}${isRevealed ? ' reveal' : ''}`,
            'data-id': block.id,
            'data-pattern': String(block.pattern),
            style,
            onclick: clickable ? () => void clickBlock(block.id) : undefined,
          },
          [el('img', { src: patternUrl(block.pattern), alt: '' })],
        ),
      );
    }
  }

  const emptySlots = game.capacity - game.tray.length;
  const tray = el('div', { class: `tray${emptySlots === 1 ? ' danger' : ''}` });
  for (let index = 0; index < game.capacity; index += 1) {
    const slot = game.tray[index];
    const justLanded = slot !== undefined && state.dropBlockId === slot.blockId;
    tray.append(
      el(
        'div',
        {
          class: `slot${slot ? '' : ' empty'}${justLanded ? ' just-landed' : ''}`,
          ...(slot ? { 'data-slot': slot.blockId } : {}),
        },
        slot ? [el('img', { src: patternUrl(slot.pattern), alt: '' })] : [],
      ),
    );
  }

  return el('div', { class: 'screen' }, [
    el('div', { class: 'topbar' }, [
      el('button', { class: 'btn ghost sm', text: '返回', onclick: leaveGame }),
      el('h1', { text: `${level.name} · 步数 ${game.moves}` }),
      el('span', { class: 'muted', text: `剩余 ${game.remainingCount}` }),
    ]),
    board,
    tray,
    el('div', { class: 'tray-meta' }, [
      el('span', { text: `槽位 ${game.tray.length}/${game.capacity}${game.slotBoostApplied ? '（+3 已生效）' : ''}` }),
      el('span', { text: `今日广告 ${state.save.adDailyCount}/${DEFAULT_AD_RULES.dailyLimit}` }),
    ]),
    el('div', { class: 'tools' }, [
      toolButton('撤回', 'undo', () => void useItem('undo')),
      toolButton('洗牌', 'shuffle', () => void useItem('shuffle')),
      toolButton('移出', 'remove', () => void useItem('remove')),
    ]),
    el('div', { class: 'boosts' }, [
      el('button', {
        class: 'btn ghost',
        text: `看视频洗牌 (${state.runAds.boost}/${DEFAULT_AD_RULES.boostPerRun})`,
        onclick: () => void useBoost('boost_shuffle'),
      }),
      el('button', {
        class: 'btn ghost',
        text: game.slotBoostApplied ? '槽位 +3 已生效' : '看视频槽位 +3',
        onclick: () => void useBoost('boost_slots'),
      }),
    ]),
  ]);
}

function toolButton(name: string, kind: ItemKind, onClick: () => void): HTMLElement {
  const count = itemCount(state.save, kind);
  const used = kind === 'undo' ? state.game?.undoUsed ?? 0 : kind === 'shuffle' ? state.game?.shuffleUsed ?? 0 : state.game?.removeUsed ?? 0;
  const limit = kind === 'undo' ? 3 : kind === 'shuffle' ? 2 : 1;
  return el('button', {
    class: 'btn ghost',
    text: `${name} ${count}（${used}/${limit}）`,
    disabled: count <= 0 ? 'disabled' : undefined,
    onclick: onClick,
  });
}

/** 结算页「本局新收集」提示条：无新收集时不渲染，不放按钮、不挂广告 */
function collectionStrip(result: RunResult): HTMLElement {
  const icons = result.newItems.slice(0, 2).map((id) =>
    el('img', { class: 'strip-icon', src: TRINKET_URLS[Number(id) - 1], alt: '' }),
  );
  const allNames = result.newItems
    .map((id) => COLLECTION_ITEMS.find((meta) => meta.id === id)?.name)
    .filter((name): name is string => typeof name === 'string');
  // 最多列 2 个名字，其余用「等」收口，避免窄屏换行
  const names = `${allNames.slice(0, 2).join('、')}${allNames.length > 2 ? '等' : ''}`;
  return el('div', { class: 'collect-strip' }, [
    el('div', { class: 'strip-icons' }, icons),
    el('div', { class: 'strip-text' }, [
      el('div', { class: 'strip-title', text: `本局新收集 ${result.newItems.length} 件` }),
      el('div', { class: 'strip-sub', text: `${names} · 图鉴 ${result.collectionUnlocked}/9` }),
    ]),
  ]);
}

function renderResult(): HTMLElement {
  const result = state.result;
  if (!result) {
    return renderHome();
  }
  if (result.won) {
    const stars = starStates(result.stars);
    return el('div', { class: 'screen' }, [
      topbar('通关成功'),
      el('div', { class: 'result-panel' }, [
        el('div', { class: 'result-title', text: '通关成功' }),
        el(
          'div',
          { class: 'stars-big' },
          stars.map((on, index) =>
            el(
              'span',
              {
                class: `${on ? '' : 'off'}${on && !motionSimplified() ? ' star-pop' : ''}`,
                style: motionSimplified() ? {} : { animationDelay: `${index * 120}ms` },
              },
              [on ? '★' : '☆'],
            ),
          ),
        ),
        el('div', { class: 'row' }, [el('span', { text: '本局步数' }), el('b', { text: String(result.moves) })]),
        el('div', { class: 'row' }, [
          el('span', { text: result.coins >= 20 ? '首通奖励' : '重玩奖励' }),
          el('b', { class: 'gold', text: `+${result.coins} 金币` }),
        ]),
        result.itemReward > 0
          ? el('div', { class: 'row' }, [el('span', { text: '额外道具' }), el('b', { text: `×${result.itemReward}` })])
          : null,
        el('div', { class: 'row' }, [el('span', { text: '当前金币' }), el('b', { text: String(state.save.coins) })]),
        result.newItems.length > 0 ? collectionStrip(result) : null,
        el('div', { class: 'row' }, [
          el('span', { text: '已解锁' }),
          el('b', { text: `${state.save.unlockedLevel}/${MAX_LEVEL}` }),
        ]),
        el('div', { class: 'result-actions' }, [
          el('button', {
            class: 'btn',
            text: state.levelIndex < MAX_LEVEL ? '下一关' : '已是最后一关',
            disabled: state.levelIndex < MAX_LEVEL ? undefined : 'disabled',
            onclick: () => startLevel(Math.min(MAX_LEVEL, state.levelIndex + 1)),
          }),
          el('button', { class: 'btn ghost', text: '再玩一次', onclick: () => startLevel(state.levelIndex) }),
          el('button', { class: 'btn ghost', text: '金币商店', onclick: () => go('shop') }),
          el('button', { class: 'btn ghost', text: '返回首页', onclick: () => go('home') }),
        ]),
      ]),
    ]);
  }

  const game = state.game;
  const capacity = game?.capacity ?? 7;
  const reviveCost = degradeCost('revive');
  const decision = evaluateAd('revive', state.runAds, daily(), todayKey());
  const canAdRevive = !state.runRevived && decision.allowed;
  const canCoinRevive = !state.runRevived && state.save.coins >= reviveCost;
  const actions: HTMLElement[] = [];
  if (!state.runRevived) {
    actions.push(
      el('button', {
        class: 'btn',
        text: `看视频 · 清空 3 格继续（模拟：${AD_MODE_TEXT[state.adMode]}）`,
        onclick: () => void reviveByAd(),
      }),
    );
    actions.push(
      el('button', {
        class: 'btn ghost',
        text: `花 ${reviveCost} 金币 · 清空 3 格继续`,
        disabled: canCoinRevive ? undefined : 'disabled',
        onclick: () => void reviveByCoins(),
      }),
    );
  } else {
    actions.push(el('div', { class: 'muted', text: '本局复活次数已用完' }));
  }
  actions.push(el('button', { class: 'btn ghost', text: '重试本关', onclick: () => startLevel(state.levelIndex) }));
  actions.push(el('button', { class: 'btn ghost', text: '返回首页', onclick: () => go('home') }));

  return el('div', { class: 'screen' }, [
    topbar('差一点，再来一次'),
    el('div', { class: 'result-panel' }, [
      el('div', { class: 'result-title', text: '差一点，再来一次' }),
      el('div', { class: 'row' }, [el('span', { text: '本局步数' }), el('b', { text: String(result.moves) })]),
      el('div', { class: 'row' }, [
        el('span', { text: '槽位' }),
        el('b', { text: game ? `${game.tray.length}/${capacity}` : '满' }),
      ]),
      el('div', { class: 'muted', text: failSlotHint(capacity) }),
      el('div', { class: 'result-actions' }, actions),
    ]),
    canAdRevive ? null : el('div', { class: 'footnote', text: '广告入口按规则置灰时仍可重试本关' }),
  ]);
}

function renderShop(): HTMLElement {
  const cards = SHOP_ITEMS.map((item) => {
    const affordable = state.save.coins >= item.price;
    return el('div', { class: 'shop-card' }, [
      el('div', { class: 'shop-top' }, [
        el('span', { class: 'shop-name', text: item.name }),
        el('span', { class: 'muted', text: `已拥有 ${itemCount(state.save, item.item)}` }),
      ]),
      el('div', { class: 'shop-desc', text: item.desc }),
      el('div', { class: 'shop-bottom' }, [
        el('span', { class: 'gold', text: `${item.price} 金币` }),
        el('button', {
          class: `btn sm${affordable ? '' : ' ghost'}`,
          text: affordable ? '购买' : '金币不足',
          disabled: affordable ? undefined : 'disabled',
          onclick: () => buy(item.id),
        }),
      ]),
    ]);
  });
  return el('div', { class: 'screen' }, [
    topbar('金币商店'),
    el('div', { class: 'muted', text: `当前金币 ${state.save.coins} · 首通 20/30/40，重玩固定 10` }),
    el('div', { style: { marginTop: '12px' } }, cards),
    el('div', { class: 'footnote', text: '道具在局内优先于广告使用；使用道具会影响星级（最高 1★）' }),
  ]);
}

function renderCollection(): HTMLElement {
  const summary = collectionSummary(state.save.collection);
  const cells = COLLECTION_ITEMS.map((meta, index) => {
    const item = state.save.collection.items[meta.id];
    const stars = item ? collectionStars(item.c) : 0;
    if (!item) {
      return el('div', { class: 'collect-cell locked' }, [
        el('img', { class: 'silhouette', src: COLLECTION_LOCKED_URLS[index], alt: '' }),
        el('span', { class: 'badge-q', text: '?' }),
        el('div', { class: 'cname', text: '？？？' }),
      ]);
    }
    return el('div', { class: 'collect-cell' }, [
      el('img', { class: 'cicon', src: TRINKET_URLS[meta.pattern - 1], alt: meta.name }),
      el('div', { class: 'cname', text: meta.name }),
      el('div', { class: 'cdesc', text: meta.desc }),
      el('div', { class: 'marks' }, [0, 1, 2].map((i) => el('span', { class: i < stars ? 'mark on' : 'mark' }, ['●']))),
    ]);
  });
  const remaining = summary.remaining;
  return el('div', { class: 'screen' }, [
    topbar('杂货图鉴'),
    el('div', { class: 'collect-hint', text: `已解锁 ${summary.unlocked}/9 · 收藏印 ${summary.totalStars}/27` }),
    el('div', { class: 'collect-grid' }, cells),
    el('div', { class: 'collect-progress' }, [
      el('div', { class: 'bar' }, [el('div', { class: 'fill', style: { width: `${(summary.unlocked / 9) * 100}%` } })]),
      el('div', {
        class: 'progress-text',
        text:
          remaining > 0
            ? `再收集 ${remaining} 件，解锁『杂货铺开张』`
            : summary.totalStars < 27
              ? '杂货铺已开张 · 继续收集收藏印'
              : '杂货铺已开张 · 27 枚收藏印集齐',
      }),
    ]),
    el('div', { class: 'footnote', text: '首次消除即解锁；累计 10 / 40 / 120 次点亮 3 枚收藏印' }),
  ]);
}

function renderSettings(): HTMLElement {
  const sound = state.save.settings.sound;
  const vibrateOn = state.save.settings.vibrate;
  return el('div', { class: 'screen' }, [
    topbar('设置'),
    el('div', { class: 'setting' }, [
      el('div', {}, [el('div', { class: 'name', text: '音效' }), el('div', { class: 'hint', text: '点击/消除/通关提示音' })]),
      el('div', { class: `switch${sound ? ' on' : ''}`, onclick: () => toggleSetting('sound') }),
    ]),
    el('div', { class: 'setting' }, [
      el('div', {}, [el('div', { class: 'name', text: '振动' }), el('div', { class: 'hint', text: '移动端支持时生效' })]),
      el('div', { class: `switch${vibrateOn ? ' on' : ''}`, onclick: () => toggleSetting('vibrate') }),
    ]),
    el('div', { class: 'setting' }, [
      el('div', {}, [
        el('div', { class: 'name', text: '图案皮肤' }),
        el('div', { class: 'hint', text: '口袋杂货（拟物，默认）/ 抽象几何（降级备份）' }),
      ]),
      el(
        'select',
        {
          class: 'mode',
          onchange: (event: Event) => setSkin((event.target as HTMLSelectElement).value as TileSkin),
        },
        [
          el('option', { value: 'trinket', selected: state.tileSkin === 'trinket' ? 'selected' : undefined }, ['口袋杂货']),
          el('option', { value: 'abstract', selected: state.tileSkin === 'abstract' ? 'selected' : undefined }, ['抽象几何']),
        ],
      ),
    ]),
    el('div', { class: 'setting' }, [
      el('div', {}, [
        el('div', { class: 'name', text: '简化动效' }),
        el('div', { class: 'hint', text: '关闭飞行/粒子/转场，低端机更稳（系统减少动效时自动开启）' }),
      ]),
      el('div', {
        class: `switch${motionSimplified() ? ' on' : ''}`,
        onclick: toggleSimpleMotion,
      }),
    ]),
    el('div', { class: 'setting' }, [
      el('div', {}, [
        el('div', { class: 'name', text: '广告模拟' }),
        el('div', { class: 'hint', text: '必看成功 / 中途关闭 / 无填充（走金币降级）' }),
      ]),
      el(
        'select',
        { class: 'mode', onchange: (event: Event) => setAdMode((event.target as HTMLSelectElement).value as AdMode) },
        (['watched', 'closed', 'unavailable'] as AdMode[]).map((mode) =>
          el('option', { value: mode, selected: mode === state.adMode ? 'selected' : undefined }, [AD_MODE_TEXT[mode]]),
        ),
      ),
    ]),
    el('div', { class: 'setting' }, [
      el('div', {}, [
        el('div', { class: 'name', text: '存档' }),
        el('div', { class: 'hint', text: `localStorage 单键 ${SAVE_KEY}，关页面不丢` }),
      ]),
      el('button', {
        class: 'btn ghost sm',
        text: '清除全部数据',
        onclick: () => {
          state.pendingClear = true;
          render();
        },
      }),
    ]),
    state.pendingClear ? clearConfirmBox() : null,
    el('div', { class: 'footnote', text: '浏览器试玩版仅用于验收玩法，不含真实广告与微信能力' }),
  ]);
}

/** 清档二次确认：写明会失去多少关进度与多少件收藏 */
function clearConfirmBox(): HTMLElement {
  const cleared = state.save.levelFirstClear.filter((value) => value === true).length;
  const collectionCount = collectionUnlockedCount(state.save.collection);
  return el('div', { class: 'danger-box' }, [
    el('div', { class: 'danger-title', text: '清除全部数据？' }),
    el('div', { class: 'danger-text', text: `将失去 ${cleared} 关进度与 ${collectionCount} 件收藏` }),
    el('div', { class: 'danger-actions' }, [
      el('button', {
        class: 'btn danger',
        text: '确认清除',
        onclick: () => {
          localStorage.removeItem(SAVE_KEY);
          state.save = createDefaultSave(todayKey());
          state.game = null;
          state.result = null;
          state.pendingClear = false;
          void persist();
          toast('数据已清除');
          go('home');
        },
      }),
      el('button', {
        class: 'btn ghost',
        text: '取消',
        onclick: () => {
          state.pendingClear = false;
          render();
        },
      }),
    ]),
  ]);
}

// ---------------- 对局逻辑 ----------------

function daily(): { date: string; usedToday: number } {
  return { date: state.save.adDailyDate, usedToday: state.save.adDailyCount };
}

function startLevel(index: number): void {
  const level = LEVELS[index - 1];
  if (!level) {
    return;
  }
  state.level = level;
  state.levelIndex = index;
  state.game = new StackGame(level);
  state.runAds = emptyRunAdUsage();
  state.runRevived = false;
  state.runItemUsed = false;
  state.result = null;
  state.screen = 'game';
  render();
}

async function clickBlock(blockId: string): Promise<void> {
  const game = state.game;
  const level = state.level;
  if (!game || !level || game.status !== 'playing' || state.busy) {
    return;
  }
  const node = document.querySelector<HTMLElement>(`.block[data-id="${blockId}"]`);
  const pattern = game.patternOf(blockId) ?? 1;
  const sourceRect = node?.getBoundingClientRect() ?? null;
  const slotRects = new Map<string, DOMRect>();
  document.querySelectorAll<HTMLElement>('.slot[data-slot]').forEach((slot) => {
    slotRects.set(slot.dataset.slot as string, slot.getBoundingClientRect());
  });
  const previousClickable = new Set(
    Array.from(document.querySelectorAll<HTMLElement>('.block:not(.blocked)'))
      .map((block) => block.dataset.id)
      .filter((id): id is string => typeof id === 'string'),
  );

  const animate = !motionSimplified();
  state.busy = true;
  if (animate) {
    node?.classList.add('pressed');
    await delay(90);
  }

  const result = game.click(blockId);
  if (!result.accepted) {
    node?.classList.remove('pressed');
    state.busy = false;
    return;
  }

  const matchedIds = new Set<string>();
  let matchCount = 0;
  for (const event of result.events) {
    if (event.type === 'match') {
      matchCount += 1;
      for (const id of event.blockIds) {
        matchedIds.add(id);
      }
    }
  }
  const revealed: string[] = [];
  for (const block of level.blocks) {
    if (game.isClickable(block.id) && !previousClickable.has(block.id)) {
      revealed.push(block.id);
    }
  }

  const trayRect = document.querySelector<HTMLElement>('.tray')?.getBoundingClientRect() ?? null;
  const trayCenter = trayRect
    ? new DOMRect(trayRect.left + trayRect.width / 2 - 17, trayRect.top + trayRect.height / 2 - 17, 34, 34)
    : null;
  const combo = game.combo;
  const matchedRects = [...matchedIds]
    .map((id) => slotRects.get(id))
    .filter((rect): rect is DOMRect => rect !== undefined);

  if (matchCount > 0) {
    // 先飞向槽位，再做「80ms 停顿 → 60ms 闪白 → 260ms 错峰弹出」，最后统一重绘
    if (node) {
      node.style.visibility = 'hidden';
    }
    if (animate && sourceRect) {
      await animateFlight(sourceRect, trayCenter ?? sourceRect, pattern);
    }
    const matchedSlots = [...matchedIds]
      .map((id) => document.querySelector<HTMLElement>(`.slot[data-slot="${id}"]`))
      .filter((slot): slot is HTMLElement => slot !== null);
    if (animate && matchedSlots.length > 0) {
      await playMatchAnimation(matchedSlots);
    }
    state.revealIds = revealed;
    state.dropBlockId = null;
    render();
    if (animate) {
      burst(matchedRects, combo, matchCount);
      applyComboFeedback(combo, pattern);
    }
  } else {
    state.revealIds = revealed;
    state.dropBlockId = blockId;
    render();
    flipTray(slotRects);
    const slotNode = game.tray.some((slot) => slot.blockId === blockId)
      ? document.querySelector<HTMLElement>(`.slot[data-slot="${blockId}"]`)
      : null;
    const targetRect = slotNode?.getBoundingClientRect() ?? trayCenter;
    if (animate && sourceRect && targetRect) {
      await animateFlight(sourceRect, targetRect, pattern);
    }
  }

  beep(matchCount > 0 ? 780 : 520, matchCount > 0 ? 0.09 : 0.06);
  vibrate();

  state.busy = false;
  if (game.status === 'won') {
    await delay(animate ? 220 : 0);
    finishWin();
    return;
  }
  if (game.status === 'lost') {
    await delay(animate ? 120 : 0);
    finishLose();
  }
}

/**
 * 飞行动画：按下抬起后 40ms 目标点延迟 + 逐帧 lerp 0.35，
 * 末段 4px 过冲回正，总时长约 180ms；全程只改 transform。
 */
function animateFlight(from: DOMRect, to: DOMRect, pattern: number): Promise<void> {
  const startX = from.left + from.width / 2;
  const startY = from.top + from.height / 2;
  const endX = to.left + to.width / 2;
  const endY = to.top + to.height / 2;
  const dx = endX - startX;
  const dy = endY - startY;
  const length = Math.max(1, Math.hypot(dx, dy));
  const dirX = dx / length;
  const dirY = dy / length;
  const start = performance.now();
  const ghost = el('img', {
    class: 'flyer',
    src: patternUrl(pattern),
    alt: '',
    style: {
      left: `${from.left}px`,
      top: `${from.top}px`,
      width: `${from.width}px`,
      height: `${from.height}px`,
      opacity: '0.96',
      transition: 'none',
      transform: 'scale(1.08)',
    },
  });
  document.body.append(ghost);
  let currentX = startX;
  let currentY = startY;
  return new Promise((resolve) => {
    const tick = (now: number): void => {
      const elapsed = now - start;
      const targetVisible = elapsed >= 40; // 目标点延迟 40ms
      const targetX = targetVisible ? endX : startX;
      const targetY = targetVisible ? endY : startY;
      currentX += (targetX - currentX) * 0.35;
      currentY += (targetY - currentY) * 0.35;
      const progress = Math.min(1, elapsed / 180);
      const overshoot = elapsed > 140 ? Math.sin(((elapsed - 140) / 80) * Math.PI) * 4 : 0;
      ghost.style.transform =
        `translate(${currentX - startX + dirX * overshoot}px, ${currentY - startY + dirY * overshoot}px) ` +
        `scale(${1.08 - progress * 0.28}) rotate(${8 - progress * 8}deg)`;
      if (elapsed < 230) {
        requestAnimationFrame(tick);
      } else {
        ghost.remove();
        resolve();
      }
    };
    requestAnimationFrame(tick);
  });
}

/** 三消前的「吸住」与错峰弹出：80ms 停顿 → 60ms 闪白 → 260ms 弹出（错峰 30ms） */
async function playMatchAnimation(slots: HTMLElement[]): Promise<void> {
  for (const slot of slots) {
    slot.classList.add('match-hold');
  }
  await delay(80);
  for (const slot of slots) {
    slot.classList.add('flash');
  }
  await delay(60);
  slots.forEach((slot, index) => {
    slot.classList.remove('match-hold');
    slot.style.setProperty('--stagger', `${index * 30}ms`);
    slot.classList.add('match-pop');
  });
  await delay(260 + slots.length * 30);
}

/** 槽内让位：FLIP，按旧位置偏移后用 140ms/错峰 20ms 归位 */
function flipTray(oldRects: Map<string, DOMRect>): void {
  const slots = Array.from(document.querySelectorAll<HTMLElement>('.slot[data-slot]'));
  slots.forEach((slot, index) => {
    const id = slot.dataset.slot as string;
    const previous = oldRects.get(id);
    if (!previous || slot.classList.contains('just-landed')) {
      return;
    }
    const next = slot.getBoundingClientRect();
    const delta = previous.left - next.left;
    if (Math.abs(delta) < 1) {
      return;
    }
    slot.style.transition = 'none';
    slot.style.transform = `translateX(${delta}px)`;
    requestAnimationFrame(() => {
      slot.style.transition = `transform 140ms cubic-bezier(.2,.8,.2,1) ${index * 20}ms`;
      slot.style.transform = 'translateX(0)';
    });
  });
}

/** 连击递进：屏幕 zoom + 第 4 连起同图案微弹 */
function applyComboFeedback(combo: number, pattern: number): void {
  if (combo < 2) {
    return;
  }
  const app = document.getElementById('app');
  const level = Math.min(4, combo);
  app?.classList.add(`zoom-${level}`);
  setTimeout(() => app?.classList.remove('zoom-2', 'zoom-3', 'zoom-4'), 220);
  if (combo >= 4) {
    const same = Array.from(document.querySelectorAll<HTMLElement>(`.block[data-pattern="${pattern}"]:not(.blocked)`));
    same.forEach((block, index) => {
      block.style.setProperty('--stagger', `${index * 12}ms`);
      block.classList.add('micro');
      setTimeout(() => block.classList.remove('micro'), 520 + index * 12);
    });
  }
}

/** 三消反馈：粒子环形扩散 + 浮字，连击越高越亮越多 */
function burst(rects: DOMRect[], combo: number, matchCount: number): void {
  const strength = Math.min(3, Math.max(1, combo));
  // 连击粒子数按阿乐规格：12 / 16 / 22 / 24（封顶）
  const count = combo >= 4 ? 24 : combo === 3 ? 22 : combo === 2 ? 16 : 12;
  const colors = ['#E3A008', '#178E85', '#F2C14E', '#FFFFFF'];
  const center = rects.reduce(
    (acc, rect) => ({ x: acc.x + rect.left + rect.width / 2, y: acc.y + rect.top + rect.height / 2 }),
    { x: 0, y: 0 },
  );
  const cx = rects.length > 0 ? center.x / rects.length : window.innerWidth / 2;
  const cy = rects.length > 0 ? center.y / rects.length : window.innerHeight * 0.72;
  for (let index = 0; index < count; index += 1) {
    const angle = (Math.PI * 2 * index) / count + Math.random() * 0.4;
    const distance = 34 + Math.random() * 30 + strength * 10;
    const particle = el('span', {
      class: 'particle',
      style: {
        left: `${cx}px`,
        top: `${cy}px`,
        '--dx': `${Math.cos(angle) * distance}px`,
        '--dy': `${Math.sin(angle) * distance}px`,
        '--pc': colors[index % colors.length],
        animationDuration: `${380 + Math.random() * 160 - strength * 30}ms`,
        width: `${6 + strength}px`,
        height: `${6 + strength}px`,
      },
    });
    document.body.append(particle);
    setTimeout(() => particle.remove(), 640);
  }
  const ring = el('div', {
    class: 'ring',
    style: { left: `${cx - 120}px`, top: `${cy - 120}px`, width: '240px', height: '240px' },
  });
  document.body.append(ring);
  setTimeout(() => ring.remove(), 360);
  const label = combo >= 2 ? `连击 ×${combo}` : matchCount > 1 ? `连消 ×${matchCount}` : '消除 +1';
  const float = el('div', {
    class: 'float-text',
    text: label,
    style: {
      left: `${cx}px`,
      top: `${cy - 18}px`,
      fontSize: combo >= 2 ? '22px' : '18px',
      color: combo >= 2 ? '#F2C14E' : '#FFFFFF',
    },
  });
  document.body.append(float);
  setTimeout(() => float.remove(), 720);
}

function finishWin(): void {
  const game = state.game;
  const level = state.level;
  if (!game || !level) {
    return;
  }
  const previous = state.save.levels[level.id];
  const firstClear = !previous || !previous.cleared;
  const stars = starsForRun({
    revived: state.runRevived || game.revived,
    usedItem: state.runItemUsed,
    maxCombo: game.maxCombo,
  });
  const before = state.save.coins;
  state.save = completeLevel(state.save, {
    levelId: level.id,
    levelIndex: state.levelIndex,
    moves: game.moves,
    today: todayKey(),
    starRating: stars,
  });
  // 图鉴：按本局消除过的图案累加（星星由 c 实时算，不落库）
  const collected = recordCollectionRun(
    state.save.collection,
    game.patternClearCounts,
    Math.floor(Date.now() / 1000),
  );
  state.save = { ...state.save, collection: collected.collection };
  state.result = {
    won: true,
    stars,
    coins: state.save.coins - before,
    itemReward: clearItemRewardCount({ stars, levelIndex: state.levelIndex, firstClear }),
    moves: game.moves,
    newItems: collected.unlockedIds,
    collectionUnlocked: collectionSummary(collected.collection).unlocked,
  };
  void persist();
  beep(880, 0.12);
  state.screen = 'result';
  render();
}

function finishLose(): void {
  const game = state.game;
  if (!game) {
    return;
  }
  state.result = { won: false, stars: 0, coins: 0, itemReward: 0, moves: game.moves };
  beep(220, 0.16);
  state.screen = 'result';
  render();
}

function leaveGame(): void {
  const game = state.game;
  if (game && shouldConfirmLeave(game.status)) {
    showConfirm('退出将丢失本局进度，确定返回首页？', () => {
      state.game = null;
      go('home');
    });
    return;
  }
  go('home');
}

function useItem(kind: ItemKind): void {
  const game = state.game;
  if (!game || game.status !== 'playing' || state.busy) {
    return;
  }
  if (itemCount(state.save, kind) <= 0) {
    toast('道具不足，可去商店购买');
    return;
  }
  const result = kind === 'undo' ? game.undoLastPick() : kind === 'remove' ? game.removeFromTray() : game.shufflePatterns();
  if (!result.ok) {
    toast(result.reason === 'limit' ? '本局次数已用完' : '当前条件不满足');
    return;
  }
  const consumed = consumeItem(state.save, kind);
  if (!consumed.ok) {
    toast('道具不足');
    return;
  }
  state.save = consumed.save;
  state.runItemUsed = true;
  void persist();
  beep(620);
  render();
}

async function reviveByAd(): Promise<void> {
  const game = state.game;
  if (!game || game.status !== 'lost' || state.runRevived || state.busy) {
    return;
  }
  const decision = evaluateAd('revive', state.runAds, daily(), todayKey());
  if (!decision.allowed) {
    toast(decision.reason === 'daily_limit' ? '今日广告次数已用完' : '本局广告次数已用完');
    return;
  }
  state.busy = true;
  const status = await playAd('看视频 · 复活');
  state.busy = false;
  if (status === 'closed') {
    toast('未看完广告：不发奖、不扣次数');
    render();
    return;
  }
  if (status === 'unavailable') {
    toast('广告暂不可用，可花金币复活');
    render();
    return;
  }
  recordAd('revive');
  game.revive(3);
  state.runRevived = true;
  state.screen = 'game';
  render();
}

async function reviveByCoins(): Promise<void> {
  const game = state.game;
  const cost = degradeCost('revive');
  if (!game || game.status !== 'lost' || state.runRevived || state.save.coins < cost || state.busy) {
    toast('金币不足');
    return;
  }
  state.save = { ...state.save, coins: state.save.coins - cost };
  void persist();
  game.revive(3);
  state.runRevived = true;
  state.screen = 'game';
  render();
}

async function useBoost(kind: 'boost_shuffle' | 'boost_slots'): Promise<void> {
  const game = state.game;
  if (!game || game.status !== 'playing' || state.busy) {
    return;
  }
  if (kind === 'boost_slots' && game.slotBoostApplied) {
    toast('本局槽位上限已是 10');
    return;
  }
  const decision = evaluateAd(kind, state.runAds, daily(), todayKey());
  if (!decision.allowed) {
    toast(decision.reason === 'daily_limit' ? '今日广告次数已用完' : '本局广告次数已用完');
    return;
  }
  state.busy = true;
  const status = await playAd(kind === 'boost_shuffle' ? '看视频 · 洗牌' : '看视频 · 槽位 +3');
  state.busy = false;
  if (status === 'watched') {
    recordAd(kind);
    applyBoost(kind);
    toast(kind === 'boost_shuffle' ? '已洗牌' : '槽位 +3（本局有效）');
    render();
    return;
  }
  if (status === 'closed') {
    toast('未看完广告：不发奖、不扣次数');
    render();
    return;
  }
  const cost = degradeCost(kind);
  if (state.save.coins < cost) {
    toast('广告暂不可用，金币不足');
    render();
    return;
  }
  state.save = { ...state.save, coins: state.save.coins - cost };
  void persist();
  applyBoost(kind);
  toast(`广告不可用，花费 ${cost} 金币`);
  render();
}

function applyBoost(kind: 'boost_shuffle' | 'boost_slots'): void {
  if (!state.game) {
    return;
  }
  if (kind === 'boost_shuffle') {
    state.game.shufflePatterns();
  } else {
    state.game.addSlots(3);
  }
}

function recordAd(kind: RewardPlacement): void {
  const recorded = recordAdUse(kind, state.runAds, daily(), todayKey());
  state.runAds = recorded.run;
  state.save = {
    ...state.save,
    adDailyDate: recorded.daily.date,
    adDailyCount: recorded.daily.usedToday,
    adTotalUsed: state.save.adTotalUsed + 1,
  };
  void persist();
}

function buy(itemId: string): void {
  const result = purchaseItem(state.save, itemId);
  if (!result.ok) {
    toast(result.reason === 'not_enough_coins' ? '金币不足' : '该道具已达上限');
    return;
  }
  state.save = result.save;
  void persist();
  beep(700);
  toast('购买成功');
  render();
}

function toggleSetting(key: 'sound' | 'vibrate'): void {
  state.save = {
    ...state.save,
    settings: { ...state.save.settings, [key]: !state.save.settings[key] },
  };
  void persist();
  if (key === 'sound' && state.save.settings.sound) {
    beep(660);
  }
  render();
}

function setAdMode(mode: AdMode): void {
  state.adMode = mode;
  localStorage.setItem(AD_MODE_KEY, mode);
  toast(`广告模拟：${AD_MODE_TEXT[mode]}`);
  render();
}

function toggleSimpleMotion(): void {
  state.simpleMotion = !state.simpleMotion;
  localStorage.setItem(SIMPLE_KEY, state.simpleMotion ? '1' : '0');
  applyMotionPref();
  toast(state.simpleMotion ? '已开启简化动效' : '已恢复完整动效');
  render();
}

function setSkin(skin: TileSkin): void {
  state.tileSkin = skin;
  localStorage.setItem(SKIN_KEY, skin);
  toast(skin === 'trinket' ? '皮肤：口袋杂货' : '皮肤：抽象几何');
  render();
}

// ---------------- 广告模拟与确认弹层 ----------------

function overlay(content: HTMLElement): HTMLElement {
  return el('div', { class: 'modal' }, [content]);
}

async function playAd(title: string): Promise<AdMode> {
  const phone = document.getElementById('phone');
  const platform = new MockPlatform({
    rewardedStatus: state.adMode,
  });
  const dialog = overlay(
    el('div', { class: 'card' }, [
      el('h3', { text: title }),
      el('div', { class: 'spinner' }),
      el('p', { text: `正在模拟激励视频（${AD_MODE_TEXT[state.adMode]}）…` }),
    ]),
  );
  phone?.append(dialog);
  await delay(700);
  const result = await platform.showRewardedVideo('demo-web-ad');
  dialog.remove();
  return result.status;
}

function showConfirm(message: string, onConfirm: () => void): void {
  const phone = document.getElementById('phone');
  const dialog = overlay(
    el('div', { class: 'card' }, [
      el('h3', { text: '确认退出' }),
      el('p', { text: message }),
      el('div', { class: 'result-actions' }, [
        el('button', { class: 'btn danger', text: '退出并返回首页', onclick: () => { dialog.remove(); onConfirm(); } }),
        el('button', { class: 'btn ghost', text: '继续游戏', onclick: () => dialog.remove() }),
      ]),
    ]),
  );
  phone?.append(dialog);
}

// ---------------- 自检（?selftest=1，可在 file:// 下跑） ----------------

/**
 * 浏览器内自检用的搜索器（仅测试用，不影响正常玩法）。
 *
 * StackGame 没有暴露克隆接口，这里用反射复制内部状态做 beam search：
 * 每层保留得分最高的若干局面，直到通关或搜索宽度耗尽。
 * 构建未压缩，属性名保持可读；仅用于 ?selftest=1。
 */
type GameInternals = StackGame & Record<string, unknown>;

function cloneGame(source: StackGame, level: LevelConfig): StackGame {
  const clone = new StackGame(level) as GameInternals;
  const origin = source as unknown as GameInternals;
  const blockMap = new Map<string, unknown>();
  for (const [id, block] of origin.blocks as Map<string, Record<string, unknown>>) {
    blockMap.set(id, { ...block });
  }
  const stacks = new Map<string, unknown[]>();
  for (const [cell, blocks] of origin.stacks as Map<string, Array<{ id: string }>>) {
    stacks.set(
      cell,
      blocks.map((block) => blockMap.get(block.id)),
    );
  }
  clone.blocks = blockMap;
  clone.stacks = stacks;
  clone.remaining = new Set(origin.remaining as Set<string>);
  clone.traySlots = (origin.traySlots as Array<Record<string, unknown>>).map((slot) => ({ ...slot }));
  for (const key of [
    'statusValue',
    'capacityValue',
    'movesValue',
    'matchedValue',
    'seqValue',
    'undoUsedValue',
    'removeUsedValue',
    'shuffleUsedValue',
    'revivedValue',
    'reviveUsedValue',
    'comboValue',
    'maxComboValue',
    'lastMatchAt',
  ]) {
    clone[key] = origin[key];
  }
  return clone as unknown as StackGame;
}

function signature(game: StackGame): string {
  const internals = game as unknown as GameInternals;
  const remaining = [...(internals.remaining as Set<string>)].sort().join(',');
  return `${remaining}#${game.tray.map((slot) => slot.pattern).join(',')}#${game.capacity}#${game.matched}`;
}

function solveLevel(level: LevelConfig, width = 24): boolean {
  const total = level.blocks.length;
  let beam: Array<{ game: StackGame; score: number }> = [{ game: new StackGame(level), score: 0 }];
  for (let depth = 0; depth < 120; depth += 1) {
    const next = new Map<string, { game: StackGame; score: number }>();
    for (const node of beam) {
      if (node.game.status === 'won') {
        return true;
      }
      if (node.game.status !== 'playing') {
        continue;
      }
      const clickable = level.blocks.map((block) => block.id).filter((id) => node.game.isClickable(id));
      for (const id of clickable) {
        const child = cloneGame(node.game, level);
        const result = child.click(id, depth * 1000);
        if (!result.accepted || child.status === 'lost') {
          continue;
        }
        if (child.status === 'won') {
          return true;
        }
        const score = child.matched * 100000 + (total - child.remainingCount) * 100 - child.tray.length * 30 + child.capacity;
        const key = signature(child);
        const previous = next.get(key);
        if (!previous || previous.score < score) {
          next.set(key, { game: child, score });
        }
      }
    }
    if (next.size === 0) {
      break;
    }
    beam = [...next.values()].sort((a, b) => b.score - a.score).slice(0, width);
  }
  return beam.some((node) => node.game.status === 'won');
}

async function runSelfTest(): Promise<void> {
  const report: Record<string, unknown> = {
    levels: LEVELS.length,
    valid: 0,
    solved: 0,
    unsolved: [] as string[],
    checks: {} as Record<string, unknown>,
  };
  const unsolved = report.unsolved as string[];
  for (const level of LEVELS) {
    try {
      if (validateLevel(level).ok) {
        report.valid = (report.valid as number) + 1;
      } else {
        unsolved.push(`${level.id}:invalid`);
      }
      if (solveLevel(level)) {
        report.solved = (report.solved as number) + 1;
      } else {
        unsolved.push(`${level.id}:search_limit`);
      }
    } catch (error) {
      unsolved.push(`${level.id}:error:${String(error).slice(0, 60)}`);
    }
  }

  const checks = report.checks as Record<string, unknown>;
  checks.stars = [
    starsForRun({ revived: true, usedItem: false, maxCombo: 3 }),
    starsForRun({ revived: false, usedItem: true, maxCombo: 3 }),
    starsForRun({ revived: false, usedItem: false, maxCombo: 0 }),
    starsForRun({ revived: false, usedItem: false, maxCombo: 3 }),
  ];
  const adStates: AdMode[] = ['watched', 'closed', 'unavailable'];
  checks.ads = [] as string[];
  for (const mode of adStates) {
    const platform = new MockPlatform({ rewardedStatus: mode });
    const result = await platform.showRewardedVideo('demo');
    (checks.ads as string[]).push(result.status);
  }
  const purchase = purchaseItem(createDefaultSave(todayKey()), 'undo_pack');
  checks.purchase = purchase.ok;
  const parsed = parseSave(JSON.parse(JSON.stringify(createDefaultSave(todayKey()))), todayKey());
  checks.saveRoundTrip = parsed.coins;
  checks.slotLimits = [new StackGame(LEVELS[0]).capacity, (() => {
    const g = new StackGame(LEVELS[0]);
    g.addSlots(3);
    g.addSlots(3);
    return g.capacity;
  })()];

  const pre = el('pre', { id: 'selftest', text: JSON.stringify(report, null, 2) });
  document.body.append(pre);
  document.title = 'selftest:done';
}

// ---------------- 启动 ----------------

function boot(): void {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    state.save = parseSave(raw ? JSON.parse(raw) : null, todayKey());
  } catch {
    state.save = createDefaultSave(todayKey());
  }
  window.addEventListener('resize', fitScreen);
  // 自动化验收用只读探针（不影响玩法）
  (window as unknown as { __demo: unknown }).__demo = {
    busy: () => state.busy,
    screen: () => state.screen,
    skin: () => state.tileSkin,
  };
  applyMotionPref();
  const motionMedia = typeof window.matchMedia === 'function' ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
  motionMedia?.addEventListener?.('change', () => {
    applyMotionPref();
    render();
  });
  const levelParam = Number(new URLSearchParams(location.search).get('level'));
  if (Number.isInteger(levelParam) && levelParam >= 1 && levelParam <= MAX_LEVEL) {
    startLevel(levelParam);
  } else {
    render();
  }
  if (location.search.includes('selftest')) {
    void runSelfTest();
  }
}

boot();

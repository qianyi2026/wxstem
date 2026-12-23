/**
 * 激励视频遮罩层（R1 D-03/D-04）：
 * - 不切换场景，覆盖在当前页面之上；
 * - 广告位 ID 由 configs/ads.json 提供，缺失时「看视频」置灰并给出金币/道具兜底；
 * - 三态结果：watched 发奖 / closed 不发奖不扣费 / unavailable 提示兜底（R1 D-01）。
 */
import { Node } from 'cc';
import { planAdOutcome } from '../generated/core/index';
import type { RewardPlacement } from '../generated/core/index';
import { GameContext } from '../app/GameContext';
import { isRealAdUnit } from '../app/AdConfig';
import type { RewardedStatus } from '../generated/platform/index';
import { COLORS, blockInput, canvasRoot, makeButton, makeLabel, makeRect } from './UiKit';

export interface AdMaskFallback {
  readonly label: string;
  readonly onSelect: () => void;
}

export interface AdMaskOptions {
  readonly placement: RewardPlacement;
  readonly title: string;
  readonly desc: string;
  readonly adUnitId: string;
  readonly onWatched: () => void;
  readonly fallback?: AdMaskFallback;
  /** 金币兜底价格，用于判断余额是否足够 */
  readonly fallbackCost?: number;
  readonly onClose?: () => void;
}

/** 播放激励视频并按 5s 未就绪视为 unavailable；异常一律降级为 unavailable */
export async function playRewardedStatus(adUnitId: string): Promise<RewardedStatus> {
  if (!isRealAdUnit(adUnitId)) {
    return 'unavailable';
  }
  try {
    const timeout = new Promise<RewardedStatus>((resolve) => setTimeout(() => resolve('unavailable'), 5000));
    const played = GameContext.instance.platform
      .showRewardedVideo(adUnitId)
      .then((result) => result.status)
      .catch((): RewardedStatus => 'unavailable');
    return await Promise.race([played, timeout]);
  } catch {
    return 'unavailable';
  }
}

export function openAdMask(options: AdMaskOptions): Node {
  const root = canvasRoot();
  const layer = makeRect(root, 'ad-mask', 720, 1280, 0, 0, COLORS.overlay);
  blockInput(layer);
  const panel = makeRect(layer, 'ad-panel', 600, 640, 0, 0, COLORS.card, 24);
  makeLabel(panel, options.title, 36, COLORS.primaryDark, 0, 250);
  makeLabel(panel, options.desc, 22, COLORS.muted, 0, 195, 540);

  const adReady = isRealAdUnit(options.adUnitId);
  const status = makeLabel(
    panel,
    adReady ? '观看完整激励视频后发放奖励' : '广告位未配置，请使用金币/道具继续',
    20,
    adReady ? COLORS.text : COLORS.danger,
    0,
    135,
    540,
  );

  let busy = false;
  const close = (): void => {
    layer.destroy();
  };

  makeButton(panel, adReady ? '看视频' : '广告暂不可用', 420, 78, 0, 55, () => void play(), COLORS.primary, adReady);
  let fallbackNode: Node | null = null;
  if (options.fallback) {
    const fallback = options.fallback;
    fallbackNode = makeButton(panel, fallback.label, 420, 76, 0, -45, () => {
      close();
      fallback.onSelect();
    }, COLORS.primaryDark);
    // 广告可用时默认不展示金币出口；播放失败（unavailable）后再出现
    fallbackNode.active = !adReady;
  }
  makeButton(panel, '取消', 300, 66, 0, options.fallback ? -145 : -60, () => {
    close();
    options.onClose?.();
  }, COLORS.muted);

  async function play(): Promise<void> {
    if (busy) {
      return;
    }
    busy = true;
    status.string = '广告加载中…';
    const result = await playRewardedStatus(options.adUnitId);
    busy = false;
    if (result === 'watched') {
      close();
      options.onWatched();
      return;
    }
    if (result === 'closed') {
      // 未看完：不扣金币、不扣次数、不执行效果，可再次尝试
      status.string = '广告未看完，本次不消耗次数与金币';
      return;
    }
    const action = planAdOutcome(result, GameContext.instance.saveData.coins, options.fallbackCost ?? Number.POSITIVE_INFINITY);
    if (action === 'charge_coins') {
      if (fallbackNode) {
        fallbackNode.active = true;
      }
      status.string = '广告暂不可用，请使用下方金币入口';
      return;
    }
    status.string = options.fallback ? '广告暂不可用，且金币不足，请稍后再试' : '广告暂不可用，请稍后再试';
  }

  return layer;
}

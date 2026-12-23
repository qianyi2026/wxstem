# Q-09 回填：实际使用的微信 API 与最低基础库版本

> 用途：解除《玩法规格补充说明 v1.1》Q-09「最低基础库版本」阻塞。
> 结论以本仓库当前实现为准（对应提交：M3 + v1.1 对齐版本）。

## 结论

- **最低基础库：2.1.0**（由 `wx.vibrateShort` 决定，当前实现用到的最高版本 API）
- **最低微信客户端：8.0.0**（产品口径，不做硬拦截）
- 低于阈值时：游戏可正常玩，**仅广告入口不可用**，自动走金币降级（复活 50 / 增益 30）；启动页提示一次「请升级微信到最新版本以获得完整体验」。
- 判定逻辑：`GameContext.boot()` 读取 `getSystemInfoSync()` 的 `version`（微信版本）与 `SDKVersion`（基础库版本），与 `MIN_WECHAT_VERSION` / `MIN_SDK_VERSION` 比较，结果写入 `adSupported`。

## 实际使用的 API 清单

| API | 最低基础库 | 调用位置 | 用途 / 缺省行为 |
| --- | --- | --- | --- |
| `wx.getStorageSync` | 1.0.0 | `platform/src/wechat/wechat-platform.ts` | 读本地存档 `save_v1`；异常时返回 null，走默认存档 |
| `wx.setStorageSync` | 1.0.0 | 同上 | 写本地存档；异常向调用方抛出，由页面提示 |
| `wx.removeStorageSync` | 1.0.0 | 同上 | 清档预留接口（当前版本未在业务流程调用） |
| `wx.getSystemInfoSync` | 1.0.0（`SDKVersion` 字段自 1.1.0 起提供） | 同上 | 屏幕尺寸/安全区与版本判定；缺失字段按不支持处理 |
| `wx.createRewardedVideoAd` | 2.0.4 | 同上 | 激励视频（复活 / 洗牌 / +3 槽）；加载失败或 5s 未就绪切金币降级 |
| `wx.vibrateShort` | 2.1.0 | 同上 | 消除/失败的短震动；运行时用 `typeof` 兜底，缺失则静默跳过 |
| `wx.hideShareMenu` | 1.1.0 | 同上 | 启动时隐藏右上角转发菜单（首版不做分享链路）；缺失则跳过 |
| `wx.login` | 1.0.0 | 同上 | 适配层已实现，**当前版本未调用**（零采集、无账号体系） |
| `wx.shareAppMessage` | 1.0.0 | 同上 | 适配层已实现，**当前版本未调用**（首版无分享入口） |

## 说明

- 首版零采集零上报：未使用任何网络请求、统计、云开发或开放数据域 API。
- 广告位 ID 已改为配置读取（`configs/ads.json` → `assets/resources/configs/ads.json`），留空时广告入口置灰并走金币/道具兜底，不再硬编码 mock。
- 若后续启用登录/分享/广告位，最低基础库仍为 2.1.0；只有新增更高版本 API（如 `wx.createRewardedVideoAd` 的多例模式、`wx.getSystemInfo` 替代接口等）时才需要重新回填本文件。

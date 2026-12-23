/**
 * ESM resolve 钩子：相对路径无扩展名时尝试补 .ts。
 * 仅影响 Node 侧运行（测试 / CLI），不参与 Cocos 构建。
 */
export async function resolve(specifier, context, nextResolve) {
  const hasExt = /\.[cm]?[jt]sx?$/.test(specifier);
  if (specifier.startsWith('.') && !hasExt) {
    try {
      return await nextResolve(`${specifier}.ts`, context);
    } catch {
      // 交给默认解析，保留原始报错信息
    }
  }
  return nextResolve(specifier, context);
}

/**
 * 隐私政策文档校验（纯函数）：支持 paragraph / list / note / table 四种块。
 * 供设置页渲染前校验，也可在 CI 中核对分节数量与块类型覆盖。
 */
export type PrivacyBlockType = 'paragraph' | 'list' | 'note' | 'table';

export interface PrivacyBlock {
  readonly type: PrivacyBlockType;
  readonly text?: string;
  readonly ordered?: boolean;
  readonly items?: readonly string[];
  readonly head?: readonly string[];
  readonly rows?: readonly (readonly string[])[];
}

export interface PrivacySection {
  readonly id?: string;
  readonly title: string;
  readonly blocks: readonly PrivacyBlock[];
}

export interface PrivacyDocument {
  readonly schemaVersion?: number;
  readonly title: string;
  readonly summaryLine?: string;
  readonly meta?: {
    readonly version?: string;
    readonly effectiveDate?: string;
    readonly updatedDate?: string;
    readonly operator?: string;
    readonly contactEmail?: string;
    readonly contactAddress?: string;
    readonly responseSla?: string;
  };
  readonly sections: readonly PrivacySection[];
  readonly footer?: { readonly text?: string };
}

export interface PrivacyValidation {
  readonly ok: boolean;
  readonly issues: readonly string[];
  readonly sectionCount: number;
  readonly blockTypes: readonly PrivacyBlockType[];
}

const BLOCK_TYPES: readonly PrivacyBlockType[] = ['paragraph', 'list', 'note', 'table'];

export function validatePrivacyDocument(raw: unknown): PrivacyValidation {
  const issues: string[] = [];
  const types = new Set<PrivacyBlockType>();
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, issues: ['隐私政策配置缺失或不是对象'], sectionCount: 0, blockTypes: [] };
  }
  const data = raw as Record<string, unknown>;
  if (typeof data.title !== 'string' || data.title.trim().length === 0) {
    issues.push('缺少 title');
  }
  if (!Array.isArray(data.sections)) {
    return { ok: false, issues: [...issues, '缺少 sections 数组'], sectionCount: 0, blockTypes: [] };
  }
  const sections = data.sections as unknown[];
  sections.forEach((section, index) => {
    if (!section || typeof section !== 'object') {
      issues.push(`第 ${index + 1} 节不是对象`);
      return;
    }
    const item = section as Record<string, unknown>;
    if (typeof item.title !== 'string' || item.title.trim().length === 0) {
      issues.push(`第 ${index + 1} 节缺少标题`);
    }
    if (!Array.isArray(item.blocks) || item.blocks.length === 0) {
      issues.push(`第 ${index + 1} 节缺少内容块`);
      return;
    }
    for (const block of item.blocks as unknown[]) {
      if (!block || typeof block !== 'object') {
        issues.push(`第 ${index + 1} 节存在非法内容块`);
        continue;
      }
      const type = (block as Record<string, unknown>).type;
      if (typeof type !== 'string' || !BLOCK_TYPES.includes(type as PrivacyBlockType)) {
        issues.push(`第 ${index + 1} 节存在未知块类型：${String(type)}`);
        continue;
      }
      types.add(type as PrivacyBlockType);
    }
  });
  return {
    ok: issues.length === 0,
    issues,
    sectionCount: sections.length,
    blockTypes: [...types].sort(),
  };
}

/** 每页一节，避免长文案超出屏幕；返回按页切分的节数组 */
export function paginatePrivacySections(sections: readonly PrivacySection[], perPage = 1): PrivacySection[][] {
  const size = Math.max(1, Math.floor(perPage));
  const pages: PrivacySection[][] = [];
  for (let i = 0; i < sections.length; i += size) {
    pages.push(sections.slice(i, i + size));
  }
  return pages;
}

import type { ToolCategory, ToolEntry } from '../../core/models/tool.model';

export type CategoryFilter = ToolCategory | 'all';

/** 依分類與關鍵字篩選（空白分隔的每個詞都要符合），釘選的工具排在最前面。 */
export function filterTools(
  tools: readonly ToolEntry[],
  query: string,
  category: CategoryFilter,
  pinned: readonly string[],
): ToolEntry[] {
  const terms = query.normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean);
  const matched = tools.filter((tool) => {
    if (category !== 'all' && tool.category !== category) return false;
    const haystack = `${tool.id} ${tool.name} ${tool.description}`.normalize('NFKC').toLowerCase();
    return terms.every((term) => haystack.includes(term));
  });
  return [
    ...matched.filter((tool) => pinned.includes(tool.id)),
    ...matched.filter((tool) => !pinned.includes(tool.id)),
  ];
}

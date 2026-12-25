import tools from '../../../assets/data/tools.json';
import type { ToolEntry } from '../../core/models/tool.model';
import { filterTools } from './tools.filter';

describe('filterTools', () => {
  const all = tools as ToolEntry[];
  const ids = (...args: [string, 'all' | 'work' | 'life', string[]]) => filterTools(all, ...args).map((t) => t.id);

  it('matches every term, ignoring case and width', () => {
    expect(ids('ｃｓｖ 關貿', 'all', [])).toEqual(['tradevan-parser']);
    expect(ids('不存在', 'all', [])).toEqual([]);
  });

  it('filters by category and puts pinned tools first', () => {
    const result = ids('', 'life', ['market-brief', 'json-formatter']);
    expect(result[0]).toBe('market-brief');
    expect(result).not.toContain('json-formatter');
    expect(ids('', 'all', []).length).toBe(all.length);
  });
});

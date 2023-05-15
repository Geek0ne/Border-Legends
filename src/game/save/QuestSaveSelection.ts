/**
 * 边境传说 - 关卡任务存档选择
 * 读档时只恢复当前关卡的任务，避免跨关卡串档
 */

import { QuestSaveEntry } from '../../types';
import { LevelId } from '../../data/levels/LevelDefs';

export function selectQuestSaveForLevel(
  byLevel: Record<string, QuestSaveEntry[]> | undefined,
  levelId: LevelId,
  legacyQuests?: QuestSaveEntry[],
): QuestSaveEntry[] | undefined {
  const scoped = byLevel?.[levelId];
  if (scoped && scoped.length > 0) return scoped;
  // 旧存档没有按关卡隔离，仅在当前为山地关时兼容
  if (levelId === 'mountain_pass' && legacyQuests && legacyQuests.length > 0) {
    return legacyQuests;
  }
  return undefined;
}

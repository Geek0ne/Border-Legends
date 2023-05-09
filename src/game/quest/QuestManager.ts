/**
 * 边境传说 - 任务管理器
 * 管理任务进度、目标更新、任务完成、奖励发放
 *
 * 进度由运行时事件驱动：
 * - reportKill(enemyId)      击杀怪物
 * - reportCollect(itemId)    采集/拾取物品
 * - reportTravel(locationId) 到达地点
 * 任务链（chain）可在完成一个任务后自动接续下一个
 */

import { Quest, QuestSaveEntry, QuestObjectiveType } from '../../types';
import { QUEST_MAP } from '../../data';
import { HUDSystem } from '../hud/HUDSystem';
import { InventorySystem } from '../../systems/InventorySystem';

export class QuestManager {
  private quests: Map<string, Quest> = new Map();
  private completedQuests: Set<string> = new Set();
  private hud: HUDSystem;
  private inventory: InventorySystem;

  /** 当前任务链（按顺序接续） */
  private chainIds: string[] = [];
  /** UI 增量刷新用的版本号 */
  private revision: number = 0;

  constructor(hud: HUDSystem, inventory: InventorySystem) {
    this.hud = hud;
    this.inventory = inventory;
  }

  /** 深拷贝任务定义，避免运行时进度污染模块级数据 */
  private createQuest(questId: string): Quest {
    const def = QUEST_MAP[questId];
    if (!def) throw new Error('Quest not found: ' + questId);
    return {
      ...def,
      stages: def.stages.map((s) => ({ ...s, objective: { ...s.objective } })),
      stage: 0,
      isCompleted: false,
      isActive: true,
      isDaily: def.isDaily,
    };
  }

  public addQuest(questId: string): Quest {
    const existing = this.quests.get(questId);
    if (existing) return existing;
    const quest = this.createQuest(questId);
    this.quests.set(questId, quest);
    this.hud.showNotification('新任务: ' + quest.title);
    this.revision++;
    this.updateActiveQuests();
    return quest;
  }

  /** 启动一条任务链：注册顺序并开始第一个任务 */
  public startChain(questIds: string[]): void {
    this.chainIds = [...questIds];
    if (this.chainIds.length > 0) {
      this.addQuest(this.chainIds[0]);
    }
  }

  public advanceStage(questId: string): boolean {
    const quest = this.quests.get(questId);
    if (!quest) return false;
    if (quest.stage >= quest.stages.length - 1) return false;
    quest.stage++;
    this.revision++;
    if (this.isObjectiveComplete(quest)) {
      this.advanceQuestStage(quest);
    }
    this.updateActiveQuests();
    return true;
  }

  public completeQuest(questId: string): void {
    const quest = this.quests.get(questId);
    if (!quest || quest.isCompleted) return;
    quest.isCompleted = true;
    quest.isActive = false;
    this.completedQuests.add(questId);
    if (quest.rewards) {
      if (quest.rewards.experience) this.hud.addXP(quest.rewards.experience);
      if (quest.rewards.gold) this.hud.addGold(quest.rewards.gold);
      if (quest.rewards.items) {
        for (const itemId of quest.rewards.items) {
          this.inventory.addItem(itemId);
        }
      }
    }
    this.hud.showNotification('任务完成: ' + quest.title);
    this.revision++;
    this.startNextChainQuest(questId);
    this.updateActiveQuests();
  }

  /** 完成当前任务后自动接续任务链中的下一个 */
  private startNextChainQuest(completedQuestId: string): void {
    const idx = this.chainIds.indexOf(completedQuestId);
    if (idx < 0 || idx >= this.chainIds.length - 1) return;
    const nextId = this.chainIds[idx + 1];
    if (!this.quests.has(nextId)) {
      this.addQuest(nextId);
    }
  }

  /**
   * 报告一次游戏事件，推进所有匹配的当前阶段目标
   * @returns 被推进的任务数量（便于调用方/测试断言）
   */
  public reportKill(enemyId: string): number {
    return this.report(QuestObjectiveType.KILL, enemyId);
  }

  public reportCollect(itemId: string): number {
    return this.report(QuestObjectiveType.COLLECT, itemId);
  }

  public reportTravel(locationId: string): number {
    return this.report(QuestObjectiveType.TRAVEL, locationId);
  }

  /** 与 NPC 对话（对话结束后调用） */
  public reportTalk(npcId: string): number {
    return this.report(QuestObjectiveType.TALK, npcId);
  }

  private report(kind: QuestObjectiveType, id: string): number {
    let progressed = 0;
    for (const quest of this.quests.values()) {
      if (quest.isCompleted || !quest.isActive) continue;
      const stageData = quest.stages[quest.stage];
      if (!stageData) continue;
      const obj = stageData.objective;
      if (obj.type !== kind) continue;

      let matched = false;
      if (kind === QuestObjectiveType.KILL) matched = obj.targetId === id;
      else if (kind === QuestObjectiveType.COLLECT) matched = obj.itemId === id;
      else if (kind === QuestObjectiveType.TRAVEL) matched = obj.locationId === id;
      else if (kind === QuestObjectiveType.TALK) matched = obj.npcId === id;
      if (!matched) continue;

      const target = obj.targetCount ?? 1;
      const current = obj.currentCount ?? 0;
      if (current >= target) continue;

      obj.currentCount = Math.min(target, current + 1);
      progressed++;
      this.revision++;

      if (obj.currentCount >= target) {
        this.hud.showNotification('目标完成: ' + stageData.description);
        this.advanceQuestStage(quest);
      }
    }
    if (progressed > 0) this.updateActiveQuests();
    return progressed;
  }

  /** 当前阶段目标达成：推进阶段或完成任务 */
  private advanceQuestStage(quest: Quest): void {
    if (quest.stage < quest.stages.length - 1) {
      quest.stage++;
      this.revision++;
    } else {
      this.completeQuest(quest.id);
    }
  }

  public checkObjectives(): void {
    for (const [id, quest] of this.quests) {
      if (quest.isCompleted || !quest.isActive) continue;
      const stageData = quest.stages[quest.stage];
      if (!stageData) continue;
      if (this.isObjectiveComplete(quest)) {
        this.hud.showNotification('目标完成: ' + stageData.description);
        this.advanceQuestStage(quest);
      }
    }
    this.updateActiveQuests();
  }

  private isObjectiveComplete(quest: Quest): boolean {
    const stageData = quest.stages[quest.stage];
    if (!stageData) return false;
    const obj = stageData.objective;
    const target = obj.targetCount ?? 1;
    return (obj.currentCount ?? 0) >= target;
  }

  private updateActiveQuests(): void {
    const active = Array.from(this.quests.values())
      .filter(q => q.isActive && !q.isCompleted);
    this.hud.setActiveQuests(active);
  }

  public getQuest(id: string): Quest | undefined {
    return this.quests.get(id);
  }

  public getActiveQuests(): Quest[] {
    return Array.from(this.quests.values())
      .filter(q => q.isActive && !q.isCompleted);
  }

  public getAllQuests(): Quest[] {
    return Array.from(this.quests.values());
  }

  public saveState(): QuestSaveEntry[] {
    const entries: QuestSaveEntry[] = [];
    for (const [id, quest] of this.quests) {
      entries.push({
        questId: id,
        stage: quest.stage,
        isCompleted: quest.isCompleted,
        objectiveCount: quest.stages[quest.stage]?.objective.currentCount ?? 0,
      });
    }
    return entries;
  }

  public loadState(entries: QuestSaveEntry[]): void {
    for (const entry of entries) {
      const quest = this.quests.get(entry.questId);
      if (quest) {
        quest.stage = Math.min(entry.stage, quest.stages.length - 1);
        quest.isCompleted = entry.isCompleted;
        quest.isActive = !entry.isCompleted;
        const obj = quest.stages[quest.stage]?.objective;
        if (obj && entry.objectiveCount !== undefined) {
          obj.currentCount = entry.objectiveCount;
        }
        if (entry.isCompleted) this.completedQuests.add(entry.questId);
      }
    }
    this.revision++;
    this.updateActiveQuests();
  }

  /** 从存档重建任务（任务尚未注册时使用） */
  public restore(entries: QuestSaveEntry[], chainIds: string[] = []): void {
    if (chainIds.length > 0) this.chainIds = [...chainIds];
    for (const entry of entries) {
      if (!QUEST_MAP[entry.questId]) continue;
      const quest = this.createQuest(entry.questId);
      quest.stage = Math.min(entry.stage, quest.stages.length - 1);
      quest.isCompleted = entry.isCompleted;
      quest.isActive = !entry.isCompleted;
      const obj = quest.stages[quest.stage]?.objective;
      if (obj && entry.objectiveCount !== undefined) {
        obj.currentCount = entry.objectiveCount;
      }
      if (entry.isCompleted) this.completedQuests.add(entry.questId);
      this.quests.set(entry.questId, quest);
      this.revision++;
    }
    this.updateActiveQuests();
  }

  public getCompletedCount(): number { return this.completedQuests.size; }

  /** UI 刷新用版本号：任务有任何变化时递增 */
  public getRevision(): number { return this.revision; }
}

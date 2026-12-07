/**
 * 边境传说 - 技能树进度
 * 管理节点等级、技能点消耗与快捷栏配置（localStorage 持久化）
 */

import {
  DEFAULT_SKILL_TREES, SkillTreeNode, SKILL_DATABASE,
} from './SkillDatabase';

const STORAGE_KEY = 'border_legends_skill_tree_v1';
/** 每升 1 级获得的技能点 */
export const SKILL_POINTS_PER_LEVEL = 3;

interface SkillTreeSave {
  levels: Record<string, number>;
  barSkills: string[];
}

export interface UpgradeCheck {
  ok: boolean;
  reason?: string;
}

export class SkillTreeProgress {
  private levels: Record<string, number> = {};
  private barSkills: string[] = [];
  private nodes: Map<string, SkillTreeNode> = new Map();

  constructor() {
    for (const tree of DEFAULT_SKILL_TREES) {
      for (const node of tree.nodes) this.nodes.set(node.id, node);
    }
    this.load();
  }

  public getNode(nodeId: string): SkillTreeNode | undefined {
    return this.nodes.get(nodeId);
  }

  /** 根节点默认解锁，其余读取存档 */
  public getNodeLevel(nodeId: string): number {
    const node = this.nodes.get(nodeId);
    if (!node) return 0;
    if (node.nodeType === 'branch' && (node.prerequisites?.length ?? 0) === 0) return 1;
    return this.levels[nodeId] ?? 0;
  }

  /** 已消耗技能点（按各节点每级花费累计） */
  public getSpentPoints(): number {
    let spent = 0;
    for (const [nodeId, level] of Object.entries(this.levels)) {
      const node = this.nodes.get(nodeId);
      if (node) spent += (node.cost ?? 0) * level;
    }
    return spent;
  }

  /** 可用技能点 = 等级奖励 - 已消耗 */
  public getAvailablePoints(playerLevel: number): number {
    const earned = Math.max(0, Math.max(1, playerLevel) - 1) * SKILL_POINTS_PER_LEVEL;
    return Math.max(0, earned - this.getSpentPoints());
  }

  public prerequisitesMet(node: SkillTreeNode): boolean {
    return (node.prerequisites ?? []).every((id) => this.getNodeLevel(id) >= 1);
  }

  public canUpgrade(node: SkillTreeNode, playerLevel: number): UpgradeCheck {
    if (node.nodeType === 'branch' && (node.prerequisites?.length ?? 0) === 0) {
      return { ok: false, reason: '核心节点已解锁' };
    }
    const level = this.getNodeLevel(node.id);
    if (level >= node.maxLevel) return { ok: false, reason: '已满级' };
    if (!this.prerequisitesMet(node)) return { ok: false, reason: '需要先解锁前置节点' };
    const available = this.getAvailablePoints(playerLevel);
    if (available < (node.cost ?? 0)) {
      return { ok: false, reason: `技能点不足（需要 ${node.cost ?? 0}）` };
    }
    return { ok: true };
  }

  /** 升级节点：成功返回新等级，失败返回 null */
  public upgrade(node: SkillTreeNode, playerLevel: number): number | null {
    if (!this.canUpgrade(node, playerLevel).ok) return null;
    const next = this.getNodeLevel(node.id) + 1;
    this.levels[node.id] = next;
    this.save();
    return next;
  }

  /** 某技能在技能树中的等级（0 = 未掌握） */
  public getSkillLevel(skillId: string): number {
    for (const node of this.nodes.values()) {
      if (node.unlocksSkillId === skillId) return this.getNodeLevel(node.id);
    }
    return 0;
  }

  /** 某被动技能的等级（0 = 未解锁，效果不生效） */
  public getPassiveLevel(passiveId: string): number {
    for (const node of this.nodes.values()) {
      if (node.unlocksPassiveId === passiveId) return this.getNodeLevel(node.id);
    }
    return 0;
  }

  /** 全部已解锁被动等级表（被动 id → 等级），供战斗结算汇总使用 */
  public getUnlockedPassiveLevels(): Record<string, number> {
    const levels: Record<string, number> = {};
    for (const node of this.nodes.values()) {
      if (!node.unlocksPassiveId) continue;
      const level = this.getNodeLevel(node.id);
      if (level > 0) levels[node.unlocksPassiveId] = level;
    }
    return levels;
  }

  /** 已解锁的主动技能 id 列表 */
  public getLearnedSkillIds(): string[] {
    const ids: string[] = [];
    for (const node of this.nodes.values()) {
      if (node.unlocksSkillId && this.getNodeLevel(node.id) > 0 && SKILL_DATABASE[node.unlocksSkillId]) {
        ids.push(node.unlocksSkillId);
      }
    }
    return ids;
  }

  /** 读取快捷栏配置（无效条目回退到默认值） */
  public getBarSkills(defaults: string[]): string[] {
    return defaults.map((fallback, index) => {
      const saved = this.barSkills[index];
      return saved && SKILL_DATABASE[saved] ? saved : fallback;
    });
  }

  public setBarSkill(slot: number, skillId: string): void {
    if (slot < 0 || slot > 3 || !SKILL_DATABASE[skillId]) return;
    while (this.barSkills.length < 4) this.barSkills.push('');
    this.barSkills[slot] = skillId;
    this.save();
  }

  private load(): void {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw) as Partial<SkillTreeSave>;
      this.levels = {};
      for (const [nodeId, level] of Object.entries(data.levels ?? {})) {
        const node = this.nodes.get(nodeId);
        if (!node || typeof level !== 'number') continue;
        this.levels[nodeId] = Math.max(0, Math.min(node.maxLevel, Math.floor(level)));
      }
      this.barSkills = Array.isArray(data.barSkills)
        ? data.barSkills.filter((id): id is string => typeof id === 'string')
        : [];
    } catch {
      // 存档损坏时使用默认状态
      this.levels = {};
      this.barSkills = [];
    }
  }

  private save(): void {
    try {
      const data: SkillTreeSave = { levels: this.levels, barSkills: this.barSkills };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
    } catch {
      // 隐私模式等场景忽略写入失败
    }
  }
}

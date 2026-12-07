/**
 * 边境传说 — 玩家战斗属性汇总管线
 *
 * 一条管线同时接入两类来源（v0.2 目标）：
 * 1. 装备加成（武器 / 护甲 / 饰品，来自背包装备栏）
 * 2. 被动技能修正（来自技能树已解锁被动）
 *
 * 结算顺序（全项目统一）：
 *   基础属性（角色） → + 装备加成（加法） → × 被动百分比（含动态触发被动） → 暴击/闪避/暴伤派生
 *
 * 数值约定：
 * - ItemDef.critRate / dodgeRate 为「百分点」（5 → +5%）
 * - ItemDef.critDamage 为「百分比」（150 → 暴击伤害 +150%）
 * - 派生属性统一保留 2 位小数，避免浮点漂移影响断言
 *
 * 模拟层纯函数，无 DOM / 渲染依赖。
 */

import type { CombatStats } from '../../types/combat';
import type { CharacterStats, ItemDef } from '../../types';
import {
  PassiveModifiers,
  createEmptyPassiveModifiers,
  dynamicAttackPercent,
} from '../skills/PassiveEffects';

/** 装备属性加成合计（数值约定见文件头注释） */
export interface EquipmentBonuses {
  attack: number;
  defense: number;
  magic: number;
  magicDefense: number;
  speed: number;
  /** 百分点 */
  critRate: number;
  /** 百分比 */
  critDamage: number;
  /** 百分点 */
  dodgeRate: number;
}

/** 无装备时的空加成 */
export function createEmptyEquipmentBonuses(): EquipmentBonuses {
  return {
    attack: 0, defense: 0, magic: 0, magicDefense: 0,
    speed: 0, critRate: 0, critDamage: 0, dodgeRate: 0,
  };
}

/** 合计多件装备的属性加成（null / undefined 条目忽略） */
export function sumEquipmentBonuses(items: Iterable<ItemDef | null | undefined>): EquipmentBonuses {
  const total = createEmptyEquipmentBonuses();
  for (const item of items) {
    if (!item) continue;
    total.attack += item.attack ?? 0;
    total.defense += item.defense ?? 0;
    total.magic += item.magic ?? 0;
    total.magicDefense += item.magicDefense ?? 0;
    total.speed += item.speed ?? 0;
    total.critRate += item.critRate ?? 0;
    total.critDamage += item.critDamage ?? 0;
    total.dodgeRate += item.dodgeRate ?? 0;
  }
  return total;
}

/** 未加点 / 未装备时的默认派生属性 */
export const DEFAULT_DERIVED_STATS = {
  critRate: 0.05,
  critDamage: 1.5,
  dodgeRate: 0.05,
  blockRate: 0,
  knockbackResist: 0,
} as const;

/** 属性汇总入参 */
export interface StatAggregateInput {
  /** 角色基础属性 */
  base: CharacterStats;
  /** 装备加成（缺省视为无装备） */
  equipment?: EquipmentBonuses;
  /** 被动修正（缺省视为无被动） */
  passives?: PassiveModifiers;
  /** 当前生命比例 0-1（战士之力触发用，缺省视为满血） */
  hpRatio?: number;
  /** 狂怒层数（狂怒起源，缺省视为 0） */
  furyStacks?: number;
  /** 当前 HP / MP（缺省取最大值，用于战斗实体注册） */
  hp?: number;
  mp?: number;
  /** 战斗实体 id（可选） */
  id?: string;
}

/** 保留 2 位小数，消除浮点漂移 */
function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * 汇总玩家战斗属性：基础 → 装备 → 被动 → 派生属性。
 * 被动未解锁（等级 0）时结果与「基础 + 装备」完全一致。
 */
export function aggregateCombatStats(input: StatAggregateInput): CombatStats {
  const base = input.base;
  const equip = input.equipment ?? createEmptyEquipmentBonuses();
  const passives = input.passives ?? createEmptyPassiveModifiers();
  const hpRatio = input.hpRatio ?? 1;
  const furyStacks = input.furyStacks ?? 0;

  // 动态触发被动（战士之力 / 狂怒起源）折算为额外攻击百分比
  const attackPercent = passives.statPercent.attack + dynamicAttackPercent(passives, hpRatio, furyStacks);

  // 角色基础属性（CharacterStats）不含 magicDefense，魔防从 0 起算（装备 / 被动仍可提供）
  const withEquip = {
    attack: base.attack + equip.attack,
    defense: base.defense + equip.defense,
    magic: base.magic + equip.magic,
    magicDefense: equip.magicDefense,
    speed: base.speed + equip.speed,
    maxHp: base.maxHp,
    maxMp: base.maxMp,
  };

  const maxHp = round2(withEquip.maxHp * (1 + passives.statPercent.maxHp / 100));
  const maxMp = round2(withEquip.maxMp * (1 + passives.statPercent.maxMp / 100));

  return {
    id: input.id,
    hp: round2(input.hp ?? maxHp),
    maxHp,
    mp: round2(input.mp ?? maxMp),
    maxMp,
    attack: round2(withEquip.attack * (1 + attackPercent / 100)),
    defense: round2(withEquip.defense * (1 + passives.statPercent.defense / 100)),
    magic: round2(withEquip.magic * (1 + passives.statPercent.magic / 100)),
    magicDefense: round2(withEquip.magicDefense * (1 + passives.statPercent.magicDefense / 100)),
    speed: round2(withEquip.speed * (1 + passives.statPercent.speed / 100)),
    // 派生属性：默认值 + 装备（百分点 / 百分比） + 被动（百分点）
    critRate: round2(DEFAULT_DERIVED_STATS.critRate + equip.critRate / 100 + passives.critChance / 100),
    critDamage: round2(DEFAULT_DERIVED_STATS.critDamage + equip.critDamage / 100),
    dodgeRate: round2(DEFAULT_DERIVED_STATS.dodgeRate + equip.dodgeRate / 100 + passives.dodgeChance / 100),
    blockRate: DEFAULT_DERIVED_STATS.blockRate,
    knockbackResist: DEFAULT_DERIVED_STATS.knockbackResist,
  };
}

/**
 * 由敌人定义构建战斗属性（供伤害结算使用）。
 * 敌人无魔力概念，magic 取 attack，魔防取防御。
 */
export function buildEnemyCombatStats(enemy: {
  id?: string;
  hp: number;
  maxHp?: number;
  attack: number;
  defense: number;
  speed?: number;
}): CombatStats {
  return {
    id: enemy.id,
    hp: enemy.hp,
    maxHp: enemy.maxHp ?? enemy.hp,
    mp: 0,
    maxMp: 0,
    attack: enemy.attack,
    defense: enemy.defense,
    magic: enemy.attack,
    magicDefense: enemy.defense,
    speed: enemy.speed ?? 5,
    critRate: 0,
    critDamage: 1.5,
    dodgeRate: 0,
    blockRate: 0,
    knockbackResist: 0,
  };
}

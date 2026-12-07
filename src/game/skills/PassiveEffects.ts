/**
 * 边境传说 — 被动技能效果计算
 *
 * 职责：
 * 1. 把「已解锁的被动技能 + 各自等级」汇总为一组战斗修正（PassiveModifiers）
 * 2. 提供动态触发被动（战士之力 / 狂怒起源）的纯函数计算
 * 3. 提供每秒生命 / 魔力回复结算
 *
 * 数值约定（全项目统一）：
 * - 被动效果随技能等级线性缩放：实际值 = 基础 value × 技能等级
 * - statBonus 中的数值为「百分比」（attack: 5 → 攻击 +5%）
 * - critChance / dodgeChance 为「百分点」（5 → 暴击率 +5%）
 * - hpRegenPercent / mpRegenPercent 为「每秒回复最大值的百分比」（1 → 每秒 1%）
 *
 * 模拟层纯函数，无 DOM / 渲染依赖，验证脚本可直接调用。
 */

import { PASSIVE_SKILL_DATABASE } from './SkillDatabase';

/** 可被被动百分比加成的属性键 */
export type PassiveStatKey =
  | 'attack' | 'defense' | 'magic' | 'magicDefense'
  | 'speed' | 'maxHp' | 'maxMp';

/** 元素伤害键（与 types/combat 的元素枚举对应） */
export type PassiveElementKey = 'fire' | 'ice' | 'lightning' | 'nature';

/** 被动技能在战斗结算中使用的全部修正 */
export interface PassiveModifiers {
  /** 属性百分比加成（作用于「基础属性 + 装备加成」之后），单位 % */
  statPercent: Record<PassiveStatKey, number>;
  /** 暴击率 / 闪避率加成，单位：百分点（5 = +5%） */
  critChance: number;
  dodgeChance: number;
  /** 通用伤害加成，单位 % */
  damageBonus: number;
  /** 法术伤害加成，单位 % */
  magicDamageBonus: number;
  /** 治疗效果加成，单位 % */
  healBonus: number;
  /** 元素伤害加成，单位 % */
  elementDamageBonus: Record<PassiveElementKey, number>;
  /** 技能冷却缩减，单位 % */
  cooldownReduction: number;
  /** 技能 MP 消耗减免，单位 % */
  mpCostReduction: number;
  /** 每秒回复最大值的百分比（1 = 每秒 1%），单位 % */
  hpRegenPercent: number;
  mpRegenPercent: number;
  /** 经验 / 金币 / 掉落加成，单位 % */
  xpBonus: number;
  goldBonus: number;
  dropBonus: number;
  /**
   * 动态触发被动的技能等级（0 = 未解锁）。
   * 这两类被动不进入静态修正，由战斗状态实时计算：
   * - warrior_might：按当前生命比例触发（见 warriorMightAttackPercent）
   * - fury_genesis：攻击命中时叠加层数（见 furyGenesisProcChance / furyGenesisAttackPercent）
   */
  warriorMightLevel: number;
  furyGenesisLevel: number;
}

/** 创建全 0 的被动修正 */
export function createEmptyPassiveModifiers(): PassiveModifiers {
  return {
    statPercent: {
      attack: 0, defense: 0, magic: 0, magicDefense: 0,
      speed: 0, maxHp: 0, maxMp: 0,
    },
    critChance: 0,
    dodgeChance: 0,
    damageBonus: 0,
    magicDamageBonus: 0,
    healBonus: 0,
    elementDamageBonus: { fire: 0, ice: 0, lightning: 0, nature: 0 },
    cooldownReduction: 0,
    mpCostReduction: 0,
    hpRegenPercent: 0,
    mpRegenPercent: 0,
    xpBonus: 0,
    goldBonus: 0,
    dropBonus: 0,
    warriorMightLevel: 0,
    furyGenesisLevel: 0,
  };
}

/** statBonus 中不属于百分比属性的特殊键映射 */
const SPECIAL_STAT_KEYS: Record<string, keyof PassiveModifiers> = {
  mpCostReduction: 'mpCostReduction',
  goldBonus: 'goldBonus',
};

/**
 * 汇总已解锁被动技能的战斗修正。
 * @param levels 被动技能 id → 技能等级（0 或缺省表示未解锁，不生效）
 */
export function computePassiveModifiers(levels: Record<string, number>): PassiveModifiers {
  const mods = createEmptyPassiveModifiers();

  for (const [id, rawLevel] of Object.entries(levels)) {
    const level = Math.floor(rawLevel);
    if (!level || level < 1) continue;
    const def = PASSIVE_SKILL_DATABASE[id];
    if (!def) continue;

    // 动态触发被动：只记录等级，效果由战斗状态实时计算
    if (id === 'warrior_might') {
      mods.warriorMightLevel = level;
      continue;
    }
    if (id === 'fury_genesis') {
      mods.furyGenesisLevel = level;
      continue;
    }

    // 属性百分比加成（statBonus 数值即百分比）
    if (def.statBonus) {
      for (const [key, value] of Object.entries(def.statBonus)) {
        const special = SPECIAL_STAT_KEYS[key];
        if (special && special !== 'statPercent') {
          (mods[special] as number) += value * level;
          continue;
        }
        if (key in mods.statPercent) {
          mods.statPercent[key as PassiveStatKey] += value * level;
        }
      }
    }

    // 按效果类型汇总（数值随等级线性缩放）
    switch (def.effectType) {
      case 'critChance':
        mods.critChance += def.value * level;
        break;
      case 'dodgeChance':
        mods.dodgeChance += def.value * level;
        break;
      case 'damageModifier':
        // 冰霜亲和 → 冰元素伤害；奥术掌控 → 法术伤害；其余 → 通用伤害
        if (id === 'frost_affinity') {
          mods.elementDamageBonus.ice += def.value * level;
        } else if (id === 'arcane_mastery') {
          mods.magicDamageBonus += def.value * level;
        } else {
          mods.damageBonus += def.value * level;
        }
        break;
      case 'healModifier':
        mods.healBonus += def.value * level;
        break;
      case 'hpRegen':
        mods.hpRegenPercent += def.value * level;
        break;
      case 'mpRegen':
        mods.mpRegenPercent += def.value * level;
        break;
      case 'cooldownReduction':
        mods.cooldownReduction += def.value * level;
        break;
      case 'xpBonus':
        // 幸运发现的描述是掉落率提升（数据库 effectType 为 xpBonus），按掉落处理
        if (id === 'lucky_find') {
          mods.dropBonus += def.value * level;
        } else {
          mods.xpBonus += def.value * level;
        }
        break;
      default:
        break;
    }
  }

  return mods;
}

/**
 * 战士之力（warrior_might）：每损失 10% 生命值，攻击力提升 5% × 技能等级。
 * @param hpRatio 当前生命比例（0-1，1 = 满血）
 * @returns 攻击力加成百分比
 */
export function warriorMightAttackPercent(level: number, hpRatio: number): number {
  const def = PASSIVE_SKILL_DATABASE['warrior_might'];
  if (!def || level < 1) return 0;
  const ratio = Math.min(1, Math.max(0, hpRatio));
  const stacks = Math.min(def.maxStacks ?? 10, Math.floor((1 - ratio) * 10 + 1e-6));
  return (def.value ?? 0) * level * stacks;
}

/** 狂怒起源（fury_genesis）：每次攻击获得 1 层狂怒的概率（%，上限 100） */
export function furyGenesisProcChance(level: number): number {
  const def = PASSIVE_SKILL_DATABASE['fury_genesis'];
  if (!def || level < 1) return 0;
  return Math.min(100, (def.value ?? 0) * level);
}

/** 狂怒起源：每层狂怒提供 3% × 技能等级 的攻击力加成 */
export function furyGenesisAttackPercent(level: number, stacks: number): number {
  const def = PASSIVE_SKILL_DATABASE['fury_genesis'];
  if (!def || level < 1 || stacks <= 0) return 0;
  const perStack = def.statBonus?.attack ?? 0;
  const capped = Math.min(def.maxStacks ?? 5, Math.floor(stacks));
  return perStack * level * capped;
}

/** 动态触发被动合计的攻击加成百分比（战士之力 + 狂怒起源） */
export function dynamicAttackPercent(
  mods: PassiveModifiers,
  hpRatio: number,
  furyStacks: number,
): number {
  return (
    warriorMightAttackPercent(mods.warriorMightLevel, hpRatio)
    + furyGenesisAttackPercent(mods.furyGenesisLevel, furyStacks)
  );
}

/**
 * 被动生命 / 魔力回复结算（每秒按最大值百分比恢复，随 dt 缩放）。
 * 返回新值，不修改入参。
 */
export function applyPassiveRegen(
  state: { hp: number; mp: number; maxHp: number; maxMp: number },
  mods: PassiveModifiers,
  dt: number,
): { hp: number; mp: number } {
  const hpGain = state.maxHp * (mods.hpRegenPercent / 100) * dt;
  const mpGain = state.maxMp * (mods.mpRegenPercent / 100) * dt;
  return {
    hp: Math.min(state.maxHp, state.hp + hpGain),
    mp: Math.min(state.maxMp, state.mp + mpGain),
  };
}

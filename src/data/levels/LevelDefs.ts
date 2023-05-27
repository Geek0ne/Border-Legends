/**
 * 边境传说 - 关卡定义
 * 统一描述每一关的场景配置、任务链、BOSS、地标与主题
 */

import { SceneConfig } from '../../types';
import {
  MOUNTAIN_QUEST_CHAIN_IDS,
  JUNGLE_QUEST_CHAIN_IDS,
  CITY_QUEST_CHAIN_IDS,
} from '../quests/QuestDefs';

export type LevelId = 'mountain_pass' | 'emerald_jungle' | 'ruined_metropolis';
export type LevelTheme = 'mountain' | 'jungle' | 'city';

export interface LevelDef {
  id: LevelId;
  name: string;
  chapter: number;
  theme: LevelTheme;
  scene: SceneConfig;
  /** 玩家出生点 */
  spawn: { x: number; z: number };
  /** 到达即推进探索任务的地标 */
  landmark: { id: string; x: number; z: number; radius: number };
  /** 本关主线任务链（按顺序接续） */
  questChainIds: string[];
  /** BOSS 信息 */
  bossId: string;
  bossName: string;
  bossQuestId: string;
  bossSpawn: { x: number; z: number };
  /** 本关 NPC */
  npcIds: string[];
  /** 可攀爬的藤蔓岩壁（baseY 由场景地形高度计算） */
  climbZones: Array<{ x: number; z: number; radius: number; height: number }>;
  /** 沼泽水洼（进入后减速） */
  swamps: Array<{ x: number; z: number; radius: number }>;
  /** 瀑布（视觉装饰） */
  waterfalls: Array<{ x: number; z: number; height: number; width: number }>;
  /** 可站立平台（城市关卡用于平台跳跃） */
  platforms: Array<{ x: number; z: number; width: number; depth: number; height: number }>;
  /** 固定位置的采集物（如平台上的能量核心） */
  fixedCollectibles: Array<{ x: number; z: number; itemId: string; name: string }>;
  /** 通关面板文案 */
  clearTitle: string;
  clearDesc: string;
}

export const MOUNTAIN_LEVEL: LevelDef = {
  id: 'mountain_pass',
  name: '山地关口',
  chapter: 1,
  theme: 'mountain',
  scene: {
    id: 'mountain_pass',
    name: '🏔️ 山地关卡',
    unlockCondition: 'none',
    environment: {
      fogColor: '#b9d2e6',
      fogDensity: 0.0045,
      ambientLight: 0.45,
      ambientColor: '#9ab3c8',
      directionalLight: {
        intensity: 1.7,
        color: '#fff0d8',
        position: [60, 80, 60],
      },
      backgroundColor: '#b9d2e6',
    },
    music: 'mountain',
  },
  spawn: { x: 0, z: 0 },
  landmark: { id: 'mountain_camp', x: 0, z: 0, radius: 14 },
  questChainIds: MOUNTAIN_QUEST_CHAIN_IDS,
  bossId: 'rock_giant',
  bossName: '岩巨人',
  bossQuestId: 'mt_boss',
  bossSpawn: { x: 42, z: -42 },
  npcIds: ['camp_scout', 'camp_smith'],
  climbZones: [],
  swamps: [],
  waterfalls: [],
  platforms: [],
  fixedCollectibles: [],
  clearTitle: '第一关完成',
  clearDesc: '岩巨人倒下，山道重新归于平静。边境的商队可以再次通行了。',
};

export const JUNGLE_LEVEL: LevelDef = {
  id: 'emerald_jungle',
  name: '翡翠丛林',
  chapter: 2,
  theme: 'jungle',
  scene: {
    id: 'emerald_jungle',
    name: '🌿 丛林关卡',
    unlockCondition: 'mountain_pass',
    environment: {
      fogColor: '#3c5a46',
      fogDensity: 0.011,
      ambientLight: 0.55,
      ambientColor: '#8fbf9a',
      directionalLight: {
        intensity: 1.35,
        color: '#e6ffd8',
        position: [45, 75, 35],
      },
      backgroundColor: '#3c5a46',
    },
    music: 'jungle',
  },
  spawn: { x: 0, z: 0 },
  landmark: { id: 'jungle_ruins', x: 0, z: 0, radius: 14 },
  questChainIds: JUNGLE_QUEST_CHAIN_IDS,
  bossId: 'ancient_treant',
  bossName: '远古树灵',
  bossQuestId: 'jg_treant',
  bossSpawn: { x: -40, z: -34 },
  npcIds: ['jungle_warden', 'jungle_herbalist'],
  climbZones: [
    { x: 18, z: 4, radius: 2.8, height: 5.5 },
    { x: -20, z: 12, radius: 2.8, height: 6 },
    { x: 8, z: -22, radius: 2.6, height: 5 },
  ],
  swamps: [
    { x: -12, z: 22, radius: 7 },
    { x: 26, z: -10, radius: 6 },
  ],
  waterfalls: [
    { x: -34, z: 18, height: 8, width: 4 },
  ],
  platforms: [],
  fixedCollectibles: [],
  clearTitle: '第二关完成',
  clearDesc: '远古树灵停止了呼吸，腐化的雾气散去。丛林深处，城市的轮廓若隐若现。',
};

export const CITY_LEVEL: LevelDef = {
  id: 'ruined_metropolis',
  name: '城市废墟',
  chapter: 3,
  theme: 'city',
  scene: {
    id: 'ruined_metropolis',
    name: '🏙️ 城市关卡',
    unlockCondition: 'emerald_jungle',
    environment: {
      fogColor: '#2a2438',
      fogDensity: 0.008,
      ambientLight: 0.38,
      ambientColor: '#6a5f8a',
      directionalLight: {
        intensity: 1.15,
        color: '#cbb8ff',
        position: [50, 70, -20],
      },
      backgroundColor: '#1a1526',
    },
    music: 'city',
  },
  spawn: { x: 0, z: 0 },
  landmark: { id: 'ruined_plaza', x: 0, z: 0, radius: 14 },
  questChainIds: CITY_QUEST_CHAIN_IDS,
  bossId: 'shadow_lord',
  bossName: '暗影领主',
  bossQuestId: 'ct_boss',
  bossSpawn: { x: 38, z: 30 },
  npcIds: ['city_survivor'],
  climbZones: [],
  swamps: [],
  waterfalls: [],
  platforms: [
    { x: 10, z: -8, width: 3.2, depth: 3.2, height: 1.2 },
    { x: 16, z: -12, width: 3.0, depth: 3.0, height: 2.0 },
    { x: 22, z: -16, width: 3.6, depth: 3.6, height: 2.6 },
    { x: -14, z: 10, width: 3.2, depth: 3.2, height: 1.4 },
    { x: -20, z: 16, width: 3.0, depth: 3.0, height: 2.2 },
    { x: 6, z: 18, width: 3.0, depth: 3.0, height: 1.2 },
    { x: 12, z: 22, width: 3.2, depth: 3.2, height: 2.0 },
  ],
  fixedCollectibles: [
    { x: 22, z: -16, itemId: 'energy_core', name: '能量核心' },
    { x: -20, z: 16, itemId: 'energy_core', name: '能量核心' },
    { x: 12, z: 22, itemId: 'energy_core', name: '能量核心' },
  ],
  clearTitle: '第三关完成',
  clearDesc: '暗影领主消散，城市的霓虹重新亮起。边境的传说，到此写下终章。',
};

export const LEVEL_ORDER: LevelId[] = ['mountain_pass', 'emerald_jungle', 'ruined_metropolis'];

export const LEVELS: Record<LevelId, LevelDef> = {
  mountain_pass: MOUNTAIN_LEVEL,
  emerald_jungle: JUNGLE_LEVEL,
  ruined_metropolis: CITY_LEVEL,
};

export function isLevelId(id: string | null | undefined): id is LevelId {
  return id === 'mountain_pass' || id === 'emerald_jungle' || id === 'ruined_metropolis';
}

export function getLevelDef(id: LevelId): LevelDef {
  return LEVELS[id];
}

export function getNextLevelId(id: LevelId): LevelId | null {
  const idx = LEVEL_ORDER.indexOf(id);
  if (idx < 0 || idx >= LEVEL_ORDER.length - 1) return null;
  return LEVEL_ORDER[idx + 1];
}

const LEVEL_STORAGE_KEY = 'border_legends_level';

/** 当前关卡：URL ?level= 优先，其次本地存储，默认山地 */
export function getActiveLevelId(): LevelId {
  if (typeof window === 'undefined') return 'mountain_pass';
  const fromUrl = new URLSearchParams(window.location.search).get('level');
  if (isLevelId(fromUrl)) return fromUrl;
  let stored: string | null = null;
  try {
    stored = window.localStorage.getItem(LEVEL_STORAGE_KEY);
  } catch {
    stored = null;
  }
  return isLevelId(stored) ? stored : 'mountain_pass';
}

export function setActiveLevelId(id: LevelId): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LEVEL_STORAGE_KEY, id);
  } catch {
    // localStorage 不可用时忽略
  }
}

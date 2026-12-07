/**
 * 边境传说 - 物品/背包系统
 * 管理物品的拾取、装备、使用、堆叠
 *
 * v0.2：接入装备系统（武器 / 护甲 / 饰品槽位）
 * - 装备中的物品不占背包格子，卸下后回到背包
 * - 非堆叠物品每份占 1 格（多份同 id 分别计数）
 * - 装备属性加成通过 getEquipmentBonuses() 进入玩家属性汇总管线
 */

import { ItemDef, InventorySlot, EquipmentSlot, QuestObjectiveType } from '../types';
import { ITEM_MAP } from '../data';
import { EquipmentBonuses, sumEquipmentBonuses } from '../game/combat/StatPipeline';

/** 堆叠上限 */
const STACK_LIMIT = 99;

/** 全部装备槽位（与 types.EquipmentSlot 对应） */
const EQUIPMENT_SLOTS: EquipmentSlot[] = [
  'mainHand', 'offHand', 'head', 'chest', 'legs', 'boots', 'gloves', 'ring', 'amulet',
];

export class InventorySystem {
  private slots: Map<string, InventorySlot> = new Map();
  private maxSize: number;
  /** 装备栏：槽位 → 物品 id（装备中的物品不占背包格子） */
  private equipment: Partial<Record<EquipmentSlot, string>> = {};

  constructor(maxSlots: number = 30) {
    this.maxSize = maxSlots;
  }

  /** 获取物品 */
  private getItem(itemId: string): ItemDef | null {
    return ITEM_MAP[itemId] || null;
  }

  /** 已占用格子数：堆叠物品 1 格，非堆叠物品每份 1 格 */
  private getUsedSlots(): number {
    let used = 0;
    for (const slot of this.slots.values()) {
      const item = this.getItem(slot.itemId);
      used += item && item.isStackable ? 1 : Math.max(1, slot.quantity);
    }
    return used;
  }

  /** 检查空间是否足够 */
  private hasSpace(itemId: string, quantity: number = 1): boolean {
    const item = this.getItem(itemId);
    if (!item) return false;
    if (item.isStackable) {
      const slot = this.slots.get(itemId);
      if (slot) return slot.quantity + quantity <= STACK_LIMIT;
      return this.getUsedSlots() + 1 <= this.maxSize;
    }
    return this.getUsedSlots() + quantity <= this.maxSize;
  }

  /** 添加物品到背包 */
  public addItem(itemId: string, quantity: number = 1): boolean {
    const item = this.getItem(itemId);
    if (!item) return false;
    if (quantity <= 0) return false;
    if (!this.hasSpace(itemId, quantity)) return false;

    if (item.isStackable) {
      const existing = this.slots.get(itemId);
      if (existing) {
        existing.quantity = Math.min(existing.quantity + quantity, STACK_LIMIT);
      } else {
        this.slots.set(itemId, { itemId, quantity: Math.min(quantity, STACK_LIMIT) });
      }
    } else {
      // 非堆叠：每份独立占 1 格，同 id 多份累计数量
      const existing = this.slots.get(itemId);
      if (existing) {
        existing.quantity += quantity;
      } else {
        this.slots.set(itemId, { itemId, quantity });
      }
    }
    return true;
  }

  /** 移除物品 */
  public removeItem(itemId: string, quantity: number = 1): boolean {
    const slot = this.slots.get(itemId);
    if (!slot) return false;
    if (slot.quantity < quantity) return false;

    slot.quantity -= quantity;
    if (slot.quantity <= 0) this.slots.delete(itemId);
    return true;
  }

  /** 使用消耗品 */
  public useConsumable(itemId: string): { success: boolean; healAmount: number; manaAmount: number } {
    const slot = this.slots.get(itemId);
    const item = this.getItem(itemId);
    if (!slot || !item || item.type !== 'consumable') {
      return { success: false, healAmount: 0, manaAmount: 0 };
    }

    this.removeItem(itemId, 1);
    return {
      success: true,
      healAmount: item.healAmount || 0,
      manaAmount: item.manaAmount || 0,
    };
  }

  // ==================== 装备系统（v0.2） ====================

  /**
   * 从背包装备物品到对应槽位。
   * - 装备成功后从背包移除（不再占用背包格子）
   * - 槽位已有装备时旧装备自动回背包（先移除新装备，格子总数不变）
   * - 可选 playerLevel 用于校验装备等级需求
   */
  public equipItem(itemId: string, playerLevel?: number): boolean {
    const item = this.getItem(itemId);
    if (!item || !item.isEquipment || !item.equipSlot) return false;
    const slot = item.equipSlot;
    // 同一件（同 id）重复装备视为已装备（幂等）
    if (this.equipment[slot] === itemId) return true;
    if (!this.hasItem(itemId, 1)) return false;
    if (playerLevel !== undefined && (item.requiredLevel ?? 1) > playerLevel) return false;

    // 新装备先出背包（为旧装备腾出格子），再回填旧装备
    if (!this.removeItem(itemId, 1)) return false;
    const current = this.equipment[slot];
    if (current) {
      this.addItem(current, 1);
    }
    this.equipment[slot] = itemId;
    return true;
  }

  /** 卸下装备：从装备栏移除并回到背包（背包满时失败） */
  public unequipItem(slot: EquipmentSlot): boolean {
    const itemId = this.equipment[slot];
    if (!itemId) return false;
    if (!this.addItem(itemId, 1)) return false;
    delete this.equipment[slot];
    return true;
  }

  /** 指定槽位当前装备的物品 id */
  public getEquippedId(slot: EquipmentSlot): string | null {
    return this.equipment[slot] ?? null;
  }

  /** 全部装备（槽位 → 物品 id） */
  public getEquippedIds(): Partial<Record<EquipmentSlot, string>> {
    return { ...this.equipment };
  }

  /** 全部已装备的物品定义 */
  public getEquippedItems(): ItemDef[] {
    const items: ItemDef[] = [];
    for (const id of Object.values(this.equipment)) {
      const item = id ? this.getItem(id) : null;
      if (item) items.push(item);
    }
    return items;
  }

  /** 物品当前是否处于装备状态 */
  public isEquipped(itemId: string): boolean {
    return Object.values(this.equipment).includes(itemId);
  }

  /** 装备属性加成合计（进入玩家属性汇总管线） */
  public getEquipmentBonuses(): EquipmentBonuses {
    return sumEquipmentBonuses(this.getEquippedItems());
  }

  /** 保存装备状态（全部槽位，空槽为 null） */
  public saveEquipmentState(): Record<string, string | null> {
    const state: Record<string, string | null> = {};
    for (const slot of EQUIPMENT_SLOTS) {
      state[slot] = this.equipment[slot] ?? null;
    }
    return state;
  }

  /** 加载装备状态（脏数据防御：未知物品 / 非装备 / 槽位不匹配一律忽略） */
  public loadEquipmentState(state: Record<string, string | null | undefined> | null | undefined): void {
    this.equipment = {};
    if (!state) return;
    for (const [slotKey, itemId] of Object.entries(state)) {
      if (!itemId) continue;
      const item = this.getItem(itemId);
      if (!item || !item.isEquipment || item.equipSlot !== slotKey) continue;
      this.equipment[slotKey as EquipmentSlot] = itemId;
    }
  }

  // ==================== 查询 / 持久化 ====================

  /** 检查是否有物品 */
  public hasItem(itemId: string, quantity: number = 1): boolean {
    const slot = this.slots.get(itemId);
    return slot ? slot.quantity >= quantity : false;
  }

  /** 获取物品数量 */
  public getItemQuantity(itemId: string): number {
    return this.slots.get(itemId)?.quantity || 0;
  }

  /** 获取所有背包物品 */
  public getAllItems(): InventorySlot[] {
    return Array.from(this.slots.values());
  }

  /** 获取背包大小信息（已占用格子 / 上限，装备不占格） */
  public getSize(): { current: number; max: number } {
    return { current: this.getUsedSlots(), max: this.maxSize };
  }

  /** 获取背包总价值（含装备栏） */
  public getTotalValue(): number {
    let total = 0;
    for (const slot of this.slots.values()) {
      const item = this.getItem(slot.itemId);
      if (item) total += (item.baseValue || 0) * slot.quantity;
    }
    for (const item of this.getEquippedItems()) {
      total += item.baseValue || 0;
    }
    return total;
  }

  /** 保存背包状态 */
  public saveState(): InventorySlot[] {
    return Array.from(this.slots.values()).map((slot) => ({ ...slot }));
  }

  /** 加载背包状态 */
  public loadState(slots: InventorySlot[]): void {
    this.slots.clear();
    for (const slot of slots) {
      if (slot.quantity > 0) this.slots.set(slot.itemId, { ...slot });
    }
  }

  /** 根据任务目标类型查找符合条件的物品 */
  public findItemsForObjective(objectiveType: QuestObjectiveType, targetId: string | undefined): string[] {
    if (objectiveType === 'collect' && targetId) {
      return this.hasItem(targetId) ? [targetId] : [];
    }
    return [];
  }
}

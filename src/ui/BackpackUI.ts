/**
 * 边境传说 - 背包界面
 * 展示物品格子、物品详情，支持使用消耗品
 */

import { InventorySystem } from '../systems/InventorySystem';
import { ITEM_MAP } from '../data';
import { ItemDef, ItemType, Rarity } from '../types';

const RARITY_LABELS: Record<Rarity, string> = {
  common: '普通',
  uncommon: '精良',
  rare: '稀有',
  epic: '史诗',
  legendary: '传说',
};

const TYPE_LABELS: Record<ItemType, string> = {
  weapon: '武器',
  armor: '护甲',
  consumable: '消耗品',
  material: '材料',
  quest: '任务物品',
  currency: '货币',
};

/** 物品图标（项目暂无图标资源，用 emoji 兜底） */
const ITEM_GLYPHS: Record<string, string> = {
  small_health_potion: '🧪',
  large_health_potion: '❤️',
  small_mana_potion: '🔮',
  herb: '🌿',
  moonflower: '🌸',
  venom_gland: '☠️',
  treant_core: '💚',
  energy_core: '🔋',
  scrap_metal: '⚙️',
  shadow_crystal: '🔮',
  bone_shard: '🦴',
  iron_ore: '⛏️',
  rare_gem: '💎',
  iron_sword: '🗡️',
  hunter_bow: '🏹',
  warrior_sword: '⚔️',
  knight_sword: '⚔️',
  dragon_slayer_blade: '🗡️',
  lich_staff: '🪄',
  iron_helm: '⛑️',
  dragon_scale_armor: '🛡️',
  gold: '🪙',
};

const TYPE_GLYPHS: Record<ItemType, string> = {
  weapon: '⚔️',
  armor: '🛡️',
  consumable: '🧪',
  material: '🌿',
  quest: '📜',
  currency: '🪙',
};

function glyphFor(item: ItemDef | null | undefined): string {
  if (!item) return '❔';
  return ITEM_GLYPHS[item.id] ?? TYPE_GLYPHS[item.type] ?? '❔';
}

export interface BackpackUIHooks {
  /** 顶部提示条 */
  notify: (message: string) => void;
  /** 消耗品生效（由玩法层结算 HP/MP） */
  onConsume: (item: ItemDef, healAmount: number, manaAmount: number) => void;
}

export class BackpackUI {
  private panel: HTMLElement | null;
  private grid: HTMLElement | null;
  private detail: HTMLElement | null;
  private capacity: HTMLElement | null;
  private inventory: InventorySystem;
  private hooks: BackpackUIHooks;
  private selectedId: string | null = null;
  private visible: boolean = false;

  constructor(inventory: InventorySystem, hooks: BackpackUIHooks) {
    this.inventory = inventory;
    this.hooks = hooks;
    this.panel = document.getElementById('backpack-panel');
    this.grid = document.getElementById('inventory-grid');
    this.detail = document.getElementById('inventory-detail');
    this.capacity = document.getElementById('inventory-capacity');

    const closeBtn = document.getElementById('btn-backpack-close');
    if (closeBtn) closeBtn.addEventListener('click', () => this.hide());

    // 菜单入口
    const menuBtn = document.getElementById('btn-backpack');
    if (menuBtn) {
      menuBtn.addEventListener('click', () => {
        document.getElementById('menu-overlay')?.classList.add('hidden');
        this.show();
      });
    }

    if (this.grid) {
      this.grid.addEventListener('click', (event) => {
        const cell = (event.target as HTMLElement).closest('[data-item]') as HTMLElement | null;
        if (!cell || !cell.dataset.item) return;
        this.selectedId = cell.dataset.item;
        this.render();
      });
      this.grid.addEventListener('dblclick', (event) => {
        const cell = (event.target as HTMLElement).closest('[data-item]') as HTMLElement | null;
        if (!cell || !cell.dataset.item) return;
        this.useItem(cell.dataset.item);
      });
    }

    if (this.detail) {
      this.detail.addEventListener('click', (event) => {
        const btn = (event.target as HTMLElement).closest('[data-use]') as HTMLElement | null;
        if (!btn || !btn.dataset.use) return;
        this.useItem(btn.dataset.use);
      });
    }
  }

  public isVisible(): boolean { return this.visible; }

  public toggle(): void {
    if (this.visible) this.hide();
    else this.show();
  }

  public show(): void {
    if (!this.panel) return;
    this.visible = true;
    // 打开时清空选择，避免展示已失效的物品
    if (this.selectedId && !this.inventory.hasItem(this.selectedId)) {
      this.selectedId = null;
    }
    this.render();
    this.panel.classList.remove('hidden');
  }

  public hide(): void {
    if (!this.panel) return;
    this.visible = false;
    this.panel.classList.add('hidden');
  }

  /** 使用消耗品：扣除物品并交给玩法层结算 */
  private useItem(itemId: string): void {
    const item = ITEM_MAP[itemId] as ItemDef | undefined;
    if (!item || item.type !== 'consumable') {
      this.hooks.notify('该物品无法直接使用');
      return;
    }
    const result = this.inventory.useConsumable(itemId);
    if (!result.success) {
      this.hooks.notify('使用失败：物品不足');
      return;
    }
    this.hooks.onConsume(item, result.healAmount, result.manaAmount);
    const effects: string[] = [];
    if (result.healAmount) effects.push(`恢复 ${result.healAmount} 生命`);
    if (result.manaAmount) effects.push(`恢复 ${result.manaAmount} 魔力`);
    this.hooks.notify(`使用 ${item.name}${effects.length ? '：' + effects.join('，') : ''}`);
    if (!this.inventory.hasItem(itemId)) this.selectedId = null;
    this.render();
  }

  public render(): void {
    if (!this.grid) return;
    const items = this.inventory.getAllItems();
    const { current, max } = this.inventory.getSize();
    const cells = Math.ceil(max / 8) * 8;
    const ids = items.map((slot) => slot.itemId);
    const html: string[] = [];

    for (let i = 0; i < cells; i++) {
      const itemId = ids[i];
      if (!itemId) {
        html.push('<div class="inv-slot inv-slot-empty"></div>');
        continue;
      }
      const slot = items[i];
      const item = ITEM_MAP[itemId] as ItemDef | undefined;
      const rarity = item?.rarity ?? 'common';
      const selected = itemId === this.selectedId ? ' selected' : '';
      html.push(
        `<button class="inv-slot rarity-${rarity}${selected}" data-item="${itemId}" title="${item?.name ?? itemId}">`
        + `<span class="inv-icon">${glyphFor(item)}</span>`
        + (slot.quantity > 1 ? `<span class="inv-qty">${slot.quantity}</span>` : '')
        + '</button>'
      );
    }
    this.grid.innerHTML = html.join('');

    if (this.capacity) this.capacity.textContent = `容量 ${current} / ${max}`;
    this.renderDetail();
  }

  private renderDetail(): void {
    if (!this.detail) return;
    if (!this.selectedId) {
      this.detail.innerHTML = '<div class="inv-detail-empty">选择一件物品查看详情</div>';
      return;
    }
    const item = ITEM_MAP[this.selectedId] as ItemDef | undefined;
    if (!item) {
      this.selectedId = null;
      this.detail.innerHTML = '<div class="inv-detail-empty">选择一件物品查看详情</div>';
      return;
    }
    const quantity = this.inventory.getItemQuantity(item.id);
    const rarity = item.rarity ?? 'common';
    const stats: string[] = [];
    if (item.attack) stats.push(`攻击 +${item.attack}`);
    if (item.defense) stats.push(`防御 +${item.defense}`);
    if (item.magic) stats.push(`魔力 +${item.magic}`);
    if (item.speed) stats.push(`速度 ${item.speed > 0 ? '+' : ''}${item.speed}`);
    if (item.healAmount) stats.push(`恢复生命 ${item.healAmount}`);
    if (item.manaAmount) stats.push(`恢复魔力 ${item.manaAmount}`);

    const useBtn = item.type === 'consumable'
      ? `<button class="inv-use-btn" data-use="${item.id}">使用 ×1</button>`
      : '';

    this.detail.innerHTML =
      `<div class="inv-detail-head">`
      + `<span class="inv-detail-icon">${glyphFor(item)}</span>`
      + `<div><div class="inv-detail-name">${item.name}</div>`
      + `<div class="inv-detail-meta">`
      + `<span class="rarity-tag rarity-tag-${rarity}">${RARITY_LABELS[rarity]}</span>`
      + `<span class="inv-detail-type">${TYPE_LABELS[item.type] ?? item.type}</span>`
      + `</div></div></div>`
      + `<div class="inv-detail-desc">${item.description ?? '暂无描述'}</div>`
      + (stats.length ? `<div class="inv-detail-stats">${stats.map((s) => `<span>${s}</span>`).join('')}</div>` : '')
      + `<div class="inv-detail-foot">`
      + `<span class="inv-detail-qty">持有 ×${quantity}</span>`
      + `<span class="inv-detail-value">价值 ${item.baseValue ?? 0}</span>`
      + `</div>`
      + useBtn;
  }
}

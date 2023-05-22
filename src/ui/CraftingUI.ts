/**
 * 边境传说 - 合成界面
 * 展示配方、材料数量与合成按钮
 */

import { CraftingSystem } from '../game/crafting/CraftingSystem';
import { InventorySystem } from '../systems/InventorySystem';
import { ITEM_MAP } from '../data';

export class CraftingUI {
  private panel: HTMLElement | null;
  private list: HTMLElement | null;
  private system: CraftingSystem;
  private inventory: InventorySystem;
  private notify: (message: string) => void;
  private visible: boolean = false;

  constructor(
    system: CraftingSystem,
    inventory: InventorySystem,
    notify: (message: string) => void,
  ) {
    this.system = system;
    this.inventory = inventory;
    this.notify = notify;
    this.panel = document.getElementById('crafting-panel');
    this.list = document.getElementById('recipe-list');

    const closeBtn = document.getElementById('btn-crafting-close');
    if (closeBtn) closeBtn.addEventListener('click', () => this.hide());

    if (this.list) {
      this.list.addEventListener('click', (event) => {
        const btn = (event.target as HTMLElement).closest('[data-recipe]') as HTMLElement | null;
        if (!btn) return;
        const recipeId = btn.dataset.recipe;
        if (!recipeId) return;
        const result = this.system.craft(recipeId);
        this.notify(result.message);
        this.render();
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
    this.render();
    this.panel.classList.remove('hidden');
  }

  public hide(): void {
    if (!this.panel) return;
    this.visible = false;
    this.panel.classList.add('hidden');
  }

  public render(): void {
    if (!this.list) return;
    const recipes = this.system.getRecipes();
    this.list.innerHTML = recipes.map((recipe) => {
      const canCraft = this.system.canCraft(recipe.id);
      const mats = recipe.ingredients.map((ing) => {
        const item = ITEM_MAP[ing.itemId];
        const name = item ? item.name : ing.itemId;
        const have = this.inventory.getItemQuantity(ing.itemId);
        const ok = have >= ing.quantity;
        return `<span class="recipe-mat ${ok ? 'mat-ok' : 'mat-lack'}">${name} ${have}/${ing.quantity}</span>`;
      }).join('');
      return '<div class="recipe-item">'
        + `<div class="recipe-icon">${recipe.icon}</div>`
        + '<div class="recipe-body">'
        + `<div class="recipe-name">${recipe.name}</div>`
        + `<div class="recipe-desc">${recipe.description}</div>`
        + `<div class="recipe-mats">${mats}</div>`
        + '</div>'
        + `<button class="recipe-btn" data-recipe="${recipe.id}" ${canCraft ? '' : 'disabled'}>`
        + `${canCraft ? '合成' : '材料不足'}</button>`
        + '</div>';
    }).join('');
  }
}

// 買い物リスト（DESIGN.md 3-6）。集約・換算・丸め・在庫の差し引きはすべてコードで行う。
import type { AppState, Catalog, ISODate, Ingredient, ShoppingItem, ShoppingList, StockLevel, Unit } from './types';
import { ACCESS_LABEL, AISLE_ORDER, UNIT_LABEL } from './types';
import { diffDays, formatJa, weekdayOf } from './dates';
import { everyoneOut, hasAllergenExclusion, ingredientsOf, mealDishes, shoppingDateFor } from './context';
import { compareJa } from './util';
import { extrasOn } from './extras';

export const FREEZE_NOTE = '買ったら冷凍';

interface Use {
  date: ISODate; // 献立の日
  shopDate: ISODate; // 買う日
  amount: number; // unit での量（人数換算済み）
}

/** g・ml は10単位、個などは0.5単位、大さじ・小さじは1単位で切り上げる。 */
export function roundAmount(amount: number, unit: Unit): number {
  const eps = 1e-9;
  switch (unit) {
    case 'g':
    case 'ml':
      return Math.max(10, Math.ceil(amount / 10 - eps) * 10);
    case 'tbsp':
    case 'tsp':
      return Math.max(1, Math.ceil(amount - eps));
    default:
      return Math.max(0.5, Math.ceil(amount * 2 - eps) / 2);
  }
}

export function formatAmount(amount: number, unit: Unit): string {
  const n = Number.isInteger(amount) ? String(amount) : amount.toFixed(1).replace(/\.0$/, '');
  if (unit === 'tbsp' || unit === 'tsp') return `${UNIT_LABEL[unit]}${n}`;
  return `${n}${UNIT_LABEL[unit]}`;
}

/**
 * パックの数。重さ・量（g・ml）は「約300g」のように幅があるので、1割までの超過は同じパック数にする。
 * 個数で数える物（卵など）は足りなくならないよう、そのまま切り上げる。
 */
export function packCount(need: number, ing: Ingredient): number | null {
  if (!ing.pack || ing.pack.size <= 0) return null;
  const tolerance = ing.unit === 'g' || ing.unit === 'ml' ? 1.1 : 1;
  return Math.max(1, Math.ceil(need / (ing.pack.size * tolerance) - 1e-9));
}

export function itemLabel(ing: Ingredient, amount: number, packs: number | null): string {
  return `${ing.name} ${quantityText(ing, amount, packs)}`;
}

/** 量の書き方（「1パック（2切れ）×2」「200g」）。 */
export function quantityText(ing: Ingredient, amount: number, packs: number | null): string {
  if (ing.pack && packs !== null) return `${ing.pack.label}${packs > 1 ? `×${packs}` : ''}`;
  return formatAmount(amount, ing.unit);
}

/** 買ったあとで要る量が増えた行の、買った分のメモの語尾（「1パック（2切れ）は買ってあります」）。 */
export const BOUGHT_NOTE = 'は買ってあります';

/** 近所のスーパーにはないことがある物に付けるメモ（「大きめの店で」）。 */
const storeNotes = (ing: Ingredient): string[] => (ing.access && ing.access !== 'near' ? [`${ACCESS_LABEL[ing.access]}で`] : []);

/** その行の量で買える量（unit）。パックがあれば、パックの数×1パックの量。 */
export function capacityOf(item: Pick<ShoppingItem, 'amount' | 'packs'>, ing: Ingredient | undefined): number {
  if (ing?.pack && item.packs !== null) return item.packs * ing.pack.size;
  return item.amount;
}

/** その行で、もう買った量（unit）。記録がなければ（前の版の状態）、チェックした行の量。 */
export function boughtOf(item: ShoppingItem, ing: Ingredient | undefined): number {
  if (typeof item.bought === 'number' && item.bought > 0) return item.bought;
  return item.checked ? capacityOf(item, ing) : 0;
}

function usableLevel(state: AppState, ing: Ingredient, date: ISODate): StockLevel {
  const it = state.inventory.find((i) => i.ingredientId === ing.id);
  if (!it || it.level === 'none') return 'none';
  if (!it.frozen && diffDays(date, it.acquiredOn) > ing.shelfLifeDays) return 'none';
  return it.level;
}

const lower = (level: StockLevel): StockLevel => (level === 'plenty' ? 'some' : 'none');

/** その日に使う材料（夕食と、ほかの食事）の量。 */
function usedOn(state: AppState, catalog: Catalog, date: ISODate, ingredientId: string): number {
  const amountIn = (items: { ingredientId: string; amount: number }[]) => items.reduce((n, di) => n + (di.ingredientId === ingredientId ? di.amount : 0), 0);
  let sum = 0;
  for (const m of state.meals) {
    if (m.date !== date || m.status === 'skipped' || m.servings <= 0 || everyoneOut(state.household, m)) continue;
    for (const dish of mealDishes(state.household, catalog, m)) sum += amountIn(ingredientsOf(state.household, dish)) * m.servings;
  }
  for (const x of extrasOn(state.household, catalog, date)) sum += amountIn(ingredientsOf(state.household, x.dish)) * x.servings;
  return sum;
}

/**
 * 前の買い物で、先の日の分に買った物の残り（unit。買った量から、買った日から今日までに作った分を引く）。
 * チェックしていなければ、いくつ買ったかわからないので 0。
 */
function leftFromPast(state: AppState, catalog: Catalog, past: ShoppingList[], ing: Ingredient): number {
  let bought = 0;
  let since = state.today;
  for (const l of past) {
    for (const it of l.items) {
      if (it.ingredientId !== ing.id || !it.forDates.some((d) => d >= state.today)) continue;
      bought += boughtOf(it, ing);
      if (l.date < since) since = l.date;
    }
  }
  if (bought <= 0) return 0;
  const cooked = state.meals.filter((m) => m.date >= since && m.date <= state.today && (m.status === 'cooked' || m.status === 'unconfirmed'));
  return Math.max(0, bought - cooked.reduce((n, m) => n + usedOn(state, catalog, m.date, ing.id), 0));
}

/**
 * 1つの食材の、家にある分の割り当て。使う日の順に、新しく要る分（fresh）と、前の買い物で買ってある分（held）に使っていく。
 * net：新しく要る分のうち、買い足す量。
 * short：前の買い物で買ってあったのに、もっと前の日の料理に使うので、足りなくなる日（買い物リストに入れ直す）。
 */
function shareStock(
  state: AppState,
  ing: Ingredient,
  fresh: readonly Use[],
  held: readonly Use[],
  left: number,
): { net: Map<Use, number>; short: ISODate[] } {
  const net = new Map<Use, number>();
  const short: ISODate[] = [];
  const uses = [...fresh.map((use) => ({ use, isHeld: false })), ...held.map((use) => ({ use, isHeld: true }))].sort((a, b) =>
    a.use.date < b.use.date ? -1 : a.use.date > b.use.date ? 1 : Number(a.isHeld) - Number(b.isHeld),
  );
  let level: StockLevel = uses.length > 0 ? usableLevel(state, ing, uses[0].use.date) : 'none';
  let rest = level === 'none' ? 0 : left;
  let taken = false; // 新しく要る分に、家にある物を使ったか
  for (const { use, isHeld } of uses) {
    const covers = level === 'plenty' ? use.amount : Math.max(level === 'some' ? (ing.pack ? ing.pack.size / 2 : use.amount / 2) : 0, rest);
    if (isHeld) {
      // 買った量は「約300g」のように幅があるので、1割までの不足は足りるとみる（packCount と同じ）。
      if (taken && covers * 1.1 + 1e-9 < use.amount) short.push(use.date);
    } else if (usableLevel(state, ing, use.date) === 'none' || (level === 'none' && rest <= 0)) {
      net.set(use, use.amount);
      continue;
    } else {
      net.set(use, Math.max(0, use.amount - covers));
      taken = true;
    }
    level = lower(level);
    rest = Math.max(0, rest - use.amount);
  }
  return { net, short };
}

/** 公開API：献立と在庫から買い物リストを作り直す。既存リストのチェック状態は引き継ぐ。 */
export function buildShoppingLists(state: AppState, catalog: Catalog): ShoppingList[] {
  // 前の買い物で買った物を、もっと前の日の料理に使うと、先の日の分が足りなくなることがある（「いまある物で作る」で、木曜の分の
  // 鶏肉を今日使うなど）。足りなくなる日は、前のリストから外して、これからのリストに入れ直す。
  let past = state.shopping.filter((l) => l.date < state.today);
  for (;;) {
    const r = listsFrom(state, catalog, past);
    if (r.short.size === 0) return r.lists;
    past = past.map((l) => ({
      ...l,
      items: l.items.map((it) => {
        const days = r.short.get(it.ingredientId);
        return days ? { ...it, forDates: it.forDates.filter((d) => !days.has(d)) } : it;
      }),
    }));
  }
}

function listsFrom(state: AppState, catalog: Catalog, before: ShoppingList[]): { lists: ShoppingList[]; short: Map<string, Set<ISODate>> } {
  const { household, today } = state;
  const settings = household.settings;
  const markUncertain = hasAllergenExclusion(household);

  // 過ぎた買い物日のリストは、まだ先の献立の分があるあいだ残す（買った物を二重に載せない）。
  const past = before.filter((l) => l.items.some((i) => i.forDates.some((d) => d >= today)));
  const covered = new Set<string>();
  for (const l of past) for (const it of l.items) for (const d of it.forDates) if (d >= today) covered.add(`${it.ingredientId}|${d}`);
  const prevChecked = new Set<string>();
  // もう買った量（チェックした行）。買ったあとで人数や料理が変わって要る量が増えたら、足りない分だけを買う物にする。
  const prevBought = new Map<string, number>();
  for (const l of state.shopping) {
    for (const it of l.items) {
      const key = `${l.date}|${it.ingredientId}`;
      if (it.checked) prevChecked.add(key);
      const bought = boughtOf(it, catalog.ingredientById.get(it.ingredientId));
      if (bought > 0) prevBought.set(key, bought);
    }
  }

  const uses = new Map<string, Use[]>();
  // 前の買い物で買ってある分（covered）。
  const held = new Map<string, Use[]>();
  const add = (to: Map<string, Use[]>, ingId: string, use: Use) => to.set(ingId, [...(to.get(ingId) ?? []), use]);
  const pantry = new Map<ISODate, Set<string>>();
  const shopDates = new Set<ISODate>();
  // 「切れた」と言われた常備品（在庫が none）は、最初に使う日の買い物リストに「買い足し」として載せる。
  const refills = new Map<string, { shopDate: ISODate; dates: ISODate[] }>();
  const outOfStock = (ingId: string) => state.inventory.some((i) => i.ingredientId === ingId && i.level === 'none');
  // みんな外で食べる日（家で食べる人がいない日）は、人数が残っていても入れない（家族を外して、その日に家で食べる人が
  // いなくなったときなど。作り直さずにリストだけを直す画面の道でも、夕食なしの日の分を買わせない）。
  const meals = state.meals
    .filter((m) => m.date >= today && m.status === 'planned' && m.servings > 0 && !everyoneOut(state.household, m))
    .sort((a, b) => (a.date < b.date ? -1 : 1));
  for (const meal of meals) {
    const shopDate = shoppingDateFor(settings, today, meal.date);
    const pantryNames: string[] = [];
    let fresh = 0;
    let coveredCount = 0;
    for (const dish of mealDishes(household, catalog, meal)) {
      for (const di of ingredientsOf(household, dish)) {
        const ing = catalog.ingredientById.get(di.ingredientId);
        if (!ing || di.amount <= 0) continue;
        if (ing.pantry) {
          const r = refills.get(ing.id);
          if (covered.has(`${ing.id}|${meal.date}`)) continue; // 前のリストで買い足し済み（または載っている）
          if (r) {
            if (!r.dates.includes(meal.date)) r.dates.push(meal.date);
          } else if (outOfStock(ing.id) || prevChecked.has(`${shopDate}|${ing.id}`)) {
            refills.set(ing.id, { shopDate, dates: [meal.date] });
          } else {
            pantryNames.push(ing.name);
          }
          continue;
        }
        // 惣菜は日持ちしないので、その日の分は当日に買う（帰りに買う）。数日前に買って冷凍・解凍させない。
        const use: Use = { date: meal.date, shopDate: ing.aisle === 'deli' ? meal.date : shopDate, amount: di.amount * meal.servings };
        if (covered.has(`${ing.id}|${meal.date}`)) {
          coveredCount += 1;
          add(held, ing.id, use);
          continue;
        }
        fresh += 1;
        add(uses, ing.id, use);
      }
    }
    // 前の買い物日にまとめて買った献立は、常備品の確認も前のリストで済んでいる。
    if (pantryNames.length > 0 && !(fresh === 0 && coveredCount > 0)) {
      const set = pantry.get(shopDate) ?? new Set<string>();
      for (const name of pantryNames) set.add(name);
      pantry.set(shopDate, set);
      shopDates.add(shopDate);
    }
  }

  // 夕食のほかの食事（朝ごはん・お弁当・家で食べるお昼）の分。献立のある日の、明日からの分だけ（今日の朝とお弁当は、
  // もう済んでいる）。常備品は夕食の分で確かめるので、ここでは載せない。食事が「夕食だけ」なら何も足さない。
  const extraDates = [...new Set(state.meals.filter((m) => m.date > today).map((m) => m.date))].sort();
  for (const date of extraDates) {
    for (const x of extrasOn(household, catalog, date)) {
      const shopDate = shoppingDateFor(settings, today, date);
      for (const di of ingredientsOf(household, x.dish)) {
        const ing = catalog.ingredientById.get(di.ingredientId);
        if (!ing || ing.pantry || di.amount <= 0) continue;
        const use: Use = { date, shopDate: ing.aisle === 'deli' ? date : shopDate, amount: di.amount * x.servings };
        add(covered.has(`${ing.id}|${date}`) ? held : uses, ing.id, use);
      }
    }
  }
  // 日付の順にそろえる（ほかの食事の分を、あとから足したため。夕食だけなら、もともと日付の順）。
  for (const list of uses.values()) list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));

  const itemsByDate = new Map<ISODate, ShoppingItem[]>();
  const short = new Map<string, Set<ISODate>>();
  for (const [ingId, list] of uses) {
    const ing = catalog.ingredientById.get(ingId);
    if (!ing) continue;
    const checkedDates = new Set(list.map((u) => u.shopDate).filter((d) => prevBought.has(`${d}|${ingId}`)));
    // チェックで在庫になった分は、そのリストの献立で使う前提にする（ほかのリストからは差し引かない）。
    const share = checkedDates.size > 0 ? null : shareStock(state, ing, list, held.get(ingId) ?? [], leftFromPast(state, catalog, past, ing));
    if (share && share.short.length > 0) short.set(ingId, new Set(share.short));
    const groups = new Map<ISODate, Use[]>();
    for (const u of list) groups.set(u.shopDate, [...(groups.get(u.shopDate) ?? []), u]);
    for (const shopDate of [...groups.keys()].sort()) {
      const group = groups.get(shopDate)!.sort((a, b) => (a.date < b.date ? -1 : 1));
      let need = 0;
      const forDates: ISODate[] = [];
      for (const u of group) {
        const amount = share?.net.get(u) ?? u.amount;
        if (amount > 1e-9) {
          need += amount;
          if (!forDates.includes(u.date)) forDates.push(u.date);
        }
      }
      if (need <= 1e-9) continue;
      let amount = roundAmount(need, ing.unit);
      let packs = packCount(need, ing);
      let label = itemLabel(ing, amount, packs);
      const late = forDates.filter((d) => diffDays(d, shopDate) > ing.shelfLifeDays);
      const notes: string[] = [];
      // もう買った量と比べる。足りていればチェックのまま。足りなければチェックを外し、足りない分だけを買う物にする。
      const bought = prevBought.get(`${shopDate}|${ingId}`) ?? 0;
      let isChecked = false;
      if (bought > 0) {
        const boughtPacks = ing.pack && packs !== null ? Math.floor(bought / ing.pack.size + 1e-9) : null;
        const enough = packs !== null && boughtPacks !== null ? boughtPacks >= packs : bought + 1e-9 >= amount;
        if (enough) {
          isChecked = true;
        } else {
          const boughtText = quantityText(ing, bought, boughtPacks);
          if (packs !== null && boughtPacks !== null && ing.pack) {
            packs -= boughtPacks;
            amount = packs * ing.pack.size;
          } else {
            amount = roundAmount(amount - bought, ing.unit);
          }
          label = `${ing.name} あと${quantityText(ing, amount, packs)}`;
          notes.push(`${boughtText}${BOUGHT_NOTE}`);
        }
      }
      if (late.length > 0) {
        if (ing.freezable) {
          notes.push(late.length === forDates.length ? FREEZE_NOTE : `${FREEZE_NOTE}（${late.map(formatJa).join('・')}の分）`);
        } else {
          notes.push(`日持ちに注意（${late.map(formatJa).join('・')}に使う）`);
        }
      }
      notes.push(...storeNotes(ing));
      const item: ShoppingItem = {
        ingredientId: ing.id,
        name: ing.name,
        aisle: ing.aisle,
        amount,
        unit: ing.unit,
        packs,
        label,
        forDates: forDates.sort(),
        checked: isChecked,
        notes,
        uncertain: ing.uncertain && markUncertain,
      };
      if (bought > 0) item.bought = bought;
      itemsByDate.set(shopDate, [...(itemsByDate.get(shopDate) ?? []), item]);
      shopDates.add(shopDate);
    }
  }

  for (const [ingId, r] of refills) {
    const ing = catalog.ingredientById.get(ingId);
    if (!ing) continue;
    const item: ShoppingItem = {
      ingredientId: ing.id,
      name: ing.name,
      aisle: ing.aisle,
      amount: 1,
      unit: ing.unit,
      packs: null,
      label: `${ing.name} 買い足し`,
      forDates: [...r.dates].sort(),
      checked: prevChecked.has(`${r.shopDate}|${ing.id}`),
      notes: storeNotes(ing),
      uncertain: ing.uncertain && markUncertain,
    };
    itemsByDate.set(r.shopDate, [...(itemsByDate.get(r.shopDate) ?? []), item]);
    shopDates.add(r.shopDate);
  }

  const fresh: ShoppingList[] = [...shopDates].sort().map((date) => ({
    date,
    items: (itemsByDate.get(date) ?? []).sort(
      (a, b) => AISLE_ORDER.indexOf(a.aisle) - AISLE_ORDER.indexOf(b.aisle) || compareJa(a.name, b.name),
    ),
    pantry: [...(pantry.get(date) ?? [])].sort(compareJa),
  }));
  // 常備品の確認だけのリストは、買い物の曜日だけ出す（買う物がない日にリストは要らない）。
  const useful = (l: ShoppingList) =>
    l.items.length > 0 || (l.pantry.length > 0 && settings.shoppingWeekdays.includes(weekdayOf(l.date)));
  const lists = [...past, ...fresh.filter(useful)].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return { lists, short };
}

/**
 * 「切れた」「もうない」と言われた食材を、買ってある物から外す（s を書き換える）。前の買い物で先の日の分に買ってあった分と、
 * チェックの印を消すので、このあとリストを作り直すと、その日の分がこれからの買い物リストに入る。
 */
export function releaseBought(s: AppState, ingredientId: string): void {
  s.shopping = s.shopping.map((l) => {
    if (!l.items.some((it) => it.ingredientId === ingredientId)) return l;
    const items = l.items.map((it): ShoppingItem => {
      if (it.ingredientId !== ingredientId) return it;
      if (l.date < s.today) return { ...it, forDates: it.forDates.filter((d) => d < s.today) };
      const { bought: _gone, ...rest } = it;
      return { ...rest, checked: false };
    });
    return { ...l, items };
  });
}

/** その献立日の材料が載っているリスト（あれば）。 */
export function listsForMeal(state: AppState, date: ISODate): ShoppingList[] {
  return state.shopping.filter((l) => l.items.some((i) => i.forDates.includes(date)));
}

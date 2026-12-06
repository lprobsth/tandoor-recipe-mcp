import { describe, it, expect, afterEach, vi } from 'vitest';
import { TandoorClient } from '../src/clients/index.js';
import {
  handleFinishCooking,
  handleGetFoodAvailability,
  handleGetRecipeAvailability,
  handleListRecipeAvailability,
  handleListStockReservations,
  handlePreviewShopping,
  handleReleaseStockReservation,
} from '../src/handlers/stock.js';
import { handleAddRecipeToShoppingList } from '../src/handlers/recipe.js';

type Sent = { method: string; path: string; body?: unknown };

const FORK = { version: '2.7.8', features: ['food-availability', 'recipe-availability', 'shopping-preview', 'stock-reservations', 'finish-cooking', 'recipe-shopping-stock'] };
const UPSTREAM = { version: '2.7.8' };
const SETTINGS = 'GET /api/server-settings/current/';

function stubTandoor(routes: Record<string, unknown>): Sent[] {
  const sent: Sent[] = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, init) => {
    const u = new URL(String(url));
    const method = init?.method ?? 'GET';
    const path = u.pathname + u.search;
    sent.push({ method, path, ...(init?.body ? { body: JSON.parse(String(init.body)) } : {}) });
    const key = `${method} ${path}`;
    if (!(key in routes)) throw new Error(`unstubbed request ${key}`);
    const body = routes[key];
    if (body === undefined) return new Response(null, { status: 204 });
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } });
  });
  return sent;
}

const client = () => new TandoorClient({ url: 'https://tandoor.test', token: 't' });

afterEach(() => vi.restoreAllMocks());

describe('feature check', () => {
  it('refuses on a Tandoor without the fork features and sends nothing else', async () => {
    const sent = stubTandoor({ [SETTINGS]: UPSTREAM });
    await expect(handlePreviewShopping(client(), { recipes: [{ id: 1, servings: 2 }] }))
      .rejects.toThrow('The connected Tandoor does not provide "shopping-preview".');
    expect(sent.map((s) => `${s.method} ${s.path}`)).toEqual([SETTINGS]);
  });

  it('asks for the features once per client', async () => {
    const sent = stubTandoor({ [SETTINGS]: FORK, 'GET /api/food/5/availability/': { onhand: true }, 'GET /api/food/6/availability/': { onhand: false } });
    const c = client();
    await handleGetFoodAvailability(c, { id: 5 });
    await handleGetFoodAvailability(c, { id: 6 });
    expect(sent.filter((s) => `${s.method} ${s.path}` === SETTINGS)).toHaveLength(1);
  });

  it('asks again after a failed feature request', async () => {
    const c = client();
    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(new Response('down', { status: 500 }));
    await expect(handleGetFoodAvailability(c, { id: 5 })).rejects.toThrow();
    vi.restoreAllMocks();
    stubTandoor({ [SETTINGS]: FORK, 'GET /api/food/5/availability/': { onhand: true } });
    expect(await handleGetFoodAvailability(c, { id: 5 })).toBe('{"onhand":true}');
  });
});

describe('stock tools', () => {
  it('get_recipe_availability sends the servings', async () => {
    const sent = stubTandoor({ [SETTINGS]: FORK, 'GET /api/recipe/3/availability/?servings=4': { summary: { available: 2, total: 5 } } });
    expect(await handleGetRecipeAvailability(client(), { id: 3, servings: 4 })).toBe('{"summary":{"available":2,"total":5}}');
    expect(sent.at(-1)?.path).toBe('/api/recipe/3/availability/?servings=4');
  });

  it('list_recipe_availability sends the ids comma separated', async () => {
    const sent = stubTandoor({ [SETTINGS]: FORK, 'GET /api/recipe/availability/?ids=1%2C2%2C3': [] });
    await handleListRecipeAvailability(client(), { ids: [1, 2, 3] });
    expect(sent.at(-1)?.path).toBe('/api/recipe/availability/?ids=1%2C2%2C3');
  });

  it('preview_shopping posts the recipes in order', async () => {
    const recipes = [{ id: 1, servings: 2, substitutions: [{ ingredient_id: 7, food_id: 9 }] }, { id: 2, servings: 4 }];
    const sent = stubTandoor({ [SETTINGS]: FORK, 'POST /api/recipe/shopping-preview/': [] });
    await handlePreviewShopping(client(), { recipes });
    expect(sent.at(-1)).toEqual({ method: 'POST', path: '/api/recipe/shopping-preview/', body: { recipes } });
  });

  it('finish_cooking is a dry run unless dry_run is false', async () => {
    const sent = stubTandoor({ [SETTINGS]: FORK, 'POST /api/recipe/3/finish/': { done: false } });
    await handleFinishCooking(client(), { id: 3, used_ingredients: [11, 12], servings: 2 });
    expect(sent.at(-1)?.body).toEqual({ used_ingredients: [11, 12], servings: 2, dry_run: true });
    await handleFinishCooking(client(), { id: 3, used_ingredients: [11], dry_run: false, cook_log: true, rating: 4 });
    expect(sent.at(-1)?.body).toEqual({ used_ingredients: [11], dry_run: false, cook_log: true, rating: 4 });
  });

  it('list_stock_reservations passes the filters', async () => {
    const sent = stubTandoor({ [SETTINGS]: FORK, 'GET /api/stock-reservation/?food_id=5': { results: [] } });
    await handleListStockReservations(client(), { food_id: 5 });
    expect(sent.at(-1)?.path).toBe('/api/stock-reservation/?food_id=5');
  });

  it('release_stock_reservation deletes the reservation', async () => {
    const sent = stubTandoor({ [SETTINGS]: FORK, 'DELETE /api/stock-reservation/8/': undefined });
    expect(await handleReleaseStockReservation(client(), { id: 8 })).toBe('Reservation 8 released.');
    expect(sent.at(-1)).toEqual({ method: 'DELETE', path: '/api/stock-reservation/8/' });
  });
});

describe('add_recipe_to_shopping_list with stock fields', () => {
  it('sends consider_stock, shopping_lists and substitutions on the fork', async () => {
    const sent = stubTandoor({ [SETTINGS]: FORK, 'PUT /api/recipe/3/shopping/': { msg: 'ok', list_recipe: 12 } });
    await handleAddRecipeToShoppingList(client(), {
      id: 3, servings: 2, mealplan: 6, consider_stock: true, shopping_lists: [4], substitutions: [{ ingredient_id: 7, food_id: 9 }],
    });
    expect(sent.at(-1)?.body).toEqual({
      ingredients: [], list_recipe: null, servings: 2, mealplan: { id: 6 },
      consider_stock: true, shopping_lists: [4], substitutions: [{ ingredient_id: 7, food_id: 9 }],
    });
  });

  it('refuses the stock fields on upstream Tandoor instead of adding full amounts', async () => {
    const sent = stubTandoor({ [SETTINGS]: UPSTREAM });
    await expect(handleAddRecipeToShoppingList(client(), { id: 3, consider_stock: true }))
      .rejects.toThrow('The connected Tandoor does not provide "recipe-shopping-stock".');
    expect(sent.map((s) => s.method)).toEqual(['GET']);
  });

  it('without stock fields sends the same request as before and no feature check', async () => {
    const sent = stubTandoor({ 'PUT /api/recipe/3/shopping/': { msg: 'ok' } });
    await handleAddRecipeToShoppingList(client(), { id: 3, servings: 2 });
    expect(sent).toEqual([{ method: 'PUT', path: '/api/recipe/3/shopping/', body: { ingredients: [], list_recipe: null, servings: 2 } }]);
  });
});

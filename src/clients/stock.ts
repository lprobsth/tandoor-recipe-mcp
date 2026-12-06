import { BaseClient, qs } from './base.js';

type Opts = { signal?: AbortSignal };

/**
 * Endpoints of the Tandoor fork lprobsth/recipes (stock-aware shopping, reservations, finish cooking).
 * Upstream Tandoor does not have them; check `features()` before calling (see handlers/stock.ts).
 */
export class StockClient extends BaseClient {
  private _features?: Promise<string[]>;

  /** Feature names the server reports in GET /api/server-settings/current/ (empty for upstream Tandoor). Cached per client. */
  features(opts?: Opts): Promise<string[]> {
    this._features ??= this.request('/api/server-settings/current/', { signal: opts?.signal })
      .then((s: any) => (Array.isArray(s?.features) ? s.features.filter((f: unknown) => typeof f === 'string') : []))
      .catch((e: unknown) => {
        this._features = undefined;
        throw e;
      });
    return this._features;
  }

  async foodAvailability(id: number, opts?: Opts): Promise<any> {
    return this.request(`/api/food/${id}/availability/`, { signal: opts?.signal });
  }

  async recipeAvailability(id: number, servings?: number, opts?: Opts): Promise<any> {
    return this.request(`/api/recipe/${id}/availability/${qs({ servings })}`, { signal: opts?.signal });
  }

  async recipeAvailabilityOverview(ids: number[], opts?: Opts): Promise<any> {
    return this.request(`/api/recipe/availability/${qs({ ids: ids.join(',') })}`, { signal: opts?.signal });
  }

  async shoppingPreview(body: any, opts?: Opts): Promise<any> {
    return this.request('/api/recipe/shopping-preview/', { method: 'POST', body: JSON.stringify(body), signal: opts?.signal });
  }

  async finishCooking(id: number, body: any, opts?: Opts): Promise<any> {
    return this.request(`/api/recipe/${id}/finish/`, { method: 'POST', body: JSON.stringify(body), signal: opts?.signal });
  }

  async listReservations(params?: { food_id?: number; recipe_id?: number; page?: number; page_size?: number }, opts?: Opts): Promise<any> {
    return this.request(`/api/stock-reservation/${qs(params)}`, { signal: opts?.signal });
  }

  async releaseReservation(id: number, opts?: Opts): Promise<void> {
    return this.request(`/api/stock-reservation/${id}/`, { method: 'DELETE', signal: opts?.signal });
  }
}

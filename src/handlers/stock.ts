import type { TandoorClient } from '../clients/index.js';
import type { HandlerContext } from '../lib/register.js';
import type {
  FinishCookingArgs,
  GetFoodAvailabilityArgs,
  GetRecipeAvailabilityArgs,
  ListRecipeAvailabilityArgs,
  ListStockReservationsArgs,
  PreviewShoppingArgs,
  ReleaseStockReservationArgs,
} from '../tools/stock.js';

/**
 * Throws unless the connected Tandoor reports `feature` in GET /api/server-settings/current/ (fork lprobsth/recipes).
 * Upstream Tandoor has no feature list, so these tools refuse there instead of failing with a 404 or, worse, being ignored.
 */
export async function requireFeature(client: TandoorClient, feature: string, signal?: AbortSignal): Promise<void> {
  const features = await client.stock.features({ signal });
  if (!features.includes(feature)) {
    throw new Error(`The connected Tandoor does not provide "${feature}". This tool needs a Tandoor with the stock features of the fork lprobsth/recipes.`);
  }
}

const json = (value: unknown) => JSON.stringify(value);

export async function handleGetFoodAvailability(client: TandoorClient, args: GetFoodAvailabilityArgs, ctx?: HandlerContext): Promise<string> {
  await requireFeature(client, 'food-availability', ctx?.signal);
  return json(await client.stock.foodAvailability(args.id, { signal: ctx?.signal }));
}

export async function handleGetRecipeAvailability(client: TandoorClient, args: GetRecipeAvailabilityArgs, ctx?: HandlerContext): Promise<string> {
  await requireFeature(client, 'recipe-availability', ctx?.signal);
  return json(await client.stock.recipeAvailability(args.id, args.servings, { signal: ctx?.signal }));
}

export async function handleListRecipeAvailability(client: TandoorClient, args: ListRecipeAvailabilityArgs, ctx?: HandlerContext): Promise<string> {
  await requireFeature(client, 'recipe-availability', ctx?.signal);
  return json(await client.stock.recipeAvailabilityOverview(args.ids, { signal: ctx?.signal }));
}

export async function handlePreviewShopping(client: TandoorClient, args: PreviewShoppingArgs, ctx?: HandlerContext): Promise<string> {
  await requireFeature(client, 'shopping-preview', ctx?.signal);
  return json(await client.stock.shoppingPreview({ recipes: args.recipes }, { signal: ctx?.signal }));
}

export async function handleFinishCooking(client: TandoorClient, args: FinishCookingArgs, ctx?: HandlerContext): Promise<string> {
  await requireFeature(client, 'finish-cooking', ctx?.signal);
  const { id, ...body } = args;
  return json(await client.stock.finishCooking(id, { ...body, dry_run: args.dry_run ?? true }, { signal: ctx?.signal }));
}

export async function handleListStockReservations(client: TandoorClient, args: ListStockReservationsArgs, ctx?: HandlerContext): Promise<string> {
  await requireFeature(client, 'stock-reservations', ctx?.signal);
  return json(await client.stock.listReservations(args, { signal: ctx?.signal }));
}

export async function handleReleaseStockReservation(client: TandoorClient, args: ReleaseStockReservationArgs, ctx?: HandlerContext): Promise<string> {
  await requireFeature(client, 'stock-reservations', ctx?.signal);
  await client.stock.releaseReservation(args.id, { signal: ctx?.signal });
  return `Reservation ${args.id} released.`;
}

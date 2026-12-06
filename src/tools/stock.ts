import { z } from 'zod';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { TandoorClient } from '../clients/index.js';
import { READ, UPDATE, registerStringTool } from '../lib/register.js';
import {
  handleFinishCooking,
  handleGetFoodAvailability,
  handleGetRecipeAvailability,
  handleListRecipeAvailability,
  handleListStockReservations,
  handlePreviewShopping,
  handleReleaseStockReservation,
} from '../handlers/stock.js';

// Tools for the Tandoor fork lprobsth/recipes. Each checks the server's feature list first and refuses on upstream Tandoor.
const FORK_NOTE = 'Needs a Tandoor with the stock features of the fork lprobsth/recipes; refuses otherwise.';

const substitutionShape = z.object({
  ingredient_id: z.number().describe('Ingredient ID of the recipe.'),
  food_id: z.number().describe('Substitute food ID whose free stock may cover the ingredient.'),
});

export const getFoodAvailabilityShape = {
  id: z.number().describe('Food ID, from list_foods.'),
} as const;

export const getRecipeAvailabilityShape = {
  id: z.number().describe('Recipe ID.'),
  servings: z.number().positive().optional().describe('Servings to check for; default: the recipe servings.'),
} as const;

export const listRecipeAvailabilityShape = {
  ids: z.array(z.number()).min(1).max(100).describe('Recipe IDs, at most 100.'),
} as const;

export const previewShoppingShape = {
  recipes: z.array(z.object({
    id: z.number().describe('Recipe ID.'),
    servings: z.number().positive().describe('Servings.'),
    substitutions: z.array(substitutionShape).optional().describe('Chosen substitutes.'),
  })).min(1).max(20).describe('Recipes in the order they would be added; earlier ones get the stock first (use meal plan date order).'),
} as const;

export const finishCookingShape = {
  id: z.number().describe('Recipe ID.'),
  used_ingredients: z.array(z.number()).describe('Ingredient IDs that were used; only these are booked out of the pantry.'),
  servings: z.number().positive().optional().describe('Servings cooked; default: the recipe servings.'),
  dry_run: z.boolean().optional().describe('Default true: only show what would be booked and which reservations end.'),
  cook_log: z.boolean().optional().describe('Also add a cook log entry.'),
  rating: z.number().int().min(0).max(5).nullable().optional().describe('Cook log rating 0-5.'),
  comment: z.string().nullable().optional().describe('Cook log comment.'),
} as const;

export const listStockReservationsShape = {
  food_id: z.number().optional().describe('Only reservations of this food.'),
  recipe_id: z.number().optional().describe('Only reservations for this recipe.'),
  page: z.number().optional().describe('Page number.'),
  page_size: z.number().optional().describe('Page size.'),
} as const;

export const releaseStockReservationShape = {
  id: z.number().describe('Reservation ID, from list_stock_reservations.'),
} as const;

export type GetFoodAvailabilityArgs = z.infer<z.ZodObject<typeof getFoodAvailabilityShape>>;
export type GetRecipeAvailabilityArgs = z.infer<z.ZodObject<typeof getRecipeAvailabilityShape>>;
export type ListRecipeAvailabilityArgs = z.infer<z.ZodObject<typeof listRecipeAvailabilityShape>>;
export type PreviewShoppingArgs = z.infer<z.ZodObject<typeof previewShoppingShape>>;
export type FinishCookingArgs = z.infer<z.ZodObject<typeof finishCookingShape>>;
export type ListStockReservationsArgs = z.infer<z.ZodObject<typeof listStockReservationsShape>>;
export type ReleaseStockReservationArgs = z.infer<z.ZodObject<typeof releaseStockReservationShape>>;

export function registerStockTools(server: McpServer, client: TandoorClient): void {
  registerStringTool(server, client, 'get_food_availability', {
    title: 'Get food availability',
    annotations: READ,
    description: `Whether the household has a food: on hand (always there, no amount), number of stock entries, and the foods that may replace it with the rule that makes them substitutes (explicit, children, siblings) and whether each is on hand or in stock. ${FORK_NOTE}`,
    inputSchema: getFoodAvailabilityShape,
  }, handleGetFoodAvailability);

  registerStringTool(server, client, 'get_recipe_availability', {
    title: 'Get recipe availability',
    annotations: READ,
    description: `Is there enough of each ingredient for N servings? Per ingredient: enough / substitute / combined / partial (with missing_amount) / unknown (stock not convertible) / missing, amounts in the ingredient unit, plus a summary. Each recipe is checked on its own; stock reserved for other recipes is not subtracted. ${FORK_NOTE}`,
    inputSchema: getRecipeAvailabilityShape,
  }, handleGetRecipeAvailability);

  registerStringTool(server, client, 'list_recipe_availability', {
    title: 'List recipe availability',
    annotations: READ,
    description: `Availability summaries (available/total ingredients per status) for up to 100 recipes at their default servings, e.g. to pick recipes that can be cooked from stock. ${FORK_NOTE}`,
    inputSchema: listRecipeAvailabilityShape,
  }, handleListRecipeAvailability);

  registerStringTool(server, client, 'preview_shopping', {
    title: 'Preview shopping',
    annotations: READ,
    description: `What would go on the shopping list for these recipes, without creating anything: per ingredient the free stock, stock reserved for other recipes, open list amounts, the amount to buy, the stock that would be reserved and substitutes with free stock. Recipes share the stock in the given order. Then add them with add_recipe_to_shopping_list and consider_stock: true. ${FORK_NOTE}`,
    inputSchema: previewShoppingShape,
  }, handlePreviewShopping);

  registerStringTool(server, client, 'finish_cooking', {
    title: 'Finish cooking',
    annotations: { ...UPDATE, destructiveHint: true, idempotentHint: false },
    description: `Finish cooking a recipe: books the used ingredients out of the pantry (reserved stock first, then other stock, entries expiring first, never more than there is) and ends the recipe's stock reservations (today's meal plan first, otherwise the oldest). dry_run defaults to true: always show the dry run to the user first, then call again with dry_run: false after they confirm. Unused ingredients are not booked. Optional cook_log, rating, comment. ${FORK_NOTE}`,
    inputSchema: finishCookingShape,
  }, handleFinishCooking);

  registerStringTool(server, client, 'list_stock_reservations', {
    title: 'List stock reservations',
    annotations: READ,
    description: `Active stock reservations of the household: stock promised to recipes on the shopping list or a meal plan, with food, amount, recipe, meal plan date and expiry. ${FORK_NOTE}`,
    inputSchema: listStockReservationsShape,
  }, handleListStockReservations);

  registerStringTool(server, client, 'release_stock_reservation', {
    title: 'Release stock reservation',
    annotations: { ...UPDATE, idempotentHint: true },
    description: `Release a stock reservation so the stock counts as free again (it stays stored, but no longer counts). Finishing the recipe with finish_cooking does this automatically. ${FORK_NOTE}`,
    inputSchema: releaseStockReservationShape,
  }, handleReleaseStockReservation);
}

export const plural = (n: number, one: string) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

/** "310 foods, 19 weights, and 1 daily goal" */
export const howMany = ({ foods, weights, goals }: { foods: number; weights: number; goals: number }) =>
  new Intl.ListFormat("en-US").format([foods > 0 && plural(foods, "food"), weights > 0 && plural(weights, "weight"), goals > 0 && plural(goals, "daily goal")].filter((s) => s !== false));

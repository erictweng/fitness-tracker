const some = (n: number, one: string) => `${n.toLocaleString("en-US")} ${one}${n === 1 ? "" : "s"}`;

/** "310 foods and 19 weights" */
export const howMany = (foods: number, weights: number) =>
  [foods > 0 && some(foods, "food"), weights > 0 && some(weights, "weight")].filter(Boolean).join(" and ") || "A daily goal";

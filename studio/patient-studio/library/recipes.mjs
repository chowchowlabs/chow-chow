import { recipeExamples } from "../../web/inflammation/recipe-examples.mjs";
export const item = (name, code, amount, unit = "g") => ({
  name,
  code,
  amount,
  unit,
});
export const bowl = {
  id: "bowl",
  title: "Lemon chickpea rice bowl",
  kind: "Lunch",
  time: "20 min",
  photo: true,
  yield: 2,
  version: 1,
  origin: "Chow Chow",
  ingredients: [
    item("Cooked brown rice", 56205018, 300),
    item("Chickpeas, drained", 41302080, 260),
    item("Red onion", 75117020, 48),
    item("Lemon juice", 61204010, 28),
    item("Olive oil", 82104000, 14),
  ],
  steps: [
    "Thinly slice the onion and toss it with the lemon juice. Let it sit while you prepare the bowl.",
    "Warm the cooked rice and chickpeas in a skillet with the olive oil.",
    "Divide between two bowls. Spoon the lemony onions and their juices on top.",
  ],
};
export const lentils = {
  id: "lentils",
  title: "Parsley & lentil salad",
  kind: "Lunch",
  time: "15 min",
  yield: 2,
  version: 1,
  origin: "Chow Chow",
  ingredients: [
    item("Canned lentils, drained", 41305020, 350),
    item("Tomatoes", 74101000, 180),
    item("Red onion", 75117020, 35),
    item("Parsley", 75119000, 20),
    item("Lemon juice", 61204010, 25),
    item("Olive oil", 82104000, 12),
  ],
  steps: [
    "Rinse and drain the lentils. Chop the tomato, onion and parsley.",
    "Whisk the oil and lemon juice together. Toss with the lentils and vegetables.",
  ],
};
const foodHero = [
  {
    time: "15 min + chilling",
    yield: 4,
    ingredients: [
      item("Rolled oats", 57602100, 81),
      item("Plain low-fat yogurt", 11411200, 245),
      item("1% milk", 11112210, 122),
      item("Frozen blueberries", 63203600, 75),
      item("Chopped apple", 63101000, 62.5),
    ],
    steps: [
      "Stir the yogurt and milk into the oats. Fold in the chopped fruit.",
      "Cover and chill for 6–12 hours before serving.",
    ],
  },
  {
    time: "15 min",
    yield: 2,
    ingredients: [
      item("Water", 94000100, 480),
      item("Rolled oats", 57602100, 81),
    ],
    steps: [
      "Bring the water to a boil, then stir in the oats.",
      "Simmer gently for about 10 minutes, stirring occasionally.",
    ],
  },
  {
    time: "45 min",
    yield: 6,
    ingredients: [
      item("Rolled oats", 57602100, 162),
      item("Baking powder", null, 1, "tsp"),
      item("Cinnamon", null, 1, "tsp"),
      item("Salt", null, 0.25, "tsp"),
      item("Eggs", 31101010, 100),
      item("Brown sugar", 91102010, 110),
      item("Vanilla extract", null, 1.5, "tsp"),
      item("1% milk", 11112210, 488),
      item("Butter", 81101000, 19),
      item("Raspberries", 63219000, 246),
      item("Walnuts (included)", 42116000, 29),
    ],
    steps: [
      "Heat oven to 375°F. Combine oats, baking powder, cinnamon and salt.",
      "Beat eggs with sugar, vanilla, milk and melted butter. Combine with the oats and berries.",
      "Transfer to a 2-quart baking dish, top with nuts if using, and bake for 20–30 minutes.",
    ],
  },
  {
    time: "10 min",
    yield: 4,
    ingredients: [
      item("Banana", 63107010, 150),
      item("Frozen blueberries", 63203600, 150),
      item("1% milk", 11112210, 244),
      item("Orange juice", 61210220, 248),
    ],
    steps: [
      "Measure the fruit, milk and juice into a blender.",
      "Blend until smooth and pour into glasses.",
    ],
  },
];
export const sources = recipeExamples.map((r, i) => ({
  ...foodHero[i],
  id: r.slug,
  title: r.title,
  origin: "Food Hero",
  source: "https://foodhero.org/recipes/" + r.slug,
  sourceLines: r.ingredients,
  kind: i === 3 ? "Drink" : "Breakfast",
  sourceYield: r.yieldText,
  version: 1,
}));
export const seeds = [bowl, lentils, ...sources];

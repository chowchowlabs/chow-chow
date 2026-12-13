import {createHash} from "node:crypto";

// Each suggested question was written against this exact passage. A changed passage needs a fresh review.
const questions = new Map([
  ["celiac-treatment", {digest:"bfefc6dc4963141e5d298184", question:"Why does gluten affect the small intestine in celiac disease?"}],
  ["crohn-definition", {digest:"9b4193c25e0dc2159e88d8af", question:"What is Crohn’s disease?"}],
  ["celiac-grains", {digest:"14a1c2dc43a746862bf53766", question:"Which grains contain gluten?"}],
  ["celiac-contact", {digest:"4307ea5abceaaeff3bb8f980", question:"What does the guidance say about gluten cross-contact in the kitchen?"}],
  ["celiac-oats", {digest:"94169ec0c03accd0a91686e7", question:"What should I look for on an oat label?"}],
  ["crohn-pattern", {digest:"c8092c1978c0ac5a9d47690b", question:"What eating pattern does the guidance describe for IBD?"}],
  ["crohn-growth", {digest:"5b6f5bc218df836306bfcf56", question:"Why does nutrition matter for growth in children with Crohn’s?"}],
  ["crohn-stricture", {digest:"050fa6f929c2cd8ec4ea7f2e", question:"What texture changes does the guidance mention for intestinal narrowing?"}],
  ["crohn-een", {digest:"4f67a7d18f0dca8674a3aa58", question:"Who decides when food can restart after exclusive enteral nutrition?"}],
  ["crohn-cded", {digest:"437e49be925eb60de7ebd8dd", question:"How does a prescribed exclusion diet phase affect meal choices?"}],
  ["crohn-pediatric", {digest:"799ada3880cfca4cf4fe788b", question:"What determines the choice of nutrition therapy for a child with Crohn’s?"}],
  ["child-texture", {digest:"83a72dfee7d26f986993bcb9", question:"Which food sizes and textures can be choking hazards for young children?"}],
  ["composition-index", {digest:"22ec4c46c25b42ace3b8ec41", question:"What can the food-composition index tell me about a meal?"}],
  ["child-school-meals", {digest:"0848c5de96b5d07e345a58d6", question:"What does the guidance suggest packing for a school lunch?"}],
]);

export function starterQuestion(article) {
  const item = questions.get(article.id);
  if (!item || typeof article.text !== "string") return null;
  const digest = createHash("sha256").update(article.text).digest("hex").slice(0,24);
  return digest === item.digest ? item.question : null;
}

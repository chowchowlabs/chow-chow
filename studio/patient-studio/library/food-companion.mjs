// Keep the specialist's signed continuation in this tab, scoped to the visible chat and food.
export function foodChatSession(journal, profile, chat, food) {
  if (!journal || !chat || !food) return null;
  const key = "avocado-food-chat:" + JSON.stringify([journal, profile, chat, food]);
  try {
    const saved = JSON.parse(sessionStorage.getItem(key));
    if (saved?.expires > Date.now()) return {key, ...saved};
    sessionStorage.removeItem(key);
  } catch { /* The current page also retains the continuation in memory. */ }
  return {key};
}

export async function askFoodCompanion(foodId, question, action, session) {
  const response = await fetch("/api/library/food-companion", {
    method: "POST",
    headers: {"Content-Type": "application/json"},
    body: JSON.stringify({food_id: foodId, ...(action ? {action} : {question}),
      ...(session?.conversation ? {conversation: session.conversation} : {})}),
  });
  if (!response.ok) {
    if ([400, 409].includes(response.status) && session?.conversation) {
      return {reply: "That food comparison has expired. Choose Find similar foods to start a new one."};
    }
    throw Error("Food Companion unavailable");
  }
  const result = await response.json();
  if (!result.reply || !result.conversation) throw Error("Incomplete food response");
  const next = {key: session?.key, conversation: result.conversation, followUp: result.follow_up,
    expires: Date.now() + 24 * 60 * 60 * 1000};
  return {reply: result.reply, sources: result.sources, session: next};
}

export function rememberFoodChat(key, session) {
  if (!key) return;
  try {
    if (session) sessionStorage.setItem(key, JSON.stringify(session));
    else sessionStorage.removeItem(key);
  } catch { /* The current page retains the continuation when storage is unavailable. */ }
}

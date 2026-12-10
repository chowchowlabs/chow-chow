export async function foodService(path, params, signal) {
  const url = new URL("/api/v1/" + path, process.env.FOOD_DATABASE_URL);
  url.search = new URLSearchParams(params);
  const response = await fetch(url, {
    signal: signal || AbortSignal.timeout(40000),
    redirect: "error",
    headers: process.env.FOOD_READ_TOKEN
      ? { authorization: "Bearer " + process.env.FOOD_READ_TOKEN }
      : {},
  });
  if (response.status === 404) return null;
  if (!response.ok) throw Error("Food Database unavailable");
  return response.json();
}

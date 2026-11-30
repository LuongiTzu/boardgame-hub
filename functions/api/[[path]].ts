interface Env { ROOM_API: Fetcher }
export const onRequest: PagesFunction<Env> = async ({ request, env }) => {
  if (!env.ROOM_API) return Response.json({ error: "Chưa kết nối backend phòng chơi." }, { status: 503 });
  return env.ROOM_API.fetch(request);
};

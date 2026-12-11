export const json = (body: unknown, status = 200) =>
  Response.json(body, {
    status,
    headers: {
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
export function secret() {
  return [...crypto.getRandomValues(new Uint8Array(32))]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
}
export async function hash(value: string) {
  return [
    ...new Uint8Array(
      await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value)),
    ),
  ]
    .map((n) => n.toString(16).padStart(2, '0'))
    .join('');
}
export function nickname(value: unknown) {
  if (typeof value !== 'string') throw new Error('Hãy nhập tên của bạn.');
  const name = value.trim().replace(/\s+/g, ' ');
  if (name.length < 2 || name.length > 24 || /[\u0000-\u001f\u007f]/.test(name))
    throw new Error('Tên cần từ 2 đến 24 ký tự.');
  return name;
}
export async function body(
  request: Request,
  maxBytes = 8192,
): Promise<Record<string, unknown>> {
  // Read incrementally: do not trust Content-Length or buffer an unbounded body.
  const reader = request.body?.getReader();
  if (!reader) throw new Error('Thiếu dữ liệu yêu cầu.');
  let total = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      throw new Error('Yêu cầu quá lớn.');
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.length;
  }
  const parsed: unknown = JSON.parse(new TextDecoder().decode(bytes));
  if (!parsed || Array.isArray(parsed) || typeof parsed !== 'object')
    throw new Error('Dữ liệu không hợp lệ.');
  return parsed as Record<string, unknown>;
}

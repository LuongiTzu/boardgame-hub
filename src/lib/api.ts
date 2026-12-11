export class ApiError extends Error { constructor(message: string, public status: number) { super(message); } }
export async function api<T>(path: string, options: { token?: string; data?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const response = await fetch(`/api${path}`, {
    method: options.data === undefined ? 'GET' : 'POST',
    headers: { ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}), ...(options.data === undefined ? {} : { 'Content-Type': 'application/json' }) },
    body: options.data === undefined ? undefined : JSON.stringify(options.data),
    cache: 'no-store', signal: options.signal ?? AbortSignal.timeout(path === '/rooms' ? 30000 : 12000),
  }).catch(error => {
    if (error instanceof Error && error.name === 'TimeoutError')
      throw new ApiError('Máy chủ phòng phản hồi quá chậm. Hãy thử lại.', 504);
    throw error;
  });
  let result: T & { error?: string };
  try { result = await response.json(); } catch { throw new ApiError('Chưa kết nối được backend. Hãy thử lại sau.', response.status); }
  if (!response.ok) throw new ApiError(result.error ?? 'Có lỗi xảy ra.', response.status);
  return result;
}

import { api } from '../lib/api';
import type { Session } from '../lib/db';

export function puzzleImageUrl(code: string, id: string) {
  return '/api/arena/' + code + '/image?id=' + id;
}

export type Crop = { x: number; y: number; size: number };

export function drawPuzzleCrop(canvas: HTMLCanvasElement, image: HTMLImageElement, crop: Crop) {
  const ctx = canvas.getContext('2d');
  if (!ctx) throw Error('Trình duyệt không thể xử lý ảnh.');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(image, crop.x, crop.y, crop.size, crop.size, 0, 0, canvas.width, canvas.height);
}

export async function uploadPuzzleImage(session: Session, image: HTMLImageElement, crop: Crop) {
  const canvas = document.createElement('canvas');
  for (const size of [768, 544, 384]) {
    canvas.width = canvas.height = size;
    drawPuzzleCrop(canvas, image, crop);
    const jpeg = canvas.toDataURL('image/jpeg', .8).split(',')[1];
    if (!jpeg || jpeg.length > 131072) continue;
    const result = await api<{id: string}>('/arena/' + session.code + '/image', {
      token: session.token, data: { jpeg },
    });
    return result.id;
  }
  throw Error('Ảnh quá lớn sau khi thu nhỏ. Hãy chọn ảnh khác.');
}

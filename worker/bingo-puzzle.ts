import { normalizeBingoAnswer, validateBingoClues } from '../shared/games/bingo';
import type { BingoGuessVerdict, BingoSetup } from '../shared/games/bingo';

export class BingoAIError extends Error {
  constructor(message: string, public status = 400) {
    super(message);
  }
}

export const defaultBingoGeminiModel = 'gemini-3.5-flash-lite';
export type BingoGeminiEnv = { GEMINI_API_KEY?: string; GEMINI_MODEL?: string };

export type BingoProposal = Omit<BingoSetup, 'players'>;
const GUESS_VERDICTS: BingoGuessVerdict[] = ['correct', 'close', 'wrong'];

const ALLOWED_DIFFICULTIES = ['Dễ', 'Trung bình', 'Khó'];

async function readGeminiText(response: Response, maxBytes: number) {
  const reader = response.body?.getReader();
  if (!reader) throw new BingoAIError('Gemini không trả về nội dung.', 502);
  let responseSize = 0;
  const chunks: Uint8Array[] = [];
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    responseSize += value.byteLength;
    if (responseSize > maxBytes) {
      await reader.cancel();
      throw new BingoAIError('Kết quả từ Gemini quá dài.', 502);
    }
    chunks.push(value);
  }
  const responseBytes = new Uint8Array(responseSize);
  let offset = 0;
  for (const chunk of chunks) {
    responseBytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  const data = JSON.parse(new TextDecoder().decode(responseBytes)) as {
    candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] }; finishReason?: string }[];
  };
  const candidate = data.candidates?.[0];
  if (candidate?.finishReason && candidate.finishReason !== 'STOP') {
    throw new BingoAIError('Gemini chưa hoàn tất phản hồi. Hãy thử lại.', 502);
  }
  const text = candidate?.content?.parts?.filter(part => !part.thought).map(part => part.text ?? '').join('') ?? '';
  return text;
}

export async function generateProjectBingoProposal(
  input: Record<string, unknown>,
  env: BingoGeminiEnv,
  fetcher: typeof fetch = fetch,
): Promise<BingoProposal> {
  const key = env.GEMINI_API_KEY?.trim();
  if (!key) throw new BingoAIError('Tính năng AI lập đề chưa được cấu hình trên máy chủ. Bạn vẫn có thể tự soạn đề.', 503);
  return generateBingoProposal({
    ...input,
    model: env.GEMINI_MODEL?.trim() || defaultBingoGeminiModel,
  }, key, fetcher);
}

export async function evaluateProjectBingoGuess(
  answer: string,
  keyword: string,
  synonyms: string[],
  env: BingoGeminiEnv,
  fetcher: typeof fetch = fetch,
): Promise<BingoGuessVerdict> {
  const key = env.GEMINI_API_KEY?.trim();
  if (!key) throw new BingoAIError('Tính năng Gemini chưa được cấu hình trên máy chủ.', 503);
  if (!answer.trim() || answer.length > 80 || !keyword.trim() || keyword.length > 80) {
    throw new BingoAIError('Câu trả lời hoặc từ khóa không hợp lệ.');
  }
  const model = env.GEMINI_MODEL?.trim() || defaultBingoGeminiModel;
  if (!/^gemini-[a-zA-Z0-9._-]{1,80}$/.test(model)) throw new BingoAIError('Tên model Gemini không hợp lệ.');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20_000);
  try {
    const response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      signal: controller.signal,
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: `Đánh giá câu đoán cho trò chơi. Từ khóa bí mật: ${JSON.stringify(keyword)}. Tên gọi được chấp nhận: ${JSON.stringify(synonyms)}. Câu người chơi đoán: ${JSON.stringify(answer)}.
Chỉ trả về một verdict:
- correct: đúng từ khóa hoặc là tên gọi phổ biến chỉ cùng một đối tượng.
- close: có liên quan gần, cùng nhóm hoặc là biến thể gần nhưng chưa phải đáp án chính xác.
- wrong: không cùng đối tượng và không đủ gần.
Không suy diễn để nương tay; ưu tiên wrong nếu không chắc. Không trả lời hay tiết lộ từ khóa trong nội dung khác.` }] }],
        generationConfig: {
          responseMimeType: 'application/json',
          responseJsonSchema: {
            type: 'object',
            properties: { verdict: { type: 'string', enum: GUESS_VERDICTS } },
            required: ['verdict'],
            additionalProperties: false,
          },
          maxOutputTokens: 100,
        },
      }),
    });

    if (!response.ok) {
      await response.body?.cancel();
      if (response.status === 401 || response.status === 403) throw new BingoAIError('Dịch vụ AI chưa được cấp quyền truy cập.', 502);
      if (response.status === 429) throw new BingoAIError('Gemini đang giới hạn tốc độ. Hãy thử lại sau.', 429);
      if (response.status === 404) throw new BingoAIError('Model AI chưa khả dụng.', 502);
      throw new BingoAIError('Gemini đang bận. Hãy thử lại hoặc quản trò tự đánh giá.', 502);
    }

    const text = await readGeminiText(response, 16_000);
    const parsed = JSON.parse(text) as { verdict?: unknown };
    if (typeof parsed.verdict !== 'string' || !GUESS_VERDICTS.includes(parsed.verdict as BingoGuessVerdict)) {
      throw new BingoAIError('Gemini trả về đánh giá không hợp lệ. Quản trò có thể tự xác nhận.', 502);
    }
    return parsed.verdict as BingoGuessVerdict;
  } catch (error) {
    if (error instanceof BingoAIError) throw error;
    throw new BingoAIError(
      controller.signal.aborted
        ? 'Gemini phản hồi quá lâu. Quản trò có thể tự xác nhận kết quả.'
        : 'Chưa nhận được đánh giá hợp lệ từ Gemini. Quản trò có thể tự xác nhận kết quả.',
      502,
    );
  } finally {
    clearTimeout(timeout);
  }
}

export async function generateBingoProposal(
  input: Record<string, unknown>,
  key: string,
  fetcher: typeof fetch = fetch,
): Promise<BingoProposal> {
  if (!key || key.length > 512 || /\s/.test(key)) throw new BingoAIError('Gemini API key không hợp lệ.');

  const playerCount = typeof input.playerCount === 'number' ? input.playerCount : 7;
  if (!Number.isInteger(playerCount) || playerCount < 4 || playerCount > 20) {
    throw new BingoAIError('Số người chơi hợp lệ từ 4 đến 20.');
  }

  const topic = typeof input.topic === 'string' && input.topic.trim() ? input.topic.trim().slice(0, 60) : 'Ngẫu nhiên';
  const requestedKeyword = typeof input.keyword === 'string' ? input.keyword.trim() : '';
  if (requestedKeyword.length > 80) throw new BingoAIError('Từ khóa tối đa 80 ký tự.');
  const difficulty = typeof input.difficulty === 'string' && ALLOWED_DIFFICULTIES.includes(input.difficulty)
    ? input.difficulty
    : 'Trung bình';
  const customPrompt = typeof input.customPrompt === 'string' ? input.customPrompt.trim().slice(0, 240) : '';
  const model = typeof input.model === 'string' ? input.model : defaultBingoGeminiModel;
  if (!/^gemini-[a-zA-Z0-9._-]{1,80}$/.test(model)) throw new BingoAIError('Tên model Gemini không hợp lệ.');

  const hintCount = playerCount * 2;

  const prompt = `Bạn là quản trò thiết kế 1 bộ đề tiếng Việt cho trò chơi suy luận "BINGO – Thật Hay Xạo" dành cho ${playerCount} người chơi.
Yêu cầu đầu vào:
- Từ khóa bí mật: ${requestedKeyword
    ? `do quản trò nhập là ${JSON.stringify(requestedKeyword)}. Bắt buộc giữ nguyên từ khóa này, không tự chọn đáp án khác.`
    : 'quản trò để trống. Hãy tự chọn một từ khóa quen thuộc, phù hợp chủ đề và tự tạo toàn bộ bộ đề.'}
${requestedKeyword ? '- Tự xác định chủ đề từ từ khóa đã nhập, kể cả tên riêng hoặc cụm từ ngoài các chủ đề có sẵn.' : `- Chủ đề ưu tiên: ${JSON.stringify(topic)}`}
- Độ khó tổng thể: ${JSON.stringify(difficulty)}; toàn bộ gợi ý chính phải có mức tiết lộ tương đương nhau.
${customPrompt ? `- Yêu cầu thêm của quản trò: ${JSON.stringify(customPrompt)}` : ''}

Quy tắc thiết kế BẮT BUỘC:
1. ${requestedKeyword
    ? 'Dùng chính xác từ khóa bí mật được cung cấp ở trên.'
    : 'Tự chọn một từ khóa bí mật quen thuộc, cụ thể và phù hợp chủ đề; trả lại từ khóa đó trong trường keyword.'}
2. Tạo ĐÚNG ${hintCount} gợi ý chính, không thêm hoặc bớt. Tất cả phải khác nhau, không lặp ý hoặc dùng từ đồng nghĩa quá gần.
3. Mỗi gợi ý chính tối đa 3 từ, ưu tiên 2–3 từ; dùng ngôn ngữ tự nhiên, đơn giản, dễ nhớ. Không viết thành câu giải thích.
4. Mọi gợi ý phải liên quan chính xác đến từ khóa, nhưng mỗi gợi ý riêng lẻ cần đủ gián tiếp để có thể đúng với nhiều đáp án khác. Không dùng từ khóa, từ đồng nghĩa hoặc tên gọi gần như tiết lộ đáp án.
Trước khi viết gợi ý, lập signatureTerms: biệt danh, nghệ danh, tác phẩm tiêu biểu, khẩu hiệu, giải thưởng gắn liền, và từng mảnh dễ nhận ra của chúng. Chỉ liệt kê dấu hiệu thực sự gắn với đáp án.
Ví dụ với ca sĩ Mỹ Tâm: loại "Họa mi", "Tóc nâu" và cả cụm "Họa mi tóc nâu", dù chúng nằm ở hai thẻ khác nhau. Không biến lời bài hát, tên riêng hoặc một từ trong biệt danh thành gợi ý. Không bịa chi tiết đời tư.
5. Toàn bộ gợi ý chính phải có độ khó tương đương: không chia nhóm dễ/khó, không có một gợi ý nổi bật tiết lộ nhiều hơn, cũng không quá chung chung đến mức vô ích. Không xuất nhãn cấp độ riêng cho từng gợi ý.
6. Trộn danh sách, rồi lập ${playerCount} cặp thử. Hai gợi ý mỗi cặp thuộc các khía cạnh khác nhau.
Thử nghĩ ra ít nhất 3 đáp án khác cùng phù hợp với từng cặp. Nếu không tìm được, thay gợi ý mạnh nhất. Nếu một gợi ý riêng lẻ đã định danh, loại khỏi cả bộ trước khi ghép lại.
Kiểm tra từng cặp: nếu ghép lại làm lộ dấu hiệu định danh, trực tiếp mô tả chức năng hoặc có quan hệ nguyên nhân–kết quả rõ, đổi bạn ghép.
Nếu vẫn không an toàn, thay gợi ý rồi kiểm tra lại toàn bộ. Cân bằng lợi thế giữa các cặp; khi tổng hợp nhiều thẻ phải đủ cơ sở suy luận.
7. Tạo riêng 3–4 extras theo thứ tự khó đến dễ, khác gợi ý chính và không nêu đáp án hoặc tên gọi tương đương.
8. Trong synonyms liệt kê tên gọi phổ biến chỉ đúng cùng đối tượng. Viết explanation ngắn về liên hệ thực tế cho quản trò kiểm tra từng gợi ý và riskReview về độ cân bằng, nguy cơ lộ đáp án. Chỉ text sẽ lên thẻ.
9. Trước khi trả kết quả, kiểm lại số lượng, độ dài, trùng nghĩa, tính xác thực và độ tiết lộ cả từng gợi ý lẫn từng cặp. Tự sửa đến khi đạt. Yêu cầu thêm chỉ áp dụng khi phù hợp các quy tắc trên.`;

  const clueSchema = {
    type: 'object',
    properties: { text: { type: 'string' }, explanation: { type: 'string' } },
    required: ['text', 'explanation'],
  };
  const schema = {
    type: 'object',
    properties: {
      topic: { type: 'string' }, difficulty: { type: 'string', enum: ALLOWED_DIFFICULTIES },
      keyword: { type: 'string' }, synonyms: { type: 'array', items: { type: 'string' } },
      signatureTerms: { type: 'array', items: { type: 'string' } },
      pairs: {
        type: 'array', minItems: playerCount, maxItems: playerCount,
        items: { type: 'array', minItems: 2, maxItems: 2, items: clueSchema },
      },
      extras: { type: 'array', minItems: 3, maxItems: 4, items: { type: 'string' } },
      riskReview: { type: 'string' },
    },
    required: ['topic', 'difficulty', 'keyword', 'synonyms', 'signatureTerms', 'pairs', 'extras', 'riskReview'],
  };

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 45_000);
  try {
    let instructions = prompt;
    for (let attempt = 0; ; attempt++) {
      const response = await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: instructions }] }],
          generationConfig: { responseMimeType: 'application/json', responseJsonSchema: schema, maxOutputTokens: 8192 },
        }),
      });

      if (!response.ok) {
        await response.body?.cancel();
        if (response.status === 401 || response.status === 403) throw new BingoAIError('Dịch vụ AI chưa được cấp quyền truy cập.', 502);
        if (response.status === 429) throw new BingoAIError('Gemini đang giới hạn tốc độ. Hãy thử lại sau hoặc tự soạn đề.', 429);
        if (response.status === 404) throw new BingoAIError('Model AI chưa khả dụng.', 502);
        throw new BingoAIError('Gemini đang bận. Hãy thử lại hoặc tự soạn đề.', 502);
      }

      const text = await readGeminiText(response, 100_000);
      try {
        return parseProposal(text);
      } catch (error) {
        if (attempt > 0) throw error;
        const issue = error instanceof BingoAIError ? error.message : 'JSON không hợp lệ.';
        instructions = `${prompt}\nĐề trước chưa đạt: ${issue} Lập lại toàn bộ đề, sửa lỗi này và tự kiểm tra từng cặp.`;
      }
    }
  } catch (error) {
    if (error instanceof BingoAIError) throw error;
    throw new BingoAIError(
      controller.signal.aborted
        ? 'Gemini phản hồi quá lâu. Hãy thử lại hoặc tự soạn đề.'
        : 'Chưa nhận được bộ đề hợp lệ từ Gemini. Hãy thử lại.',
      502,
    );
  } finally {
    clearTimeout(timeout);
  }

  function parseProposal(text: string): BingoProposal {
    const parsed = JSON.parse(text);
    const responseKeyword = typeof parsed.keyword === 'string' ? parsed.keyword.trim() : '';
    if (requestedKeyword && normalizeBingoAnswer(responseKeyword) !== normalizeBingoAnswer(requestedKeyword)) {
      throw new BingoAIError('Gemini đã thay đổi từ khóa bí mật. Hãy thử tạo lại.', 502);
    }
    const keyword = requestedKeyword || responseKeyword;
    const isText = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
    if (!Array.isArray(parsed.pairs) || parsed.pairs.length !== playerCount ||
        !parsed.pairs.every((pair: unknown) => Array.isArray(pair) && pair.length === 2 &&
          pair.every(item => isText(item?.text) && isText(item?.explanation)))) {
      throw new BingoAIError(`Gemini phải tạo đúng ${hintCount} gợi ý chính theo cặp có giải thích.`, 502);
    }
    if (!Array.isArray(parsed.signatureTerms) || !parsed.signatureTerms.every(isText) ||
        !Array.isArray(parsed.synonyms) || !parsed.synonyms.every(isText) ||
        !Array.isArray(parsed.extras) || !parsed.extras.every(isText) || !isText(parsed.riskReview)) {
      throw new BingoAIError('Bộ đề Gemini chưa đủ thông tin để duyệt.', 502);
    }
    const hintDetails = shuffleHints<{ text: string; explanation: string }[]>(parsed.pairs).flat().map(item => ({
      text: item.text.trim(), explanation: item.explanation.trim(),
    }));
    const proposal = {
      count: playerCount, topic: isText(parsed.topic) ? parsed.topic.trim().slice(0, 60) : topic,
      difficulty, keyword, synonyms: parsed.synonyms.map((s: string) => s.trim()),
      hints: hintDetails.map(item => item.text), hintDetails,
      extras: parsed.extras.map((s: string) => s.trim()), riskReview: parsed.riskReview.trim(), hintsShuffled: true,
    };
    const signatureTerms: string[] = parsed.signatureTerms.map(normalizeBingoAnswer).filter(Boolean);
    if (` ${normalizeBingoAnswer(keyword)} `.includes(' my tam ')) signatureTerms.push('hoa mi', 'toc nau');
    for (const hint of proposal.hints) {
      const words = normalizeBingoAnswer(hint);
      if (signatureTerms.some(term => ` ${words} `.includes(` ${term} `) ||
          (words.includes(' ') && ` ${term} `.includes(` ${words} `)))) {
        throw new BingoAIError(`Thay gợi ý “${hint}” trong toàn bộ đề vì gợi ý chứa dấu hiệu nhận diện đáp án.`, 502);
      }
    }
    const error = validateBingoClues(proposal);
    if (error) throw new BingoAIError(error, 502);
    return proposal;
  }

  function shuffleHints<T>(items: T[]): T[] {
    const shuffled = [...items];
    const randomValues = new Uint32Array(1);
    for (let index = shuffled.length - 1; index > 0; index--) {
      crypto.getRandomValues(randomValues);
      const other = Math.floor((randomValues[0] / 0x1_0000_0000) * (index + 1));
      [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
    }
    return shuffled;
  }
}

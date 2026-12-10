import { describe, expect, it, vi } from 'vitest';
import { evaluateProjectBingoGuess, generateBingoProposal } from '../../worker/bingo-puzzle';

const playerCount = 4;

function proposal(hints = Array.from({ length: playerCount * 2 }, (_, index) => `Mục ${index + 1}`)) {
  return {
    topic: 'Đồ vật',
    difficulty: 'Trung bình',
    keyword: 'Máy lạnh',
    hints,
    pairs: Array.from({ length: Math.ceil(hints.length / 2) }, (_, i) =>
      hints.slice(i * 2, i * 2 + 2).map((text, j) => ({ text, aspect: j ? 'công dụng' : 'hình thể', explanation: 'Liên hệ thực tế' }))),
    signatureTerms: [],
    riskReview: 'Đã kiểm tra các cặp', synonyms: ['Điều hòa'],
    extras: ['Gợi ý thêm 1', 'Gợi ý thêm 2', 'Gợi ý thêm 3', 'Gợi ý thêm 4'],
  };
}

function geminiResponse(payload: unknown): Response {
  return Response.json({
    candidates: [{
      finishReason: 'STOP',
      content: { parts: [{ text: JSON.stringify(payload) }] },
    }],
  });
}

function mockFetch(payload: unknown): typeof fetch {
  return vi.fn(async (_url, init) => {
    const schema = JSON.parse(String(init?.body)).generationConfig.responseJsonSchema;
    return geminiResponse(schema.properties.issue ? { issue: '' } : payload);
  });
}

describe('Gemini Bingo hint generation', () => {
  it('generates exactly two short, uniformly indirect hints per player', async () => {
    const fetcher = mockFetch(proposal());
    const result = await generateBingoProposal(
      { playerCount, topic: 'Đồ vật', difficulty: 'Trung bình', keyword: 'Máy lạnh' },
      'test-key',
      fetcher,
    );

    expect(result.hints).toHaveLength(playerCount * 2);
    expect(result.hintsShuffled).toBe(true);
    expect(new Set(result.hints).size).toBe(playerCount * 2);

    const requestBody = JSON.parse(vi.mocked(fetcher).mock.calls[0][1]?.body as string);
    const prompt = requestBody.contents[0].parts[0].text as string;
    expect(prompt).toContain('Tạo ĐÚNG 8 gợi ý chính');
    const pairs = proposal().pairs.map(pair => pair.map(item => item.text));
    for (let i = 0; i < result.hints.length; i += 2) expect(pairs).toContainEqual(result.hints.slice(i, i + 2));
    expect(prompt).toContain('tối đa 3 từ');
    expect(prompt).toContain('Máy lạnh');
  });

  it('allows two three-word clues among ten and rejects a third', async () => {
    const hints = ['Nhám', 'Có vân chìm', 'Dạng hộp nhỏ', 'Hai lớp', 'Mờ', 'Viền cong', 'Rỗng', 'Xám', 'Lưới', 'Trơn'];
    await expect(generateBingoProposal({ playerCount: 5 }, 'test-key', mockFetch(proposal(hints)))).resolves.toBeDefined();
    hints[0] = 'Có khe ngang';
    await expect(generateBingoProposal({ playerCount: 5 }, 'test-key', mockFetch(proposal(hints)))).rejects.toThrow('1–2 chữ');
  });

  it('requires a short replacement when the other clues already exceed the limit', async () => {
    const hints = Array.from({ length: 8 }, (_, i) => `Gợi ý ${i + 1}`);
    const input = { playerCount, keyword: 'Máy lạnh', extras: proposal().extras, replacement: { index: 0, hints } };
    const clue = { text: 'Có đèn báo', aspect: 'cấu tạo', partnerAspect: 'công dụng', explanation: 'Báo trạng thái', signatureTerms: [], synonyms: [] };
    await expect(generateBingoProposal(input, 'test-key', mockFetch(clue))).rejects.toThrow('1–2 chữ');
    const result = await generateBingoProposal(input, 'test-key', mockFetch({ ...clue, text: 'Đèn báo' }));
    expect(result.hints).toEqual(['Đèn báo', ...hints.slice(1)]);
  });

  it('replaces one clue while preserving every other clue and its pair', async () => {
    const draft = proposal();
    const hints = [...draft.hints];
    const replacement = { text: 'Có màn hình', aspect: 'cấu tạo', partnerAspect: 'công dụng', explanation: 'Hiển thị trạng thái', signatureTerms: [], synonyms: [] };
    const result = await generateBingoProposal({
      playerCount, keyword: draft.keyword, extras: draft.extras, replacement: { index: 2, hints },
    }, 'test-key', mockFetch(replacement));
    expect(result.hints).toEqual(hints.map((hint, i) => i === 2 ? 'Có màn hình' : hint));
    expect(result.hintDetails?.[2].explanation).toBe('Hiển thị trạng thái');
  });

  it('retries a duplicate replacement and accepts a single valid clue', async () => {
    const draft = proposal();
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(geminiResponse({ text: draft.hints[0], aspect: 'cấu tạo', partnerAspect: 'công dụng', explanation: 'Trùng', signatureTerms: [], synonyms: [] }))
      .mockResolvedValueOnce(geminiResponse({ text: 'Có đèn', aspect: 'cấu tạo', partnerAspect: 'công dụng', explanation: 'Đèn trạng thái', signatureTerms: [], synonyms: [] }))
      .mockResolvedValueOnce(geminiResponse({ issue: '' }));
    const result = await generateBingoProposal({
      playerCount, keyword: draft.keyword, extras: draft.extras, replacement: { index: 0, hints: draft.hints },
    }, 'test-key', fetcher);
    expect(result.hints).toEqual(['Có đèn', ...draft.hints.slice(1)]);
    const body = JSON.parse(fetcher.mock.calls[0][1]?.body as string);
    expect(body.generationConfig.responseJsonSchema.properties).not.toHaveProperty('pairs');
  });

  it('requests a corrected pair when both clues describe the same feature', async () => {
    const draft = proposal();
    draft.pairs[0][1].aspect = draft.pairs[0][0].aspect;
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(geminiResponse(draft))
      .mockResolvedValueOnce(geminiResponse(proposal()))
      .mockResolvedValueOnce(geminiResponse({ issue: '' }));
    await generateBingoProposal({ playerCount }, 'test-key', fetcher);
    expect(fetcher.mock.calls[1][1]?.body).toContain('cùng khía cạnh');
  });

  it('repairs a structurally valid draft after a semantic review flags an indirect clue', async () => {
    const draft = proposal();
    draft.pairs[0][0].text = 'Quán vỉa hè';
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(geminiResponse(draft))
      .mockResolvedValueOnce(geminiResponse({ issue: 'Quán vỉa hè chỉ là nơi bán.' }))
      .mockResolvedValueOnce(geminiResponse(proposal()))
      .mockResolvedValueOnce(geminiResponse({ issue: '' }));
    const result = await generateBingoProposal({ playerCount }, 'test-key', fetcher);
    expect(result.hints).not.toContain('Quán vỉa hè');
    expect(fetcher.mock.calls[2][1]?.body).toContain('chỉ là nơi bán');
  });

  it('regenerates a rejected draft once with the validation error', async () => {
    const draft = proposal();
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(geminiResponse({ ...draft, extras: ['A', 'Điều hòa', 'C'] }))
      .mockResolvedValueOnce(geminiResponse(draft))
      .mockResolvedValueOnce(geminiResponse({ issue: '' }));
    const result = await generateBingoProposal({ playerCount }, 'test-key', fetcher);
    expect(result.extras).toEqual(draft.extras);
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls[1][1]?.body).toContain('không được chứa từ khóa');
  });

  it.each(['Nhiều trang', 'Bìa dày', 'Dạy kiến thức', 'Trình bày đẹp', 'Xếp trên kệ'])(
    'rejects weak or category-revealing textbook clues before approval: %s', async hint => {
      const draft = proposal();
      draft.keyword = 'Sách giáo khoa';
      draft.pairs[1][0].text = hint;
      await expect(generateBingoProposal({ playerCount, keyword: draft.keyword }, 'test-key', mockFetch(draft)))
        .rejects.toThrow('nhóm sách');
    });

  it.each(['Họa mi', 'Tóc nâu'])('rejects an identifying clue even on a separate card: %s', async hint => {
    const draft = proposal();
    draft.pairs[2][0].text = hint;
    const keyword = 'Ca sĩ Mỹ Tâm';
    await expect(generateBingoProposal({ playerCount, keyword }, 'test-key', mockFetch({ ...draft, keyword })))
      .rejects.toThrow('dấu hiệu nhận diện');
  });

  it('rejects a fragment of a signature supplied for another free-form keyword', async () => {
    const keyword = 'Nhân vật trong truyện';
    const draft = proposal();
    draft.pairs[1][1].text = 'Áo bạc';
    await expect(generateBingoProposal({ playerCount, keyword }, 'test-key',
      mockFetch({ ...draft, keyword, signatureTerms: ['Hiệp sĩ áo bạc'] }))).rejects.toThrow('dấu hiệu nhận diện');
  });

  it('lets Gemini choose the keyword and generate the full proposal when the field is empty', async () => {
    const fetcher = mockFetch({ ...proposal(), keyword: 'Tủ lạnh' });
    const result = await generateBingoProposal(
      { playerCount, topic: 'Đồ vật', difficulty: 'Trung bình', keyword: '   ' },
      'test-key',
      fetcher,
    );

    expect(result.keyword).toBe('Tủ lạnh');
    expect(result.hints).toHaveLength(playerCount * 2);
    const requestBody = JSON.parse(vi.mocked(fetcher).mock.calls[0][1]?.body as string);
    expect(requestBody.contents[0].parts[0].text).toContain('quản trò để trống');
    expect(requestBody.contents[0].parts[0].text).toContain('Tự chọn một từ khóa bí mật');
  });

  it('rejects output when Gemini returns too many hints', async () => {
    await expect(generateBingoProposal(
      { playerCount, topic: 'Đồ vật', difficulty: 'Trung bình', keyword: 'Máy lạnh' },
      'test-key',
      mockFetch(proposal([...proposal().hints, 'Gợi ý thừa'])),
    )).rejects.toThrow(`đúng ${playerCount * 2} gợi ý chính`);
  });

  it('rejects hints longer than three words', async () => {
    const hints = [...proposal().hints];
    hints[1] = 'Gợi ý này có bốn từ';
    await expect(generateBingoProposal(
      { playerCount, topic: 'Đồ vật', difficulty: 'Trung bình', keyword: 'Máy lạnh' },
      'test-key',
      mockFetch(proposal(hints)),
    )).rejects.toThrow('tối đa 3 từ');
  });

  it('rejects duplicate hints after Vietnamese normalization', async () => {
    const hints = [...proposal().hints];
    hints[0] = 'Có đèn';
    hints[1] = 'Co den!';
    await expect(generateBingoProposal(
      { playerCount, topic: 'Đồ vật', difficulty: 'Trung bình', keyword: 'Máy lạnh' },
      'test-key',
      mockFetch(proposal(hints)),
    )).rejects.toThrow('không trùng lặp');
  });

  it('rejects a hint that includes the secret keyword', async () => {
    const hints = [...proposal().hints];
    hints[0] = 'Máy lạnh';
    await expect(generateBingoProposal(
      { playerCount, topic: 'Đồ vật', difficulty: 'Trung bình', keyword: 'Máy lạnh' },
      'test-key',
      mockFetch(proposal(hints)),
    )).rejects.toThrow('không được chứa từ khóa');
  });

  it('rejects an extra that exposes an accepted alias or exceeds the allowed count', async () => {
    const draft = proposal();
    for (const extras of [['A', 'Điều hòa', 'C'], ['A', 'B', 'C', 'D', 'E']]) {
      await expect(generateBingoProposal({ playerCount }, 'test-key', mockFetch({ ...draft, extras }))).rejects.toThrow();
    }
  });

  it('rejects an AI proposal that changes the host keyword', async () => {
    await expect(generateBingoProposal(
      { playerCount, keyword: 'Máy lạnh' },
      'test-key',
      mockFetch({ ...proposal(), keyword: 'Tủ lạnh' }),
    )).rejects.toThrow('đã thay đổi từ khóa');
  });

  it('returns only one of the supported Gemini guess verdicts', async () => {
    const verdict = await evaluateProjectBingoGuess(
      'Điều hòa',
      'Máy lạnh',
      [],
      { GEMINI_API_KEY: 'test-key' },
      mockFetch({ verdict: 'correct' }),
    );
    expect(verdict).toBe('correct');

    await expect(evaluateProjectBingoGuess(
      'Điều hòa',
      'Máy lạnh',
      [],
      { GEMINI_API_KEY: 'test-key' },
      mockFetch({ verdict: 'maybe' }),
    )).rejects.toThrow('đánh giá không hợp lệ');
  });
});

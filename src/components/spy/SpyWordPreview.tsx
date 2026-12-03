export function SpyWordPreview({ words }: { words: { civilian: string; spy: string } }) {
  return <div className="spy-word-preview" aria-label="Cặp từ đã chọn" aria-live="polite" key={`${words.civilian}:${words.spy}`}>
    <div><span>Dân thường</span><strong>{words.civilian}</strong></div>
    <div><span>Gián điệp</span><strong>{words.spy}</strong></div>
  </div>;
}

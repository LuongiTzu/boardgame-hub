export function WolfArt() {
  return <svg className="wolf-art" viewBox="0 0 480 350" role="img" aria-label="Sói dưới ánh trăng giữa rừng thông">
    <defs><radialGradient id="moon"><stop stopColor="#f6dfb7"/><stop offset="1" stopColor="#d5ac72"/></radialGradient><linearGradient id="forest" x2="0" y2="1"><stop stopColor="#33443b"/><stop offset="1" stopColor="#1c2924"/></linearGradient></defs>
    <circle cx="310" cy="112" r="76" fill="url(#moon)"/>
    <g fill="#d9c498" opacity=".55"><circle cx="140" cy="45" r="2"/><circle cx="410" cy="70" r="2"/><circle cx="210" cy="88" r="1.5"/><circle cx="440" cy="150" r="1.5"/></g>
    <path fill="url(#forest)" d="M0 350V260l47-100-14 8 30-73 32 73-14-8 42 88 24-51-10 4 25-64 30 64-12-4 35 78 50-114-17 9 37-90 38 90-16-9 40 92 34-70-10 5 23-57 26 57-11-5 49 106v56z"/>
    <path fill="#111c18" d="M0 350v-48l90-36 109 23 69-24 82 24 130-19v80z"/>
    <path fill="#a4b5a2" d="m237 285 13-53-9-44 19-23 5-37 18 16 15-5 21-26 4 40 22 25-20 7-12 35 17 59-25 7-14-49-9 48z"/>
    <path fill="#7c9381" d="m283 144 4 40-13 44 8 57-45 0 13-53-9-44 19-23 5-37z"/>
    <path fill="#d8d1ac" d="m288 187 25 33-13 29-15-34-11 13z"/>
    <path fill="#14231c" d="m303 164 11-3-6 7zM334 173l11 5-13 4z"/>
    <path stroke="#3b5144" strokeWidth="2" d="m52 306 8-18m348 30 14-22m-252 28-6-18"/>
  </svg>;
}

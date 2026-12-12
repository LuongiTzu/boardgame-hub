# BoardGameWithLu

PWA tiếng Việt hỗ trợ nhiều board game trên điện thoại. Luồng chính: **chọn game → chọn chế độ → chuẩn bị/tham gia**. Ma Sói và Kẻ gián điệp đều có chế độ quản trò trên một máy và chế độ nhiều người chơi qua phòng online.

## Game và chế độ

**Ai đỉnh nhất???** là giải loại trực tiếp trên trình duyệt. Chọn game ở thư viện, tạo phòng và chia sẻ link hoặc QR. Quản trò có thể thi chung hoặc chỉ điều hành. Trong sảnh, đặt số vòng, trò chơi, độ khó, thời hạn và số người bị loại. Phòng tự chốt khi đủ suất hoặc hết giờ, hiển thị kết quả 5 giây và đếm ngược 3 giây vào vòng tiếp theo. Quản trò vẫn có thể tạm dừng sau khi bị loại.

| Trò chơi | Dễ | Trung bình | Khó |
| --- | --- | --- | --- |
| Ghép Tranh | 5×5 | 6×6 | 7×7 |
| Xếp Gạch | 10 hàng | 15 hàng | 20 hàng |
| Rót Nước | 6 màu | 8 màu | 10 màu |
| Lật Thẻ | 12 cặp | 16 cặp | 20 cặp |
| Dò Mìn | 8×8, 8 mìn | 10×10, 16 mìn | 12×12, 28 mìn |

Trong vòng Ghép Tranh, quản trò có thể chọn ảnh JPG, PNG hoặc WebP từ máy. Kéo ảnh và chỉnh thanh thu phóng để chọn vùng vuông, rồi bấm **Dùng vùng này**. Game chia vùng đã chọn thành 25, 36 hoặc 49 mảnh theo độ khó. Mọi người trong vòng nhận cùng ảnh và cùng đường cắt.

Trong vòng Dò Mìn, chạm một ô rồi chọn đào hoặc cắm cờ. Lần đào đầu tiên mở một vùng an toàn quanh ô đã chọn. Trúng mìn sẽ hiện vị trí mìn và cho phép chơi lại với bàn mới trong thời gian còn lại. Các suất qua vòng dành cho những người hoàn thành sớm nhất.

Chỉ người hoàn thành đúng hạn mới đi tiếp. Nếu một vòng kết thúc sớm với ít người hơn dự kiến, phòng tính lại số suất của vòng sau. Một người còn lại sẽ vô địch; nếu không ai hoàn thành thì giải kết thúc không có người thắng. Khi mất mạng, dùng đúng phiên trên thiết bị hoặc mã khôi phục riêng để nhận lại trạng thái đã xác nhận.

Quản trò có thể mở **Kết nối của phòng** để xem số lượt xác nhận do trình duyệt đo, số lượt trên 500 ms, số lần kết nối lại và lỗi xử lý. Các số liệu này chỉ phục vụ chẩn đoán.

Phòng giải dùng Durable Object `EliminationRoom` với migration `v2` trong cấu hình API. Khi phát hành, triển khai Worker trước rồi mới cập nhật Pages. Chạy `npm.cmd run dev` để thử tại máy. Từ cửa sổ PowerShell khác, chạy `node scripts/arena-table.mjs` để kiểm tra 20 ghế thi, cấp suất và khôi phục bàn qua WebSocket. Đặt `TABLE_SEATS=30` và `MIXED_TABLE=1` trong môi trường rồi chạy `node --experimental-strip-types scripts/arena-table.mjs` để thử bốn game mức Khó. Bài thử độ bền dùng `SOAK_SECONDS=1800`, `HOST_PLAYS=0` với 20 người và một quản trò chỉ xem.

| Game | Chế độ quản trò | Chế độ nhiều người chơi |
| --- | --- | --- |
| Ma Sói | Chọn số người, cấu hình vai theo ba phe, ghi vai và dùng kỹ năng trong cùng lượt đêm đầu, điều hành đêm/ngày, biểu quyết, tính thắng và lưu ván trên máy | Đủ bộ vai của chế độ quản trò, chia vai ngẫu nhiên, thẻ riêng, kỹ năng và phiếu trên máy người chơi, quản trò chốt lượt |
| Kẻ gián điệp | Quay vai/từ/người đầu, mở thẻ riêng, điều hành gợi ý/vote, Kẻ Trắng đoán từ, điểm nhóm, kho từ và Gemini | Thẻ từ riêng, gợi ý theo lượt, gửi phiếu, quản trò chốt người bị loại, hoãn công bố vai và tính điểm theo luật nhóm |

**Chế độ quản trò:** một người dùng ứng dụng, điều hành nhóm trực tiếp bằng lời. Ván Ma Sói lưu trong IndexedDB sau mỗi bước, có hoàn tác 20 bước gần nhất và mở lại đúng lượt trên cùng thiết bị; dùng được offline sau khi tải PWA. Không tạo phòng online hoặc yêu cầu bạn bè dùng điện thoại. Dữ liệu chỉ nằm trên thiết bị/trình duyệt hiện tại, nên xóa dữ liệu trình duyệt hoặc đổi máy sẽ mất ván.

**Chế độ nhiều người chơi:** quản trò là người điều hành riêng. Tạo phòng rồi gửi link hoặc QR cho 4–20 người. Mọi người mở thẻ bằng chạm/kéo, gửi kỹ năng hoặc phiếu trên máy của mình. Quản trò theo dõi, nhập thay khi mất mạng và chốt từng lượt. Đồng hồ báo hết giờ, chờ quản trò quyết định chuyển bước. Sau ván, quản trò mở ván mới để nhận thêm người; người mới được điểm bằng mức thấp nhất nhóm.

Trong lượt Sói cắn, bảng quản trò hiển thị phiếu từng mục tiêu, người chưa gửi và người mất kết nối. Chốt theo số đông chỉ tính các mục tiêu đã gửi; hòa cao nhất chọn ngẫu nhiên trên máy chủ trong nhóm đồng phiếu. Không có mục tiêu thì bỏ lượt. Quản trò có thể chọn mục tiêu khác hoặc bỏ cắn. Luật hòa phiếu ban ngày và Kẻ gián điệp giữ nguyên. Hiệu ứng chọn mục tiêu chỉ nằm trong ô được chọn trên màn hình người thao tác, không báo cho nạn nhân hay làm lộ vai.

Danh mục nằm ở `shared/catalog.ts`. `shared/online.ts` dùng lại luật trong `shared/games/werewolf-moderator.ts` và `shared/games/spy-moderator.ts`, đồng thời kiểm tra quyền, lượt, gửi trùng và lọc dữ liệu riêng theo người nhận. `shared/room-engine.ts` vẫn xử lý phòng cũ bằng `shared/games/werewolf.ts`. Link phòng cũ và dữ liệu IndexedDB được giữ tương thích. Component `FlipCard` được chuyển sang TypeScript từ mã người dùng cung cấp, hỗ trợ bàn phím, kéo ngang, giảm chuyển động và tự úp thẻ khi rời tab.

## Kẻ gián điệp: kho từ, Gemini và ghi gợi ý

Chế độ quản trò dùng bảng màu navy–cam riêng. Kho có sẵn 48 cặp từ, 6 chủ đề và 4 mức/phong cách: Dễ, Trung bình, Khó, Siêu hài hước. Mỗi cặp có điểm chung và khác biệt để quản trò đánh giá. Chọn bộ lọc rồi quay ngẫu nhiên, hoặc bấm dùng một cặp cụ thể. Cặp tự nhập/Gemini được lưu riêng trên thiết bị và dùng offline; không thay cặp từ của ván đang chạy.

**Chọn và duyệt từ:** ở cả hai chế độ, nút **Chọn từ trong kho** mở danh sách thẻ cặp từ, tìm kiếm và lọc theo chủ đề/mức độ. **Quay cặp từ** hiện rõ từ của từng phe; **Quay lại cặp khác** tránh cặp vừa ra nếu còn lựa chọn khác. Ván online dùng đúng cặp và phe đã xem trước. Chế độ quản trò còn cho quay lại ở bước xem kết quả từ, trước khi chuyển sang chia thẻ.

**Gắn key trong dự án, phía máy chủ:**

- Local: sao chép `.dev.vars.example` thành `.dev.vars` nếu chưa có, điền `GEMINI_API_KEY="key_cua_ban"`, rồi khởi động lại `npm.cmd run dev`. File `.dev.vars` nằm cùng thư mục với `wrangler.api.jsonc` và đã được Git bỏ qua.
- Web Cloudflare: tại thư mục dự án chạy `npm.cmd run cf:gemini-key`, rồi dán key vào lời nhắc của Wrangler. Lệnh lưu secret `GEMINI_API_KEY` cho Worker **boardgamewithlu-api**; không đặt ở Pages hoặc biến `VITE_*`.
- Có thể đổi model bằng `GEMINI_MODEL` trong `.dev.vars` khi chạy local, hoặc `npx.cmd wrangler secret put GEMINI_MODEL --config wrangler.api.jsonc` khi chạy Cloudflare. Mặc định dùng `gemini-3.5-flash-lite`.

Người chơi chỉ chọn chủ đề/mức độ và bấm **Tạo cặp từ bằng Gemini**. Key không gửi từ trình duyệt, không có trong bản build hay dữ liệu ván. Cấu hình key cũ trên trình duyệt được xóa khi mở kho từ. Khi chưa cấu hình secret, API trả lỗi 503 và không gọi Google. Xem [hướng dẫn Cloudflare Secrets](https://developers.cloudflare.com/workers/configuration/secrets/).

Chọn một chủ đề và mức độ, nhập số cặp (1–10), rồi bấm **Tạo cặp từ bằng Gemini**. Xem điểm chung/khác biệt trước khi lưu từng cặp hoặc dùng cho ván tiếp theo. Chức năng dùng quota/gói Gemini của key dự án; kho có sẵn và tự nhập không gọi Gemini.

Yêu cầu đi qua `/api/spy/words` → Worker → Google, chỉ có chủ đề, mức độ, số cặp và ý tưởng tạo từ; không gửi tên người chơi hay ghi chú ván. Worker đọc secret rồi xác thực với Google bằng header; không ghi key vào log. Client không thể chọn key hoặc ghi đè model của dự án. API dùng JSON schema, timeout 45 giây, giới hạn 10 lần/phút/IP, không tự thử lại khi hết quota. Khi chạy local cần cả backend (`npm.cmd run dev`), không chỉ `dev:web`. Khi deploy tính năng này phải cập nhật Worker (`npm.cmd run deploy:api`) và Pages.

Tài liệu tích hợp: [Gemini generateContent](https://aistudio.google.com/api-reference/generate-content), [bảo vệ API key](https://aistudio.google.com/docs/api-key), [model Gemini](https://aistudio.google.com/docs/models). Kiểm tra tích hợp bằng phản hồi giả lập; sau khi chủ dự án cấu hình secret có thể thử tạo từ thật trên web.

Quản trò nhập gợi ý cho bất kỳ người nào còn chơi trong vòng hiện tại. Chế độ một máy tự lưu khi nhập; phòng online có nút **Lưu** cạnh từng tên, giữ nội dung đang nhập khi nhận cập nhật phòng và đồng bộ theo người/vòng. Việc ghi chú không tự chuyển lượt nói; lịch sử gợi ý vẫn xem được khi tranh luận và cuối ván.

## Bản đã deploy

- Website: **https://boardgamewithlu.pages.dev**
- API qua website: https://boardgamewithlu.pages.dev/api/health
- Worker: `boardgamewithlu-api`, service binding `ROOM_API`.
- Deploy đầu tiên ngày **30/11/2026**. Kiểm thử bao gồm giao diện điện thoại/bảng điểm, 5 phiên chơi và khôi phục kết nối, PWA offline, chọn game/chế độ, tách bản chuẩn bị và nâng cấp dữ liệu cũ. Cài đặt và hành vi khóa màn hình trên Android/iPhone thật cần nhóm kiểm tra thêm.
- Tài khoản Cloudflare CLI đã được xác thực trên máy triển khai. Các lần cập nhật dùng `npm.cmd run deploy`; không cần tạo lại Pages project.

## Chạy trên máy

Yêu cầu Node.js 22.12 trở lên, npm. Trên PowerShell có chặn script, dùng `npm.cmd` / `npx.cmd`.

```powershell
npm.cmd ci
npm.cmd run dev
```

Mở **http://127.0.0.1:5173**. Vite chạy ở 5173; API/SQLite local ở 8791. Không cần tài khoản Cloudflare để chạy local. Mỗi người thử chơi phải dùng một browser profile hoặc phiên ẩn danh độc lập: một trình duyệt lưu một danh tính cho mỗi phòng. Mở thêm tab cùng phiên sẽ thay thế kết nối cũ.

```powershell
npm.cmd run check
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

Kiểm tra bản production với Pages Functions, service binding và PWA offline:

```powershell
npm.cmd run build
$env:TEST_BASE_URL = 'http://127.0.0.1:8788'
npm.cmd run test:e2e
Remove-Item Env:TEST_BASE_URL
```

Hoặc `npm.cmd run preview:cloudflare`, mở **http://127.0.0.1:8788**. Localhost chỉ dùng trên máy đang chạy; sau deploy, điện thoại truy cập URL HTTPS thật. Service worker chỉ bật ở bản production.

## Tài khoản cần đăng ký

1. **Cloudflare Free**: https://dash.cloudflare.com/sign-up. Xác minh email. Không cần mua domain, nâng Workers Paid hoặc tạo R2.
2. **GitHub**: repository đã có remote `LuongiTzu/boardgame-hub`. GitHub không bắt buộc để deploy bằng CLI; dùng nếu muốn lưu code hoặc chạy CI.

Không gửi mật khẩu/API token vào chat, không commit token vào repository. Đăng nhập CLI bằng OAuth:

```powershell
npm.cmd run cf:login
npm.cmd run cf:whoami
```

Trình duyệt mở Cloudflare để đăng nhập và Allow. Nếu có nhiều account, chọn đúng account hoặc đặt `CLOUDFLARE_ACCOUNT_ID` trong môi trường terminal (ID không phải secret). CLI lưu xác thực ngoài repository.

## Deploy lần đầu — giữ gói Free

```powershell
npm.cmd run check
npm.cmd run deploy:api
npm.cmd run cf:create-web
npm.cmd run deploy:web
```

Deploy Worker `boardgamewithlu-api` trước; Pages gọi Worker qua binding `ROOM_API`. Lệnh tạo Pages chỉ chạy lần đầu. Nếu project đã tồn tại, bỏ qua bước tạo. CLI có thể yêu cầu chọn subdomain Workers khi thiết lập tài khoản mới.

URL Pages dự kiến **https://boardgamewithlu.pages.dev**, phụ thuộc tên còn trống và kết quả CLI. Chỉ coi là đã publish khi deploy thành công và kiểm tra được website thật.

Các lần cập nhật: `npm.cmd run deploy` (check → backend → frontend). Backend mới nên tương thích frontend cũ vì PWA có thể còn cache. Người chơi chỉ nhận lời mời cập nhật ở trang chủ, tránh reload giữa ván.

Nếu tên Pages đã bị dùng, đổi `name` trong `wrangler.jsonc`, `--project-name` và tên project ở các script/workflow. Nếu đổi tên Worker, đổi cả `name` trong `wrangler.api.jsonc` lẫn `services[].service` trong `wrangler.jsonc`.

### GitHub Actions (tùy chọn)

Workflow `Check` kiểm tra mỗi push/PR. Workflow `Deploy Cloudflare (manual)` chỉ chạy khi bấm Run workflow. Tạo Pages/Worker lần đầu trước khi bật deploy qua GitHub.

Để deploy qua GitHub, lưu `CLOUDFLARE_API_TOKEN` và `CLOUDFLARE_ACCOUNT_ID` trong GitHub Environment `production`. Token cần giới hạn đúng account với quyền sửa Workers Scripts và Cloudflare Pages; không dùng Global API Key. Hạn mức Actions phụ thuộc loại repository/tài khoản; deploy bằng CLI local không cần phút CI.

## Chức năng hiện có

- Giao diện responsive, manifest, icon cài đặt, cache app shell offline, cập nhật PWA có xác nhận.
- Tạo phòng bằng nickname; quản trò đứng ngoài bộ vai. Vào bằng mã phòng 8 ký tự hoặc QR/link mời.
- 4–20 người chơi ngoài quản trò. Vai Sói, Tiên tri, Dân làng; số Sói do quản trò chọn, ít hơn nửa số người chơi.
- Chia vai ngẫu nhiên phía server. API chỉ trả vai của chính người chơi và đồng đội Sói; quản trò được xem tất cả. Kết thúc ván công khai vai.
- Chu trình: Sói → Tiên tri còn sống → công bố sáng → thảo luận → biểu quyết → đêm tiếp theo.
- Quản trò chốt lượt, tạm dừng, tiếp tục, gia hạn 60 giây. Hết giờ **không tự chuyển lượt**.
- Tự nhận biết thắng/thua; trở lại phòng chờ để chơi ván mới.
- Khôi phục danh tính/vai/lượt bằng phiên trên thiết bị. Mã riêng chuyển phiên sang thiết bị khác và thu hồi phiên/mã cũ.
- Xúc xắc, chia hai đội, đồng hồ và bảng điểm trên một máy, chạy offline sau khi đã tải app.
- Lịch sử lưu trên thiết bị khi nhận màn hình kết thúc, có xuất JSON. Chưa có đồng bộ lịch sử đa thiết bị hoặc nhập JSON.

## Ma Sói chế độ quản trò trên một máy

Quản trò chọn 4–20 người, có gợi ý bộ vai và được chỉnh số vai theo ba phe trước khi bắt đầu. Người chơi dùng thẻ vật lý; ở đêm đầu, mỗi vai được gọi đúng một lượt để **ghi người giữ vai và dùng kỹ năng ngay**. Người chưa được gán là Dân làng. Hành động gây chết trong đêm đầu được xử lý sau khi đã ghi đủ vai; bản ván cũ đang ở bước ghi vai vẫn tiếp tục theo luồng cũ để không mất lượt. Hệ thống nhắc điều kiện dùng kỹ năng, ghi kết quả soi/giết và tự xét phe thắng. Vai phe thứ ba ưu tiên xét thắng theo thứ tự Thằng khờ → Kẻ tẩm dầu → Thợ săn tiền thưởng → Cupid; sau đó đến Sói → Dân.

Biểu quyết: quản trò nhập số phiếu cho mỗi người còn sống và phiếu trắng. Nhiều người cùng đứng đầu, hoặc phiếu trắng **bằng hoặc nhiều hơn** người dẫn đầu thì không treo ai. Tổng phiếu không được vượt số người sống.

Với bộ vai đầy đủ, Sói chỉ đạt ngưỡng thắng khi số Sói còn sống bằng hoặc nhiều hơn **tất cả người không thuộc phe Sói còn sống**, gồm cả phe thứ ba. Chưa chốt thắng Sói nếu còn Phù thủy ngoài phe Sói giữ bình cứu/bình độc hoặc Thợ săn ngoài phe Sói còn sống. Các hiệu ứng chết kéo theo được xử lý trước khi xét thắng; các điều kiện thắng riêng giữ thứ tự ưu tiên ở trên.

Multiplayer công bố rõ kết quả treo cổ và dùng meme 19 khi có người bị vote loại. Ảnh buổi sáng lần lượt là `day.webp`, meme 5, meme 27 cho 0, 1, hoặc nhiều người chết. Người đã gửi phiếu có thể thả meme lúc chờ quản trò; ảnh bay lên và tự mất sau 4 giây, không chặn nút chơi. Sói thắng phát clip `meme_wolfwin.mp4` với nền xanh được lọc bằng canvas, không âm thanh; giảm chuyển động hoặc tắt meme sẽ bỏ qua hiệu ứng này.

Đồng hồ thảo luận có nút 2 phút, 3 phút hoặc thời gian tự chọn, tạm dừng và đặt lại. Âm báo phụ thuộc việc trình duyệt còn mở và cho phép phát âm thanh; điện thoại ở chế độ im lặng hoặc trình duyệt chạy nền có thể không phát chuông.

## Phòng Ma Sói cũ trước giao thức 2

Sói và biểu quyết chọn mục tiêu nhiều phiếu nhất. Hòa phiếu, phiếu trắng đứng đầu, không có lựa chọn: không loại ai. Phiếu chưa gửi khi quản trò chốt bị bỏ qua. Sói không chọn đồng đội. Tiên tri soi đúng một người mỗi đêm; kết quả chỉ người đó nhận. Nạn nhân ban đêm vẫn thực hiện vai đêm trước khi công bố sáng. Vai người chết giữ kín đến cuối ván.

Dân thắng khi không còn Sói. Sói thắng khi số Sói sống bằng hoặc vượt số người làng sống. Phòng cũ dùng ba vai trong `shared/games/werewolf.ts` cho đến hết vòng đời phòng. Phòng mới dùng đầy đủ bộ vai và luật quản trò đã triển khai.

## Mất kết nối và khôi phục

- Trạng thái chính thức nằm trong SQLite-backed Durable Object, không phụ thuộc trình duyệt quản trò. Mỗi phòng là một Durable Object.
- Heartbeat mỗi 15 giây. Đóng socket hoặc heartbeat quá 45 giây → đánh dấu mất kết nối. Phát hiện không tức thời trong mọi tình huống mạng.
- Quản trò mất kết nối → đóng băng tiến trình và giờ còn lại; vào lại → bấm Tiếp tục. Không tự trao quyền quản trò cho người chơi vì sẽ lộ vai.
- Người chơi mất kết nối → giữ chỗ và lựa chọn đã xác nhận. Quản trò quyết định chờ/gia hạn/chốt. Hành động lượt cũ bị từ chối.
- Mỗi thao tác có ID, lưu pending trên thiết bị và chống gửi trùng trên server. Reconnect nhận snapshot riêng, không dùng trạng thái cũ trên máy làm căn cứ.
- Session token/recovery key 256-bit được tạo ở server, chỉ lưu hash ở backend. Thiết bị lưu token trong IndexedDB. WebSocket dùng vé ngắn hạn một lần, không đưa session token vào URL.
- Mã khôi phục có thể lấy lại cả quyền quản trò. Sau khi dùng mã, phải lưu mã mới. Nếu mất cả phiên lẫn mã, bản đầu **không có cách lấy lại danh tính bằng nickname**; cần tạo phòng mới.
- Phòng tự xóa sau 30 ngày không có tạo/join/khôi phục/thao tác hợp lệ. Heartbeat không gia hạn. Xuất lịch sử nếu cần lưu lâu dài.

## Kiến trúc

```text
React PWA (Cloudflare Pages)
  ├─ IndexedDB: session, pending command, bảng điểm, lịch sử trên máy
  └─ /api/* → Pages Function → service binding ROOM_API
                                  └─ Worker → Durable Object theo mã phòng
                                                └─ SQLite storage
```

- `wrangler.jsonc`: Pages, output `dist`, binding đến backend.
- `wrangler.api.jsonc`: Worker, SQLite Durable Object migration, rate limit.
- `functions/api/[[path]].ts`: proxy cùng origin; frontend không cần API URL hoặc secret `VITE_*`.
- `shared/catalog.ts`: danh mục game/chế độ, trạng thái sẵn sàng và kiểm tra lựa chọn tạo phòng.
- `shared/games/werewolf.ts`: luật, chuyển lượt và lọc dữ liệu theo vai của bản Ma Sói thử nghiệm.
- `shared/game.ts`: re-export tương thích cho bản Ma Sói cũ.
- `src/components/GameHub.tsx`: thư viện, chọn chế độ, chuẩn bị cho quản trò trên một máy.
- `worker/index.ts`: phiên, phòng, storage, heartbeat, WebSocket, rate limit, hết hạn.
- `src/hooks/use-room.ts`: reconnect, đồng bộ, hàng đợi thao tác.
- `src/App.tsx`: trang chủ, phòng chơi, tiện ích và lịch sử.

## Chi phí và giới hạn

Giữ **Workers Free** và **Pages Free**, dùng domain được cấp. Free có quota; không cam kết hoạt động không giới hạn. API đi qua Pages Functions, Workers và Durable Objects nên cần theo dõi từng quota. Dùng WebSocket Hibernation, không broadcast đồng hồ mỗi giây. Tạo/join/khôi phục/vé kết nối bị giới hạn 120/phút/IP để nhóm dùng cùng Wi-Fi vẫn vào được phòng.

Nguồn: [Pages](https://developers.cloudflare.com/pages/functions/pricing/), [Durable Objects](https://developers.cloudflare.com/durable-objects/platform/pricing/), [WebSocket Hibernation](https://developers.cloudflare.com/durable-objects/best-practices/websockets/).

## Kiểm tra sau deploy

### Bàn test multiplayer trên màn hình điện thoại (local)

Mỗi người ở một cửa sổ/phiên độc lập với cấu hình Pixel 7 (cảm ứng, viewport, user agent). Ma Sói thủ công mở **1 quản trò + 10 người chơi**; Ma Sói tự động mở **1 quản trò + 10 người chơi**, với **3 Sói thường, 1 Bảo vệ, 1 Tiên tri, 1 Thợ săn, 1 Phù thủy, 1 Thằng khờ, 1 Bán sói và 1 Dân làng**. Gián điệp mở 1 quản trò + 6 người chơi. Script tự mở server local nếu chưa chạy. Trên Windows tự dùng Edge đã cài; có thể chỉ định trình duyệt bằng `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH`.

**Chế độ thủ công tự tạo phòng, điền tên và cho mọi người vào sẵn**: Ma Sói gồm 1 quản trò + 10 người chơi; Gián điệp gồm 1 quản trò + 6 người chơi. Sau đó chuyển về quản trò để bạn tự chọn toàn bộ thiết lập, bộ vai, cặp từ và bắt đầu ván. Công cụ chỉ chuyển cửa sổ theo lượt, không gửi lựa chọn hay chốt lượt thay bạn. Bộ vai Gián điệp cho nhóm 6 người mặc định là **1 Gián điệp (kẻ giả mạo), 1 Kẻ Trắng (mũ trắng), 4 Dân thường**; chế độ tự động đặt và kiểm tra đúng bộ vai này, chế độ thủ công cho phép quản trò điều chỉnh.

```powershell
npm.cmd run test:multiplayer -- --grep spy
npm.cmd run test:multiplayer -- --grep werewolf
```

Sau khi tạo phòng và cho đủ người vào, script chuyển về quản trò để bạn chọn thiết lập và bắt đầu. Đến lượt nhận thẻ, nói gợi ý, dùng kỹ năng, đoán từ hoặc bỏ phiếu, cửa sổ người tương ứng được đưa lên trước; bước chốt lượt chuyển về quản trò. Khi nhiều người cùng có quyền thao tác, bàn test lần lượt chọn người chưa gửi. Hãy úp thẻ hoặc đóng kết quả kỹ năng để chuyển tiếp. Trong Ma Sói, mọi lượt vai ban đêm đều chờ quản trò bấm nút ghi rõ vai cần gọi tiếp theo, sau khi nhắc vai hiện tại nhắm mắt. Đồng đội và lịch sử kỹ năng chỉ xuất hiện trong thẻ bí mật khi mở. Trong Spy, **Lưu gợi ý** tự chuyển sang người nói tiếp theo. Thao tác xác nhận vẫn do bạn quyết định. Kết thúc ván, có thể bấm ván mới để tiếp tục; **Ctrl+C** trong terminal để đóng bàn test. Đóng cửa sổ quản trò cũng kết thúc phiên chạy.

Lệnh thủ công `npm.cmd run test:multiplayer -- --grep werewolf` cũng điền sẵn bộ vai **3 Sói thường, 1 Bảo vệ, 1 Tiên tri, 1 Thợ săn, 1 Phù thủy, 1 Thằng khờ, 1 Bán sói, 1 Dân làng**. Quản trò có thể chỉnh lại trước khi bấm bắt đầu; script không tự bắt đầu ván trong chế độ thủ công.

Chạy tự động và quan sát từng thao tác trên giao diện:

```powershell
npm.cmd run test:multiplayer:auto -- --grep spy
npm.cmd run test:multiplayer:auto -- --grep werewolf
```

Bỏ `-- --grep ...` để chạy lần lượt cả hai game ở chế độ tự động. Mặc định nghỉ 1,2 giây trước mỗi thao tác; đặt `$env:TABLE_DELAY_MS='2500'` để xem chậm hơn. Chế độ tự động dùng thông tin quản trò để chọn mục tiêu và kết thúc ván ngắn; Kẻ Trắng cố ý đoán sai để kiểm tra luồng tiếp tục. Đây là kịch bản kiểm tra giao diện, không phải bot chơi theo suy luận. Cấu hình này riêng với bộ test thường, không mở nhiều cửa sổ khi chạy `npm run test:e2e`.

Chạy kiểm tra nhanh không mở cửa sổ: đặt `$env:TABLE_HEADLESS='1'` và `$env:TABLE_DELAY_MS='0'` trước lệnh tự động; xóa hai biến bằng `Remove-Item Env:TABLE_HEADLESS,Env:TABLE_DELAY_MS` khi muốn xem lại. Việc đưa cửa sổ lên trước phụ thuộc chính sách focus của Windows; mô phỏng điện thoại vẫn cần bổ sung kiểm tra trên thiết bị thật.

**Xem chậm một ván Bingo với 5 người chơi và 1 quản trò**

Để tự chơi từng lượt, chạy `npm run test:bingo:manual`. Lệnh tạo phòng, cho đủ 5 người vào và đưa cửa sổ quản trò lên trước. Bạn tự lập đề, chia thẻ và chuyển cửa sổ để thao tác cho từng người. Đóng cửa sổ quản trò hoặc nhấn Ctrl+C trong terminal khi kiểm tra xong.

```powershell
npm.cmd run test:bingo:slow
```

Playwright mở trình duyệt, lần lượt hiển thị 5 thẻ riêng và chạy đến lúc quản trò xác nhận người thắng. Mặc định mỗi điểm dừng kéo dài 2,5 giây và bảng giải mã cuối ván giữ 10 giây. Đặt `$env:TABLE_DELAY_MS='5000'` trước khi chạy để tăng các khoảng này lên 5 và 20 giây. Mỗi lần chạy lưu một tệp `trace.zip` trong `test-results-multiplayer` để xem lại.

### Kiểm tra bản đã triển khai

1. Mở `/api/health`, phải nhận `ok: true`.
2. Chọn Ma Sói → Chế độ nhiều người chơi → Tạo phòng, mời ít nhất 4 người bằng thiết bị/profile khác nhau.
3. Chia vai; người chơi không thấy vai người khác, quản trò thấy đủ.
4. Đóng tab quản trò, xác nhận ván dừng; mở lại và bấm Tiếp tục.
5. Ngắt mạng người chơi, chuyển giai đoạn, kết nối lại, kiểm tra lượt hiện tại.
6. Khôi phục trên profile khác; phiên cũ phải hết hiệu lực.
7. Cài PWA trên Android/iPhone, thử offline phần Tiện ích. Cài đặt/khóa màn hình cần kiểm tra trên điện thoại thật; Chromium desktop không thay thế bước này.

Pages trả 503: kiểm tra binding `ROOM_API` trỏ đúng Worker đã deploy rồi deploy lại Pages. Không vào được phòng: kiểm tra mạng, mã phòng, phiên/mã khôi phục và quota Free. Không xóa `.wrangler/state` nếu cần giữ phòng local; dữ liệu local không được upload khi deploy.

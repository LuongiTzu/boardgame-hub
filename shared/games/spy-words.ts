export const wordTopics={food:'Ăn uống',daily:'Đời sống',travel:'Đi chơi & du lịch',work:'Học tập & công việc',fun:'Giải trí & công nghệ',social:'Tình bạn & tình yêu'} as const;
export const wordLevels={easy:'Dễ',medium:'Trung bình',hard:'Khó',funny:'Siêu hài hước'} as const;
export type WordTopic=keyof typeof wordTopics;
export type WordLevel=keyof typeof wordLevels;
export type SpyWordPair={id:string;first:string;second:string;topic:WordTopic;level:WordLevel;common:string;difference:string;source:'built-in'|'custom'|'gemini'};
type Row=[WordTopic,WordLevel,string,string,string,string];
const rows:Row[]=[
  ['food','easy','Phở','Bún bò','Món nước có thịt, rau thơm, thường ăn nóng.','Loại sợi và cách nêm nước dùng khác nhau.'],
  ['food','easy','Kem','Sữa chua','Món ngọt từ sữa, thường ăn lạnh.','Kem đông cứng; sữa chua có vị chua do lên men.'],
  ['food','medium','Cà phê','Trà sữa','Đồ uống quen thuộc khi hẹn bạn, có thể thêm sữa và đá.','Một bên nổi bật vị cà phê; bên kia có nền trà, thường có topping.'],
  ['food','medium','Bánh cuốn','Bánh ướt','Bánh mỏng từ bột gạo, thường ăn cùng nước mắm.','Bánh cuốn thường có nhân; bánh ướt thường không cuộn nhân.'],
  ['food','hard','Nước mắm','Nước tương','Gia vị mặn dùng chấm hoặc nêm món ăn.','Nguyên liệu và hương vị lên men khác nhau.'],
  ['food','hard','Rang','Nướng','Làm chín bằng nhiệt, tạo mùi thơm và màu vàng.','Rang thường đảo trong dụng cụ; nướng thường dùng lửa hoặc lò.'],
  ['food','funny','Ăn chực','Ăn ké','Được ăn nhờ phần hoặc bữa của người khác.','Ăn chực nhấn mạnh chờ được mời; ăn ké nhấn mạnh nhập phần đang có.'],
  ['food','funny','Ăn kiêng','Ăn vụng','Đều liên quan đến việc kiểm soát món ăn và dễ phải giấu người khác.','Một bên theo kế hoạch hạn chế ăn; bên kia ăn lén.'],
  ['daily','easy','Quạt','Máy lạnh','Thiết bị giúp mát trong ngày nóng.','Quạt tạo gió; máy lạnh làm giảm nhiệt độ không khí.'],
  ['daily','easy','Bút chì','Bút bi','Dụng cụ viết, cầm bằng tay.','Một bên dùng ruột chì dễ tẩy; bên kia dùng mực.'],
  ['daily','medium','Kem đánh răng','Sữa rửa mặt','Sản phẩm làm sạch, thường có bọt và đặt trong nhà tắm.','Vị trí sử dụng là răng hoặc da mặt.'],
  ['daily','medium','Đèn pin','Nến','Nguồn sáng nhỏ dùng khi thiếu điện.','Một bên dùng điện; bên kia cháy bằng sáp và bấc.'],
  ['daily','hard','Tiết kiệm','Keo kiệt','Đều hạn chế chi tiền.','Tiết kiệm là cân nhắc hợp lý; keo kiệt là ngại chi cả khi cần.'],
  ['daily','hard','Gọn gàng','Tối giản','Không gian ít bừa bộn, dễ nhìn.','Gọn gàng nói về sắp xếp; tối giản nói về giảm số đồ và chi tiết.'],
  ['daily','funny','Giả vờ ngủ','Giả vờ bận','Đóng vai để tránh tương tác hoặc một việc được nhờ.','Một bên im lặng nhắm mắt; bên kia tỏ ra có việc.'],
  ['daily','funny','Dậy sớm','Thức trắng','Đều có thể xuất hiện lúc bình minh với gương mặt mệt mỏi.','Một bên vừa ngủ dậy; bên kia chưa ngủ.'],
  ['travel','easy','Biển','Hồ bơi','Nơi có nước để bơi và vui chơi.','Một bên tự nhiên có sóng và nước mặn; bên kia thường nhân tạo.'],
  ['travel','easy','Vali','Ba lô','Đựng hành lý khi di chuyển.','Một bên thường kéo bằng bánh xe; bên kia đeo trên lưng.'],
  ['travel','medium','Khách sạn','Homestay','Chỗ lưu trú khi đi xa, cần đặt phòng.','Khách sạn thiên về dịch vụ phòng; homestay thường gắn với không gian sống của chủ nhà.'],
  ['travel','medium','Cắm trại','Dã ngoại','Đi chơi ngoài trời với đồ ăn và bạn bè.','Cắm trại có dựng trại, có thể qua đêm; dã ngoại không nhất thiết có trại.'],
  ['travel','hard','Lạc đường','Đi đường vòng','Đều khiến quãng đường dài hơn dự kiến.','Một bên mất phương hướng; bên kia vẫn biết lộ trình.'],
  ['travel','hard','Phượt','Du lịch tự túc','Tự lên kế hoạch và khám phá nơi mới.','Phượt nhấn mạnh hành trình, trải nghiệm đường đi; tự túc là cách tổ chức chuyến đi.'],
  ['travel','funny','Đi chữa lành','Đi trốn việc','Rời nhịp sống thường ngày để nghỉ ngơi và giảm áp lực.','Một bên ưu tiên hồi phục tinh thần; bên kia né trách nhiệm công việc.'],
  ['travel','funny','Lạc đoàn','Bị bỏ quên','Không còn ở cùng nhóm trong chuyến đi.','Một bên tự tách hoặc mất dấu; bên kia do nhóm không nhớ đưa theo.'],
  ['work','easy','Giáo viên','Gia sư','Đều dạy kiến thức và hướng dẫn người học.','Một bên thường dạy lớp ở trường; bên kia thường dạy riêng hoặc nhóm nhỏ.'],
  ['work','easy','Bài tập','Bài kiểm tra','Nhiệm vụ học tập có câu hỏi cần giải.','Một bên chủ yếu luyện tập; bên kia đánh giá kết quả.'],
  ['work','medium','Họp nhóm','Thuyết trình','Nhiều người trao đổi thông tin về một chủ đề.','Họp nhóm thiên về trao đổi hai chiều; thuyết trình có người trình bày chính.'],
  ['work','medium','Thực tập','Thử việc','Giai đoạn mới vào môi trường làm việc và được đánh giá.','Thực tập chú trọng học nghề; thử việc kiểm tra mức phù hợp để tuyển chính thức.'],
  ['work','hard','Kinh nghiệm','Kỹ năng','Đều giúp hoàn thành công việc tốt hơn.','Kinh nghiệm đến từ từng trải; kỹ năng là khả năng thực hiện một việc.'],
  ['work','hard','Lương','Thưởng','Khoản tiền nhận từ công việc.','Lương là khoản trả định kỳ; thưởng gắn với thành tích hoặc dịp cụ thể.'],
  ['work','funny','Chạy deadline','Chạy sếp','Đều tạo cảm giác vội vã, căng thẳng nơi làm việc.','Một bên cố hoàn thành trước hạn; bên kia né gặp cấp trên.'],
  ['work','funny','Họp online','Ngủ online','Đều có thể ngồi trước máy, tắt camera và im lặng.','Một bên đang tham gia cuộc họp; bên kia ngủ khi vẫn kết nối.'],
  ['fun','easy','Bóng đá','Bóng rổ','Môn thể thao đồng đội dùng bóng để ghi điểm.','Một bên chủ yếu dùng chân; bên kia dùng tay và ném vào rổ.'],
  ['fun','easy','Phim','Kịch','Có nhân vật, cốt truyện và diễn viên.','Một bên được ghi hình; bên kia thường diễn trực tiếp trên sân khấu.'],
  ['fun','medium','Podcast','Radio','Nội dung âm thanh để nghe khi làm việc khác.','Podcast thường chọn tập theo nhu cầu; radio thường phát theo lịch.'],
  ['fun','medium','Livestream','Video quay sẵn','Nội dung có hình và tiếng được chia sẻ cho người xem.','Một bên diễn ra trực tiếp; bên kia có thể chỉnh sửa trước khi đăng.'],
  ['fun','hard','Lag','Mất mạng','Làm trải nghiệm chơi game hoặc gọi điện bị gián đoạn.','Lag là độ trễ; mất mạng là ngắt kết nối.'],
  ['fun','hard','Sao lưu','Đồng bộ','Giúp dữ liệu tồn tại ở nhiều nơi.','Sao lưu giữ bản để khôi phục; đồng bộ giữ các nơi cập nhật giống nhau.'],
  ['fun','funny','Gánh team','Báo team','Đều khiến cả đội nhớ mặt một người sau trận.','Một bên cứu kết quả; bên kia làm đồng đội thêm khó khăn.'],
  ['fun','funny','Tắt mic','Quên bật mic','Người khác không nghe được dù đang trong cuộc gọi.','Một bên có chủ ý; bên kia tưởng mình đã được nghe.'],
  ['social','easy','Bạn thân','Đồng nghiệp','Người thường gặp, trò chuyện và chia sẻ chuyện hằng ngày.','Một bên gắn bó tình cảm; bên kia gắn với nơi làm việc.'],
  ['social','easy','Sinh nhật','Đám cưới','Dịp ăn mừng có khách mời và quà tặng.','Một bên kỷ niệm ngày sinh; bên kia đánh dấu việc kết hôn.'],
  ['social','medium','Hẹn hò','Phỏng vấn','Buổi gặp để tìm hiểu và đánh giá mức phù hợp.','Một bên tìm quan hệ tình cảm; bên kia thường tìm ứng viên công việc.'],
  ['social','medium','Người yêu cũ','Người yêu mới','Người từng hoặc đang có quan hệ tình cảm với mình.','Một bên đã kết thúc; bên kia là mối quan hệ hiện tại mới bắt đầu.'],
  ['social','hard','Quan tâm','Kiểm soát','Có thể biểu hiện bằng hỏi han, theo dõi sinh hoạt của người khác.','Quan tâm tôn trọng lựa chọn; kiểm soát muốn chi phối lựa chọn.'],
  ['social','hard','Cô đơn','Độc thân','Thường được nhắc khi nói về đời sống tình cảm.','Cô đơn là cảm xúc; độc thân là tình trạng quan hệ.'],
  ['social','funny','Thả thính','Rải CV','Chủ động gửi tín hiệu để tìm người hoặc nơi phù hợp.','Một bên tìm tình cảm; bên kia tìm việc làm.'],
  ['social','funny','Bị bơ','Bị seen','Chờ phản hồi mà không được đáp lại.','Bị bơ là bị phớt lờ nói chung; bị seen biết rõ tin đã được đọc.'],
];
export const builtInSpyWords:SpyWordPair[]=rows.map(([topic,level,first,second,common,difference],index)=>({id:`builtin-${index+1}`,topic,level,first,second,common,difference,source:'built-in'}));
export const normalizeSpyWord=(value:string)=>value.normalize('NFC').trim().replace(/\s+/g,' ').toLocaleLowerCase('vi');
export const pairSignature=(pair:Pick<SpyWordPair,'first'|'second'>)=>[normalizeSpyWord(pair.first),normalizeSpyWord(pair.second)].sort().join('\u0000');
export function validWordPair(value:unknown):value is SpyWordPair {
  if(!value||typeof value!=='object')return false;const p=value as SpyWordPair;
  return typeof p.id==='string'&&p.id.length>0&&p.id.length<=100&&Object.hasOwn(wordTopics,p.topic)&&Object.hasOwn(wordLevels,p.level)
    &&[p.first,p.second].every(word=>typeof word==='string'&&word.trim().length>0&&word.length<=80)
    &&normalizeSpyWord(p.first)!==normalizeSpyWord(p.second)
    &&[p.common,p.difference].every(text=>typeof text==='string'&&text.length<=300)
    &&['built-in','custom','gemini'].includes(p.source);
}
export function filterSpyWords(pairs:SpyWordPair[],topic:WordTopic|'all'='all',level:WordLevel|'all'='all',query='') {
  const search=normalizeSpyWord(query);return pairs.filter(p=>(topic==='all'||p.topic===topic)&&(level==='all'||p.level===level)&&(!search||normalizeSpyWord(`${p.first} ${p.second}`).includes(search)));
}
export function mergeSpyWords(existing:SpyWordPair[],incoming:SpyWordPair[]):SpyWordPair[] {
  const signatures=new Set(existing.map(pairSignature));const out=[...existing];
  for(const pair of incoming){if(!validWordPair(pair)||signatures.has(pairSignature(pair)))continue;signatures.add(pairSignature(pair));out.push(pair);}
  return out;
}

import { wordTopics, wordLevels, validWordPair, mergeSpyWords, type SpyWordPair, type WordTopic, type WordLevel } from '../shared/games/spy-words';

export class SpyAIError extends Error {constructor(message:string,public status=400){super(message);}}
export const defaultGeminiModel='gemini-3.5-flash-lite';
export type GeminiEnv = { GEMINI_API_KEY?: string; GEMINI_MODEL?: string };
export async function generateProjectSpyWords(input:Record<string,unknown>,env:GeminiEnv,fetcher:typeof fetch=fetch):Promise<SpyWordPair[]> {
  const key=env.GEMINI_API_KEY?.trim();
  if(!key)throw new SpyAIError('Tính năng tạo từ chưa được cấu hình trên máy chủ.',503);
  return generateSpyWords({topic:input.topic,level:input.level,count:input.count,extra:input.extra,
    model:env.GEMINI_MODEL?.trim()||defaultGeminiModel},key,fetcher);
}
export async function generateSpyWords(input:Record<string,unknown>,key:string,fetcher:typeof fetch=fetch):Promise<SpyWordPair[]> {
  if(!key||key.length>512||/\s/.test(key))throw new SpyAIError('Nhập Gemini API key hợp lệ.');
  const requestedTopic=input.topic, requestedLevel=input.level;
  const topic=Object.hasOwn(wordTopics,requestedTopic as string)?requestedTopic as WordTopic:'daily';
  const level=Object.hasOwn(wordLevels,requestedLevel as string)?requestedLevel as WordLevel:'medium';
  const count=input.count??5,model=input.model??defaultGeminiModel;
  if(requestedTopic!=='all'&&!Object.hasOwn(wordTopics,requestedTopic as string))throw new SpyAIError('Chủ đề không hợp lệ.');
  if(requestedLevel!=='all'&&!Object.hasOwn(wordLevels,requestedLevel as string))throw new SpyAIError('Mức độ không hợp lệ.');
  if(typeof count!=='number'||!Number.isInteger(count)||count<1||count>10)throw new SpyAIError('Mỗi lần tạo từ 1 đến 10 cặp.');
  if(typeof model!=='string'||!/^gemini-[a-zA-Z0-9._-]{1,80}$/.test(model))throw new SpyAIError('Tên model Gemini không hợp lệ.');
  const extra=typeof input.extra==='string'?input.extra.trim():'';
  if(!extra||extra.length>300)throw new SpyAIError('Nhập mô tả chủ đề từ 1 đến 300 ký tự.');
  const prompt=`Tạo ${count} cặp từ tiếng Việt cho trò Ai là gián điệp (Undercover).
Chủ đề chính do người dùng mô tả: ${JSON.stringify(extra)}. Danh mục tham khảo: ${requestedTopic==='all'?'bất kỳ':wordTopics[topic]}. Mức độ/phong cách: ${requestedLevel==='all'?'linh hoạt':wordLevels[level]}.
Nguyên tắc bắt buộc: hai từ có những đặc điểm chung cụ thể để Gián điệp trà trộn khi mô tả, nhưng có khác biệt đủ rõ để suy luận. Không dùng hai từ đồng nghĩa, bản dịch, hai cách viết của cùng một thứ, hoặc chỉ giống vần mà khác hẳn nghĩa.
Dễ: vật quen thuộc, khác biệt trực quan. Trung bình: chung cách dùng hoặc hoàn cảnh, cần mô tả tinh tế. Khó: gần nhau về bản chất, có khác biệt giải thích được. Siêu hài hước: tình huống đời thường vui, bất ngờ, vẫn có điểm chung thực tế.
Mỗi từ/cụm từ tối đa 80 ký tự. Mỗi cặp ghi common (điểm chung) và difference (khác biệt), mỗi phần 1 câu ngắn, tối đa 300 ký tự. Các cặp không trùng nhau, kể cả đảo thứ tự. Không HTML, không Markdown.
Ưu tiên bám sát chủ đề chính trên, tạo các cặp đa dạng, có liên hệ thực tế.`;
  const schema={type:'object',properties:{pairs:{type:'array',items:{type:'object',properties:{first:{type:'string'},second:{type:'string'},common:{type:'string'},difference:{type:'string'}},required:['first','second','common','difference'],additionalProperties:false}}},required:['pairs'],additionalProperties:false};
  const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),45_000);
  try {
    const response=await fetcher(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,{
      method:'POST',headers:{'Content-Type':'application/json','x-goog-api-key':key},signal:controller.signal,
      body:JSON.stringify({contents:[{role:'user',parts:[{text:prompt}]}],generationConfig:{responseMimeType:'application/json',responseJsonSchema:schema,maxOutputTokens:4096}}),
    });
    // Do not relay upstream error bodies: they can contain credentials or request details.
    if(!response.ok){
      await response.body?.cancel();
      if(response.status===401||response.status===403)throw new SpyAIError('Dịch vụ tạo từ chưa được cấp quyền truy cập. Hãy báo chủ dự án kiểm tra cấu hình.',502);
      if(response.status===429)throw new SpyAIError('Gemini đã hết quota hoặc đang giới hạn tốc độ. Thử lại sau hoặc dùng kho từ có sẵn.',429);
      if(response.status===404)throw new SpyAIError('Model tạo từ chưa khả dụng. Hãy báo chủ dự án kiểm tra cấu hình.',502);
      if(response.status===400)throw new SpyAIError('Dịch vụ tạo từ chưa chấp nhận yêu cầu. Hãy thử lại với chủ đề khác.',502);
      throw new SpyAIError('Gemini đang lỗi. Bạn vẫn có thể dùng kho từ hoặc tự nhập.',502);
    }
    const reader=response.body?.getReader();if(!reader)throw new SpyAIError('Gemini không trả về nội dung.',502);
    let size=0;const chunks:Uint8Array[]=[];
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>100_000){await reader.cancel();throw new SpyAIError('Kết quả Gemini quá dài. Hãy giảm số cặp.',502);}chunks.push(value);}
    const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
    const data=JSON.parse(new TextDecoder().decode(bytes)) as {candidates?:{content?:{parts?:{text?:string;thought?:boolean}[]};finishReason?:string}[]};
    const candidate=data.candidates?.[0];
    if(candidate?.finishReason&&candidate.finishReason!=='STOP')throw new SpyAIError('Gemini chưa hoàn tất bộ từ. Thử lại với ít cặp hơn.',502);
    const text=candidate?.content?.parts?.filter(p=>!p.thought).map(p=>p.text??'').join('')??'';
    const parsed=JSON.parse(text) as {pairs?:unknown};
    if(!Array.isArray(parsed.pairs))throw new SpyAIError('Gemini trả về bộ từ chưa đúng định dạng.',502);
    const pairs=parsed.pairs.slice(0,count).map(value=>{
      const p=value as Record<string,unknown>;return {id:crypto.randomUUID(),first:p?.first,second:p?.second,common:p?.common,difference:p?.difference,topic,level,source:'gemini'};
    }).filter(validWordPair).filter(p=>p.common.trim()&&p.difference.trim());
    const unique=mergeSpyWords([],pairs);
    if(!unique.length)throw new SpyAIError('Chưa có cặp từ hợp lệ. Hãy thử chủ đề khác.',502);
    return unique;
  }catch(error){
    if(error instanceof SpyAIError)throw error;
    throw new SpyAIError(controller.signal.aborted?'Gemini phản hồi quá lâu. Thử lại với ít cặp hơn.':'Chưa nhận được bộ từ hợp lệ từ Gemini. Hãy thử lại.',502);
  }finally{clearTimeout(timeout);}
}

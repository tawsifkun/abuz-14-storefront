import {AppError,sha} from './database.mjs';

// Official v4 REST endpoints: https://developer.sslcommerz.com/doc/v4/index.html
const bases={sandbox:'https://sandbox.sslcommerz.com',live:'https://securepay.sslcommerz.com'};
export class GatewayError extends AppError {
 constructor(code,retryable=true){super(retryable?'Payment verification is temporarily unavailable. Please check the order again shortly.':'The payment could not be verified. Please contact the shop.',retryable?503:422);this.code=code;this.retryable=retryable}
}
export function minorAmount(value){
 const s=String(value??'');
 if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(s))throw new GatewayError('INVALID_AMOUNT',false);
 const [whole,fraction='']=s.split('.'),minor=Number(whole)*100+Number(fraction.padEnd(2,'0'));
 if(!Number.isSafeInteger(minor))throw new GatewayError('INVALID_AMOUNT',false);return minor;
}
export const decimal=minor=>(minor/100).toFixed(2);
export function gatewayConfig(env=process.env){
 const mode=env.SSLCOMMERZ_MODE||'sandbox';
 let origin='';try{const url=new URL(env.SSLCOMMERZ_PUBLIC_ORIGIN||'');if(url.protocol==='https:'&&!url.username&&!url.password&&url.pathname==='/'&&!url.search&&!url.hash)origin=url.origin}catch{}
 const storeId=env.SSLCOMMERZ_STORE_ID||'',password=env.SSLCOMMERZ_STORE_PASSWORD||'';
 const approved=mode!=='live'||(env.SSLCOMMERZ_LIVE_APPROVED==='true'&&env.NODE_ENV==='production'&&env.ABUZ14_ORIGIN===origin);
 const configured=!!(bases[mode]&&origin&&storeId&&password&&approved);
 return {mode,base:bases[mode],origin,storeId,password,storeHash:sha(storeId),configured,
  enabled:configured&&env.SSLCOMMERZ_ENABLED==='true',refunds:configured&&env.SSLCOMMERZ_REFUNDS_ENABLED==='true'};
}
export function createGateway(config,transport=fetch){
 function ready(){if(!config.configured)throw new AppError('Online payments are not configured yet',503)}
 async function request(endpoint,params,post=false){
  ready();
  const data=new URLSearchParams({...params,store_id:config.storeId,store_passwd:config.password,format:'json'});
  const url=config.base+endpoint+(post?'':'?'+data);
  try{
   const response=await transport(url,{method:post?'POST':'GET',redirect:'error',signal:AbortSignal.timeout(12000),
    headers:post?{'Content-Type':'application/x-www-form-urlencoded'}:{},...(post?{body:data.toString()}:{})});
   if(!response.ok)throw new GatewayError('GATEWAY_HTTP');
   // Never log the URL, response body, bank/card fields, or an underlying fetch error.
   let body='',size=0;
   for await(const chunk of response.body){size+=chunk.length;if(size>1024*1024)throw new GatewayError('GATEWAY_RESPONSE_SIZE');body+=Buffer.from(chunk).toString('utf8')}
   const json=JSON.parse(body);
   if(!json||typeof json!=='object'||Array.isArray(json))throw new GatewayError('GATEWAY_RESPONSE');
   return json;
  }catch(error){if(error instanceof GatewayError)throw error;throw new GatewayError('GATEWAY_UNREACHABLE')}
 }
 return {
  session:params=>request('/gwprocess/v4/api.php',params,true),
  validate:val_id=>request('/validator/api/validationserverAPI.php',{val_id,v:'1'}),
  query:tran_id=>request('/validator/api/merchantTransIDvalidationAPI.php',{tran_id,v:'1'}),
  refund:params=>request('/validator/api/merchantTransIDvalidationAPI.php',{...params,v:'1'}),
  refundStatus:refund_ref_id=>request('/validator/api/merchantTransIDvalidationAPI.php',{refund_ref_id,v:'1'}),
 };
}
export function checkoutURL(value,config){
 try{const u=new URL(value);if(u.origin!==config.base||u.username||u.password||u.hash)throw Error();return u.href}catch{throw new GatewayError('UNSAFE_CHECKOUT_URL')}
}

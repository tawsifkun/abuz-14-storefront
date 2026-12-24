// Challenges appear only when the backend requests one for a sensitive submission.
(() => {
 const original=window.fetch.bind(window);
 function honey(){for(const form of document.querySelectorAll('.checkout-form,#adminLogin,form[data-contact]'))if(!form.querySelector('[data-honeypot]')){const wrap=document.createElement('div');wrap.dataset.honeypot='true';wrap.style.cssText='position:absolute;left:-10000px;width:1px;height:1px;overflow:hidden';wrap.setAttribute('aria-hidden','true');wrap.innerHTML='<label>Leave this field empty<input class="bot-website" name="website" tabindex="-1" autocomplete="off"></label>';form.append(wrap)}}
 honey();const adminAuth=document.querySelector('#adminAuth');if(adminAuth)new MutationObserver(honey).observe(adminAuth,{childList:true,subtree:true});
 let loading;
 function load(){if(window.turnstile)return Promise.resolve();if(!loading)loading=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';script.onload=resolve;script.onerror=()=>{loading=null;script.remove();reject(Error('Security check unavailable. Please retry shortly.'))};document.head.append(script)});return loading}
 async function challenge(config){await load();return new Promise((resolve,reject)=>{
  const dialog=document.createElement('dialog');dialog.style.cssText='max-width:380px;border:1px solid #eadfe2;border-radius:14px;padding:24px;background:#fffaf5;color:#651b40';dialog.innerHTML='<h2>Quick security check</h2><p>Please verify your submission to continue.</p><div></div><button type="button" class="outline">Cancel</button>';document.body.append(dialog);dialog.showModal();let widget;
  const close=()=>{if(widget!==undefined)window.turnstile.remove(widget);dialog.close();dialog.remove()};
  dialog.querySelector('button').onclick=()=>{close();reject(Error('Security check cancelled. Your details are saved.'))};dialog.oncancel=ev=>{ev.preventDefault();dialog.querySelector('button').click()};
  widget=window.turnstile.render(dialog.querySelector('div'),{sitekey:config.sitekey,action:config.action,size:'flexible',callback:token=>{close();resolve(token)},'error-callback':()=>{close();reject(Error('Security check failed. Please retry.'))},'expired-callback':()=>{close();reject(Error('Security check expired. Please retry.'))}});
 })}
 window.fetch=async function(url,options={}){
  if(typeof url!=='string'||!['/api/orders','/api/auth/login','/api/contact'].includes(url)||options.method!=='POST')return original(url,options);
  const input=JSON.parse(options.body||'{}');input.website=[...document.querySelectorAll('.bot-website')].map(x=>x.value).find(Boolean)||'';
  let response=await original(url,{...options,body:JSON.stringify(input)});
  if(response.status===403){const data=await response.clone().json();if(data.challenge){input.turnstileToken=await challenge(data.challenge);response=await original(url,{...options,body:JSON.stringify(input)})}}
  return response;
 };
})();

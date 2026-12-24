// Only public configuration and private order receipts reach this file. No gateway credentials.
(() => {
 const e=escapeHtml,api=shopApi,select=document.querySelector('#paymentMethod');
 const fields=document.createElement('fieldset');fields.id='onlinePaymentFields';fields.hidden=true;
 fields.innerHTML='<legend>Payment receipt & delivery</legend><label>Delivery city<input id="customerCity" autocomplete="address-level2" maxlength="50" required></label><label>Postcode<input id="customerPostcode" inputmode="numeric" autocomplete="postal-code" pattern="[0-9]{4}" maxlength="4" required></label>';
 select.parentElement.after(fields);
 const note=document.createElement('p');note.className='status';note.setAttribute('aria-live','polite');fields.after(note);
 let configuration={enabled:false,mode:'sandbox'},timer=null;
 const receipt=id=>{try{return JSON.parse(shopStorage.getItem('abuz14-receipts')||'[]').find(x=>x.id===id)}catch{return null}};
 function paymentKey(id,fresh=false){
  const key='abuz14-payment-request-'+id;let value=shopStorage.getItem(key);
  if(fresh||!value){value=crypto.randomUUID();shopStorage.setItem(key,value)}return value;
 }
 select.onchange=()=>{
  const online=select.value==='sslcommerz';fields.hidden=!online;
  for(const control of fields.querySelectorAll('input'))control.disabled=!online;document.querySelector('#customerEmail').required=online;
  drawer.querySelector('.btn').textContent=online?'Continue to secure payment':'Save order request';
  const help=drawer.querySelector('#checkoutSummary + .status');if(help)help.hidden=online;
  drawer.querySelector('.checkout-notice').textContent=online?'Your order total is checked by the shop server. You enter payment details only on SSLCOMMERZ.':'This site saves your order request for the shop. Payment must be arranged directly.';
  note.textContent=online?(configuration.mode==='sandbox'?'Sandbox checkout — test payments only. No real money should be sent.':'Pay securely with Visa, Mastercard, bKash or another method available on SSLCOMMERZ.'):'';
 };
 api('/api/payments/config').then(data=>{
  configuration=data;const option=new Option(data.enabled?'Visa / Mastercard / bKash — SSLCOMMERZ':'Online payment — not available yet','sslcommerz');option.disabled=!data.enabled;select.add(option);select.onchange();
 }).catch(()=>select.onchange());
 function panel(html){
  document.querySelector('main').hidden=true;document.querySelector('.hero').hidden=true;
  const page=document.querySelector('#detailpage');page.hidden=false;page.innerHTML='<section class="payment-receipt">'+html+'</section>';
 }
 const css=document.createElement('style');css.textContent='.payment-receipt{max-width:760px;margin:44px auto;padding:28px;background:#fffaf5;border:1px solid #eadfe2;border-radius:16px;animation:content-in .22s ease-out}.payment-receipt h1{font:36px Georgia;color:#651b40}.payment-receipt .actions{display:flex;flex-wrap:wrap;gap:12px;margin:24px 0}.payment-receipt dl{display:grid;grid-template-columns:1fr 1fr;gap:14px}.payment-receipt dd{margin:0;text-align:right}.gateway-controls{border-top:1px solid #eadfe2;margin-top:16px;padding-top:16px}.gateway-controls form{margin-top:14px}#onlinePaymentFields{border:1px solid #eadfe2;border-radius:8px;margin:15px 0;padding:12px}.payment-receipt [role=status]{min-height:1.5em}.payment-checking{display:inline-block;width:13px;height:13px;border:2px solid #b44d72;border-right-color:transparent;border-radius:50%;vertical-align:-2px;margin-right:8px;animation:spin .7s linear infinite}@media(max-width:600px){.payment-receipt{margin:20px 12px;padding:22px}.payment-receipt h1{font-size:30px}}@media(prefers-reduced-motion:reduce){.payment-checking{animation:none}}';document.head.append(css);
 const states={
  unpaid:['Ready for payment','Your order has been saved. Continue to SSLCOMMERZ to pay.'],
  pending:['Checking your payment','Payment is not confirmed yet. If you have already paid, wait for verification. You do not need to pay again.'],
  paid:['Payment verified','SSLCOMMERZ has confirmed your payment. Delivery status is shown separately below.'],
  failed:['Payment was not completed','The gateway confirmed that the payment failed. You can try payment again for this same order.'],
  cancelled:['Payment cancelled','The gateway confirmed cancellation. You can continue payment for this same order when you are ready.'],
  refunded:['Payment refunded','The gateway has confirmed the refund. Your delivery status is shown separately.'],
  'review-required':['Payment under review','The shop needs to check this payment before preparing your order. Please do not pay again.']
 };
 async function showReceipt(id,poll=0){
  clearTimeout(timer);const saved=receipt(id);
  if(!saved){panel('<h1>Open your private order receipt</h1><p>Please use the same browser you used at checkout, or contact the shop with your order reference. This link alone cannot show customer or payment details.</p><a class="btn" href="#home">Back to the shop</a>');return}
  try{
   const order=await api('/api/orders/'+id,{headers:{'X-Order-Token':saved.token}});
   if(location.hash!=='#payment/'+id)return;
   const [title,description]=states[order.paymentStatus]||states.pending;
   panel((order.paymentMode==='sandbox'?'<p class="status">Sandbox test order — no live payment</p>':'')+'<p class="eyebrow">YOUR ORDER · '+e(id.slice(0,8))+'</p><h1>'+e(title)+'</h1><p role="status">'+(['pending','review-required'].includes(order.paymentStatus)?'<span class="payment-checking" aria-hidden="true"></span>':'')+e(description)+'</p><dl><dt>Order total</dt><dd>'+taka(order.total)+'</dd><dt>Payment</dt><dd>'+e(order.paymentStatus.replaceAll('-',' '))+'</dd><dt>Delivery</dt><dd>'+e(order.deliveryStatus.replaceAll('-',' '))+'</dd>'+(order.refunded?'<dt>Refund confirmed</dt><dd>'+taka(order.refunded)+'</dd>':'')+'</dl><div>'+order.lines.map(l=>'<p>'+e(l.name)+' × '+l.qty+' — '+taka(l.total)+'</p>').join('')+'</div><div class="actions"><button class="outline" id="checkPayment">Check status</button><button class="btn" id="resumePayment">Continue payment</button><a class="outline" href="#shop">Browse gifts</a></div><p class="status">Keep this browser to access your private receipt.</p>');
   const resume=document.querySelector('#resumePayment');
   resume.hidden=order.paymentMethod!=='sslcommerz'||order.status==='cancelled'||!['unpaid','pending','failed','cancelled'].includes(order.paymentStatus);
   resume.textContent=['failed','cancelled'].includes(order.paymentStatus)?'Try payment again':'Continue payment';
   resume.onclick=()=>window.startHostedPayment(id,['failed','cancelled'].includes(order.paymentStatus));
   document.querySelector('#checkPayment').onclick=async ev=>{
    ev.target.disabled=true;ev.target.setAttribute('aria-busy','true');ev.target.textContent='Checking…';
    try{if(order.paymentMethod==='sslcommerz')await api('/api/orders/'+id+'/payment-check',{method:'POST',headers:{'X-Order-Token':saved.token},body:'{}'});await showReceipt(id)}catch(error){toast(error.message,true);await showReceipt(id)}
   };
   if(order.paymentStatus==='pending'&&poll<20)timer=setTimeout(()=>showReceipt(id,poll+1),5000);
  }catch(error){panel('<h1>We couldn’t load your order</h1><p>'+e(error.message)+'</p><button class="btn" id="receiptRetry">Try again</button>');document.querySelector('#receiptRetry').onclick=()=>showReceipt(id)}
 }
 window.startHostedPayment=async function(id,fresh=false){
  const saved=receipt(id);if(!saved)return;
   const button=document.querySelector('#resumePayment');if(button){button.disabled=true;button.setAttribute('aria-busy','true');button.textContent='Opening secure checkout…'}
  try{
   const result=await api('/api/orders/'+id+'/payment-session',{method:'POST',headers:{'X-Order-Token':saved.token,'Idempotency-Key':paymentKey(id,fresh)},body:'{}'});
   if(result.gatewayUrl){location.assign(result.gatewayUrl);return}
   await showReceipt(id);toast('The payment is being checked. Please use this receipt rather than placing another order.');
  }catch(error){await showReceipt(id);toast(error.message,true)}
 };
  const oldRoute=window.route;
  window.route=function(){const match=location.hash.match(/^#payment\/([\w-]+)$/);if(match){panel('<h1>Loading your receipt…</h1><p role="status"><span class="payment-checking" aria-hidden="true"></span>Checking the shop’s payment record.</p>');showReceipt(match[1]);return}clearTimeout(timer);oldRoute()};
 receiptsButton.textContent='My orders';
 receiptsButton.onclick=()=>{
  let receipts=[];try{receipts=JSON.parse(shopStorage.getItem('abuz14-receipts')||'[]')}catch{}
  if(!receipts.length)return toast('No orders are saved in this browser yet.');
  confirmation.hidden=true;cartClose();
  if(receipts.length===1){location.hash='#payment/'+receipts[0].id;route();return}
  panel('<h1>Your saved orders</h1>'+receipts.map(r=>'<p><a class="outline" href="#payment/'+e(r.id)+'">Order '+e(r.id.slice(0,8))+'</a></p>').join(''));
 };
 if(location.hash.startsWith('#payment/'))route();

 window.renderGatewayPaymentControls=async function(box,order){
  const host=document.createElement('div');host.className='gateway-controls';box.append(host);
  host.innerHTML='<p>Loading verified payment records…</p>';
  try{
   const data=await api('/api/admin/orders/'+order.id+'/payments');host.replaceChildren();
   if(order.paymentHold){const note=document.createElement('p');note.className='warning';note.textContent=order.paymentHold;host.append(note)}
   if(!data.attempts.length)host.textContent='The customer has not started hosted checkout yet.';
   for(const a of data.attempts){
    const item=document.createElement('section');
    item.innerHTML='<h4>'+(a.mode==='sandbox'?'Sandbox · ':'')+'SSLCOMMERZ · '+e(a.id)+'</h4><p>'+e(a.state)+' · '+taka(a.amount_minor/100)+'</p>';
    const check=document.createElement('button');check.className='outline';check.textContent='Verify with SSLCOMMERZ';
    check.onclick=async()=>{check.disabled=true;try{await api('/api/admin/payments/'+a.id+'/verify',{method:'POST',body:'{}'});await loadAdmin();toast('Payment record checked')}catch(err){toast(err.message,true)}finally{check.disabled=false}};item.append(check);
    for(const r of a.refunds){
     const row=document.createElement('p');row.textContent='Refund '+taka(r.amount_minor/100)+' — '+r.state+' · '+r.reason;
     if(['processing','unknown','requesting'].includes(r.state)){
      const b=document.createElement('button');b.className='outline';b.textContent='Check refund';
      b.onclick=async()=>{b.disabled=true;try{await api('/api/admin/refunds/'+r.id+'/check',{method:'POST',body:'{}'});await loadAdmin()}catch(err){toast(err.message,true)}finally{b.disabled=false}};row.append(b);
      if(!r.refund_reference)row.append(document.createTextNode(' Result uncertain: check the merchant portal or contact SSLCOMMERZ. Do not resend.'));
     }item.append(row);
    }
    const committed=a.refunds.filter(r=>!['failed','cancelled'].includes(r.state)).reduce((n,r)=>n+r.amount_minor,0),remaining=a.amount_minor-committed;
    if(a.captured&&remaining>0&&data.refundsEnabled&&!a.refunds.some(r=>['requesting','processing','unknown'].includes(r.state))){
     const details=document.createElement('details');details.innerHTML='<summary>Issue a refund</summary><p>This requests a real refund when live payments are enabled. Delivery status will not change.</p><form><label>Refund amount (৳)<input name="amount" type="number" min="0.01" max="'+remaining/100+'" step="0.01" required></label><label>Reason<textarea name="reason" minlength="5" maxlength="255" required></textarea></label><label>Your admin password<input name="password" type="password" autocomplete="current-password" required></label><label><input name="confirm" type="checkbox" required> I confirm this refund amount and recipient order.</label><button class="btn">Request refund</button></form>';
     const f=details.querySelector('form');let key=crypto.randomUUID(),fingerprint='';
     f.onsubmit=async event=>{
      event.preventDefault();const button=f.querySelector('button');button.disabled=true;
      const next=f.amount.value+'|'+f.reason.value;if(next!==fingerprint){fingerprint=next;key=crypto.randomUUID()}
      try{await api('/api/admin/payments/'+a.id+'/refund',{method:'POST',headers:{'Idempotency-Key':key},body:JSON.stringify({amount:f.amount.value,reason:f.reason.value,password:f.password.value,confirm:f.confirm.checked})});toast('Refund request saved. Completion will be verified with SSLCOMMERZ.');await loadAdmin()}catch(err){toast(err.message,true);await loadAdmin()}finally{f.password.value='';button.disabled=false}
     };item.append(details);
    }
    if(a.review_reason==='risk'&&order.status!=='cancelled'){
     const details=document.createElement('details');details.innerHTML='<summary>Review a flagged payment</summary><p>Only release this hold after verifying the customer as required by SSLCOMMERZ.</p><form><label>Review note<textarea name="note" minlength="12" maxlength="300" required></textarea></label><label>Your admin password<input name="password" type="password" autocomplete="current-password" required></label><label><input name="confirm" type="checkbox" required> I have verified the customer.</label><button class="outline">Record verification</button></form>';
     const f=details.querySelector('form');f.onsubmit=async event=>{event.preventDefault();const b=f.querySelector('button');b.disabled=true;try{await api('/api/admin/payments/'+a.id+'/review',{method:'POST',body:JSON.stringify({note:f.note.value,password:f.password.value,confirm:f.confirm.checked})});await loadAdmin()}catch(err){toast(err.message,true)}finally{f.password.value='';b.disabled=false}};item.append(details);
    }
    host.append(item);
   }
  }catch(error){host.textContent=error.message}
 };
})();

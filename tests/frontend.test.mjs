import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import fs from 'node:fs/promises';
const script=await fs.readFile(new URL('../dist/shop-core.js',import.meta.url),'utf8');
function storageContext(blocked=false){const stored=new Map();const context={window:{},Map,localStorage:{getItem(key){if(blocked)throw Error('Storage denied');return stored.get(key)||null},setItem(key,value){if(blocked)throw Error('Storage full');stored.set(key,value)},removeItem(key){if(blocked)throw Error('Storage denied');stored.delete(key)}}};context.window=context;vm.createContext(context);vm.runInContext(script,context);return context}
test('blocked browser storage preserves current-visit bag and receipts without crashing',()=>{const c=storageContext(true);c.shopStorage.cart='[{"id":1,"qty":2}]';assert.equal(c.shopStorage.getItem('cart'),'[{"id":1,"qty":2}]');assert.equal(c.shopStorage.persistent,false);assert.equal(c.readShopJSON('cart',[])[0].qty,2);c.shopStorage.removeItem('cart');assert.equal(c.shopStorage.getItem('cart'),null)});
test('corrupt saved JSON recovers without losing the page',()=>{const c=storageContext();c.shopStorage.cart='{broken';assert.equal(c.readShopJSON('cart','fallback'),'fallback');assert.equal(c.readShopJSON('missing','fallback'),'fallback')});
test('storage method and property access share the same persisted values',()=>{const c=storageContext();c.shopStorage.setItem('wishes','[1]');assert.equal(c.shopStorage.wishes,'[1]');c.shopStorage.wishes='[2]';assert.equal(c.shopStorage.getItem('wishes'),'[2]');c.shopStorage.removeItem('wishes');assert.equal(c.shopStorage.wishes,null)});

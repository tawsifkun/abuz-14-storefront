import {catalog} from './shop.mjs';

const escapeHtml=value=>String(value??'').replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
const xml=value=>escapeHtml(value);
const json=value=>JSON.stringify(value).replaceAll('<','\\u003c');
export const slug=value=>String(value).normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')||'flowers';
export const productPath=p=>`/products/${p.id}-${slug(p.name)}`;
export const categoryPath=name=>`/categories/${slug(name)}`;
const description=value=>String(value||'').replace(/\s+/g,' ').trim().slice(0,155);
const absolute=(origin,path)=>new URL(path,origin).href;
const publicSite=origin=>process.env.NODE_ENV==='production'&&process.env.ABUZ14_ENV!=='staging'&&new URL(origin).protocol==='https:';

function business(origin){
 const data={'@context':'https://schema.org','@type':'Florist',name:'Abu’z 14',url:origin+'/',logo:absolute(origin,'/assets/logo.png')};
 const phone=String(process.env.ABUZ14_BUSINESS_PHONE||'+8801612209318').trim();
 if(phone)data.telephone=phone;
 const street=String(process.env.ABUZ14_BUSINESS_ADDRESS||'').trim();
 if(street)data.address={'@type':'PostalAddress',streetAddress:street,addressLocality:String(process.env.ABUZ14_BUSINESS_CITY||'').trim()||undefined,addressRegion:String(process.env.ABUZ14_BUSINESS_REGION||'').trim()||undefined,postalCode:String(process.env.ABUZ14_BUSINESS_POSTCODE||'').trim()||undefined,addressCountry:'BD'};
 const profile=String(process.env.ABUZ14_GOOGLE_BUSINESS_PROFILE_URL||'').trim();
 if(/^https:\/\/(www\.)?google\.(com|com\.bd)\//.test(profile))data.sameAs=[profile];
 return data;
}

export function seoPage(db,origin,route){
 const all=catalog(db),isPublic=publicSite(origin),robots=isPublic?'index,follow':'noindex,nofollow';
 let title='Abu’z 14 | Flowers & Gifts in Bangladesh',summary='Explore flowers, bouquets and thoughtful gifts from Abu’z 14. Browse the current collection and request delivery in Bangladesh.',canonical='/',kind='website',photo='/assets/logo.png',product=null,category=null;
 let match=route.match(/^\/products\/(\d+)(?:-[a-z0-9-]+)?\/?$/);
 if(match){product=all.products.find(p=>p.id===Number(match[1]));if(!product)return null;canonical=productPath(product);title=`${product.name} | Abu’z 14`;summary=description(product.description)||`${product.name} from Abu’z 14. View details and current price in Bangladeshi taka.`;kind='product';photo=product.img||photo}
 else if(route.startsWith('/products/'))return null;
 else {match=route.match(/^\/categories\/([a-z0-9-]+)\/?$/);if(match){category=all.categories.find(c=>slug(c.name)===match[1]);if(!category)return null;canonical=categoryPath(category.name);title=`${category.name} | Abu’z 14 Flowers & Gifts`;summary=`Browse ${category.name.toLowerCase()} from Abu’z 14. See the current flower and gift collection in Bangladesh.`}else if(route!=='/'&&route!=='/index.html')return null}
 const url=absolute(origin,canonical),image=absolute(origin,photo),graph=[business(origin)];
 if(product){
  graph.push({'@context':'https://schema.org','@type':'Product',name:product.name,description:summary,image:product.img?[absolute(origin,product.img)]:undefined,url,brand:{'@type':'Brand',name:'Abu’z 14'},offers:{'@type':'Offer',url,priceCurrency:'BDT',price:product.price,...(product.stock!==null||!product.available?{availability:`https://schema.org/${product.available&&product.stock>0?'InStock':'OutOfStock'}`}:{})}});
  graph.push({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:absolute(origin,'/')},{'@type':'ListItem',position:2,name:product.cat,item:absolute(origin,categoryPath(product.cat))},{'@type':'ListItem',position:3,name:product.name,item:url}]});
 }else if(category)graph.push({'@context':'https://schema.org','@type':'BreadcrumbList',itemListElement:[{'@type':'ListItem',position:1,name:'Home',item:absolute(origin,'/')},{'@type':'ListItem',position:2,name:category.name,item:url}]});
 const verification=String(process.env.GOOGLE_SITE_VERIFICATION||'').trim();
 const head=`<meta name="description" content="${escapeHtml(summary)}"><meta name="robots" content="${robots}"><link rel="canonical" href="${escapeHtml(url)}"><meta property="og:type" content="${kind}"><meta property="og:site_name" content="Abu’z 14"><meta property="og:title" content="${escapeHtml(title)}"><meta property="og:description" content="${escapeHtml(summary)}"><meta property="og:url" content="${escapeHtml(url)}"><meta property="og:image" content="${escapeHtml(image)}"><meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${escapeHtml(title)}"><meta name="twitter:description" content="${escapeHtml(summary)}"><meta name="twitter:image" content="${escapeHtml(image)}">${verification?`<meta name="google-site-verification" content="${escapeHtml(verification)}">`:''}${graph.map(item=>`<script type="application/ld+json">${json(item)}</script>`).join('')}`;
 return {title,head,canonical,robots,product,category,all};
}

export function renderSeoHtml(template,page){
 let html=template.replace(/<title>[^<]*<\/title>/,`<title>${escapeHtml(page.title)}</title>${page.head}`);
 if(page.product){html=html.replace('<script>\nconst PHOTO=',`<script>history.replaceState(null,'',location.pathname+'#product/${page.product.id}');\nconst PHOTO=`)}
 if(page.category){html=html.replace('<h2 class="title">Find their kind of lovely</h2>',`<h1 class="title">${escapeHtml(page.category.name)}</h1>`).replace('render();route();\n</script>',`active=${json(page.category.name)};render();route();\n</script>`)}
 return html;
}

export function sitemap(db,origin){const all=catalog(db),urls=['/',...all.categories.filter(c=>all.products.some(p=>p.cat===c.name)).map(c=>categoryPath(c.name)),...all.products.map(productPath)];return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(path=>`<url><loc>${xml(absolute(origin,path))}</loc></url>`).join('\n')+'\n</urlset>\n'}
export function robots(origin){return publicSite(origin)?`User-agent: *\nAllow: /api/catalog\nDisallow: /api/\nSitemap: ${absolute(origin,'/sitemap.xml')}\n`:'User-agent: *\nDisallow: /\n'}

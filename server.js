const express=require('express'),{Pool}=require('pg'),crypto=require('crypto'),fs=require('fs'),vm=require('vm'),cheerio=require('cheerio'),sanitize=require('sanitize-html');
const {rateLimit}=require('express-rate-limit');
const app=express(); app.set('trust proxy',1); app.disable('x-powered-by');
const {DATABASE_URL,ADMIN_EMAIL,ADMIN_PASSWORD,SESSION_SECRET}=process.env;
if(!DATABASE_URL||!ADMIN_EMAIL||!ADMIN_PASSWORD||!SESSION_SECRET||SESSION_SECRET.length<32) throw Error('Configure DATABASE_URL, ADMIN_EMAIL, ADMIN_PASSWORD y SESSION_SECRET (32 caracteres mínimo)');
const db=new Pool({connectionString:DATABASE_URL,connectionTimeoutMillis:10000});
const original=fs.readFileSync(__dirname+'/site.html','utf8');
const names=['CATEGORIES','PRODUCTS','CAT_CARDS','GALLERY'];
const script=original.match(/<script>([\s\S]*?)<\/script>/)[1];
const seed={}; for(const n of names){const m=script.match(new RegExp('var '+n+' = (\\[[\\s\\S]*?\\n\\]);')); if(!m)throw Error(n);seed[n]=vm.runInNewContext('('+m[1]+')');}
const $=cheerio.load(original); const selectors=['#intro','header','.hero','.sec-head','.ref-note','.brands','.contact-card','.contact-photo','footer'];
seed.content=[]; for(const selector of selectors) $(selector).each((i,e)=>seed.content.push({selector,index:i,html:$(e).html()}));
seed.title=$('title').text();seed.whatsapp='59897556348';seed.css='';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const safeJson=x=>JSON.stringify(x).replace(/</g,'\\u003c');
const sign=x=>crypto.createHmac('sha256',SESSION_SECRET).update(x).digest('hex');
const eq=(a,b)=>{a=Buffer.from(String(a));b=Buffer.from(String(b));return a.length===b.length&&crypto.timingSafeEqual(a,b)};
function auth(req,res,next){const t=(req.headers.cookie||'').match(/(?:^|; )ferrao=([^;]+)/)?.[1]||'';const [exp,nonce,sig]=t.split('.');if(Number(exp)>Date.now()&&eq(sig,sign(exp+'.'+nonce)))return next();res.status(401).json({error:'Inicia sesión'});}
app.use(express.json({limit:'35mb'}));app.use((req,res,next)=>{res.set('X-Content-Type-Options','nosniff');res.set('X-Frame-Options','DENY');next()});
app.post('/api/login',rateLimit({windowMs:900000,limit:10}), (req,res)=>{if(!eq(req.body.email,ADMIN_EMAIL)||!eq(req.body.password,ADMIN_PASSWORD))return res.status(401).json({error:'Credenciales incorrectas'});const t=Date.now()+28800000+'.'+crypto.randomBytes(24).toString('hex');res.cookie('ferrao',t+'.'+sign(t),{httpOnly:true,sameSite:'strict',secure:process.env.NODE_ENV==='production',maxAge:28800000});res.json({ok:true})});
app.post('/api/logout',(req,res)=>{res.clearCookie('ferrao');res.json({ok:true})});
const wrap=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
async function load(){return (await db.query('SELECT data FROM ferrao_cms WHERE id=1')).rows[0].data;}
app.get('/favicon.svg',(req,res)=>res.sendFile(__dirname+'/favicon.svg'));
app.get('/og.png',(req,res)=>res.sendFile(__dirname+'/og.png'));
app.get('/health',wrap(async(req,res)=>{await db.query('SELECT 1');res.send('ok')}));
app.get('/admin',(req,res)=>{res.set('Cache-Control','no-store');res.sendFile(__dirname+'/admin.html')});
app.get('/api/admin',auth,wrap(async(req,res)=>{res.set('Cache-Control','no-store');res.json(await load())}));
app.put('/api/admin',auth,wrap(async(req,res)=>{const d=req.body;for(const n of names)if(!Array.isArray(d[n]))return res.status(400).json({error:'Datos inválidos'});if(!Array.isArray(d.content)||!/^\d{8,15}$/.test(d.whatsapp)||typeof d.title!=='string'||typeof d.css!=='string')return res.status(400).json({error:'Configuración inválida'});if(d.PRODUCTS.some(p=>!Number.isSafeInteger(p.id)||!Number.isFinite(p.price)||p.price<0||!d.CATEGORIES.some(c=>c.id===p.cat))||new Set(d.PRODUCTS.map(p=>p.id)).size!==d.PRODUCTS.length)return res.status(400).json({error:'Productos inválidos o IDs repetidos'});await db.query('UPDATE ferrao_cms SET data=$1, updated_at=now() WHERE id=1',[JSON.stringify(d)]);res.json({ok:true})}));
app.get('/',wrap(async(req,res)=>{const d=await load();const page=cheerio.load(original);page('title').text(d.title);page('meta[property="og:title"],meta[name="twitter:title"]').attr('content',d.title);const base=process.env.PUBLIC_URL;if(base){const url=new URL('/',base).href;page('head').append('<link rel="canonical" href="'+esc(url)+'"><meta property="og:url" content="'+esc(url)+'">');page('meta[property="og:image"],meta[name="twitter:image"]').attr('content',new URL('/og.png',url).href);}for(const c of d.content){if(!selectors.includes(c.selector)||!Number.isInteger(c.index))continue;if(seed.content.some(x=>x.selector===c.selector&&x.index===c.index&&x.html===c.html))continue;const clean=sanitize(c.html,{allowedTags:sanitize.defaults.allowedTags.concat(['img','button','svg','path','circle','rect','small','nav','i']),allowedAttributes:false,allowedSchemes:['http','https','mailto','tel','data'],exclusiveFilter:f=>f.tag==='script',transformTags:{'*':(tagName,attribs)=>({tagName,attribs:Object.fromEntries(Object.entries(attribs).filter(([k,v])=>!/^on/i.test(k)&&k!=='srcdoc'&&!/^\s*javascript:/i.test(v)))})}});page(c.selector).eq(c.index).html(clean)}
let js=script;for(const n of names){const rows=d[n].map(r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,typeof v==='string'?esc(v):v])));js=js.replace(new RegExp('var '+n+' = (\\[[\\s\\S]*?\\n\\]);'),()=> 'var '+n+' = '+safeJson(rows)+';')};page('script').filter((i,e)=>page(e).html().includes('var PRODUCTS')).html(js);let html=page.html().replaceAll('59897556348',d.whatsapp);if(d.css)html=html.replace('</head>','<style>'+d.css.replace(/<\//g,'')+'</style></head>');res.type('html').send(html)}));
app.use((err,req,res,next)=>{console.error(err.message);res.status(500).json({error:'Error interno'})});
(async()=>{await db.query('CREATE TABLE IF NOT EXISTS ferrao_cms (id integer PRIMARY KEY, data jsonb NOT NULL, updated_at timestamptz DEFAULT now())');await db.query('INSERT INTO ferrao_cms(id,data) VALUES(1,$1) ON CONFLICT DO NOTHING',[JSON.stringify(seed)]);app.listen(Number(process.env.PORT||3000),'0.0.0.0',()=>console.log('Ferrão listening on port '+(process.env.PORT||3000)))})().catch(e=>{console.error(e.message);process.exit(1)});

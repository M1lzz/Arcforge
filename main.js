const {app,BrowserWindow,ipcMain,dialog,session,Menu,shell,safeStorage}=require('electron');
const path=require('node:path'),fs=require('node:fs'),http=require('node:http'),crypto=require('node:crypto'),{spawn}=require('node:child_process'),{pathToFileURL}=require('node:url');let win;
let browserSession;
let trackerBlockingEnabled=true;
let thirdPartyCookieProtection=true;
let privacySignalsEnabled=true;
let clearDataOnExit=false;
let isCleaningOnExit=false;
let trackerAllowlist=[];
let blockedRequestCount=0;
const privacyConfigPath=()=>path.join(app.getPath('userData'),'privacy-settings.json');
function loadPrivacyConfig(){try{const x=JSON.parse(fs.readFileSync(privacyConfigPath(),'utf8'));trackerBlockingEnabled=x.trackerBlockingEnabled!==false;thirdPartyCookieProtection=x.thirdPartyCookieProtection!==false;privacySignalsEnabled=x.privacySignalsEnabled!==false;clearDataOnExit=x.clearDataOnExit===true;trackerAllowlist=Array.isArray(x.trackerAllowlist)?x.trackerAllowlist.filter(v=>typeof v==='string').slice(0,200):[];}catch{}}
function savePrivacyConfig(){try{fs.mkdirSync(app.getPath('userData'),{recursive:true});fs.writeFileSync(privacyConfigPath(),JSON.stringify({trackerBlockingEnabled,thirdPartyCookieProtection,privacySignalsEnabled,clearDataOnExit,trackerAllowlist},null,2),'utf8');}catch{}}
function isAllowlisted(host){return trackerAllowlist.some(x=>host===x||host.endsWith('.'+x));}
function normalizeDomain(value){const raw=String(value||'').trim().toLowerCase().replace(/^https?:\/\//,'').split('/')[0].replace(/^\*\./,'');if(!raw||raw.length>253||!/^([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(raw))return '';return raw;}
const getHost = value => { try { return new URL(value).hostname.toLowerCase(); } catch { return ''; } };
const siteKey = host => { const parts=host.split('.').filter(Boolean); return parts.length>2?parts.slice(-2).join('.'):host; };
const isThirdParty = (target, source) => { const a=getHost(target), b=getHost(source); if(!a||!b) return false; return siteKey(a)!==siteKey(b); };
const isGoogleAuthHost = value => { const h=getHost(value); return h==='accounts.google.com'||h.endsWith('.accounts.google.com')||h==='oauth2.googleapis.com'||h.endsWith('.googleapis.com'); };
const shouldProtectThirdPartyCookies = (target, source) => isThirdParty(target,source)&&!isGoogleAuthHost(target)&&!isGoogleAuthHost(source);
const blockedHosts=['doubleclick.net','googlesyndication.com','googleadservices.com','adservice.google.com','adnxs.com','adsrvr.org','scorecardresearch.com','taboola.com','outbrain.com','hotjar.com','clarity.ms','analytics.google.com','connect.facebook.net','facebook.com/tr','bat.bing.com','clarity.ms','segment.io','api.segment.io','mixpanel.com','api.mixpanel.com','amplitude.com','api.amplitude.com','fullstory.com','contentsquare.net','quantserve.com','quantcount.com','criteo.com','criteo.net',' pubmatic.com'.trim(),'openx.net','rubiconproject.com',' casalemedia.com'.trim(),'teads.tv',' branch.io'.trim(),'appsflyer.com','adjust.com','kochava.com','branch.io','newrelic.com','nr-data.net','hotjar.io','mouseflow.com','luckyorange.com','inspectlet.com','smartlook.com','heap.io','heapanalytics.com','optimizely.com','crazyegg.com','everesttech.net','demdex.net','bluekai.com','rlcdn.com','bidswitch.net','33across.com','yieldmo.com','adform.net','serving-sys.com','zemanta.com','mgid.com','revcontent.com'];
const isWebUrl=v=>{try{const u=new URL(v);return u.protocol==='https:'||u.protocol==='http:';}catch{return false;}};
function installPermissionPrompts(ses){
 ses.setPermissionRequestHandler(async (webContents, permission, callback, details={})=>{
  const allowed = new Set(['media','geolocation','notifications','clipboard-read']);
  if(!allowed.has(permission)){callback(false);return;}
  const raw = details.requestingUrl || webContents?.getURL?.() || '';
  let origin='неизвестный сайт';
  try{const u=new URL(raw);if(!['http:','https:'].includes(u.protocol)){callback(false);return;}origin=u.origin;}catch{callback(false);return;}
  const labels={media:'доступ к камере или микрофону',geolocation:'доступ к геолокации',notifications:'отправку уведомлений', 'clipboard-read':'чтение буфера обмена'};
  try{
   const result=await dialog.showMessageBox(win,{type:'question',title:'Запрос разрешения — Arcforge',message:`Сайт ${origin} запрашивает ${labels[permission]||permission}.`,detail:'Разрешение предоставляется только на этот запрос. Если сомневаешься, выбери «Запретить».',buttons:['Разрешить один раз','Запретить'],defaultId:1,cancelId:1,noLink:true});
   callback(result.response===0);
  }catch{callback(false);}
 });
}
function installRequestFilter(ses){
 ses.webRequest.onBeforeRequest({urls:['<all_urls>']},(d,cb)=>{let blocked=false;if(trackerBlockingEnabled){try{const h=new URL(d.url).hostname.toLowerCase();blocked=!isAllowlisted(h)&&blockedHosts.some(x=>h===x||h.endsWith('.'+x));if(blocked)blockedRequestCount++;}catch{}}cb({cancel:blocked});});
 ses.webRequest.onBeforeSendHeaders({urls:['<all_urls>']},(d,cb)=>{
  const headers={...d.requestHeaders};
  if(privacySignalsEnabled){headers.DNT='1';headers['Sec-GPC']='1';}
  if(thirdPartyCookieProtection && shouldProtectThirdPartyCookies(d.url,d.initiator||d.referrer||'')){
   for(const key of Object.keys(headers)) if(key.toLowerCase()==='cookie') delete headers[key];
  }
  cb({requestHeaders:headers});
 });
 ses.webRequest.onHeadersReceived({urls:['<all_urls>']},(d,cb)=>{
  const headers={...d.responseHeaders};
  if(thirdPartyCookieProtection && shouldProtectThirdPartyCookies(d.url,d.initiator||d.referrer||'')){
   for(const key of Object.keys(headers)) if(key.toLowerCase()==='set-cookie') delete headers[key];
  }
  cb({responseHeaders:headers});
 });
 ses.on('will-download',async(_e,item)=>{
  const id=Date.now()+'-'+Math.random().toString(16).slice(2,8),filename=item.getFilename();
  const result=await dialog.showSaveDialog(win,{title:'Сохранить файл',defaultPath:path.join(app.getPath('downloads'),filename)});
  if(result.canceled||!result.filePath){item.cancel();return;}item.setSavePath(result.filePath);
  const send=state=>{if(win&&!win.isDestroyed())win.webContents.send('download:progress',{id,filename,path:result.filePath,state,receivedBytes:item.getReceivedBytes(),totalBytes:item.getTotalBytes()});};
  send('started');item.on('updated',()=>send(item.isPaused()?'paused':'progress'));
  item.once('done',(_e,status)=>send(status==='completed'?'completed':'interrupted'));
 });
}
function secureGuest(g, owner=win){
 g.setWindowOpenHandler(({url})=>{if(isWebUrl(url)&&owner&&!owner.isDestroyed())owner.webContents.send('browser:open-tab',url);return{action:'deny'};});
 g.on('will-navigate',(e,url)=>{if(!isWebUrl(url))e.preventDefault();});
 g.on('context-menu',(_e,p)=>{const a=[];if(p.linkURL&&isWebUrl(p.linkURL))a.push({label:'Открыть ссылку в новой вкладке',click:()=>win.webContents.send('browser:open-tab',p.linkURL)});if(p.selectionText)a.push({label:'Копировать',role:'copy'});if(p.isEditable)a.push({label:'Вырезать',role:'cut'},{label:'Вставить',role:'paste'});a.push({type:'separator'},{label:'Обновить страницу',click:()=>g.reload()});Menu.buildFromTemplate(a).popup({window:win});});
}
function createWindow({parent=null,mantaUrl=null}={}){const w=new BrowserWindow({width:1440,height:900,minWidth:900,minHeight:600,backgroundColor:'#f4f6fb',title:mantaUrl!==null?'Arcforge — Манта':'Arcforge',webPreferences:{preload:path.join(__dirname,'preload.js'),contextIsolation:true,nodeIntegration:false,sandbox:true,webviewTag:true}});if(!win||win.isDestroyed())win=w;w.webContents.on('did-attach-webview',(_e,g)=>secureGuest(g,w));w.on('closed',()=>{if(win===w)win=BrowserWindow.getAllWindows()[0]||null;});if(mantaUrl!==null)w.loadFile('index.html',{query:{manta:'1',url:mantaUrl}});else w.loadFile('index.html');return w;}
app.whenReady().then(()=>{browserSession=session.fromPartition('persist:arcforge');loadPrivacyConfig();loadSpotifyConfig();installRequestFilter(browserSession);installPermissionPrompts(browserSession);app.on('session-created',(ses)=>{if(!ses)return;installPermissionPrompts(ses);installRequestFilter(ses);});createWindow();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)createWindow();});});
app.on('before-quit',event=>{if(!clearDataOnExit||isCleaningOnExit)return;event.preventDefault();isCleaningOnExit=true;browserSession.clearStorageData().then(()=>browserSession.clearCache()).catch(()=>{}).finally(()=>app.quit());});
app.on('window-all-closed',()=>{if(process.platform!=='darwin')app.quit();});
ipcMain.handle('browser:manta',async(event,raw='')=>{const source=BrowserWindow.fromWebContents(event.sender);if(!source||source.isDestroyed())return{ok:false};let url='';if(typeof raw==='string'&&raw){if(!isWebUrl(raw))return{ok:false};url=raw;}createWindow({mantaUrl:url});return{ok:true,count:1};});
ipcMain.handle('extensions:load',async()=>{const r=await dialog.showOpenDialog(win,{title:'Выберите папку распакованного расширения',properties:['openDirectory']});if(r.canceled||!r.filePaths[0])return{canceled:true};try{const x=await browserSession.loadExtension(r.filePaths[0]);return{ok:true,name:x.name||path.basename(r.filePaths[0])};}catch(e){return{ok:false,error:e.message};}});
ipcMain.handle('session:save',async(_e,d)=>{fs.writeFileSync(path.join(app.getPath('userData'),'session.json'),JSON.stringify(d,null,2),'utf8');return true;});
ipcMain.handle('session:load',async()=>{try{return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'session.json'),'utf8'));}catch{return null;}});
ipcMain.handle('external:open',async(_e,u)=>{if(isWebUrl(u))await shell.openExternal(u);});
ipcMain.handle('browser:clear-site-data',async()=>{await browserSession.clearStorageData();await browserSession.clearCache();return true;});
ipcMain.handle('privacy:set-tracker-blocking',async(_e,enabled)=>{trackerBlockingEnabled=enabled===true;savePrivacyConfig();return{ok:true,enabled:trackerBlockingEnabled};});
ipcMain.handle('privacy:set-extra-protection',async(_e,settings={})=>{thirdPartyCookieProtection=settings.thirdPartyCookieProtection!==false;privacySignalsEnabled=settings.privacySignalsEnabled!==false;savePrivacyConfig();return{ok:true,thirdPartyCookieProtection,privacySignalsEnabled};});
ipcMain.handle('privacy:get-status',async()=>({trackerBlockingEnabled,thirdPartyCookieProtection,privacySignalsEnabled,clearDataOnExit,trackerAllowlist,blockedRequestCount,blockedHostsCount:blockedHosts.length}));
ipcMain.handle('privacy:set-clear-on-exit',async(_e,enabled)=>{clearDataOnExit=enabled===true;savePrivacyConfig();return{ok:true,enabled:clearDataOnExit};});
ipcMain.handle('privacy:add-allowlist-domain',async(_e,value)=>{const domain=normalizeDomain(value);if(!domain)return{ok:false,error:'Введи домен, например example.com'};if(!trackerAllowlist.includes(domain))trackerAllowlist.push(domain);trackerAllowlist=trackerAllowlist.slice(-200);savePrivacyConfig();return{ok:true,trackerAllowlist};});
ipcMain.handle('privacy:remove-allowlist-domain',async(_e,value)=>{trackerAllowlist=trackerAllowlist.filter(x=>x!==value);savePrivacyConfig();return{ok:true,trackerAllowlist};});
ipcMain.handle('privacy:reset-counter',async()=>{blockedRequestCount=0;return{ok:true};});
ipcMain.handle('browser:show-download',async(_e,file)=>{if(typeof file==='string'&&path.isAbsolute(file)&&fs.existsSync(file))shell.showItemInFolder(file);});
ipcMain.handle('browser:site-info',async(_e,raw,partition='persist:arcforge')=>{let origin;try{const u=new URL(raw);if(!['http:','https:'].includes(u.protocol))return{ok:false};origin=u.origin;}catch{return{ok:false};}if(partition!=='persist:arcforge'&&!/^arcforge-private-\d+$/.test(partition))partition='persist:arcforge';const siteSession=session.fromPartition(partition);const r=await dialog.showMessageBox(win,{type:'info',title:'Информация о сайте',message:origin,detail:'Разрешения сайта запрашиваются отдельно. Можно удалить сохранённые cookies и локальные данные этого сайта.',buttons:['Удалить данные сайта','Закрыть'],defaultId:1,cancelId:1,noLink:true});if(r.response===0){await siteSession.clearStorageData({origin});return{ok:true,cleared:true};}return{ok:true,cleared:false};});
const vpnSecretPath=()=>path.join(app.getPath('userData'),'vpn-subscription.enc');
ipcMain.handle('vpn:save-subscription',async(_e,value)=>{if(typeof value!=='string'||!value.trim()||value.length>8192)return{ok:false,error:'Проверь ссылку или ключ подписки'};if(!safeStorage.isEncryptionAvailable())return{ok:false,error:'Системное шифрование недоступно на этом устройстве'};try{const encrypted=safeStorage.encryptString(value.trim());fs.writeFileSync(vpnSecretPath(),encrypted,{mode:0o600});return{ok:true};}catch{return{ok:false,error:'Не удалось сохранить ключ'};}});
ipcMain.handle('vpn:subscription-status',async()=>({saved:fs.existsSync(vpnSecretPath())}));
ipcMain.handle('vpn:clear-subscription',async()=>{try{if(fs.existsSync(vpnSecretPath()))fs.unlinkSync(vpnSecretPath());return{ok:true};}catch{return{ok:false};}});

ipcMain.handle('appearance:choose-wallpaper',async()=>{const r=await dialog.showOpenDialog(win,{title:'Выбрать фоновое изображение',properties:['openFile'],filters:[{name:'Изображения',extensions:['png','jpg','jpeg','webp']} ]});if(r.canceled||!r.filePaths[0])return{canceled:true};try{const source=r.filePaths[0];const ext=path.extname(source).toLowerCase();const allowed=['.png','.jpg','.jpeg','.webp'];if(!allowed.includes(ext))return{ok:false,error:'Неподдерживаемый формат'};const dir=path.join(app.getPath('userData'),'appearance');fs.mkdirSync(dir,{recursive:true});const target=path.join(dir,'wallpaper'+ext);fs.copyFileSync(source,target);return{ok:true,url:pathToFileURL(target).href,name:path.basename(source)};}catch(e){return{ok:false,error:e.message};}});
ipcMain.handle('appearance:clear-wallpaper',async()=>{try{const dir=path.join(app.getPath('userData'),'appearance');if(fs.existsSync(dir))for(const f of fs.readdirSync(dir))if(/^wallpaper\.(png|jpe?g|webp)$/i.test(f))fs.unlinkSync(path.join(dir,f));return{ok:true};}catch{return{ok:false};}});


// Spotify Connect controls — OAuth Authorization Code with PKCE.
let spotifyClientId='';
let spotifyTokens=null;
let spotifyAuthServer=null;
const spotifyConfigPath=()=>path.join(app.getPath('userData'),'spotify-client.json');
const spotifyTokenPath=()=>path.join(app.getPath('userData'),'spotify-tokens.enc');
function loadSpotifyConfig(){try{const v=JSON.parse(fs.readFileSync(spotifyConfigPath(),'utf8'));spotifyClientId=typeof v.clientId==='string'?v.clientId.trim():'';}catch{}try{if(safeStorage.isEncryptionAvailable()&&fs.existsSync(spotifyTokenPath()))spotifyTokens=JSON.parse(safeStorage.decryptString(fs.readFileSync(spotifyTokenPath())));}catch{spotifyTokens=null;}}
function saveSpotifyTokens(){if(!safeStorage.isEncryptionAvailable())throw new Error('Системное шифрование недоступно');fs.writeFileSync(spotifyTokenPath(),safeStorage.encryptString(JSON.stringify(spotifyTokens)),{mode:0o600});}
async function spotifyRefresh(){if(!spotifyTokens?.refresh_token)throw new Error('Нужно подключить Spotify заново');const body=new URLSearchParams({grant_type:'refresh_token',refresh_token:spotifyTokens.refresh_token,client_id:spotifyClientId});const res=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});const data=await res.json();if(!res.ok)throw new Error(data.error_description||data.error||'Не удалось обновить токен Spotify');spotifyTokens={...spotifyTokens,...data,expires_at:Date.now()+Number(data.expires_in||3600)*1000};saveSpotifyTokens();}
async function spotifyAccessToken(){if(!spotifyTokens?.access_token)throw new Error('Spotify не подключён');if(Date.now()>Number(spotifyTokens.expires_at||0)-60000)await spotifyRefresh();return spotifyTokens.access_token;}
async function spotifyApi(pathname,method='GET',body){let token=await spotifyAccessToken();const run=()=>fetch('https://api.spotify.com/v1'+pathname,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},...(body===undefined?{}:{body:JSON.stringify(body)})});let res=await run();if(res.status===401){await spotifyRefresh();token=spotifyTokens.access_token;res=await run();}if(res.status===204)return null;const data=await res.json().catch(()=>({}));if(!res.ok){const message=data?.error?.message||data?.error_description||('Spotify API: '+res.status);throw new Error(message);}return data;}
ipcMain.handle('spotify:set-client-id',async(_e,value)=>{const id=String(value||'').trim();if(!/^[a-f0-9]{32}$/i.test(id))return{ok:false,error:'Введи корректный Client ID из Spotify Developer Dashboard'};spotifyClientId=id;fs.writeFileSync(spotifyConfigPath(),JSON.stringify({clientId:id},null,2),'utf8');return{ok:true};});
ipcMain.handle('spotify:connect',async()=>{if(!spotifyClientId)return{ok:false,error:'Сначала сохрани Client ID в настройках'};if(!safeStorage.isEncryptionAvailable())return{ok:false,error:'Системное шифрование недоступно'};if(spotifyAuthServer){try{spotifyAuthServer.close();}catch{}spotifyAuthServer=null;}const state=crypto.randomBytes(24).toString('hex'),verifier=crypto.randomBytes(48).toString('base64url'),challenge=crypto.createHash('sha256').update(verifier).digest('base64url');return await new Promise(resolve=>{let settled=false;const finish=value=>{if(settled)return;settled=true;try{spotifyAuthServer?.close();}catch{}spotifyAuthServer=null;resolve(value);};const server=http.createServer(async(req,res)=>{const u=new URL(req.url,'http://127.0.0.1');if(u.pathname!=='/callback'){res.writeHead(404);res.end('Not found');return;}if(u.searchParams.get('state')!==state){res.writeHead(400);res.end('Authorization state mismatch. You can close this tab.');finish({ok:false,error:'Проверка безопасности не пройдена'});return;}const code=u.searchParams.get('code');if(!code){res.writeHead(400);res.end('Spotify authorization was cancelled. You can close this tab.');finish({ok:false,error:'Авторизация отменена'});return;}try{const redirectUri='http://127.0.0.1:43821/callback';const body=new URLSearchParams({client_id:spotifyClientId,grant_type:'authorization_code',code,redirect_uri:redirectUri,code_verifier:verifier});const response=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body});const data=await response.json();if(!response.ok)throw new Error(data.error_description||data.error||'Не удалось получить токен');spotifyTokens={...data,expires_at:Date.now()+Number(data.expires_in||3600)*1000};saveSpotifyTokens();res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end('<!doctype html><meta charset="utf-8"><title>Spotify подключён</title><body style="font:16px sans-serif;background:#111827;color:white;padding:48px"><h2>Spotify подключён к Arcforge</h2><p>Можно вернуться в браузер.</p></body>');if(win&&!win.isDestroyed())win.webContents.send('spotify:auth-result',{ok:true});finish({ok:true,waiting:false});}catch(err){res.writeHead(500,{'Content-Type':'text/plain; charset=utf-8'});res.end('Spotify connection failed. You can close this tab.');if(win&&!win.isDestroyed())win.webContents.send('spotify:auth-result',{ok:false,error:err.message});finish({ok:false,error:err.message});}});spotifyAuthServer=server;server.listen(43821,'127.0.0.1',async()=>{const redirectUri='http://127.0.0.1:43821/callback';const params=new URLSearchParams({client_id:spotifyClientId,response_type:'code',redirect_uri:redirectUri,scope:'user-read-playback-state user-modify-playback-state user-read-currently-playing',state,code_challenge_method:'S256',code_challenge:challenge});try{try{await shell.openExternal('spotify:');}catch{await shell.openExternal('https://open.spotify.com/');}await new Promise(r=>setTimeout(r,900));await shell.openExternal('https://accounts.spotify.com/authorize?'+params.toString());resolve({ok:true,waiting:true});}catch(err){finish({ok:false,error:err.message});}});server.on('error',err=>finish({ok:false,error:err.message}));});});
ipcMain.handle('spotify:status',async()=>{if(!spotifyTokens?.access_token)return{connected:false,clientId:spotifyClientId};try{const data=await spotifyApi('/me/player');if(!data)return{connected:true,playing:false,clientId:spotifyClientId};const item=data.item;return{connected:true,playing:!!data.is_playing,volume:data.device?.volume_percent??50,device:data.device?.name||'',track:item?{name:item.name,artists:(item.artists||[]).map(x=>x.name).join(', '),album:item.album?.name||'',image:item.album?.images?.[0]?.url||'',duration:item.duration_ms||0,progress:data.progress_ms||0}:null,clientId:spotifyClientId};}catch(err){return{connected:!!spotifyTokens?.access_token,error:err.message,clientId:spotifyClientId};}});
ipcMain.handle('spotify:command',async(_e,command,value)=>{const map={play:['/me/player/play','PUT'],pause:['/me/player/pause','PUT'],next:['/me/player/next','POST'],previous:['/me/player/previous','POST']};if(command==='volume'){const n=Math.max(0,Math.min(100,Math.round(Number(value))));await spotifyApi('/me/player/volume?volume_percent='+n,'PUT');return{ok:true};}const entry=map[command];if(!entry)return{ok:false,error:'Неизвестная команда'};await spotifyApi(entry[0],entry[1]);return{ok:true};});
ipcMain.handle('spotify:disconnect',async()=>{spotifyTokens=null;try{if(fs.existsSync(spotifyTokenPath()))fs.unlinkSync(spotifyTokenPath());}catch{}return{ok:true};});
// Arcforge AI — local Qwen model powered by the bundled llama.cpp server.
const AI_PORT=43822;
const AI_BASE_URL='http://127.0.0.1:'+AI_PORT;
let aiProcess=null;
let aiStartPromise=null;
let aiState='not-started';
function aiProgress(message){
 const safe=String(message||'').replace(/[\\r\\n]+/g,' ').slice(0,240);
 if(win&&!win.isDestroyed())win.webContents.send('ai:progress',safe);
}
function aiRuntimePath(){
 const root=app.isPackaged?process.resourcesPath:__dirname;
 return path.join(root,'ai-runtime','llama-server.exe');
}
function startLocalAi(){
 if(aiProcess&&!aiProcess.killed)return{ok:true,state:aiState};
 const executable=aiRuntimePath();
 if(!fs.existsSync(executable))return{ok:false,error:'В этой сборке пока нет локального ИИ-движка. Обнови Arcforge до версии со встроенным ИИ.'};
 aiState='downloading';
 aiProgress('Запускаем локальный ИИ. При первом запуске скачивается модель примерно 3,5 ГБ…');
 try{
  aiProcess=spawn(executable,['-hf','SoAIHQ/Qwen3.5-4B-GGUF:Q4_K_M','--host','127.0.0.1','--port',String(AI_PORT),'--ctx-size','8192','--n-gpu-layers','0'],{windowsHide:true,stdio:['ignore','pipe','pipe']});
  const relay=chunk=>{const line=String(chunk||'').split(/\\r?\\n/).filter(Boolean).slice(-3).join(' · ');if(line)aiProgress(line);};
  aiProcess.stdout.on('data',relay);
  aiProcess.stderr.on('data',relay);
  aiProcess.on('error',err=>{aiState='error';aiProgress('Не удалось запустить ИИ: '+err.message);aiProcess=null;});
  aiProcess.on('exit',(code)=>{aiProcess=null;aiState=code===0?'stopped':'error';if(code!==0)aiProgress('Локальный ИИ завершился с ошибкой. Проверь подключение к интернету и свободное место.');});
  return{ok:true,state:aiState};
 }catch(err){aiState='error';return{ok:false,error:err.message||'Не удалось запустить локальный ИИ'};}
}
async function waitForLocalAi(){
 if(!aiProcess){const started=startLocalAi();if(!started.ok)return started;}
 if(aiStartPromise)return aiStartPromise;
 aiStartPromise=(async()=>{
  const deadline=Date.now()+20*60*1000;
  while(Date.now()<deadline){
   if(!aiProcess)return{ok:false,error:'Локальный ИИ остановился во время запуска'};
   try{const response=await fetch(AI_BASE_URL+'/health');if(response.ok){aiState='ready';aiProgress('Локальный ИИ готов к работе.');return{ok:true};}}catch{}
   await new Promise(resolve=>setTimeout(resolve,1000));
  }
  return{ok:false,error:'Загрузка модели заняла слишком много времени. Проверь интернет и попробуй ещё раз.'};
 })().finally(()=>{aiStartPromise=null;});
 return aiStartPromise;
}
ipcMain.handle('ai:start',async()=>startLocalAi());
ipcMain.handle('ai:chat',async(_e,messages)=>{
 if(!Array.isArray(messages)||!messages.length||messages.length>24)return{ok:false,error:'Некорректная история диалога'};
 const safe=[];
 for(const m of messages){
  if(!m||!['user','assistant'].includes(m.role))continue;
  if(typeof m.content==='string'){safe.push({role:m.role,content:m.content.slice(0,12000)});continue;}
  if(Array.isArray(m.content)){
   const parts=[];
   for(const p of m.content){
    if(p?.type==='text'&&typeof p.text==='string')parts.push({type:'text',text:p.text.slice(0,12000)});
    else if(p?.type==='image_url'&&typeof p.image_url?.url==='string'&&/^data:image\\/(png|jpeg|webp|gif);base64,/.test(p.image_url.url)&&p.image_url.url.length<8*1024*1024)parts.push({type:'image_url',image_url:{url:p.image_url.url}});
   }
   if(parts.length)safe.push({role:m.role,content:parts});
  }
 }
 if(!safe.length)return{ok:false,error:'Напиши вопрос или прикрепи изображение'};
 const ready=await waitForLocalAi();if(!ready.ok)return ready;
 try{
  const response=await fetch(AI_BASE_URL+'/v1/chat/completions',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({model:'Qwen3.5-4B',messages:[{role:'system',content:'Ты — локальный ИИ-помощник браузера Arcforge. Отвечай на русском, если пользователь пишет по-русски. Помогай с вопросами, объясняй понятно и анализируй приложенные изображения. Если на изображении текст, прочитай его; если данных недостаточно, честно скажи об этом. Не утверждай, что можешь управлять браузером или интернетом, если этого не делал.'},...safe],max_tokens:1200,temperature:0.7,chat_template_kwargs:{enable_thinking:false}})});
  const data=await response.json().catch(()=>({}));
  if(!response.ok)return{ok:false,error:data?.error?.message||('Ошибка локального ИИ: '+response.status)};
  const answer=data?.choices?.[0]?.message?.content;
  return{ok:true,text:typeof answer==='string'?answer:'Не удалось получить текстовый ответ'};
 }catch(err){return{ok:false,error:err.message||'Не удалось связаться с локальным ИИ'};}
});
app.on('before-quit',()=>{if(aiProcess&&!aiProcess.killed)aiProcess.kill();});

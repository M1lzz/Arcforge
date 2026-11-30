const {app,BrowserWindow,ipcMain,dialog,session,Menu,shell,safeStorage}=require('electron');
const path=require('node:path'),fs=require('node:fs'),{pathToFileURL}=require('node:url');let win;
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
app.whenReady().then(()=>{browserSession=session.fromPartition('persist:arcforge');loadPrivacyConfig();installRequestFilter(browserSession);installPermissionPrompts(browserSession);app.on('session-created',(ses)=>{if(!ses)return;installPermissionPrompts(ses);installRequestFilter(ses);});createWindow();app.on('activate',()=>{if(!BrowserWindow.getAllWindows().length)createWindow();});});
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

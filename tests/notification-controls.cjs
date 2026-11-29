const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {JSDOM}=require('jsdom');
const read=p=>fs.readFileSync(path.join(__dirname,'..',p),'utf8');
const flush=()=>new Promise(resolve=>setImmediate(resolve));
async function main(){
  const dom=new JSDOM('<main id="app"></main>',{url:'https://retone.test/'});
  class Notification{static permission='granted';static async requestPermission(){return'granted'}}
  dom.window.Notification=Notification;dom.window.focus=()=>{};
  const context=vm.createContext({window:dom.window,document:dom.window.document,localStorage:dom.window.localStorage,sessionStorage:dom.window.sessionStorage,
    navigator:dom.window.navigator,location:dom.window.location,history:dom.window.history,MutationObserver:dom.window.MutationObserver,queueMicrotask,
    setTimeout:()=>1,clearTimeout(){},setInterval:()=>1,clearInterval(){},crypto,Notification,URL,URLSearchParams,console,alert(){throw Error('unexpected alert')}});
  vm.runInContext(read('public/app.js').replace(/\nrestoreLogin\(\);\s*$/,'\n'),context);
  let muted=false,writes=0;
  context.mockApi=async(url,options)=>{
    url=new URL(url,'https://retone.test/').pathname;
    if(url.endsWith('/messages'))return[];
    if(url.endsWith('/notifications')&&options?.method==='PATCH'){writes++;muted=JSON.parse(options.body).notifications_muted;return{notifications_muted:muted};}
    if(url==='/api/notifications/read')return{read:0};
    if(url.startsWith('/api/notifications'))return{notifications:[],cursor:0,unread:0};
    throw Error('unexpected API '+url);
  };
  vm.runInContext("signedInId='alice';signedIn='Alice';data={rooms:[{id:'room-a',name:'Test room',members:2}],appointments:[],agreements:[],reflections:[],insights:[],muted_rooms:[]};api=mockApi;queueFactChecks=()=>{};",context);
  vm.runInContext("popup('<p>first</p>');popup('<p>second</p>');",context);
  assert.equal(dom.window.document.querySelectorAll('.modal').length,1);assert.match(dom.window.document.querySelector('.modal').textContent,/second/);
  vm.runInContext('closePopup()',context);
  await vm.runInContext("openRoom('room-a')",context);
  vm.runInContext(read('public/app-notifications.js'),context);await flush();
  const button=dom.window.document.querySelector('.chat .room-notification-toggle');
  assert.ok(button);assert.equal(button.textContent,'알림 켜짐');assert.equal(dom.window.document.querySelectorAll('.chat [data-room-mute]').length,1);
  assert.equal(dom.window.document.querySelector('.chat [data-retone-notifications]'),null);
  await vm.runInContext('toggleRoomMute()',context);assert.equal(button.textContent,'알림 꺼짐');assert.equal(button.getAttribute('aria-pressed'),'false');
  await vm.runInContext('toggleRoomMute()',context);assert.equal(button.textContent,'알림 켜짐');assert.equal(writes,2);assert.equal(dom.window.document.querySelectorAll('.modal').length,0);
  dom.window.localStorage.setItem('retone-browser-notifications','1');
  await Promise.all([dom.window.retoneNotifications.open(),dom.window.retoneNotifications.open()]);
  assert.equal(dom.window.document.querySelectorAll('.modal').length,1);
  const device=dom.window.document.querySelector('#notice-enable');assert.equal(device.textContent,'기기 알림 켜짐');
  device.click();await flush();assert.equal(device.textContent,'기기 알림 꺼짐');assert.equal(dom.window.document.querySelector('#notice-enable'),device);assert.equal(dom.window.document.querySelectorAll('.modal').length,1);
  device.click();await flush();assert.equal(device.textContent,'기기 알림 켜짐');assert.equal(dom.window.document.querySelectorAll('#notice-enable').length,1);
  dom.window.document.querySelector('#notice-read-all').click();await flush();await flush();assert.equal(dom.window.document.querySelectorAll('.modal').length,1);
  vm.runInContext("signedInId=''",context);dom.window.retoneNotifications.sync();dom.window.close();
  console.log('Notification controls passed: one room switch, visible on/off state, no modal stacking, repeated opens, device toggle in place and read-all refresh.');
}
main().catch(error=>{console.error(error);process.exitCode=1});

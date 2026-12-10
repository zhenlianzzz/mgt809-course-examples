export class REngine {
  constructor(onStatus) {this.onStatus=onStatus;this.runtime=null;this.ready=false;this.busy=false;this.epoch=0;}
  async init() {
    const epoch=++this.epoch;this.ready=false;this.onStatus('loading','Starting R…');
    try {
      const {WebR,ChannelType}=await import('https://webr.r-wasm.org/v0.6.1/webr.mjs');
      if(epoch!==this.epoch)return;
      const r=new WebR({baseUrl:'https://webr.r-wasm.org/v0.6.1/',channelType:ChannelType.PostMessage,interactive:false});this.runtime=r;
      await r.init();if(epoch!==this.epoch){r.close();return;}
      this.onStatus('loading','Preparing MASS…');
      const installed=await r.evalRNumber('as.integer(requireNamespace("MASS", quietly = TRUE))');
      if(!installed)await r.installPackages(['MASS']);
      if(epoch!==this.epoch){r.close();return;}
      await r.evalRVoid('library(MASS)');
      const version=await r.evalRString('as.character(getRversion())');
      this.ready=true;this.onStatus('ready',`R ${version} + MASS ready`);
    }catch(e){if(epoch===this.epoch)this.onStatus('error','R could not load',e);}
  }
  async evaluate(code, type='string') {
    if(!this.ready)throw new Error('R is still loading. Wait for the ready indicator.');
    if(this.busy)throw new Error('R is finishing the current operation.');
    this.busy=true;this.onStatus('busy','Running R…');
    const epoch=this.epoch;
    let timer;
    try {
      return await Promise.race([
        type==='number'?this.runtime.evalRNumber(code):type==='void'?this.runtime.evalRVoid(code):this.runtime.evalRString(code),
        new Promise((_,reject)=>{this.cancel=reject;timer=setTimeout(()=>this.stop(),40000);})
      ]);
    }finally{clearTimeout(timer);if(epoch===this.epoch){this.cancel=null;this.busy=false;this.onStatus('ready','R ready');}}
  }
  stop(){const cancel=this.cancel;this.cancel=null;this.epoch++;this.busy=false;this.ready=false;cancel?.(new Error('R was stopped. Your code is preserved.'));try{this.runtime?.close();}catch{}this.onStatus('stopped','R stopped');this.init();}
}

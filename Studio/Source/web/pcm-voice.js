import '/pcm-fft.js'
'use strict'
// A single permanent playback node per linked PCM take. Acknowledgements
// release a finite number of slots. No decoding or graph mutation in process().
class RoomToneVoice extends AudioWorkletProcessor {
  constructor(options) {
    super()
    this.queue=[]
    this.offset=0
    this.armed=false
    this.started=false
    this.closed=false
    this.port.onmessage=({data})=>{
      if(this.closed)return
      if(data.stop){this.closed=true;this.queue.length=0;return}
      if(data.block){this.queue.push(data);return}
      if(Number.isSafeInteger(data.start)){this.at=data.start;this.armed=true}
    }
  }
  process(_,outputs) {
    if(this.closed)return false
    const dst=outputs[0][0]
    if(!this.armed)return true
    let i=0
    if(!this.started){
      if(currentFrame+dst.length<=this.at)return true
      if(currentFrame>this.at)return this.finish('late')
      i=this.at-currentFrame
      this.started=true
    }
    while(i<dst.length){
      const head=this.queue[0]
      if(!head)return this.finish('underflow')
      const n=Math.min(head.block.length-this.offset,dst.length-i)
      for(let j=0;j<n;j++)dst[i+j]=head.block[this.offset+j]
      i+=n
      this.offset+=n
      if(this.offset===head.block.length){
        this.offset=0
        this.queue.shift()
        if(head.last)return this.finish('ended')
        this.port.postMessage('next')
      }
    }
    return true
  }
  finish(reason){
    this.closed=true
    this.queue.length=0
    this.port.postMessage(reason)
    return false
  }
}
registerProcessor('roomtone-pcm-v1',RoomToneVoice)
const rtTransform = globalThis.RoomFFT.transform

// The Rust engine supplies both impulse responses. Block convolution only.
// Uniform 128-sample partitions with 50% overlap-save. Coefficients are
// transformed outside the rendering thread. History is common to both ears.
class RoomTonePartition extends AudioWorkletProcessor {
  constructor({processorOptions}){
    super()
    this.n=128
    this.parts=128
    this.saved=new Float32Array(this.n)
    this.blocks=Array.from({length:this.parts},()=>new Float64Array(512))
    this.head=0
    this.old=null
    this.now=processorOptions?.initial??null
    this.next=null
    this.scratch=new Float64Array(512)
    this.elapsed=0
    this.closed=false
    this.port.onmessage=({data})=>{
      if(this.closed)return
      if(data.stop){this.closed=true;this.old=this.now=this.next=null}
      else{
        this.next=data
        if(data.token!=null)this.port.postMessage({queued:data.token})
      }
    }
  }
  convolve(spec,out,transition,old){
    const tmp=this.scratch
    tmp.fill(0)
    for(let k=0,j=this.head;k<spec.length;k+=512,j=(j+127)&127){
      const block=this.blocks[j]
      for(let u=0;u<512;u+=2){
        tmp[u]+=block[u]*spec[k+u]-block[u+1]*spec[k+u+1]
        tmp[u+1]+=block[u]*spec[k+u+1]+block[u+1]*spec[k+u]
      }
    }
    rtTransform(tmp,true)
    for(let j=0;j<128;j++){
      const gain=transition>0?Math.min(1,(this.elapsed+j)/transition):1
      out[j]+=tmp[256+2*j]*(old?1-gain:gain)
    }
  }
  process(inputs,outputs){
    if(this.closed)return false
    const out=outputs[0],src=inputs[0]?.[0]
    if(out[0].length!==128){this.port.postMessage('unsupported-quantum');return false}
    if(this.next&&(!this.now||this.elapsed>=this.now.fade)){
      this.old=this.now;this.now=this.next;this.next=null
      this.elapsed=0
    }
    const block=this.blocks[this.head]
    block.fill(0)
    for(let j=0;j<128;j++){
      block[2*j]=this.saved[j]
      block[256+2*j]=this.saved[j]=src?src[j]:0
    }
    rtTransform(block,false)
    if(this.now){
      for(let i=0;i<2;i++){
        out[i].fill(0)
        if(this.old)this.convolve(this.old.ears[i],out[i],this.now.fade,true)
        this.convolve(this.now.ears[i],out[i],this.now.fade,false)
      }
      this.elapsed+=128
      if(this.elapsed>=this.now.fade)this.old=null
    }
    this.head=(this.head+1)&127
    return true
  }
}
registerProcessor('roomtone-partition-v1',RoomTonePartition)

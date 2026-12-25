// Loaded by the page and the AudioWorklet. No Web Audio graph access.
(() => {
'use strict'
// Shared FFT for 128-frame Web Audio partitions, interleaved complex data.
function rtTransform(a,reverse){
  for(let i=1,j=0;i<256;i++){
    let bit=128
    while(j&bit){j^=bit;bit>>=1}
    j^=bit
    if(i<j){
      let re=a[2*i],im=a[2*i+1]
      a[2*i]=a[2*j];a[2*i+1]=a[2*j+1]
      a[2*j]=re;a[2*j+1]=im
    }
  }
  for(let h=1;h<256;h*=2){
    const angle=(reverse?1:-1)*Math.PI/h,c=Math.cos(angle),s=Math.sin(angle)
    for(let i=0;i<512;i+=4*h){
      let x=1,y=0
      for(let j=i;j<i+2*h;j+=2){
        const k=j+2*h,r=a[k]*x-a[k+1]*y,v=a[k]*y+a[k+1]*x
        a[k]=a[j]-r;a[k+1]=a[j+1]-v
        a[j]+=r;a[j+1]+=v
        const z=x*c-y*s;y=x*s+y*c;x=z
      }
    }
  }
  if(reverse)for(let j=0;j<512;j++)a[j]/=256
}


function encode(channel){
  if(!channel.length || channel.length>16384)throw RangeError('分区响应帧数越界')
  const bins=new Float64Array(Math.ceil(channel.length/128)*512)
  for(let j=0;j<channel.length;j+=128){
    const frame=bins.subarray(j*4,j*4+512)
    for(let k=0;k<128&&j+k<channel.length;k++)frame[2*k]=Math.fround(channel[j+k])
    rtTransform(frame,false)
  }
  return bins
}
globalThis.RoomFFT=Object.freeze({transform:rtTransform,encode})
})()

export interface PathResult { pressure: [number,number,number]; hits:number; geometric_m:number; delay_ms:number }
export interface Result { schema:'roomtone.result/1.0'|'roomtone.result/1.1'; engine:string; pairs:Array<{source:string; receiver:string; direct:PathResult;early:PathResult[]}>; grid:unknown[] }
export function calculate(base:string|URL,scene:unknown,timeout?:number):Promise<Result>;

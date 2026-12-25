export interface Options {
 level?: 'L1'|'L2'|'L3'
 backend?: 'cpu'|'gpu'|'auto'
 seed?: number
 workers?: number
 priority?: 0|1|2|3
 timeout_ms?: number
 memory_mib?: number
 max_work?: number
 require_reviewed?: boolean
 allow_fallback?: boolean
}
export type Query<T=unknown> = {schema:'roomtone.compute/2.0', method:string, input:T, options?:Options,include_request?:boolean}
export type Evidence = { request_sha256:string, input_sha256:string, result_sha256?:string,run:{elapsed_ms:number,quality:Record<string,unknown>}}
export type Computation<T=unknown> = {schema:'roomtone.record/2.0',version:string} & ({ok:true,result:T,audit:Evidence}|{ok:false,error:{message:string,code:string},audit?:Evidence})
export type Job = {id:string|number,state:string}
export declare function client(base:string|URL): {
 submit(q: Query): Promise<Job>
 status(id:Job['id']):Promise<Job>
 cancel(id:Job['id']):Promise<Job>
 result<T=unknown>(id:Job['id']):Promise<Computation<T>>
 compute<T=unknown>(method:string,input:unknown,options?:Options,signal?:AbortSignal,onProgress?:(job: Job)=>void): Promise<Computation<T>>
}


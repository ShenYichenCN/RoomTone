//! Optional, runtime-loaded OpenCL 1.2. No host memory is borrowed by the device
//! after creation. No library names, code or flags come from a request.
#![deny(unsafe_op_in_unsafe_fn)]
use super::{
    Context, Result,
    fdtd::{Grid, Output},
};
use libloading::Library;
use std::{
    ffi::{CStr, c_char, c_void},
    mem::size_of,
    ptr::{null, null_mut},
};
type H = *mut c_void;
type Release = unsafe extern "system" fn(H) -> i32;
type Notify = Option<unsafe extern "system" fn(*const c_char, *const c_void, usize, H)>;
type Built = Option<unsafe extern "system" fn(H, H)>;
struct Owned<'a>(H, Release, std::marker::PhantomData<&'a Library>);
impl Drop for Owned<'_> {
    fn drop(&mut self) {
        // SAFETY: handle was created by this API, release corresponds to its type.
        unsafe {
            (self.1)(self.0);
        }
    }
}
fn check(status: i32, name: &str) -> Result<()> {
    if status == 0 {
        Ok(())
    } else {
        Err(format!("runtime: OpenCL {name} error {status}"))
    }
}
#[cfg(windows)]
fn system_loader() -> Result<std::path::PathBuf> {
    use std::os::windows::ffi::OsStringExt;
    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn GetSystemDirectoryW(buffer: *mut u16, size: u32) -> u32;
    }
    let mut buffer = vec![0u16; 32768];
    // SAFETY: the writable buffer has exactly the supplied capacity in UTF-16 units.
    let len = unsafe { GetSystemDirectoryW(buffer.as_mut_ptr(), buffer.len() as u32) } as usize;
    if len == 0 || len >= buffer.len() {
        return Err("unsupported: unable to locate the system directory".into());
    }
    let root = std::ffi::OsString::from_wide(&buffer[..len]);
    Ok(std::path::PathBuf::from(root).join("OpenCL.dll"))
}
macro_rules! opencl{
 ($($name:ident($($arg:ty),*)->$ret:ty;)*)=>{
 #[allow(non_snake_case)]
 struct Api{
    $($name:unsafe extern "system" fn($($arg),*)->$ret,)*
    _life:Library
 }
 impl Api{
    fn load()->Result<Self>{
        #[cfg(windows)]
        let path=system_loader()?;
        #[cfg(target_os="macos")]
        let path="/System/Library/Frameworks/OpenCL.framework/OpenCL";
        #[cfg(not(any(windows,target_os="macos")))]
        let path="libOpenCL.so.1";
        // SAFETY: fixed system ICD loader, signatures are the OpenCL 1.2 C ABI.
        unsafe{
            let lib=Library::new(path).map_err(|e|format!("unsupported: OpenCL library {e}"))?;
            Ok(Self{
                $($name:*lib.get(concat!(stringify!($name),"\0").as_bytes()).map_err(|e|format!("unsupported: OpenCL symbol {e}"))?,)*
                _life:lib
            })
        }
    }
 }
 }}
opencl! {
 clGetPlatformIDs(u32,*mut H,*mut u32)->i32;
 clGetDeviceIDs(H,u64,u32,*mut H,*mut u32)->i32;
 clGetDeviceInfo(H,u32,usize,*mut c_void,*mut usize)->i32;
 clCreateContext(*const isize,u32,*const H,Notify,H,*mut i32)->H;
 clCreateCommandQueue(H,H,u64,*mut i32)->H;
 clCreateProgramWithSource(H,u32,*const *const c_char,*const usize,*mut i32)->H;
 clBuildProgram(H,u32,*const H,*const c_char,Built,H)->i32;
 clGetProgramBuildInfo(H,H,u32,usize,*mut c_void,*mut usize)->i32;
 clCreateKernel(H,*const c_char,*mut i32)->H;
 clCreateBuffer(H,u64,usize,H,*mut i32)->H;
 clEnqueueReadBuffer(H,H,u32,usize,usize,H,u32,*const H,*mut H)->i32;
 clSetKernelArg(H,u32,usize,*const c_void)->i32;
 clEnqueueNDRangeKernel(H,H,u32,*const usize,*const usize,*const usize,u32,*const H,*mut H)->i32;
 clFinish(H)->i32;
 clReleaseMemObject(H)->i32;
 clReleaseKernel(H)->i32;
 clReleaseProgram(H)->i32;
 clReleaseCommandQueue(H)->i32;
 clReleaseContext(H)->i32;
}
impl Api {
    fn own(&self, h: H, status: i32, free: Release, what: &str) -> Result<Owned<'_>> {
        check(status, what)?;
        if h.is_null() {
            return Err(format!("runtime: null OpenCL {what}"));
        }
        Ok(Owned(h, free, std::marker::PhantomData))
    }
    fn info(&self, device: H, field: u32) -> Result<String> {
        let mut raw = [0u8; 16384];
        // SAFETY: writable output slice is of the exact declared byte length.
        unsafe {
            check(
                (self.clGetDeviceInfo)(
                    device,
                    field,
                    raw.len(),
                    raw.as_mut_ptr().cast(),
                    null_mut(),
                ),
                "device info",
            )?;
        }
        Ok(CStr::from_bytes_until_nul(&raw)
            .map_err(|e| e.to_string())?
            .to_string_lossy()
            .into_owned())
    }
    fn buffer<T: Copy>(&self, ctx: H, v: &[T]) -> Result<Owned<'_>> {
        let mut e = 0;
        // SAFETY: READ_WRITE | COPY_HOST_PTR. ICD copies the immutable backing storage synchronously.
        let h = unsafe {
            (self.clCreateBuffer)(
                ctx,
                1 | 32,
                std::mem::size_of_val(v),
                v.as_ptr().cast_mut().cast(),
                &mut e,
            )
        };
        self.own(h, e, self.clReleaseMemObject, "buffer")
    }
    fn arg<T: Copy>(&self, k: H, index: u32, v: T) -> Result<()> {
        // SAFETY: clSetKernelArg copies the provided scalar or buffer handle for this kernel.
        unsafe {
            check(
                (self.clSetKernelArg)(k, index, size_of::<T>(), (&v as *const T).cast()),
                "set argument",
            )
        }
    }
    fn launch(&self, queue: H, k: H, n: usize) -> Result<()> {
        // SAFETY: caller sizes global NDRange to the allocated buffer lengths.
        unsafe {
            check(
                (self.clEnqueueNDRangeKernel)(
                    queue,
                    k,
                    1,
                    null(),
                    &n,
                    null(),
                    0,
                    null(),
                    null_mut(),
                ),
                "kernel",
            )
        }
    }
    fn read(&self, queue: H, buffer: H, v: &mut [f64]) -> Result<()> {
        // SAFETY: both buffers have matching lengths, blocking read completes before v is returned.
        unsafe {
            check(
                (self.clEnqueueReadBuffer)(
                    queue,
                    buffer,
                    1,
                    0,
                    std::mem::size_of_val(v),
                    v.as_mut_ptr().cast(),
                    0,
                    null(),
                    null_mut(),
                ),
                "readback",
            )
        }
    }
}
pub(crate) fn solve(g: &Grid, c: &Context) -> Result<Output> {
    let a = Api::load()?;
    let mut count = 0;
    let mut platforms = [null_mut(); 32];
    // SAFETY: bounded platform/device arrays, no user callbacks. Lifetime of a outlasts all handles.
    unsafe {
        check(
            (a.clGetPlatformIDs)(32, platforms.as_mut_ptr(), &mut count),
            "platforms",
        )?;
        let mut best = None;
        for &p in platforms.iter().take(count as usize) {
            let mut n = 0;
            let mut devices = [null_mut(); 32];
            if (a.clGetDeviceIDs)(p, 4, 32, devices.as_mut_ptr(), &mut n) != 0 {
                continue;
            }
            for &d in devices.iter().take(n as usize) {
                if !a
                    .info(d, 0x1030)?
                    .split_whitespace()
                    .any(|x| x == "cl_khr_fp64")
                {
                    continue;
                }
                if let Ok(filter) = std::env::var("ROOMTONE_OPENCL_MATCH") {
                    if !a
                        .info(d, 0x102b)?
                        .to_lowercase()
                        .contains(&filter.to_lowercase())
                    {
                        continue;
                    }
                }
                let mut units = 0u32;
                check(
                    (a.clGetDeviceInfo)(d, 0x1002, 4, (&mut units as *mut u32).cast(), null_mut()),
                    "compute units",
                )?;
                if best.is_none_or(|(u, _)| u < units) {
                    best = Some((units, d))
                }
            }
        }
        let (_, d) = best.ok_or("unsupported: no FP64-capable OpenCL GPU")?;
        let device = format!(
            "opencl-fp64 {} driver {}",
            a.info(d, 0x102b)?,
            a.info(d, 0x102d)?
        );
        let mut e = 0;
        let ctx = a.own(
            (a.clCreateContext)(null(), 1, &d, None, null_mut(), &mut e),
            e,
            a.clReleaseContext,
            "context",
        )?;
        let queue = a.own(
            (a.clCreateCommandQueue)(ctx.0, d, 0, &mut e),
            e,
            a.clReleaseCommandQueue,
            "queue",
        )?;
        let code = include_bytes!("fdtd.cl");
        let program = a.own(
            (a.clCreateProgramWithSource)(ctx.0, 1, &code.as_ptr().cast(), &code.len(), &mut e),
            e,
            a.clReleaseProgram,
            "program",
        )?;
        let status = (a.clBuildProgram)(
            program.0,
            1,
            &d,
            c"-cl-std=CL1.2".as_ptr(),
            None,
            null_mut(),
        );
        if status != 0 {
            let mut log = [0u8; 8192];
            (a.clGetProgramBuildInfo)(
                program.0,
                d,
                0x1183,
                log.len(),
                log.as_mut_ptr().cast(),
                null_mut(),
            );
            return Err(format!(
                "runtime: OpenCL build {status}: {}",
                String::from_utf8_lossy(&log).trim_matches('\0')
            ));
        }
        let k = a.own(
            (a.clCreateKernel)(program.0, c"advance".as_ptr(), &mut e),
            e,
            a.clReleaseKernel,
            "advance",
        )?;
        let read = a.own(
            (a.clCreateKernel)(program.0, c"gather".as_ptr(), &mut e),
            e,
            a.clReleaseKernel,
            "gather",
        )?;
        let mut u = a.buffer(ctx.0, &g.current)?;
        let mut prev = a.buffer(ctx.0, &g.previous)?;
        let mask = a.buffer(ctx.0, &g.mask)?;
        let beta = a.buffer(ctx.0, &g.beta)?;
        let indices = a.buffer(ctx.0, &g.probes)?;
        let mut samples = vec![0.; g.probes.len() * g.injection.len()];
        let frames = a.buffer(ctx.0, &samples)?;
        a.arg(k.0, 2, mask.0)?;
        a.arg(k.0, 3, beta.0)?;
        a.arg(k.0, 4, g.n[0] as u32)?;
        a.arg(k.0, 5, (g.n[0] * g.n[1]) as u32)?;
        a.arg(k.0, 6, g.lambda2)?;
        a.arg(k.0, 7, g.source)?;
        a.arg(read.0, 1, indices.0)?;
        a.arg(read.0, 2, frames.0)?;
        for (i, &inject) in g.injection.iter().enumerate() {
            if i % 64 == 0 {
                c.check()?;
                check((a.clFinish)(queue.0), "synchronize")?;
            }
            a.arg(k.0, 0, u.0)?;
            a.arg(k.0, 1, prev.0)?;
            a.arg(k.0, 8, inject)?;
            a.launch(queue.0, k.0, g.ncell)?;
            std::mem::swap(&mut u, &mut prev);
            a.arg(read.0, 0, u.0)?;
            a.arg(read.0, 3, (i * g.probes.len()) as u32)?;
            a.launch(queue.0, read.0, g.probes.len())?;
            c.step(1);
        }
        let mut last = vec![0.; g.ncell];
        a.read(queue.0, frames.0, &mut samples)?;
        a.read(queue.0, u.0, &mut last)?;
        Ok(Output {
            samples,
            last,
            device,
        })
    }
}

use roomtone_acoustic::v2::realtime::*;
use std::alloc::{GlobalAlloc, Layout, System};
use std::cell::Cell;
struct Count;
thread_local! {static TRACK:Cell<Option<usize>>=const{Cell::new(None)};}
fn bump() {
    let _ = TRACK.try_with(|v| {
        if let Some(n) = v.get() {
            v.set(Some(n + 1))
        }
    });
}
// SAFETY: all alloc/dealloc calls are forwarded to System with identical layout.
unsafe impl GlobalAlloc for Count {
    unsafe fn alloc(&self, l: Layout) -> *mut u8 {
        bump();
        unsafe { System.alloc(l) }
    }
    unsafe fn dealloc(&self, p: *mut u8, l: Layout) {
        bump();
        unsafe { System.dealloc(p, l) }
    }
}
#[global_allocator]
static GLOBAL: Count = Count;
#[test]
fn matrix_continuity() {
    let mut m = Matrix::new(Bank::prepare(2, 2, 2, vec![1., 0., 0., 0., 0., 0., 1., 0.]).unwrap());
    let mut b = Bank::prepare(2, 2, 2, vec![0., 0., 0., 1., 0., 1., 0., 0.]).unwrap();
    let mut out = [0.; 4];
    TRACK.with(|t| t.set(Some(0)));
    m.process(&[2., 4.], &mut out[..2]).unwrap();
    m.begin_transition(&mut b, 2).unwrap();
    assert_eq!(
        m.begin_transition(&mut b, 2),
        Err(ProcessError::TransitionBusy)
    );
    assert_eq!(
        m.process(&[0., 1., f64::NAN, 1.], &mut out),
        Err(ProcessError::NonFinite)
    );
    m.process(&[10., 20., 1., 2.], &mut out).unwrap();
    let n = TRACK.with(|t| t.replace(None));
    assert_eq!(n, Some(0));
    assert_eq!(out, [7., 11., 20., 10.]);
    assert!(m.process(&[0.], &mut out).is_err());
}
#[test]
fn gain_linked() {
    let mut c = Compressor::prepare(2, 48000, -12., 4., 1., 80.).unwrap();
    let mut v = [1., 0.25].repeat(5000);
    c.process(&mut v).unwrap();
    assert!((20. * v[9998].log10() + 9.).abs() < 1e-9);
    assert_eq!(v[9998], 4. * v[9999]);
}
#[test]
fn chunk_equivalence() {
    let bank = || Bank::prepare(1, 1, 7, vec![0.5, -0.2, 0., 0., 0., 0.1, 0.3]).unwrap();
    let x = (0..1039).map(|i| ((i * 7) % 11) as f64).collect::<Vec<_>>();
    let mut a = vec![0.; x.len()];
    let mut b = a.clone();
    Matrix::new(bank()).process(&x, &mut a).unwrap();
    let mut m = Matrix::new(bank());
    for (i, o) in x.chunks(17).zip(b.chunks_mut(17)) {
        m.process(i, o).unwrap()
    }
    assert_eq!(a, b);
    for i in 6..x.len() {
        assert!(
            (a[i] - (0.5 * x[i] - 0.2 * x[i - 1] + 0.1 * x[i - 5] + 0.3 * x[i - 6])).abs() < 1e-12
        );
    }
}

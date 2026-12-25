//! Complex restarted GMRES with right Jacobi preconditioning.
//! Reorthogonalized Arnoldi, complex unitary Givens, checked true residual.
use super::{numeric::*, *};
use nalgebra::DVector;
use serde_json::json;
type V = DVector<C>;
pub(crate) fn gmres<F: Fn(&V) -> V>(
    b: &V,
    diag: &V,
    mul: F,
    nnz: usize,
    stored: usize,
    c: &Context,
) -> Result<(V, f64)> {
    let inv = diag.map(|d| if d.norm() > 1e-20 { ONE / d } else { ONE });
    solve(
        b,
        mul,
        |v| v.component_mul(&inv),
        nnz,
        stored,
        "right-Jacobi GMRES",
        c,
    )
}
pub(crate) fn solve<F: Fn(&V) -> V, P: Fn(&V) -> V>(
    b: &V,
    mul: F,
    pre: P,
    nnz: usize,
    stored: usize,
    name: &str,
    c: &Context,
) -> Result<(V, f64)> {
    let n = b.len();
    let scale = b.norm();
    if !scale.is_finite() || scale < 1e-25 {
        return Err("nonconvergence: unexcited or degenerate system".into());
    }
    let mut x = V::zeros(n);
    let restart = n.min(96);
    let mut steps = 0;
    let mut r = b.clone();
    let mut residual = 1.;
    for _ in 0..32 {
        let mut basis = Vec::with_capacity(restart + 1);
        let beta = r.norm();
        basis.push(r.unscale(beta));
        let mut g = vec![ZERO; restart + 1];
        g[0] = C::new(beta, 0.);
        let mut h = vec![vec![ZERO; restart]; restart + 1];
        let mut rotations: Vec<(f64, C)> = vec![];
        for j in 0..restart {
            c.work((nnz + n * (4 * j + 10)) as u64)?;
            steps += 1;
            let mut w = mul(&pre(&basis[j]));
            for _ in 0..2 {
                for i in 0..=j {
                    let coeff = basis[i].dotc(&w);
                    h[i][j] += coeff;
                    w.axpy(-coeff, &basis[i], ONE);
                }
            }
            let sub = w.norm();
            if !sub.is_finite() {
                return Err("numeric: invalid Arnoldi basis".into());
            }
            h[j + 1][j] = C::new(sub, 0.);
            for (i, &(a, s)) in rotations.iter().enumerate() {
                let (u, v) = (h[i][j], h[i + 1][j]);
                h[i][j] = a * u + s * v;
                h[i + 1][j] = a * v - s.conj() * u;
            }
            let u = h[j][j];
            let size = u.norm().hypot(sub);
            if size < 1e-25 || !size.is_finite() {
                return Err("nonconvergence: singular Hessenberg".into());
            }
            let a = u.norm() / size;
            let s = if u.norm() == 0. {
                ONE
            } else {
                u / u.norm() * (sub / size)
            };
            rotations.push((a, s));
            h[j][j] = a * u + s * sub;
            g[j + 1] = -s.conj() * g[j];
            g[j] *= a;
            if g[j + 1].norm() <= scale * 1e-10 || sub < 1e-20 {
                break;
            }
            basis.push(w.unscale(sub));
        }
        let m = rotations.len();
        for i in (0..m).rev() {
            let rem = (i + 1..m).map(|j| h[i][j] * g[j]).sum::<C>();
            g[i] = (g[i] - rem) / h[i][i];
            x.axpy(g[i], &pre(&basis[i]), ONE);
        }
        c.work(nnz as u64)?;
        r = b - mul(&x);
        residual = r.norm() / scale;
        if residual <= 1e-9 && x.iter().all(|z| z.is_finite()) {
            c.numerical(json!({"method":name,"iterations":steps,"restart":restart,"stored_coefficients":stored,"matvec_entries":nnz,"true_relative_residual":residual}));
            return Ok((x, residual));
        }
    }
    Err(format!(
        "nonconvergence: GMRES after {steps} iterations, relative residual {residual}"
    ))
}

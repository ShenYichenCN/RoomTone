//! Exact relative-translation reuse on the structured panel mesh. No kernel
//! truncation. Two box faces always share at least one tangential axis.
//! For each pair of lines, A[i,j] depends on j-i. Uniform laws per face.
use super::*;
struct Lines {
    axis: usize,
    normal: usize,
    rows: Vec<Vec<usize>>,
}
struct Pair<'a> {
    rows: &'a Lines,
    cols: &'a Lines,
    count: usize,
}
struct Block<'a> {
    pair: Pair<'a>,
    coeff: Vec<C>,
}
fn lines(mesh: &Mesh, size: Point, div: [usize; 3]) -> Result<Vec<Lines>> {
    let mut sets = vec![];
    for (normal, tag) in geo::BOX_NAMES.iter().enumerate() {
        for axis in (0..3).filter(|&x| x != normal / 2) {
            let mut lines = BTreeMap::new();
            for (i, f) in mesh.faces.iter().enumerate().filter(|(_, x)| x.tag == *tag) {
                let mut key = f.nodes.map(|j| {
                    std::array::from_fn::<_, 3, _>(|a| {
                        (mesh.v[j][a] * div[a] as f64 / size[a]).round() as usize
                    })
                });
                let origin = key.iter().map(|q| q[axis]).min().unwrap();
                for p in &mut key {
                    p[axis] -= origin;
                }
                let row = lines
                    .entry(key)
                    .or_insert_with(|| vec![usize::MAX; div[axis]]);
                if origin >= row.len() || row[origin] != usize::MAX {
                    return Err("invalid translation on BEM grid".into());
                }
                row[origin] = i;
            }
            if lines.is_empty() || lines.values().any(|r| r.contains(&usize::MAX)) {
                return Err("incomplete BEM grid line".into());
            }
            sets.push(Lines {
                axis,
                normal,
                rows: lines.into_values().collect(),
            })
        }
    }
    Ok(sets)
}
fn pairs(sets: &[Lines], div: [usize; 3]) -> Vec<Pair<'_>> {
    let mut out = vec![];
    for a in sets {
        for b in sets {
            let axis = (0..3)
                .filter(|&x| x != a.normal / 2 && x != b.normal / 2)
                .max_by_key(|&x| div[x])
                .unwrap();
            if a.axis == axis && b.axis == axis {
                out.push(Pair {
                    rows: a,
                    cols: b,
                    count: a.rows.len() * b.rows.len() * (2 * div[axis] - 1),
                })
            }
        }
    }
    out
}
fn entry(mesh: &Mesh, bc: &[Condition], k: f64, i: usize, j: usize) -> (C, C) {
    let (s, mut d) = kernels(mesh.faces[i].centre, &mesh.faces[j], &mesh.v, k, i == j);
    if i == j {
        d += 0.5
    }
    if let Some(p) = bc[j].fixed {
        (-s, -d * p)
    } else {
        (d - s * bc[j].ratio, s * bc[j].offset)
    }
}
pub(super) fn run(
    mesh: &Mesh,
    q: &Problem,
    bc: &[Condition],
    k: f64,
    mut b: Vector,
    c: &Context,
) -> Result<(Vector, f64)> {
    let Domain::Box { size_m, divisions } = &q.domain else {
        unreachable!()
    };
    let sets = lines(mesh, *size_m, *divisions)?;
    let todo = pairs(&sets, *divisions);
    let n = b.len();
    let stored = todo.iter().map(|p| p.count).sum::<usize>();
    c.memory(
        stored * 16
            + n * 5200
            + mesh.elements.len() * 450
            + (q.probes_m.len() + n) * q.hz.len() * 200,
    )?;
    c.work((stored * 64 + n * n) as u64)?;
    let mut diag = Vector::zeros(n);
    let mut blocks = vec![];
    for pair in todo {
        let mut coeff = Vec::with_capacity(pair.count);
        let width = pair.rows.rows[0].len();
        let mut rhs = vec![ZERO; 2 * width - 1];
        for r in &pair.rows.rows {
            c.check()?;
            for col in &pair.cols.rows {
                for (l, y) in rhs.iter_mut().enumerate() {
                    let i = r[(width - 1).saturating_sub(l)];
                    let j = col[l.saturating_sub(width - 1)];
                    let (a, d) = entry(mesh, bc, k, i, j);
                    *y = d;
                    if i == j {
                        diag[i] = a;
                    }
                    coeff.push(a);
                }
                for (idx, &i) in r.iter().enumerate() {
                    b[i] += rhs[width - 1 - idx..2 * width - 1 - idx].iter().sum::<C>();
                }
            }
        }
        blocks.push(Block { pair, coeff });
    }
    c.used("structured-panel-translation@1");
    c.numerical(json!({"matrix":"line Toeplitz","kernel_entries":stored,"full_entries":n*n,"stored_ratio":stored as f64/(n*n) as f64}));
    let apply = |x: &Vector| {
        let mut y = Vector::zeros(n);
        let mut colbuf = Vec::with_capacity(n);
        for block in &blocks {
            let cols = &block.pair.cols.rows;
            let width = cols[0].len();
            colbuf.clear();
            for col in cols {
                colbuf.extend(col.iter().map(|&j| x[j]));
            }
            let mut start = 0;
            for row in &block.pair.rows.rows {
                for (i, &t) in row.iter().enumerate() {
                    let mut sum = ZERO;
                    let mut offset = start + width - 1 - i;
                    for vals in colbuf.chunks_exact(width) {
                        for (&v, &a) in vals.iter().zip(&block.coeff[offset..offset + width]) {
                            sum += v * a;
                        }
                        offset += 2 * width - 1;
                    }
                    y[t] += sum;
                }
                start += cols.len() * (2 * width - 1);
            }
        }
        y
    };
    // Rows on prescribed-pressure faces contain a first-kind single-layer operator.
    // Solve dense local diagonal blocks there to balance flux and pressure unknowns.
    let mut groups = BTreeMap::<&str, Vec<usize>>::new();
    for (i, f) in mesh.faces.iter().enumerate() {
        if bc[i].fixed.is_some() {
            groups.entry(&f.tag).or_default().push(i)
        }
    }
    let mut blocks_inv = vec![];
    let mut extra = 0;
    c.memory(
        (stored + n * 128) * 16
            + n * 5200
            + mesh.elements.len() * 450
            + (q.probes_m.len() + n) * q.hz.len() * 200
            + 128 * 128 * 96,
    )?;
    for ids in groups.values() {
        for chunk in ids.chunks(128) {
            let m = chunk.len();
            c.work((m * m * (64 + m)) as u64)?;
            let a = Matrix::from_fn(m, m, |i, j| entry(mesh, bc, k, chunk[i], chunk[j]).0);
            let inv = a
                .try_inverse()
                .ok_or("nonconvergence: singular pressure preconditioner")?;
            blocks_inv.push((chunk, inv));
            extra += m * m;
        }
    }
    if extra == 0 {
        return super::super::krylov::gmres(&b, &diag, apply, n * n, stored, c);
    }
    let ip = diag.map(|d| if d.norm() > 1e-20 { ONE / d } else { ONE });
    let pre = |v: &Vector| {
        let mut y = v.component_mul(&ip);
        for (indices, inv) in &blocks_inv {
            let z = inv * Vector::from_fn(indices.len(), |i, _| v[indices[i]]);
            for (k, &i) in indices.iter().enumerate() {
                y[i] = z[k]
            }
        }
        y
    };
    super::super::krylov::solve(
        &b,
        apply,
        pre,
        n * n + extra,
        stored + extra,
        "pressure block GMRES",
        c,
    )
}

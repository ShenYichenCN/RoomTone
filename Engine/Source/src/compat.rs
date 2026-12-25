//! Scalar compatibility adapter derived from the archived v1 probe. See ASSETS.tsv.
#![deny(unsafe_op_in_unsafe_fn)]

use std::panic::{AssertUnwindSafe, catch_unwind};

pub const ABI_VERSION_V1: u32 = 0x0001_0000;

/// C-layout input: 3 room dimensions, source XYZ, listener XYZ, temperature C.
#[repr(C)]
#[derive(Clone, Copy, Debug)]
pub struct RoomtoneDirectInputV1 {
    pub size_x_m: f64,
    pub size_y_m: f64,
    pub size_z_m: f64,
    pub source_x_m: f64,
    pub source_y_m: f64,
    pub source_z_m: f64,
    pub listener_x_m: f64,
    pub listener_y_m: f64,
    pub listener_z_m: f64,
    pub temperature_c: f64,
}

/// C-layout result: geometric range, clamped model range, propagation time, 1/r pressure.
#[repr(C)]
#[derive(Clone, Copy, Debug, Default, PartialEq)]
pub struct RoomtoneDirectOutputV1 {
    pub geometric_distance_m: f64,
    pub model_distance_m: f64,
    pub delay_ms: f64,
    pub relative_pressure: f64,
}

/// This is deliberately a narrow independent slice, not a RoomTone engine port.
pub fn direct_v1(input: RoomtoneDirectInputV1) -> Result<RoomtoneDirectOutputV1, i32> {
    let size = [input.size_x_m, input.size_y_m, input.size_z_m];
    if !size
        .into_iter()
        .chain([input.temperature_c])
        .all(f64::is_finite)
    {
        return Err(-4);
    }
    if !(1.0..=60.0).contains(&input.size_x_m)
        || !(1.0..=60.0).contains(&input.size_y_m)
        || !(1.0..=20.0).contains(&input.size_z_m)
        || !(-10.0..=40.0).contains(&input.temperature_c)
    {
        return Err(-2);
    }
    let points = [
        input.source_x_m,
        input.source_y_m,
        input.source_z_m,
        input.listener_x_m,
        input.listener_y_m,
        input.listener_z_m,
    ];
    if !points.into_iter().all(f64::is_finite) {
        return Err(-4);
    }
    for (point, bounds) in [
        ([input.source_x_m, input.source_y_m, input.source_z_m], size),
        (
            [input.listener_x_m, input.listener_y_m, input.listener_z_m],
            size,
        ),
    ] {
        for axis in 0..3 {
            if point[axis] < 0.15 || point[axis] > bounds[axis] - 0.15 {
                return Err(-3);
            }
        }
    }
    let dx = input.source_x_m - input.listener_x_m;
    let dy = input.source_y_m - input.listener_y_m;
    let dz = input.source_z_m - input.listener_z_m;
    let geometric_distance_m = dx.hypot(dy).hypot(dz);
    let model_distance_m = geometric_distance_m.max(0.25);
    let speed_m_s = 331.3 + 0.606 * input.temperature_c;
    Ok(RoomtoneDirectOutputV1 {
        geometric_distance_m,
        model_distance_m,
        delay_ms: model_distance_m / speed_m_s * 1000.0,
        relative_pressure: (1.0 / model_distance_m).min(2.0),
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn roomtone_acoustic_abi_version() -> u32 {
    ABI_VERSION_V1
}

/// Status: 0 success; -1 null pointers; -2 unsupported room/temperature;
/// -3 positions outside the existing box contract; -4 non-finite input; -127 caught panic.
/// Caller retains and owns both C-layout pointers. No Rust allocation crosses this ABI.
///
/// # Safety
/// For a non-null request, `request` must be aligned, readable for one complete
/// `RoomtoneDirectInputV1`, and valid for this call. For a non-null result,
/// `result` must be aligned, writable for one complete `RoomtoneDirectOutputV1`,
/// and valid for this call. The pointers may not alias a concurrently-mutated
/// allocation. Null pointers are detected and return `-1` without dereferencing.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn roomtone_direct_v1(
    request: *const RoomtoneDirectInputV1,
    result: *mut RoomtoneDirectOutputV1,
) -> i32 {
    if request.is_null() || result.is_null() {
        return -1;
    }
    let outcome = catch_unwind(AssertUnwindSafe(|| {
        let input = unsafe { *request };
        direct_v1(input)
    }));
    match outcome {
        Ok(Ok(value)) => {
            unsafe { result.write(value) };
            0
        }
        Ok(Err(code)) => {
            unsafe { result.write(RoomtoneDirectOutputV1::default()) };
            code
        }
        Err(_) => {
            unsafe { result.write(RoomtoneDirectOutputV1::default()) };
            -127
        }
    }
}

/// Experimental, bounded, item-wise direct path batch. Returns 0 after
/// processing all items, with a separate scalar v1 status for each item.
///
/// # Safety
/// All three arrays must have capacity for count correctly aligned items.
/// They must be disjoint, live for the call and exclusively owned by the caller.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn roomtone_direct_batch_v1(
    inputs: *const RoomtoneDirectInputV1,
    count: usize,
    outputs: *mut RoomtoneDirectOutputV1,
    statuses: *mut i32,
) -> i32 {
    if count == 0 || count > 65536 {
        return -5;
    }
    if inputs.is_null() || outputs.is_null() || statuses.is_null() {
        return -1;
    }
    if !inputs.is_aligned() || !outputs.is_aligned() || !statuses.is_aligned() {
        return -6;
    }
    for i in 0..count {
        // SAFETY: callers supply three disjoint buffers with count elements.
        unsafe {
            statuses
                .add(i)
                .write(roomtone_direct_v1(inputs.add(i), outputs.add(i)));
        }
    }
    0
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::mem::size_of;

    fn request(source: [f64; 3], listener: [f64; 3], temperature_c: f64) -> RoomtoneDirectInputV1 {
        RoomtoneDirectInputV1 {
            size_x_m: 8.0,
            size_y_m: 9.0,
            size_z_m: 3.0,
            source_x_m: source[0],
            source_y_m: source[1],
            source_z_m: source[2],
            listener_x_m: listener[0],
            listener_y_m: listener[1],
            listener_z_m: listener[2],
            temperature_c,
        }
    }

    #[test]
    fn ffi_layout_has_explicit_scalar_sizes() {
        assert_eq!(size_of::<RoomtoneDirectInputV1>(), 80);
        assert_eq!(size_of::<RoomtoneDirectOutputV1>(), 32);
    }

    #[test]
    fn agrees_with_existing_analytic_direct_formula() {
        for (src, rx, temp) in [
            ([2.0, 2.0, 1.5], [5.0, 6.0, 1.5], 20.0),
            ([2.0, 3.0, 1.5], [5.0, 3.0, 1.5], -10.0),
            ([0.15, 0.15, 0.15], [0.25, 0.15, 0.15], 40.0),
        ] {
            let got = direct_v1(request(src, rx, temp)).expect("valid input");
            let geometric = (src[0] - rx[0]).hypot(src[1] - rx[1]).hypot(src[2] - rx[2]);
            let distance = geometric.max(0.25);
            let speed = 331.3 + 0.606 * temp;
            assert!((got.geometric_distance_m - geometric).abs() < 1e-12);
            assert!((got.model_distance_m - distance).abs() < 1e-12);
            assert!((got.delay_ms - (distance / speed * 1000.0)).abs() < 1e-12);
            assert!((got.relative_pressure - (1.0 / distance).min(2.0)).abs() < 1e-12);
        }
    }

    #[test]
    fn returns_versioned_errors_not_non_finite_outputs() {
        let ok = request([2.0, 2.0, 1.5], [5.0, 6.0, 1.5], 20.0);
        assert_eq!(
            direct_v1(RoomtoneDirectInputV1 {
                temperature_c: f64::NAN,
                ..ok
            }),
            Err(-4)
        );
        assert_eq!(
            direct_v1(RoomtoneDirectInputV1 {
                size_z_m: 20.1,
                ..ok
            }),
            Err(-2)
        );
        assert_eq!(
            direct_v1(RoomtoneDirectInputV1 {
                source_x_m: -1.0,
                ..ok
            }),
            Err(-3)
        );
        assert_eq!(roomtone_acoustic_abi_version(), ABI_VERSION_V1);
        assert_eq!(
            unsafe { roomtone_direct_v1(std::ptr::null(), std::ptr::null_mut()) },
            -1
        );
    }
}

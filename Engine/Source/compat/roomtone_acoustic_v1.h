#ifndef ROOMTONE_ACOUSTIC_V1_H
#define ROOMTONE_ACOUSTIC_V1_H
#include <stdint.h>
#include <stddef.h>

/*
 * Experimental ABI, Windows x64.
 * Scalar request units: room/source/listener metres; temperature Celsius.
 * Every numeric field is IEEE-754 double on this validated x64 target.
 */
#ifdef __cplusplus
extern "C" {
#endif
typedef struct roomtone_direct_input_v1 {
    double size_x_m, size_y_m, size_z_m;
    double source_x_m, source_y_m, source_z_m;
    double listener_x_m, listener_y_m, listener_z_m;
    double temperature_c;
} roomtone_direct_input_v1;

typedef struct roomtone_direct_output_v1 {
    double geometric_distance_m;
    double model_distance_m;
    double delay_ms;
    double relative_pressure;
} roomtone_direct_output_v1;

uint32_t roomtone_acoustic_abi_version(void);
int32_t roomtone_direct_v1(const roomtone_direct_input_v1 *request,
                          roomtone_direct_output_v1 *result);
/* Supply 3 aligned, disjoint arrays of count items (1..65536).
 * Call-level return: 0 processed, -1 null, -5 count, -6 alignment.
 * Check statuses[i] for each v1 item before using its output. */
int32_t roomtone_direct_batch_v1(const roomtone_direct_input_v1 *inputs, size_t count,
                                 roomtone_direct_output_v1 *outputs, int32_t *statuses);
#ifdef __cplusplus
}
#endif

#if defined(__cplusplus)
static_assert(sizeof(roomtone_direct_input_v1) == 80, "unexpected x64 ABI input layout");
static_assert(sizeof(roomtone_direct_output_v1) == 32, "unexpected x64 ABI output layout");
#elif defined(__STDC_VERSION__) && __STDC_VERSION__ >= 201112L
_Static_assert(sizeof(roomtone_direct_input_v1) == 80, "unexpected x64 ABI input layout");
_Static_assert(sizeof(roomtone_direct_output_v1) == 32, "unexpected x64 ABI output layout");
#endif
#endif

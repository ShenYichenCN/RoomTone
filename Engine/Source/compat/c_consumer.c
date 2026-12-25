#define WIN32_LEAN_AND_MEAN
#include <windows.h>
#include <stdint.h>
#include <stdio.h>
#include <math.h>
#include <string.h>
#include "roomtone_acoustic_v1.h"

typedef uint32_t (__cdecl *version_fn)(void);
typedef int32_t (__cdecl *solve_fn)(const roomtone_direct_input_v1 *, roomtone_direct_output_v1 *);

static int near_value(double a, double b) { return fabs(a - b) < 1e-12; }

int main(int argc, char **argv) {
    HMODULE module;
    FARPROC symbol;
    version_fn get_version = NULL;
    solve_fn solve = NULL;
    FILE *input;
    char line[1024];
    unsigned int count = 0;

    if (argc != 3 || sizeof(void *) != 8 ||
        sizeof(roomtone_direct_input_v1) != 80 ||
        sizeof(roomtone_direct_output_v1) != 32) return 2;
    module = LoadLibraryA(argv[1]);
    if (module == NULL) return 3;

    symbol = GetProcAddress(module, "roomtone_acoustic_abi_version");
    if (symbol == NULL || sizeof(get_version) != sizeof(symbol)) return 4;
    memcpy(&get_version, &symbol, sizeof(get_version));
    symbol = GetProcAddress(module, "roomtone_direct_v1");
    if (symbol == NULL || sizeof(solve) != sizeof(symbol)) return 5;
    memcpy(&solve, &symbol, sizeof(solve));
    if (get_version() != UINT32_C(0x00010000)) return 6;

    if (fopen_s(&input, argv[2], "r") != 0 || input == NULL) return 7;
    if (fgets(line, sizeof(line), input) == NULL) return 8;
    while (fgets(line, sizeof(line), input) != NULL) {
        double v[15];
        roomtone_direct_input_v1 request;
        roomtone_direct_output_v1 result = {0};
        int parsed = sscanf(line,
            "%lf,%lf,%lf,%lf,%lf,%lf,%lf,%lf,%lf,%lf,%lf,%lf,%lf,%lf,%lf",
            &v[0], &v[1], &v[2], &v[3], &v[4], &v[5], &v[6], &v[7],
            &v[8], &v[9], &v[10], &v[11], &v[12], &v[13], &v[14]);
        if (parsed != 15) return 9;
        request.size_x_m = v[1]; request.size_y_m = v[2]; request.size_z_m = v[3];
        request.source_x_m = v[4]; request.source_y_m = v[5]; request.source_z_m = v[6];
        request.listener_x_m = v[7]; request.listener_y_m = v[8]; request.listener_z_m = v[9];
        request.temperature_c = v[10];
        if (solve(&request, &result) != 0) return 10;
        if (!near_value(result.geometric_distance_m, v[11]) ||
            !near_value(result.model_distance_m, v[12]) ||
            !near_value(result.delay_ms, v[13]) ||
            !near_value(result.relative_pressure, v[14])) return 11;
        count++;
    }
    fclose(input);
    if (count != 11 || solve(NULL, NULL) != -1) return 12;
    if (FreeLibrary(module) == 0) return 13;
    printf("native C consumer: %u vectors; ABI v1; x64 struct sizes %zu/%zu; invalid-pointer status checked\n",
        count, sizeof(roomtone_direct_input_v1), sizeof(roomtone_direct_output_v1));
    return 0;
}

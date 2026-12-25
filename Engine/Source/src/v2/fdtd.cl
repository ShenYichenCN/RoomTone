#pragma OPENCL EXTENSION cl_khr_fp64 : enable
#pragma OPENCL FP_CONTRACT OFF
// Nondispersive fluid: one work item per voxel, separate output for probe frames.
// The previous level is read only at i and can safely be overwritten at i.
__kernel void advance(__global const double *u,__global double *prev,
 __global const uint *mask,__global const double *beta,
 uint nx,uint plane,double l2,uint source,double injection) {
 size_t i=get_global_id(0);uint m=mask[i];
 double x=u[i],lap=0.0;
 if (m&1) lap+=u[i-1]-x;
 if (m&2) lap+=u[i+1]-x;
 if (m&4) lap+=u[i-nx]-x;
 if (m&8) lap+=u[i+nx]-x;
 if (m&16)lap+=u[i-plane]-x;
 if (m&32)lap+=u[i+plane]-x;
 double b=beta[i];
 double next=(2.0*x-(1.0-b)*prev[i]+l2*lap)/(1.0+b);
 if (i==source)next+=injection/(1.0+b);
 prev[i]=next;
}
__kernel void gather(__global const double *u,__global const uint *indices,
 __global double *frames,uint offset){
 size_t i=get_global_id(0);
 frames[offset+i]=u[indices[i]];
}

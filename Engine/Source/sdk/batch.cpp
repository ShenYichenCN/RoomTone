// cl /EHsc /std:c++17 batch.cpp (load the DLL by absolute path)
#include <windows.h>
#include "../compat/roomtone_acoustic_v1.h"
#include <cstdio>
#include <cmath>
int wmain(int argc,wchar_t** argv){
 if(argc!=2)return 1;
 HMODULE lib=LoadLibraryW(argv[1]);
 if(!lib)return 2;
 auto batch=reinterpret_cast<decltype(&roomtone_direct_batch_v1)>(GetProcAddress(lib,"roomtone_direct_batch_v1"));
 if(!batch)return 3;
 roomtone_direct_input_v1 in[]={{8,9,3,2,4,1.5,6,4,1.5,20},{8,9,3,2,4,1.5,10,4,1.5,20},{8,9,3,2,4,1.5,4,4,1.5,20}};
 roomtone_direct_output_v1 out[3]={};int32_t status[3]={};
 int rc=batch(in,3,out,status);
 FreeLibrary(lib);
 for(int i=0;i<3;++i)std::printf("%d %.14f\n",status[i],out[i].relative_pressure);
 return rc||status[0]||status[1]!=-3||status[2]||std::abs(out[0].relative_pressure-.25)>=1e-12||out[1].relative_pressure!=0||std::abs(out[2].relative_pressure-.5)>=1e-12;
}

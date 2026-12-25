using System;
using System.Globalization;
using System.IO;
using System.Runtime.InteropServices;

[StructLayout(LayoutKind.Sequential)]
public struct InputV1 {
    public double sx, sy, sz;
    public double x1, y1, z1;
    public double x2, y2, z2;
    public double temp;
}

[StructLayout(LayoutKind.Sequential)]
public struct OutputV1 {
    public double geometric, distance, delay, pressure;
}

internal static class FfiCheck {
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    private delegate uint AbiVersion();
    [UnmanagedFunctionPointer(CallingConvention.Cdecl)]
    private delegate int DirectV1(IntPtr request, IntPtr response);
    [DllImport("kernel32.dll", CharSet=CharSet.Unicode, SetLastError=true)]
    private static extern IntPtr LoadLibrary(string name);
    [DllImport("kernel32.dll", CharSet=CharSet.Ansi, ExactSpelling=true, SetLastError=true)]
    private static extern IntPtr GetProcAddress(IntPtr library, string name);
    [DllImport("kernel32.dll", ExactSpelling=true, SetLastError=true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool FreeLibrary(IntPtr library);
    private static IntPtr Required(IntPtr value, string name) {
        if (value == IntPtr.Zero) throw new InvalidOperationException(name + " not found");
        return value;
    }
    private static bool Close(double a, double b) { return Math.Abs(a-b) < 1e-12; }
    public static int Main(string[] args) {
        CultureInfo.CurrentCulture = CultureInfo.InvariantCulture;
        if (args.Length != 2) return 2;
        IntPtr dll=LoadLibrary(Path.GetFullPath(args[0]));
        if (dll==IntPtr.Zero) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
        try {
            var abi=(AbiVersion)Marshal.GetDelegateForFunctionPointer(
                Required(GetProcAddress(dll,"roomtone_acoustic_abi_version"),"version"),typeof(AbiVersion));
            var direct=(DirectV1)Marshal.GetDelegateForFunctionPointer(
                Required(GetProcAddress(dll,"roomtone_direct_v1"),"direct_v1"),typeof(DirectV1));
            if (abi()!=0x00010000 || Marshal.SizeOf(typeof(InputV1))!=80 || Marshal.SizeOf(typeof(OutputV1))!=32) return 3;
            int rows=0;
            using (var file=new StreamReader(args[1])) {
                string line; bool header=true;
                while ((line=file.ReadLine())!=null) {
                    if (header) { header=false; continue; }
                    string[] f=line.Split(','); if (f.Length!=15) return 4;
                    double[] v=new double[15];
                    for(int i=0;i<v.Length;i++)v[i]=double.Parse(f[i],CultureInfo.InvariantCulture);
                    InputV1 input=new InputV1{sx=v[1],sy=v[2],sz=v[3],x1=v[4],y1=v[5],z1=v[6],x2=v[7],y2=v[8],z2=v[9],temp=v[10]};
                    OutputV1 output=new OutputV1();
                    IntPtr a=Marshal.AllocHGlobal(80),b=Marshal.AllocHGlobal(32);
                    try {
                        Marshal.StructureToPtr(input,a,false);
                        int status=direct(a,b); output=(OutputV1)Marshal.PtrToStructure(b,typeof(OutputV1));
                        if(status!=0||!Close(output.geometric,v[11])||!Close(output.distance,v[12])||
                           !Close(output.delay,v[13])||!Close(output.pressure,v[14])) return 5;
                    } finally {Marshal.FreeHGlobal(a);Marshal.FreeHGlobal(b);}
                    rows++;
                }
            }
            if(rows!=11)return 6;
            int nullCode=direct(IntPtr.Zero,IntPtr.Zero); if(nullCode!=-1)return 7;
            Console.WriteLine("C# P/Invoke consumer passed: ABI 1, fixed layout, "+rows+" scalar vectors, explicit null error.");
            return 0;
        } finally { if (!FreeLibrary(dll)) throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error()); }
    }
}

using System;
using System.IO;
using System.Text;
using System.Diagnostics;
using System.Windows.Forms;
using System.Threading.Tasks;
using System.Runtime.InteropServices;
using System.Drawing;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;
[assembly:System.Reflection.AssemblyVersion("1.0.5.1")]
[assembly:System.Reflection.AssemblyProduct("RoomTone Studio")]
[assembly:System.Reflection.AssemblyTitle("RoomTone Studio")]
[assembly:System.Reflection.AssemblyFileVersion("1.0.5.1")]
[assembly:System.Reflection.AssemblyInformationalVersion("1.0.5.1+engine2.final")]
namespace RoomTone {
 // Own only our child engine. The WebView2 runtime manages its profile and processes.
 sealed class Engine : IDisposable {
    [DllImport("kernel32.dll",SetLastError=true)] static extern IntPtr CreateJobObject(IntPtr attr,string name);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool SetInformationJobObject(IntPtr handle,int kind,IntPtr info,int length);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool AssignProcessToJobObject(IntPtr handle,IntPtr process);
    [DllImport("kernel32.dll")] static extern bool CloseHandle(IntPtr handle);
    Process child;
    static string Counters(Process p){
        p.Refresh();
        return string.Format(System.Globalization.CultureInfo.InvariantCulture,
         "{{\"workingSet\":{0},\"privateBytes\":{1},\"cpuMs\":{2},\"threads\":{3}}}",
          p.WorkingSet64,p.PrivateMemorySize64,(long)p.TotalProcessorTime.TotalMilliseconds,p.Threads.Count);
    }
    public string Stats(){
        using(var current=Process.GetCurrentProcess()){
            return "{\"host\":"+Counters(current)+",\"engine\":"+Counters(child)+"}";
        }
    }
    IntPtr job;
    public bool Alive { get { return child!=null && !child.HasExited; } }
    public async Task<Uri> Start(int port) {
        job=CreateJobObject(IntPtr.Zero,null);
        if(job==IntPtr.Zero) throw new IOException("无法建立引擎进程组");
        // JOBOBJECT_EXTENDED_LIMIT_INFORMATION on x64, LimitFlags at byte 16.
        var info=Marshal.AllocHGlobal(144);
        try {
            Marshal.Copy(new byte[144],0,info,144);
            Marshal.WriteInt32(info,16,0x2000);
            if(!SetInformationJobObject(job,9,info,144))throw new IOException("无法设置退出时清理规则");
        } finally {Marshal.FreeHGlobal(info);}
        var path=Path.Combine(Application.StartupPath,"roomtone-engine.exe");
        child=Process.Start(new ProcessStartInfo(path,"serve "+port) {
            UseShellExecute=false,RedirectStandardOutput=true,RedirectStandardError=true,
            CreateNoWindow=true,WorkingDirectory=Application.StartupPath
        });
        child.BeginErrorReadLine();
        if(!AssignProcessToJobObject(job,child.Handle)) throw new IOException("无法关联引擎子进程");
        var line=child.StandardOutput.ReadLineAsync();
        if(await Task.WhenAny(line,Task.Delay(8000))!=line)throw new IOException("等待引擎超时");
        Uri origin;
        if(!Uri.TryCreate(await line,UriKind.Absolute,out origin)||origin.Scheme!="http"||origin.Host!="127.0.0.1"||origin.Port<1||origin.AbsolutePath!="/")throw new IOException("引擎未能绑定本机端口");
        return origin;
    }
    public void Dispose(){
        if(job!=IntPtr.Zero){CloseHandle(job);job=IntPtr.Zero;}
        if(child!=null){
            try{if(!child.WaitForExit(700)){child.Kill();child.WaitForExit(1500);}}catch(InvalidOperationException){}
            child.Dispose();child=null;
        }
    }
 }
 sealed class Workbench : Form {
    readonly WebView2 view=new WebView2();
    readonly Timer watch=new Timer{Interval=750};
    readonly Panel alert=new Panel{Dock=DockStyle.Top,Height=50,Visible=false,BackColor=Color.LightYellow};
    readonly Button retry=new Button{Text="重启引擎",Dock=DockStyle.Right,Width=110};
    readonly Label note=new Label{Dock=DockStyle.Fill,TextAlign=ContentAlignment.MiddleLeft};
    string profile;
    Engine engine;
    Uri origin;
    bool closing,busy,canResume;
    bool Local(string value){
        Uri u;return origin!=null && Uri.TryCreate(value,UriKind.Absolute,out u)&&u.Scheme=="http"&&u.Host=="127.0.0.1"&&u.Port==origin.Port;
    }
    public Workbench(){
        Text="RoomTone Studio 1.0.5.1 × Engine 2.0";Icon=System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);Size=new Size(1480,980);MinimumSize=new Size(860,640);
        StartPosition=FormStartPosition.CenterScreen;AutoScaleMode=AutoScaleMode.Dpi;
        Font=new Font("Microsoft YaHei UI",10);
        profile=Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),"RoomTone","Studio-1.0.5","Profile");
        view.Dock=DockStyle.Fill;Controls.Add(view);alert.Controls.Add(note);alert.Controls.Add(retry);Controls.Add(alert);
        retry.Click+=async delegate {await Connect();};
        watch.Tick+=delegate{if(!busy&&engine!=null&&!engine.Alive){watch.Stop();Fail("本地引擎已停止。请重启引擎，再点计算声场。");}};
        FormClosing+=delegate{closing=true;watch.Stop();if(engine!=null)engine.Dispose();};
        Shown+=async delegate{await Init();};
    }
    void Fail(string message){
        if(closing)return;
        note.Text="  "+message;alert.Visible=true;alert.BringToFront();
#if HARNESS
        File.WriteAllText(Path.Combine(folder,"failure.txt"),message);Environment.ExitCode=3;Close();
#endif
    }
    async Task Connect(){
        if(busy||closing)return;
        busy=true;retry.Enabled=false;
        var previous=origin;
        try{
            int port=0;origin=null;
            if(engine!=null)engine.Dispose();
            engine=new Engine();
            try{origin=await engine.Start(port);}
            catch(IOException){engine.Dispose();if(closing)return;engine=new Engine();}
            if(origin==null)origin=await engine.Start(0);
            if(closing)return;
            origin=StudioHost.Start(origin);StudioHost.ReadCounters=engine.Stats;alert.Visible=false;watch.Start();
            if(canResume&&previous==origin){
                await view.CoreWebView2.ExecuteScriptAsync("window.dispatchEvent(new Event('roomtone-reconnected'))");
            }else view.CoreWebView2.Navigate(origin.AbsoluteUri);
        }catch(Exception e){if(engine!=null)engine.Dispose();Fail("启动失败 · "+e.Message);}
        finally{busy=false;if(!closing)retry.Enabled=true;}
    }
    async Task Init(){
        try{
            var opts=new CoreWebView2EnvironmentOptions();
            opts.AdditionalBrowserArguments="--disable-background-networking --disable-component-update";
#if HARNESS
            profile=Path.Combine(Application.StartupPath,"TestProfile");
            opts.AdditionalBrowserArguments+=" --autoplay-policy=no-user-gesture-required";
#endif
            var env=await CoreWebView2Environment.CreateAsync(null,profile,opts);
            if(closing)return;
            await view.EnsureCoreWebView2Async(env);
            if(closing)return;
            var core=view.CoreWebView2;
            core.Settings.AreHostObjectsAllowed=false;
            core.Settings.IsStatusBarEnabled=false;
            core.Settings.IsPasswordAutosaveEnabled=false;
            core.Settings.IsGeneralAutofillEnabled=false;
            core.NewWindowRequested+=(s,e)=>e.Handled=true;
            core.PermissionRequested+=(s,e)=>{
                // Chromium can group consecutive user exports into one permission request.
                // Each local blob still passes DownloadStarting and a separate SaveFileDialog.
                e.SavesInProfile=false;
                if(Local(e.Uri)&&e.PermissionKind==CoreWebView2PermissionKind.MultipleAutomaticDownloads)
                    e.State=CoreWebView2PermissionState.Allow;
                else if(Local(e.Uri)&&e.PermissionKind==CoreWebView2PermissionKind.FileReadWrite)
                    e.State=CoreWebView2PermissionState.Default;
                else e.State=CoreWebView2PermissionState.Deny;
            };
            core.NavigationStarting+=(s,e)=>{if(!Local(e.Uri))e.Cancel=true;};
            core.NavigationCompleted+=(s,e)=>{canResume=e.IsSuccess;};
            core.ProcessFailed+=(s,e)=>{if(e.ProcessFailedKind==CoreWebView2ProcessFailedKind.RenderProcessExited){canResume=false;Fail("渲染进程已停止。请重启引擎并恢复草稿。");}};
#if HARNESS
            AttachTests(core);
#else
            core.Settings.IsWebMessageEnabled=false;
            core.DownloadStarting+=(s,e)=>{
                if(origin==null||!e.DownloadOperation.Uri.StartsWith("blob:"+origin.AbsoluteUri,StringComparison.Ordinal)){e.Cancel=true;return;}
                var defer=e.GetDeferral();
                BeginInvoke(new Action(delegate{
                    try{
                        if(closing){e.Cancel=true;return;}
                        using(var dlg=new SaveFileDialog()){
                            dlg.FileName=Path.GetFileName(e.ResultFilePath);dlg.OverwritePrompt=true;dlg.RestoreDirectory=true;
                            if(dlg.ShowDialog(this)!=DialogResult.OK)e.Cancel=true;
                            else{e.ResultFilePath=dlg.FileName;e.Handled=true;}
                        }
                    }catch(Exception ex){e.Cancel=true;Fail("保存失败 · "+ex.Message);}
                    finally{defer.Complete();}
                }));
            };
#endif
            await Connect();
        }catch(Exception e){retry.Visible=false;Fail("WebView2 初始化失败，请确认已安装 x64 Runtime。"+e.Message);}
    }
#if HARNESS
    public static string folder;
    async Task SavePreview(CoreWebView2 core,string file){
        using(var f=File.Create(Path.Combine(folder,file)))await core.CapturePreviewAsync(CoreWebView2CapturePreviewImageFormat.Png,f);
    }
    void AttachTests(CoreWebView2 core){
        File.WriteAllText(Path.Combine(folder,"runtime.txt"),core.Environment.BrowserVersionString);
        int saveNumber=0;
        core.DownloadStarting+=(s,e)=>{e.ResultFilePath=Path.Combine(folder,saveNumber++==0?"desktop.rtp":"desktop-extension.rtp");e.Handled=true;};
        core.WebMessageReceived+=async (s,e)=>{
            if(!Local(e.Source))return;
            try{
              var data=e.TryGetWebMessageAsString();
              if(data=="sampled"){await SavePreview(core,"desktop-volume.png");return;}
              if(data=="models"||data=="suite18"||data=="suite26"||data=="suite29"||data=="suite41"){
                await SavePreview(core,"desktop-"+data+".png");
                core.PostWebMessageAsString("saved-"+data);return;
              }
              File.WriteAllText(Path.Combine(folder,"desktop.json"),data,new UTF8Encoding(false));
              await SavePreview(core,"desktop.png");await Task.Delay(600);Close();
            }catch(Exception ex){Fail(ex.ToString());}
        };
        core.NavigationCompleted+=async (s,e)=>{
            if(!e.IsSuccess){Fail(e.WebErrorStatus.ToString());return;}
            try{
               var code=File.ReadAllText(Path.Combine(folder,"desktop-test.js"));
               await core.ExecuteScriptAsync("(function(){"+code+"})();");
            }catch(Exception ex){Fail(ex.ToString());}
        };
    }
#endif
    static void VerifyPackage(){
        var assembly=typeof(Workbench).Assembly;
        using(var manifest=new StreamReader(assembly.GetManifestResourceStream("components.sha256")))
        using(var sha=System.Security.Cryptography.SHA256.Create()){
            string line;
            while((line=manifest.ReadLine())!=null){
                string file=line.Substring(66);
                using(var stream=File.OpenRead(Path.Combine(Application.StartupPath,file))){
                    string actual=BitConverter.ToString(sha.ComputeHash(stream)).Replace("-","");
                    if(actual!=line.Substring(0,64))throw new IOException("组件校验未通过 · "+file);
                }
            }
        }
    }
    [DllImport("user32.dll")] static extern bool SetProcessDPIAware();
    static void RunBrowser(bool autoOpen){
        using(var process=new Engine())
        using(var panel=new Form()){
            panel.Text="RoomTone Studio 1.0.5.1 × Engine 2.0 · 浏览器服务";
            panel.Icon=System.Drawing.Icon.ExtractAssociatedIcon(Application.ExecutablePath);
            panel.ClientSize=new Size(484,175);
            panel.AutoScaleMode=AutoScaleMode.Dpi;panel.FormBorderStyle=FormBorderStyle.FixedDialog;panel.MaximizeBox=false;
            panel.StartPosition=FormStartPosition.CenterScreen;
            panel.Font=new Font("Microsoft YaHei UI",10);
            var status=new Label{Left=20,Top=18,Width=440,Height=62,Text="正在启动本机声学引擎…"};
            var link=new LinkLabel{Left=20,Top=82,Width=435,Height=34};
            var close=new Button{Left=320,Top=119,Width=138,Height=32,Text="关闭本地服务"};
            var recover=new Button{Left=20,Top=119,Width=138,Height=32,Text="重启本地引擎",Enabled=false};
            panel.Controls.AddRange(new Control[]{status,link,close,recover});
            close.Click+=delegate{panel.Close();};
            link.Click+=delegate{try{Process.Start(new ProcessStartInfo(link.Text){UseShellExecute=true});}catch{status.Text="请在浏览器中打开下方地址。";}};
            var monitor=new Timer{Interval=2000};
            monitor.Tick+=delegate{if(!process.Alive){link.Enabled=false;recover.Enabled=true;status.Text="引擎已退出。重启后可在原页面继续计算。";monitor.Stop();}};
            Func<bool,Task> start=async openTab=>{
                recover.Enabled=false;link.Enabled=false;
                try{
                    var remote=await process.Start(0);
                    if(panel.IsDisposed)return;
                    link.Text=StudioHost.Start(remote).AbsoluteUri;StudioHost.ReadCounters=process.Stats;link.Enabled=true;
                    status.Text="服务已就绪，仅限本机访问。\r\n使用时请保持此窗口开启，退出前保存工程。";
                    monitor.Start();
                    if(openTab){try{Process.Start(new ProcessStartInfo(link.Text){UseShellExecute=true});}catch{status.Text="已就绪，请在浏览器中打开下方地址。";}}
                }catch(Exception e){process.Dispose();if(!panel.IsDisposed){status.Text=e.Message;recover.Enabled=true;}}
            };
            panel.Shown+=async delegate{await start(autoOpen);};
            recover.Click+=async delegate{process.Dispose();status.Text="正在重新连接…";await start(false);};
            Application.Run(panel);monitor.Dispose();
        }
    }
    [STAThread] static void Main(string[] args){
        bool verify=args.Length==1 && args[0]=="--check-files";
        try{VerifyPackage();}catch(Exception e){
            Environment.ExitCode=11;
            if(!verify)MessageBox.Show("请重新解压完整运行包。"+e.Message,"RoomTone");
            return;
        }
        if(verify)return;
        SetProcessDPIAware();Application.EnableVisualStyles();Application.SetCompatibleTextRenderingDefault(false);
#if HARNESS
        folder=Path.GetFullPath(args[0]);
#endif
        if(Path.GetFileNameWithoutExtension(Application.ExecutablePath).Equals("RoomTone-Browser",StringComparison.OrdinalIgnoreCase)||Array.IndexOf(args,"--browser")>=0){
            RunBrowser(Array.IndexOf(args,"--no-open")<0);return;
        }
        using(var win=new Workbench()) Application.Run(win);
    }
 }
}



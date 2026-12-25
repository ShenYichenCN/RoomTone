using System;
using System.Net;
using System.IO;
using System.Threading.Tasks;
using System.Reflection;
class StudioHost {
 static HttpListener server;
 public static Func<string> ReadCounters;
 static volatile Uri engine;
 public static Uri Start(Uri target){
  engine=target;
  if(server==null){
   for(int p=19105;p<19125;p++){
    var h=new HttpListener();
    h.Prefixes.Add("http://127.0.0.1:"+p+"/");
    try{h.Start();server=h;break;}catch(HttpListenerException){h.Close();}
   }
   if(server==null)throw new IOException("Studio 端口不可用");
   Task.Run(async delegate {while(server.IsListening){var c=await server.GetContextAsync();Serve(c);}});
  }
  foreach(string s in server.Prefixes)return new Uri(s);
  throw new IOException();
 }
 static async void Serve(HttpListenerContext c){
  var q=c.Request;var r=c.Response;
  try{
   string path=q.Url.AbsolutePath,site=q.Headers["Sec-Fetch-Site"],origin=q.Headers["Origin"];
   if(!server.Prefixes.Contains("http://"+q.Headers["Host"]+"/")||(origin!=null&&origin+"/"!="http://"+q.Headers["Host"]+"/")||(site!=null&&site!="same-origin"&&site!="none")){r.StatusCode=403;return;}
   r.Headers["Cache-Control"]="no-store";
   r.Headers["X-Content-Type-Options"]="nosniff";
   r.Headers["X-Frame-Options"]="DENY";
   if(path=="/studio/runtime"&&q.HttpMethod=="GET"&&ReadCounters!=null){
    if(q.Headers["X-RoomTone-Sample"]!="1"){r.StatusCode=403;return;}
    byte[] body=System.Text.Encoding.UTF8.GetBytes(ReadCounters());
    r.ContentType="application/json";r.ContentLength64=body.Length;
    await r.OutputStream.WriteAsync(body,0,body.Length);return;
   }
   if((q.HttpMethod=="GET"&&(path=="/studio.json"||path=="/screen.json"||path=="/patches.json"))||System.Text.RegularExpressions.Regex.IsMatch(path,@"^/v2/jobs(?:/[\w-]+(?:/(?:result|cancel))?)?$")||path.StartsWith("/v1/")&&System.Text.RegularExpressions.Regex.IsMatch(path,@"^/v1/[a-zA-Z0-9_/-]+$")){
    if(q.HttpMethod!="GET"&&q.HttpMethod!="POST"){r.StatusCode=405;return;}
    var w=(HttpWebRequest)WebRequest.Create(new Uri(engine,path+q.Url.Query));
    w.Proxy=null;w.AllowAutoRedirect=false;w.Method=q.HttpMethod;w.Accept=q.Headers["Accept"];
    w.ServicePoint.ConnectionLimit=12;w.KeepAlive=false;
    if(w.Method=="POST"){
     if(origin==null||q.ContentType==null||q.ContentType.Split(';')[0]!="application/json"||q.ContentLength64<0||q.ContentLength64>67108864){r.StatusCode=400;return;}
     w.ContentType="application/json";w.ContentLength=q.ContentLength64;w.ServicePoint.Expect100Continue=false;
     using(var output=await w.GetRequestStreamAsync())await q.InputStream.CopyToAsync(output);
    }
    HttpWebResponse result;
    try{result=(HttpWebResponse)await w.GetResponseAsync();}catch(WebException ex){if(ex.Response==null)throw;result=(HttpWebResponse)ex.Response;}
    using(result){
     r.StatusCode=(int)result.StatusCode;r.ContentType=result.ContentType;
     if(result.ContentLength>=0)r.ContentLength64=result.ContentLength;
     await result.GetResponseStream().CopyToAsync(r.OutputStream);
    }
   }else{
    string file=path=="/"?"index.html":path.Substring(1);
    using(var s=Assembly.GetExecutingAssembly().GetManifestResourceStream("web."+file)){
     if(s==null||q.HttpMethod!="GET"){r.StatusCode=404;return;}
     r.ContentType=file.EndsWith(".js")?"application/javascript":file.EndsWith(".css")?"text/css":file.EndsWith(".png")?"image/png":file.EndsWith(".svg")?"image/svg+xml":"text/html; charset=utf-8";
     r.ContentLength64=s.Length;await s.CopyToAsync(r.OutputStream);
    }
   }
  }catch{try{r.StatusCode=502;}catch{}}finally{try{r.Close();}catch{}}
 }
}


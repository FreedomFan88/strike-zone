package com.abby.bowling;
import android.app.Activity;import android.app.UiModeManager;import android.content.Context;import android.content.pm.ActivityInfo;import android.content.pm.PackageManager;import android.content.res.Configuration;
import android.os.Bundle;import android.view.InputDevice;import android.view.MotionEvent;import android.view.KeyEvent;import android.view.View;import android.view.ViewGroup;import android.view.WindowManager;import android.widget.FrameLayout;import android.widget.ImageView;import android.os.Handler;import android.os.SystemClock;import android.webkit.*;import android.content.Intent;import android.net.Uri;import android.net.wifi.WifiManager;import org.json.JSONObject;
public class MainActivity extends Activity {
 WebView w;boolean isTv;
 // v22 launch logo: a native black screen with the Strike Zone logo (FIT_CENTER = scaled to fit, never stretched, any orientation/size).
 // It stays at least SPLASH_MIN ms and until the page has loaded (capped at SPLASH_MAX), then fades out over the title screen.
 // While it is up, remote/controller keys (except BACK) are held back so nothing moves on the hidden title screen.
 ImageView splash;boolean pageDone=false,splashGone=false;long t0;static final long SPLASH_MIN=1300,SPLASH_MAX=3500;Handler hd=new Handler();
 // v22: rotation (fullUser = follows the system rotation lock) never recreates the Activity (configChanges), so the WebView just resizes.
 // v21: the game is a portrait page. When the window is wider than tall (a TV), the WebView is a centred 9:16 box with black bars, so nothing is cropped.
 static class Box extends FrameLayout{Box(Context c){super(c);}
  boolean tv; // v22: only a TV gets the centred 9:16 box; phones and tablets use the whole screen in portrait AND landscape (the page re-lays itself out)
  @Override protected void onMeasure(int ws,int hs){int W=MeasureSpec.getSize(ws),H=MeasureSpec.getSize(hs);setMeasuredDimension(W,H);
   int cw=W,ch=H;if(tv&&W>H){cw=Math.round(H*9f/16f);}for(int i=0;i<getChildCount();i++)getChildAt(i).measure(MeasureSpec.makeMeasureSpec(cw,MeasureSpec.EXACTLY),MeasureSpec.makeMeasureSpec(ch,MeasureSpec.EXACTLY));}
  @Override protected void onLayout(boolean ch,int l,int t,int r,int b){int W=r-l,H=b-t;for(int i=0;i<getChildCount();i++){View v=getChildAt(i);int cw=v.getMeasuredWidth(),cH=v.getMeasuredHeight();int x=(W-cw)/2;v.layout(x,0,x+cw,cH);}}}
 // v23 Party mode: this phone can host (SzNet = local WebSocket relay + UDP/HTTP discovery) or find a host by its 4-digit code.
 // Nothing leaves the local Wi-Fi / hotspot. The page drives everything through window.SZNet.
 final SzNet net=new SzNet();WifiManager.MulticastLock mlock;String pendingLink=null;
 void mlockOn(boolean on){try{if(on){if(mlock==null){WifiManager wm=(WifiManager)getApplicationContext().getSystemService(Context.WIFI_SERVICE);if(wm!=null){mlock=wm.createMulticastLock("strikezone");mlock.setReferenceCounted(false);}}if(mlock!=null&&!mlock.isHeld())mlock.acquire();}else if(mlock!=null&&mlock.isHeld())mlock.release();}catch(Exception e){}}
 void js(final String code){runOnUiThread(new Runnable(){public void run(){if(w!=null)w.evaluateJavascript(code,null);}});}
 public class NetBridge{
  @JavascriptInterface public String hostStart(String code,String secret){int p=net.start(code,secret);if(p>0)mlockOn(true);
   try{JSONObject o=new JSONObject();o.put("port",p);o.put("ips",SzNet.localIps());return o.toString();}catch(Exception e){return "{\"port\":"+p+"}";}}
  @JavascriptInterface public void hostStop(){net.stop();mlockOn(false);}
  @JavascriptInterface public String localIps(){return SzNet.localIps();}
  @JavascriptInterface public void discover(final String code){mlockOn(true);new Thread(new Runnable(){public void run(){String r=SzNet.discover(code,2500);if(!net.running())mlockOn(false);js("window.__szFound&&window.__szFound("+JSONObject.quote(code)+","+JSONObject.quote(r)+")");}}).start();}
  @JavascriptInterface public void keepAwake(final boolean on){runOnUiThread(new Runnable(){public void run(){if(on)getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);}});}
  @JavascriptInterface public String takeLink(){String l=pendingLink;pendingLink=null;return l==null?"":l;}
 }
 void takeIntent(Intent it){try{Uri u=it==null?null:it.getData();if(u!=null&&"strikezone".equals(u.getScheme()))pendingLink=u.toString();}catch(Exception e){}}
 @Override protected void onNewIntent(Intent it){super.onNewIntent(it);setIntent(it);takeIntent(it);if(pendingLink!=null)js("window.__szLink&&window.__szLink()");}
 public class TvBridge{@JavascriptInterface public boolean isTv(){return isTv;}}
 static boolean detectTv(Context c){UiModeManager um=(UiModeManager)c.getSystemService(Context.UI_MODE_SERVICE);PackageManager pm=c.getPackageManager();
  return (um!=null&&um.getCurrentModeType()==Configuration.UI_MODE_TYPE_TELEVISION)||(!pm.hasSystemFeature(PackageManager.FEATURE_TOUCHSCREEN)&&pm.hasSystemFeature(PackageManager.FEATURE_LEANBACK));}
 @Override protected void onCreate(Bundle b){super.onCreate(b);
  isTv=detectTv(this);if(isTv)setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE);
  // v14: make sure the window is GPU-composited (also set in the manifest) and the WebView draws straight to it.
  // LAYER_TYPE_NONE on purpose: a HARDWARE layer would add one extra full-screen texture copy every frame for an always-animating WebGL view.
  getWindow().setFlags(WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED,WindowManager.LayoutParams.FLAG_HARDWARE_ACCELERATED);
  t0=SystemClock.uptimeMillis();
  Box box=new Box(this);box.tv=isTv;box.setBackgroundColor(0xff000000);
  w=new WebView(this);w.setLayerType(View.LAYER_TYPE_NONE,null);w.setBackgroundColor(0xff07070d);box.addView(w,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
  FrameLayout root=new FrameLayout(this);root.setBackgroundColor(0xff000000);root.addView(box,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));
  splash=new ImageView(this);splash.setImageResource(R.drawable.splash_logo);splash.setScaleType(ImageView.ScaleType.FIT_CENTER);splash.setAdjustViewBounds(false);splash.setBackgroundColor(0xff000000);
  splash.setFocusable(false);splash.setClickable(true);splash.setContentDescription("Strike Zone");
  root.addView(splash,new FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT,ViewGroup.LayoutParams.MATCH_PARENT));setContentView(root);
  hd.postDelayed(new Runnable(){public void run(){hideSplash();}},SPLASH_MAX);
  WebSettings s=w.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
  s.setAllowFileAccess(true);s.setAllowFileAccessFromFileURLs(true);s.setAllowUniversalAccessFromFileURLs(true);
  s.setMediaPlaybackRequiresUserGesture(false);
  w.addJavascriptInterface(new TvBridge(),"AndroidTV");w.addJavascriptInterface(new NetBridge(),"SZNet");takeIntent(getIntent());
  w.setWebViewClient(new WebViewClient(){@Override public void onPageFinished(WebView v,String u){pageDone=true;long left=SPLASH_MIN-(SystemClock.uptimeMillis()-t0);
    hd.postDelayed(new Runnable(){public void run(){hideSplash();}},Math.max(0,left)+250);}});
  w.setFocusable(true);w.setFocusableInTouchMode(true);
  w.loadUrl("file:///android_asset/index.html");w.requestFocus();}
 void hideSplash(){if(splashGone||splash==null)return;splashGone=true;final View sp=splash;
  sp.animate().alpha(0f).setDuration(380).withEndAction(new Runnable(){public void run(){sp.setVisibility(View.GONE);ViewGroup pv=(ViewGroup)sp.getParent();if(pv!=null)pv.removeView(sp);splash=null;if(w!=null)w.requestFocus();}}).start();}
 // v21: remote keys go straight to the game (keydown/keyup with the raw KEYCODE); BACK only leaves the app when the game says so (title screen)
 static boolean tvCode(int k){return k==KeyEvent.KEYCODE_DPAD_UP||k==KeyEvent.KEYCODE_DPAD_DOWN||k==KeyEvent.KEYCODE_DPAD_LEFT||k==KeyEvent.KEYCODE_DPAD_RIGHT||k==KeyEvent.KEYCODE_DPAD_CENTER||k==KeyEvent.KEYCODE_ENTER||k==KeyEvent.KEYCODE_NUMPAD_ENTER||k==KeyEvent.KEYCODE_BACK;}
 // v21 gamepad buttons (Xbox / PlayStation / generic: standard Android keycodes). HOME and the controller's MODE/guide button are never taken.
 static boolean padCode(int k){return k==KeyEvent.KEYCODE_BUTTON_A||k==KeyEvent.KEYCODE_BUTTON_B||k==KeyEvent.KEYCODE_BUTTON_X||k==KeyEvent.KEYCODE_BUTTON_Y||k==KeyEvent.KEYCODE_BUTTON_START||k==KeyEvent.KEYCODE_BUTTON_SELECT||k==KeyEvent.KEYCODE_BUTTON_L1||k==KeyEvent.KEYCODE_BUTTON_R1||k==KeyEvent.KEYCODE_BUTTON_L2||k==KeyEvent.KEYCODE_BUTTON_R2;}
 static boolean fromPad(int src){return (src&InputDevice.SOURCE_GAMEPAD)==InputDevice.SOURCE_GAMEPAD||(src&InputDevice.SOURCE_JOYSTICK)==InputDevice.SOURCE_JOYSTICK;}
 float[] lastAx=new float[6];
 static float ax(MotionEvent e,int a){return e.getAxisValue(a);}
 @Override public boolean dispatchGenericMotionEvent(MotionEvent e){int src=e.getSource();if(w==null||!fromPad(src)||e.getAction()!=MotionEvent.ACTION_MOVE)return super.dispatchGenericMotionEvent(e);
  float lt=Math.max(ax(e,MotionEvent.AXIS_LTRIGGER),ax(e,MotionEvent.AXIS_BRAKE)),rt=Math.max(ax(e,MotionEvent.AXIS_RTRIGGER),ax(e,MotionEvent.AXIS_GAS));
  float[] v={ax(e,MotionEvent.AXIS_X),ax(e,MotionEvent.AXIS_Y),ax(e,MotionEvent.AXIS_HAT_X),ax(e,MotionEvent.AXIS_HAT_Y),lt,rt};boolean ch=false;for(int i=0;i<6;i++)if(Math.abs(v[i]-lastAx[i])>0.02f||(v[i]==0f&&lastAx[i]!=0f)){ch=true;}
  if(!splashGone)return true;
  if(!ch)return true;lastAx=v;w.evaluateJavascript("window.__padAxes&&window.__padAxes("+v[0]+","+v[1]+","+v[2]+","+v[3]+","+v[4]+","+v[5]+")",null);return true;}
 @Override public boolean dispatchKeyEvent(KeyEvent e){int k=e.getKeyCode();boolean pad=padCode(k)||(fromPad(e.getSource())&&tvCode(k));if(w==null||!(tvCode(k)||padCode(k)))return super.dispatchKeyEvent(e);
  if(!splashGone&&k!=KeyEvent.KEYCODE_BACK)return true; // v22: hold controller/remote input while the launch logo is up
  int a=e.getAction();if(a!=KeyEvent.ACTION_DOWN&&a!=KeyEvent.ACTION_UP)return true;
  String js="window.__tvKeyCode?window.__tvKeyCode('"+(a==KeyEvent.ACTION_DOWN?"keydown":"keyup")+"',"+k+","+e.getRepeatCount()+","+pad+"):null";
  if(k==KeyEvent.KEYCODE_BACK&&a==KeyEvent.ACTION_DOWN&&e.getRepeatCount()==0){w.evaluateJavascript(js,new ValueCallback<String>(){public void onReceiveValue(String r){if(!"true".equals(r))finish();}});}
  else w.evaluateJavascript(js,null);
  return true;}
 @Override protected void onDestroy(){hd.removeCallbacksAndMessages(null);net.stop();mlockOn(false);super.onDestroy();}
 @Override protected void onPause(){super.onPause();if(w!=null)w.onPause();}
 @Override protected void onResume(){super.onResume();if(w!=null){w.onResume();w.requestFocus();}}
}

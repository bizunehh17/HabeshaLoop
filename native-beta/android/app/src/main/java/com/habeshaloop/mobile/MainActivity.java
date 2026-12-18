package com.habeshaloop.mobile;

import android.app.*;
import android.os.*;
import android.content.*;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.text.*;
import android.view.*;
import android.widget.*;
import org.json.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;

public class MainActivity extends Activity {
    private static final String BASE="https://qagxvvxcbezyekmsvnep.supabase.co";
    private static final String KEY="sb_publishable_6LKYQ1c7pBOX0Vku_I5dBQ_9T1ezS9l";
    private static final int GREEN=Color.rgb(35,72,60), INK=Color.rgb(37,54,47), CREAM=Color.rgb(248,246,239);
    private final ExecutorService executor=Executors.newSingleThreadExecutor();
    private JSONObject catalog=new JSONObject();
    private JSONArray directory=new JSONArray(), cloud=new JSONArray(), mine=new JSONArray();
    private final Set<String> saved=new HashSet<>();
    private String accessToken=null, userId=null, email=null, screen="Explore", cloudNote="", search="", category="", state="", specialty="";
    private int days=0; private boolean busy=false;
    private LinearLayout content, results; private String[] categories={}, states={}, specialties={};
    private final int[] periods={0,1,7,30,60};
    private final String[] periodLabels={"Any time","Last 24 hours","Last 7 days","Last 30 days","Last 60 days"};
    @Override public void onCreate(Bundle bundle) {
        super.onCreate(bundle);
        try (InputStream input=getAssets().open("Directory.json")) {
            catalog=new JSONObject(read(input));
            directory=catalog.getJSONArray("directory");
            categories=array(catalog.getJSONArray("categories"));
            specialties=array(catalog.getJSONArray("serviceTypes"));
            List<String> codes=new ArrayList<>(); catalog.getJSONObject("states").keys().forEachRemaining(codes::add); Collections.sort(codes); states=codes.toArray(new String[0]);
        } catch(Exception ignored) { cloudNote="Directory unavailable."; }
        showExplore(); refresh();
    }
    @Override protected void onDestroy() { executor.shutdownNow(); super.onDestroy(); }
    private static String read(InputStream input)throws IOException {
        try(InputStream in=input; ByteArrayOutputStream out=new ByteArrayOutputStream()) { byte[] buffer=new byte[8192]; int n; while((n=in.read(buffer))!=-1)out.write(buffer,0,n); return out.toString(StandardCharsets.UTF_8.name()); }
    }
    private static String[] array(JSONArray arr) { String[] list=new String[arr.length()];for(int i=0;i<list.length;i++)list[i]=arr.optString(i);return list; }
    private static String[] prefix(String first,String[] rest) { String[] a=new String[rest.length+1];a[0]=first;System.arraycopy(rest,0,a,1,rest.length);return a; }
    private static int index(String[] array,String item) { for(int i=0;i<array.length;i++)if(array[i].equals(item))return i;return 0; }
    private static JSONObject obj(String... args)throws JSONException { JSONObject j=new JSONObject(); for(int i=0;i<args.length;i+=2)j.put(args[i],args[i+1]);return j; }
    private String request(String path,String method,JSONObject body,String token)throws Exception {
        HttpURLConnection c=(HttpURLConnection)new URL(BASE+path).openConnection();
        try {
            c.setInstanceFollowRedirects(false);c.setRequestMethod(method);c.setConnectTimeout(20000);c.setReadTimeout(20000);
            c.setRequestProperty("apikey",KEY);c.setRequestProperty("Prefer","return=minimal");
            if(token!=null)c.setRequestProperty("Authorization","Bearer "+token);
            if(body!=null) { c.setDoOutput(true);c.setRequestProperty("Content-Type","application/json");try(OutputStream out=c.getOutputStream()){out.write(body.toString().getBytes(StandardCharsets.UTF_8));} }
            int status=c.getResponseCode();InputStream input=status>=200&&status<300?c.getInputStream():c.getErrorStream();String response=input==null?"":read(input);
            if(status<200||status>=300) { String message="Request failed. Check your connection or sign in again.";try{JSONObject err=new JSONObject(response);message=err.optString("msg",err.optString("message",err.optString("error_description",message)));}catch(JSONException ignored){}throw new IOException(message); }
            return response;
        } finally {c.disconnect();}
    }
    interface Work { void run()throws Exception; }
    interface Choice { void select(int pos); }
    private void run(Work work) {
        if(busy)return;busy=true;
        executor.execute(()->{try{work.run();}catch(Exception e){ui(()->toast(e.getMessage()==null?"Request failed.":e.getMessage()));}finally{ui(()->busy=false);}});
    }
    private void ui(Runnable r){runOnUiThread(()->{if(!isFinishing()&&!isDestroyed())r.run();});}
    private void toast(String message){Toast.makeText(this,message,Toast.LENGTH_LONG).show();}
    private int dp(int i){return (int)(getResources().getDisplayMetrics().density*i);}
    private TextView label(String text,int sp,boolean bold){TextView t=new TextView(this);t.setText(text);t.setTextColor(INK);t.setTextSize(sp);if(bold)t.setTypeface(null,Typeface.BOLD);t.setPadding(0,dp(4),0,dp(4));return t;}
    private void text(String s,int size,boolean bold){content.addView(label(s,size,bold));}
    private Button btn(String s,Runnable r){Button b=new Button(this);b.setText(s);b.setAllCaps(false);b.setOnClickListener(v->r.run());return b;}
    private EditText field(String hint,boolean password){EditText e=new EditText(this);e.setHint(hint);e.setSingleLine(true);e.setTextSize(16);if(password)e.setInputType(129);content.addView(e);return e;}
    private Spinner spinner(String label,String[] options,int selected,Choice choice){
        TextView title=label(label,14,true);content.addView(title);
        Spinner sp=new Spinner(this);ArrayAdapter<String> a=new ArrayAdapter<>(this,android.R.layout.simple_spinner_item,options);a.setDropDownViewResource(android.R.layout.simple_spinner_dropdown_item);sp.setAdapter(a);sp.setSelection(selected);content.addView(sp,new LinearLayout.LayoutParams(-1,dp(48)));
        sp.setOnItemSelectedListener(new android.widget.AdapterView.OnItemSelectedListener(){public void onNothingSelected(AdapterView<?> p){} public void onItemSelected(AdapterView<?> p,View v,int pos,long id){choice.select(pos);}});return sp;
    }
    private void page(String name){
        screen=name; LinearLayout outer=new LinearLayout(this);outer.setOrientation(LinearLayout.VERTICAL);outer.setBackgroundColor(CREAM);
        outer.setOnApplyWindowInsetsListener((v,insets)->{v.setPadding(0,insets.getSystemWindowInsetTop(),0,insets.getSystemWindowInsetBottom());return insets;});
        TextView header=label("HabeshaLoop",26,true);header.setTextColor(GREEN);header.setPadding(dp(18),dp(12),dp(18),dp(8));outer.addView(header);
        ScrollView scroll=new ScrollView(this);content=new LinearLayout(this);content.setOrientation(LinearLayout.VERTICAL);content.setPadding(dp(18),dp(8),dp(18),dp(16));scroll.addView(content);outer.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));
        LinearLayout nav=new LinearLayout(this);nav.setOrientation(LinearLayout.HORIZONTAL);for(String tab:new String[]{"Explore","Post","Account"}){Button b=btn(tab,()->{switch(tab){case "Post":showPost();break;case "Account":showAccount();break;default:showExplore();}});b.setSelected(tab.equals(name));nav.addView(b,new LinearLayout.LayoutParams(0,dp(54),1));}outer.addView(nav);setContentView(outer);
    }
    private void refresh(){
        run(()->{try{JSONArray rows=new JSONArray(request("/rest/v1/hl_listings?select=id,title,category,state,city,price,description,service_type,created_at,hl_reviews!inner(status)&hl_reviews.status=eq.approved&order=created_at.desc&limit=250","GET",null,null));ui(()->{cloud=rows;cloudNote=rows.length()==0?"No approved community posts yet.":"";if(screen.equals("Explore"))renderResults();});}catch(Exception ex){ui(()->{cloud=new JSONArray();cloudNote="Community posts unavailable. Directory still works.";if(screen.equals("Explore"))renderResults();});}});
    }
    private void showExplore(){
        page("Explore");text("Your community, closer.",23,true);text("Ethiopian and Eritrean businesses and community posts",16,false);text("Private beta · no payments",14,true);
        EditText q=field("Search listings",false);q.setText(search);
        String[] cats=prefix("All categories",categories);
        String[] stateLabels=prefix("All states",states);
        spinner("Category",cats,category.isEmpty()?0:index(cats,category),p->{String next=p==0?"":cats[p];if(!category.equals(next)){category=next;specialty="";showExplore();}});
        if(category.equals("Professional Services")){String[] types=prefix("All specialties",specialties);spinner("Specialty",types,specialty.isEmpty()?0:index(types,specialty),p->{specialty=p==0?"":types[p];renderResults();});}
        spinner("State",stateLabels,state.isEmpty()?0:index(stateLabels,state),p->{state=p==0?"":stateLabels[p];renderResults();});
        int period=0;for(int i=0;i<periods.length;i++)if(periods[i]==days)period=i;
        spinner("Post date",periodLabels,period,p->{days=periods[p];renderResults();});
        content.addView(btn("Refresh community posts",this::refresh));
        results=new LinearLayout(this);results.setOrientation(LinearLayout.VERTICAL);content.addView(results);
        q.addTextChangedListener(new TextWatcher(){public void beforeTextChanged(CharSequence s,int st,int c,int a){} public void onTextChanged(CharSequence s,int st,int b,int c){search=s.toString();renderResults();}public void afterTextChanged(Editable e){}});
        renderResults();
    }
    private boolean matches(JSONObject j){
        if(!category.isEmpty()&&!category.equals(j.optString("category")))return false;
        if(!specialty.isEmpty()&&!specialty.equals(j.optString("service_type")))return false;
        if(!state.isEmpty()&&!state.equals(j.optString("state"))){JSONArray service=j.optJSONArray("serviceStates");boolean match=false;if(service!=null)for(int k=0;k<service.length();k++)match|=state.equals(service.optString(k));if(!match)return false;}
        String hay=(j.optString("title")+" "+j.optString("city")+" "+j.optString("category")+" "+j.optString("description",j.optString("desc"))+" "+j.optString("service_type")).toLowerCase(Locale.ROOT);
        if(!hay.contains(search.toLowerCase(Locale.ROOT)))return false;
        if(days>0){if("directory".equals(j.optString("kind")))return false;try{Instant posted=OffsetDateTime.parse(j.getString("created_at")).toInstant(), now=Instant.now();if(posted.isAfter(now)||posted.isBefore(now.minusSeconds(days*86400L)))return false;}catch(Exception e){return false;}}
        return true;
    }
    private void renderResults(){
        if(results==null||!screen.equals("Explore"))return;results.removeAllViews();
        if(!cloudNote.isEmpty())results.addView(label(cloudNote,14,false));
        ArrayList<JSONObject> rows=new ArrayList<>();for(JSONArray a:new JSONArray[]{cloud,directory})for(int i=0;i<a.length();i++){JSONObject j=a.optJSONObject(i);if(j!=null&&matches(j))rows.add(j);}
        results.addView(label(rows.size()+" results",18,true));
        if(rows.isEmpty())results.addView(label("No matching listings. Try changing your filters.",16,false));
        for(JSONObject j:rows){
            LinearLayout card=new LinearLayout(this);card.setOrientation(LinearLayout.VERTICAL);card.setPadding(dp(14),dp(10),dp(14),dp(10));GradientDrawable bg=new GradientDrawable();bg.setColor(Color.WHITE);bg.setCornerRadius(dp(12));card.setBackground(bg);LinearLayout.LayoutParams lp=new LinearLayout.LayoutParams(-1,-2);lp.setMargins(0,dp(6),0,dp(6));results.addView(card,lp);
            TextView cat=label(j.optString("category"),14,true);cat.setTextColor(GREEN);card.addView(cat);card.addView(label(j.optString("title"),19,true));card.addView(label(j.optString("city")+" · "+("directory".equals(j.optString("kind"))?"Directory":"Community post"),15,false));if(!j.optString("price").isEmpty())card.addView(label(j.optString("price"),16,true));
            card.setOnClickListener(v->detail(j));card.setFocusable(true);
        }
    }
    private void detail(JSONObject j){
        page("Details");content.addView(btn("Back to explore",this::showExplore));text(j.optString("title"),24,true);text(j.optString("category")+" · "+j.optString("city"),16,true);text(j.optString("description",j.optString("desc")),17,false);
        for(String k:new String[]{"service_type","price","address","phone","created_at"})if(j.has(k)&&!j.isNull(k)&&!j.optString(k).isEmpty())text(j.optString(k),16,false);
        String source=j.optString("source");if(source.startsWith("https://"))content.addView(btn("Business website",()->{try{startActivity(new Intent(Intent.ACTION_VIEW,Uri.parse(source)));}catch(Exception e){toast("No browser available.");}}));
        if(!"directory".equals(j.optString("kind"))&&accessToken!=null){String id=j.optString("id"),token=accessToken;content.addView(btn(saved.contains(id)?"Remove saved listing":"Save listing",()->{boolean remove=saved.contains(id);run(()->{request(remove?"/rest/v1/hl_saved?listing_id=eq."+id:"/rest/v1/hl_saved",remove?"DELETE":"POST",remove?null:obj("listing_id",id),token);ui(()->{if(!Objects.equals(accessToken,token))return;if(remove)saved.remove(id);else saved.add(id);detail(j);});});}));EditText reason=field("Reason for report",false);content.addView(btn("Report listing",()->{String r=reason.getText().toString().trim();if(r.isEmpty()||r.length()>500){toast("Enter a reason up to 500 characters.");return;}run(()->{request("/rest/v1/hl_reports","POST",obj("listing_id",id,"reason",r),token);ui(()->toast("Report sent for moderation."));});}));}
    }
    private void showAccount(){
        page("Account");text("HabeshaLoop account",22,true);
        if(accessToken==null){
            EditText e=field("Email",false);e.setInputType(33);EditText pw=field("Password",true);EditText confirm=field("Confirm password (sign up only)",true);
            content.addView(btn("Sign in",()->authenticate(e,pw,confirm,false)));content.addView(btn("Create account",()->authenticate(e,pw,confirm,true)));
            text("Email confirmation opens in your browser; return here to sign in. Sessions are held in memory only.",14,false);
        }else{
            text(email==null?"Signed in":email,16,false);content.addView(btn("Refresh account",()->{String t=accessToken,i=userId;run(()->loadAccount(t,i));}));
            content.addView(btn("Sign out",()->{String t=accessToken;run(()->{try{request("/auth/v1/logout","POST",null,t);}finally{ui(()->{clearSession();showAccount();});}});}));
            content.addView(btn("Delete account",()->new AlertDialog.Builder(this).setTitle("Permanently delete your account?").setMessage("This removes your account, listings and associated data. This cannot be undone.").setNegativeButton("Cancel",null).setPositiveButton("Delete permanently",(d,w)->{String t=accessToken;run(()->{JSONObject res=new JSONObject(request("/functions/v1/hl-delete-account","POST",obj("confirmation","DELETE MY ACCOUNT"),t));if(!res.optBoolean("deleted"))throw new IOException("Account deletion did not complete.");ui(()->{clearSession();showAccount();toast("Account deleted.");});});}).show()));
            text("My listings",19,true);if(mine.length()==0)text("No listings yet.",15,false);for(int i=0;i<mine.length();i++){JSONObject j=mine.optJSONObject(i);if(j!=null)text(j.optString("title"),16,false);}
            text("Saved posts",19,true);if(saved.isEmpty())text("No saved community posts.",15,false);for(int i=0;i<cloud.length();i++){JSONObject j=cloud.optJSONObject(i);if(j!=null&&saved.contains(j.optString("id")))content.addView(btn(j.optString("title"),()->detail(j)));}
        }text("Private beta: payments, images, messaging and Google sign-in are not enabled. Do not use real payment or sensitive personal information.",14,false);
    }
    private void clearSession(){accessToken=null;userId=null;email=null;mine=new JSONArray();saved.clear();}
    private void authenticate(EditText e,EditText p,EditText c,boolean signup){
        String mail=e.getText().toString().trim(),pass=p.getText().toString();
        if(!mail.contains("@")||pass.isEmpty()||(signup&&(pass.length()<8||!pass.equals(c.getText().toString())))){toast("Enter valid email and password. Sign-up passwords must match and have at least eight characters.");return;}
        p.setText("");c.setText("");run(()->{JSONObject response=new JSONObject(request(signup?"/auth/v1/signup":"/auth/v1/token?grant_type=password","POST",obj("email",mail,"password",pass),null));String token=response.optString("access_token","");JSONObject u=response.optJSONObject("user");if(token.isEmpty()||u==null){ui(()->toast("Check your email for confirmation, then return and sign in."));return;}String id=u.getString("id");ui(()->{accessToken=token;userId=id;email=u.optString("email",mail);showAccount();toast("Signed in.");});loadAccount(token,id);});
    }
    private void loadAccount(String token,String id)throws Exception{
        JSONArray listings=new JSONArray(request("/rest/v1/hl_listings?select=id,title,category,state,city,price,description,service_type,created_at&owner_id=eq."+id+"&order=created_at.desc&limit=100","GET",null,token));
        JSONArray bookmarks=new JSONArray(request("/rest/v1/hl_saved?select=listing_id","GET",null,token));Set<String> next=new HashSet<>();for(int i=0;i<bookmarks.length();i++)next.add(bookmarks.getJSONObject(i).getString("listing_id"));
        ui(()->{if(!Objects.equals(accessToken,token))return;mine=listings;saved.clear();saved.addAll(next);if(screen.equals("Account"))showAccount();});
    }
    private void showPost(){
        page("Post");text("Post an ad",22,true);if(accessToken==null){text("Sign in from Account to post a community listing.",16,false);return;}String token=accessToken,id=userId;
        EditText title=field("Title",false);final int[] chosen={0,0,0};
        spinner("Category",categories,0,p->chosen[0]=p);spinner("Professional specialty (if applicable)",prefix("Select specialty",specialties),0,p->chosen[1]=p);
        spinner("State",states,index(states,"MD"),p->chosen[2]=p);chosen[2]=index(states,"MD");
        EditText city=field("City",false),price=field("Price or quote",false),desc=field("Description",false);desc.setSingleLine(false);desc.setMinLines(4);text("All new listings require moderation before public display. Do not include sensitive personal information.",14,false);
        content.addView(btn("Submit for review",()->{String t=title.getText().toString().trim(),c=city.getText().toString().trim(),p=price.getText().toString(),d=desc.getText().toString().trim(),cat=categories[chosen[0]],st=states[chosen[2]],spec=chosen[1]==0?"":specialties[chosen[1]-1];if(t.isEmpty()||t.length()>80||c.isEmpty()||c.length()>60||p.length()>50||d.isEmpty()||d.length()>1000||(cat.equals("Professional Services")&&spec.isEmpty())){toast("Check required fields and text lengths.");return;}run(()->{JSONObject body=obj("title",t,"category",cat,"state",st,"city",c,"price",p,"description",d);if(cat.equals("Professional Services"))body.put("service_type",spec);request("/rest/v1/hl_listings","POST",body,token);ui(()->{toast("Submitted for moderation.");if(screen.equals("Post"))showPost();});loadAccount(token,id);});}));
    }
}

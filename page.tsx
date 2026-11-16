 "use client";

import { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

export default function Home() {
  const [session, setSession] = useState<any>(null);
  const [profile, setProfile] = useState<any>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [mode, setMode] = useState<"login" | "signup">("login");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      if (data.session) loadProfile(data.session.user.id);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, s) => {
      setSession(s);
      if (s) loadProfile(s.user.id);
      else setProfile(null);
    });
    return () => listener.subscription.unsubscribe();
  }, []);

  async function loadProfile(id: string) {
    if (!supabase) return;
    const { data } = await supabase.from("profiles").select("*").eq("id", id).maybeSingle();
    setProfile(data);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!supabase) {
      setMessage("إعدادات الربط غير موجودة. أضيفي رابط Supabase والمفتاح العام في إعدادات Vercel.");
      return;
    }
    setBusy(true); setMessage("");
    try {
      if (mode === "signup") {
        const { error } = await supabase.auth.signUp({
          email, password,
          options: { data: { full_name: name } }
        });
        if (error) throw error;
        setMessage("تم استلام طلب إنشاء الحساب. يحتاج تفعيل/موافقة الدكتور قبل الانضمام للمعسكر.");
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
      }
    } catch (err: any) {
      setMessage(err.message || "حصل خطأ. راجعي البيانات وحاولي مرة أخرى.");
    } finally { setBusy(false); }
  }

  async function logout() {
    await supabase?.auth.signOut();
    setSession(null); setProfile(null);
  }

  return (
    <main>
      <div className="glow one" /><div className="glow two" />
      <header className="top"><div className="mark">40</div><span>40 DAYS CAMP</span><small>رحلة 40 يوم من الالتزام والإنجاز</small></header>
      {!session ? (
        <section className="panel">
          <div className="eyebrow">ابدأ رحلتك</div>
          <h1>كل يوم فرصة<br/><em>لإنجاز جديد.</em></h1>
          <p className="intro">مساحة منظمة للمذاكرة والمتابعة والتحدي، خطوة بخطوة.</p>
          <div className="tabs">
            <button className={mode==="login"?"active":""} onClick={()=>{setMode("login");setMessage("");}}>تسجيل الدخول</button>
            <button className={mode==="signup"?"active":""} onClick={()=>{setMode("signup");setMessage("");}}>طلب انضمام</button>
          </div>
          <form onSubmit={submit}>
            {mode==="signup" && <label>الاسم بالكامل<input value={name} onChange={e=>setName(e.target.value)} required placeholder="اكتبي اسمك" /></label>}
            <label>البريد الإلكتروني<input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="name@example.com" /></label>
            <label>كلمة المرور<input type="password" value={password} onChange={e=>setPassword(e.target.value)} required minLength={6} placeholder="••••••••" /></label>
            <button className="primary" disabled={busy}>{busy?"جارٍ التنفيذ...":mode==="login"?"دخول إلى حسابي":"إرسال طلب الانضمام"}</button>
          </form>
          {message && <div className="message">{message}</div>}
          <div className="footnote">الانضمام للمعسكر يتم بعد موافقة الدكتور.</div>
        </section>
      ) : (
        <section className="panel dashboard">
          <div className="eyebrow">مساحتك داخل المعسكر</div>
          <h1>أهلًا بيك <em>{profile?.full_name || session.user.email}</em></h1>
          <p className="intro">تم تسجيل الدخول بنجاح. دي بداية لوحة حسابك.</p>
          <div className="info"><span>نوع الحساب</span><strong>{profile?.role === "doctor" ? "الدكتور" : "طالب"}</strong></div>
          <div className="info"><span>حالة الحساب</span><strong>{profile?.role === "doctor" ? "إدارة المعسكر" : "بانتظار اعتماد/إضافة الدكتور"}</strong></div>
          <button className="primary" onClick={logout}>تسجيل الخروج</button>
        </section>
      )}
      <footer>40 DAYS CAMP <span>•</span> التزامك اليوم يصنع فرق بكرة</footer>
    </main>
  );
}

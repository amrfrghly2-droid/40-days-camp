<section className="card">
                  <h2>خطة إنقاذ التراكمات (قسمي وخلصي!)</h2>
                  <p className="muted" style={{ marginBottom: "15px" }}>عندك تراكمات في مادة معينة ومش عارفة تبدئي منين؟ دخلي عدد الدروس المتبقية والأيام المتاحة، وهنحسبلك خطة يومية واضحة:</p>
                  
                  <form onSubmit={calculateBacklog} className="form" style={{ display: "flex", flexDirection: "column", gap: "10px", marginBottom: "20px" }}>
                    <label>اسم المادة (مثلاً: فيزياء - الباب الأول)</label>
                    <input value={backlogSubject} onChange={e => setBacklogSubject(e.target.value)} placeholder="مثال: فيزياء" required />
                    
                    <label>عدد الدروس أو المحاضرات المتراكمة</label>
                    <input type="number" value={backlogLessons} onChange={e => setBacklogLessons(e.target.value)} placeholder="مثال: 12" required min="1" />
                    
                    <label>عدد الأيام المتاحة لإنهاء التراكمات</label>
                    <input type="number" value={backlogDays} onChange={e => setBacklogDays(e.target.value)} placeholder="مثال: 4" required min="1" />
                    
                    <button className="primary small" type="submit">إنشاء خطة الإنقاذ المخصصة</button>
                  </form>

                  {backlogPlan && (
                    <div style={{ background: "rgba(59, 130, 246, 0.1)", border: "1px solid #3b82f6", padding: "16px", borderRadius: "12px" }}>
                      <h3 style={{ color: "#1e3a8a", margin: "0 0 8px" }}>خطة الإنقاذ لـ {backlogPlan.subject}:</h3>
                      <p style={{ margin: "4px 0", fontSize: "1.02rem" }}>عشان تخلصي <b>{backlogPlan.lessons} درس</b> في خلال <b>{backlogPlan.days} أيام</b>:</p>
                      <div style={{ fontSize: "1.2rem", fontWeight: "bold", color: "#2563eb", margin: "10px 0" }}>
                        المطلوب منك: مذاكرة {backlogPlan.daily} دروس يومياً فقط!
                      </div>
                      <p style={{ fontSize: "0.9rem", color: "#475569", margin: 0 }}>يلا ابدئي النهاردة بالدرس الأول واعتبري التراكمات دي صفحة واتقفلت.</p>
                    </div>
                  )}
                </section>
                )}

                {tab === "ibadah" && !isDoctor && (
                  <section className="card">
                    <h2>جدول العبادات والروحانيات (بركة الوقت والتركيز)</h2>
                    <p className="muted" style={{ marginBottom: "15px" }}>الالتزام بالصلوات والأذكار هو سر السكينة والتوفيق في المذاكرة. علمي على العبادات اليومية عشان تزيدي نقاطك وتكسبي بركة الوقت:</p>
                    
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: "10px" }}>
                      {[
                        ["fajr", "صلاة الفجر في وقتها 🌅"],
                        ["dhuhr", "صلاة الظهر ☀️"],
                        ["asr", "صلاة العصر 🌤️"],
                        ["maghrib", "صلاة المغرب 🌇"],
                        ["isha", "صلاة العشاء 🌙"],
                        ["azkarSabah", "أذكار الصباح 📿"],
                        ["azkarMasaa", "أذكار المساء 📿"],
                        ["quran", "ورد القرآن اليومي 📖"]
                      ].map(([key, label]) => (
                        <div 
                          key={key} 
                          onClick={() => toggleIbadahKey(key as keyof typeof ibadah)}
                          style={{ 
                            background: ibadah[key as keyof typeof ibadah] ? "rgba(16, 185, 129, 0.15)" : "#f8fafc", 
                            border: `2px solid ${ibadah[key as keyof typeof ibadah] ? "#10b981" : "#cbd5e1"}`,
                            padding: "14px", 
                            borderRadius: "10px", 
                            cursor: "pointer",
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            fontWeight: "bold",
                            color: ibadah[key as keyof typeof ibadah] ? "#065f46" : "#334155"
                          }}
                        >
                          <span>{label}</span>
                          <span>{ibadah[key as keyof typeof ibadah] ? "✅" : "⭕"}</span>
                        </div>
                      ))}
                    </div>

                    <div style={{ marginTop: "20px", background: "#f1f5f9", padding: "12px", borderRadius: "10px", textAlign: "center" }}>
                      <b>نقاط الروحانيات المضافة لمجموعك: +{ibadahBonus} نقطة</b>
                    </div>
                  </section>
                )}

                {tab === "tasks" && (
                  <section className="card">
                    <h2>جدول المهام اليومية (إضافة وإنجاز)</h2>
                    <p className="muted">أضيفي مهامك اليومية أو تابعي مهام المنصة وسجلي وقت التركيز:</p>
                    
                    {!isDoctor && (
                      <form onSubmit={createMyTask} className="form" style={{ background: "#f8fafc", padding: "14px", borderRadius: "10px", border: "1px solid #e2e8f0", marginBottom: "20px" }}>
                        <h4 style={{ margin: "0 0 10px", color: "#1e3a8a" }}>إضافة مهمة شخصية جديدة اليوم:</h4>
                        <div style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
                          <input value={myTaskTitle} onChange={e => setMyTaskTitle(e.target.value)} placeholder="اسم المهمة (مثلاً: حل 50 سؤال كيمياء العضوية)" required />
                          <div style={{ display: "flex", gap: "8px" }}>
                            <input value={myTaskSubject} onChange={e => setMyTaskSubject(e.target.value)} placeholder="المادة" style={{ flex: 1 }} />
                            <input value={myTaskPoints} onChange={e => setMyTaskPoints(e.target.value)} placeholder="النقاط" type="number" style={{ width: "90px" }} />
                          </div>
                          <button className="primary small" type="submit">إضافة المهمة لجدولي</button>
                        </div>
                      </form>
                    )}

                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      {tasks.map(t => {
                        const isRunning = activeTimerTaskId === t.id;
                        const sub = mySub(t.id);
                        return (
                          <div key={t.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f8fafc", border: "1px solid #cbd5e1", padding: "14px", borderRadius: "10px", flexWrap: "wrap", gap: "10px" }}>
                            <div>
                              <b>{t.title}</b>
                              <small style={{ display: "block", color: "#64748b" }}>المادة: {t.subject} · الوقت المسجل: <b>{t.time_spent || 0} دقيقة</b></small>
                            </div>
                            <div style={{ display: "flex", gap: "8px", alignItems: "center" }}>
                              <span className="points">{t.points} نقطة</span>
                              {!isDoctor && (
                                <>
                                  <button className={isRunning ? "primary small" : "soft small"} onClick={() => toggleTaskTimer(t.id, t.time_spent || 0)}>
                                    {isRunning ? `إيقاف التايمر (${Math.floor(taskSeconds / 60)}د)` : "بدء التايمر ⏱️"}
                                  </button>
                                  {sub?.status === "approved" ? (
                                    <span style={{ color: "#10b981", fontWeight: "bold" }}>معتمد ✅</span>
                                  ) : (
                                    <button className="primary small" onClick={() => submitTask(t.id)}>
                                      {sub ? "إعادة الإرسال" : "إثبات الإنجاز"}
                                    </button>
                                  )}
                                </>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {tab === "submission" && !isDoctor && (
                  <section className="card">
                    <h2>إثبات ومتابعة الإنجازات اليومية</h2>
                    <p className="muted">هنا يمكنك متابعة حالة المهام التي قمتِ بإثبات إنجازها وموقف مراجعتها من الإدارة:</p>
                    <div style={{ display: "flex", flexDirection: "column", gap: "10px" }}>
                      {tasks.map(t => {
                        const sub = mySub(t.id);
                        return (
                          <div key={t.id} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "#f8fafc", border: "1px solid #cbd5e1", padding: "12px", borderRadius: "8px" }}>
                            <div>
                              <b>{t.title}</b>
                              <small style={{ display: "block", color: "#64748b" }}>المادة: {t.subject}</small>
                            </div>
                            <div>
                              {!sub ? (
                                <button className="primary small" onClick={() => submitTask(t.id)}>إثبات الإنجاز</button>
                              ) : sub.status === "approved" ? (
                                <span style={{ color: "#10b981", fontWeight: "bold" }}>تم الاعتماد ✅</span>
                              ) : sub.status === "rejected" ? (
                                <span style={{ color: "#ef4444", fontWeight: "bold" }}>مرفوض، أعيدي الإرسال</span>
                              ) : (
                                <span style={{ color: "#f59e0b", fontWeight: "bold" }}>قيد المراجعة ⏳</span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </section>
                )}

                {tab === "live_room" && (
                  <section className="card">
                    <h2>غرفة المذاكرة الحية وساعة التركيز (Pomodoro)</h2>
                    <p className="muted">ركزي في مذاكرتك واجعلي وقتك محسوباً مع زميلاتك في تيم الدكتور عمر جمال:</p>
                    
                    <div style={{ background: "linear-gradient(135deg, #0f172a, #1e293b)", color: "#fff", padding: "24px", borderRadius: "16px", textAlign: "center", marginBottom: "20px" }}>
                      <div style={{ fontSize: "0.9rem", color: "#94a3b8", marginBottom: "5px" }}>وضع التركيز الحالي: {pomoMode === "focus" ? "جلسة تركيز واستغراق عميق 📚" : "استراحة قصيرة لتجديد النشاط ☕"}</div>
                      <div style={{ fontSize: "3rem", fontWeight: "bold", fontFamily: "monospace", margin: "10px 0" }}>
                        {String(Math.floor(pomoSeconds / 60)).padStart(2, '0')}:{String(pomoSeconds % 60).padStart(2, '0')}
                      </div>
                      <div style={{ display: "flex", justifyContent: "center", gap: "10px", marginTop: "15px" }}>
                        <button className="primary small" onClick={() => setPomoRunning(!pomoRunning)}>
                          {pomoRunning ? "إيقاف مؤقت" : "بدء الجلسة"}
                        </button>
                        <button className="soft small" style={{ color: "#fff", borderColor: "#475569" }} onClick={() => { setPomoRunning(false); setPomoSeconds(pomoMode ===
// منصة متابعة دكتور عمر جمال

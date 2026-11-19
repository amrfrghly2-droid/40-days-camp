import { NextResponse } from "next/server";

const MODELS = ["gemini-3.8-flash", "gemini-2.5-flash", "gemini-2.0-flash"];

function buildImmediateDoctorText(params: {
  action: string;
  studentName: string;
  dateStr: string;
  subjects: string;
  availableHours: string;
  backlogs: string;
  scheduleNotes: string;
  totalMinutesToday: number;
}) {
  const sName = params.studentName || "طالب";
  const dStr = params.dateStr || new Date().toISOString().slice(0, 10);
  const subj = params.subjects || "المواد المقررة";
  const hrs = params.availableHours || `${params.totalMinutesToday || 0} دقيقة مسجلة`;
  const bkl = params.backlogs || "لا يوجد";
  const notes = params.scheduleNotes || "لا يوجد";

  if (params.action === "weekly_schedule") {
    const days = ["السبت", "الأحد", "الإثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة"];
    const scheduleBody = days
      .map((day, i) => {
        if (day === "الجمعة") {
          return `• ${day}: مراجعة شاملة لما أُنجز خلال الأسبوع + معالجة أسرع نقطة متراكمة + راحة ذهنية منظمة.`;
        }
        return `• ${day}: تركيز أساسي على (${subj}) — خصص الجزء الأول للدرس/المهمة الأساسية والحل، والجزء الثاني لمتابعة المتراكمات (${bkl}) وفق وقتك المتاح (${hrs}).`;
      })
      .join("\n");

    return `جدول أسبوعي منظم للطالب ${sName}
الوقت المتاح: ${hrs}
المتراكمات: ${bkl}
ملاحظات ومواعيد: ${notes}

${scheduleBody}

توجيه عام: التزم ببداية واضحة كل يوم، ووازن بين الفهم العميق وحل الأسئلة دون إرهاق مفرط حتى تستمر بنفس الكفاءة طوال الأسبوع.`;
  }

  return `📋 تقرير الطالب ${sName} | 📅 ${dStr}

👨🏻‍💻 المهام المطلوبة:
${subj} (الوقت/النشاط: ${hrs})

1. **منهجية المذاكرة والتطبيق:**
   ابدأ بالمهمة الأعلى أهمية، افهم الفكرة الأساسية بوضوح، ثم طبّق بالحل الفعلي ودوّن الملاحظات أو الأخطاء التي واجهتك أثناء الحل.

⏰ ترتيب اليوم وإدارة الوقت:
   قسّم يومك إلى فترات تركيز واضحة تتخللها فترات راحة قصيرة، وابتعد عن المشتتات أثناء الجلسات الأساسية.

📵 عادات مهمة طول اليوم:
   حافظ على نوم منتظم، واهتم بالترطيب والراحة القصيرة بين الجلسات، وسجّل إنجازك أولاً بأول.

🎯 نقطة تركيز لليوم التالي:
   ركّز غداً على إنهاء النقاط المتبقية أو المتراكمات (${bkl}) مع مراجعة سريعة لأهم ما أُنجز اليوم (${notes}).

🌷 كلمة له:
   يا ${sName}، استمر بثبات وثقة؛ كل خطوة منضبطة تقرّبك أكثر من هدفك، ونحن معك لمتابعتك ودعمك حتى النهاية.`;
}

async function callGeminiWithTimeout(model: string, apiKey: string, promptText: string) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 7500);

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: promptText }] }],
          generationConfig: { temperature: 0.55, maxOutputTokens: 1800 }
        })
      }
    );

    const data = await response.json();
    if (!response.ok) return null;

    const text =
      data?.candidates?.[0]?.content?.parts
        ?.map((p: { text?: string }) => p.text || "")
        .join("")
        .trim() || "";

    return text || null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const {
      action,
      studentName,
      dateStr,
      subjects,
      availableHours,
      backlogs,
      scheduleNotes,
      tasksSummary,
      totalMinutesToday
    } = body;

    const normalizedAction = action === "weekly_schedule" ? "weekly_schedule" : "daily_report";
    const sName = studentName || "طالب";
    const dStr = dateStr || new Date().toISOString().slice(0, 10);
    const subj = subjects || tasksSummary || "مهام اليوم الدراسية";
    const hrs = availableHours || `${totalMinutesToday || 0} دقيقة مسجلة`;
    const bkl = backlogs || "لا يوجد";
    const notes = scheduleNotes || tasksSummary || "لا يوجد";
    const minsToday = Number(totalMinutesToday) || 0;

    const apiKey = process.env.GEMINI_API_KEY;
    if (apiKey) {
      const baseRules = `
قواعد صارمة جداً:
1. استخدم الخطاب المذكر بشكل كامل ومتسق في كل العناوين والفقرات والكلمة الختامية (خاطب الطالب بصفته مذكراً: ابدأ، ركّز، ذاكر، حلّ، راجع، لا تؤجّل).
2. أخرج محتوى شاملاً، منظماً، واضحاً، واقعياً، ومشجعاً دون إطالة مملة أو تأخير.
`;

      const promptText =
        normalizedAction === "weekly_schedule"
          ? `
${baseRules}
المطلوب: إعداد جدول أسبوعي دراسي شامل ومنظم للطالب "${sName}" بناءً على:
- المواد المطلوبة: ${subj}
- الوقت المتاح: ${hrs}
- المتراكمات: ${bkl}
- ملاحظات ومواعيد الدروس/المحاضرات: ${notes}

قسّم الأسبوع من السبت إلى الجمعة بوضوح، ووازن بين المواد الأساسية/الشرعية والمتراكمات والمراجعة والراحة، واذكر أولوية كل يوم بشكل عملي.
`
          : `
${baseRules}
المطلوب: صياغة تقرير يومي شامل للطالب "${sName}" بتاريخ (${dStr}) بهذا الهيكل:

📋 تقرير الطالب ${sName} | 📅 ${dStr}

👨🏻‍💻 المهام المطلوبة:
(اذكر المهام بوضوح)

ثم قسّم كل مهمة/مادة في فقرة مستقلة تشرح كيف يذاكرها بعمق وفهم وتطبيق عملي، ثم:
⏰ ترتيب اليوم وإدارة الوقت
📵 عادات مهمة طول اليوم
🎯 نقطة تركيز لليوم التالي
🌷 كلمة له:

البيانات:
- المواد / المهام: ${subj}
- الوقت المتاح / المسجل اليوم: ${hrs} (${minsToday} دقيقة مسجلة)
- المتراكمات: ${bkl}
- ملاحظات إضافية: ${notes}
`;

      for (const model of MODELS) {
        const generatedText = await callGeminiWithTimeout(model, apiKey, promptText);
        if (generatedText) {
          return NextResponse.json({ text: generatedText });
        }
      }
    }

    return NextResponse.json({
      text: buildImmediateDoctorText({
        action: normalizedAction,
        studentName: sName,
        dateStr: dStr,
        subjects: subj,
        availableHours: hrs,
        backlogs: bkl,
        scheduleNotes: notes,
        totalMinutesToday: minsToday
      })
    });
  } catch (err: any) {
    return NextResponse.json(
      { error: err?.message || "حدث خطأ غير متوقع في الخادم." },
      { status: 500 }
    );
  }
}

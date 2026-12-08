طريقة التصفير والرفع السريع على نفس المستودع والرابط:

1. فكي الضغط عن الملف المضغوط على جهازك.
2. في مستودعك على GitHub (فرع main): احذفي الملفات والمجلدات القديمة غير المطلوبة.
3. ارفعي كل محتويات المجلد المفكوك (package.json, tsconfig.json, next.config.ts, postcss.config.mjs, tailwind.config.ts, app/, lib/, components/, supabase/) دفعة واحدة في جذر المستودع واعملي Commit.
4. في Vercel: تأكدي أن متغيرات البيئة NEXT_PUBLIC_SUPABASE_URL و NEXT_PUBLIC_SUPABASE_ANON_KEY مضبوطة كما هي، وسيبدأ البناء تلقائياً على نفس الرابط.
5. في Supabase: شغّلي ملف supabase/migrations/20261208_platform_audit_badges.sql من SQL Editor.

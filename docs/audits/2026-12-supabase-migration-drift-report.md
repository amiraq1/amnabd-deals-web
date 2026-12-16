# تقرير اختلاف مخطط Supabase وسجل الهجرات (Supabase Migration Drift Report)

- **المستودع:** `amiraq1/amnabd-deals-web`
- **المشروع المستهدف (Supabase Production):** `nabd` (Project Ref: `gqjlseixaxjetxdyrrrv`)
- **تاريخ التقرير:** 2026-12-16
- **نطاق التنفيذ:** توثيق وتحليل وخطة مواءمة غير منفَّذة — **لم تُنفَّذ أي عمليات كتابة أو `supabase db push` أو `supabase migration repair` أو `supabase db reset` على قاعدة الإنتاج.**

---

## 1. فصل المصادر والأدلة (Source & Evidence Separation)

### أ. نتائج استعلامات الإنتاج المقدَّمة من المالك / الفحص التشغيلي
1. **نتائج التحقق المقدَّمة من مالك المشروع (2026-12-16):**
   - هجرة **Phase 0** طُبّقت يدوياً على الإنتاج، لكن رقم نسختها غير موجود في `supabase_migrations.schema_migrations`.
   - طبقة **Claims/Evidence** غير موجودة بالكامل في الإنتاج (الجداول، العرض، والدوال غير موجودة).
   - الهجرة رقم 10 (`20261119190000_harden_deal_claim_function_search_path.sql`) تعتمد على دالتين غير موجودتين في الإنتاج.
   - سجل `schema_migrations` العام في الإنتاج لا يطابق بصورة مؤكدة حالة المخطط الفعلية.
2. **نتائج الفحص التشغيلي السابق (`docs/audits/2026-11-15-operational-check.md`, 2026-11-15):**
   - أكّد تفعيل RLS على `public.deal_reports` وسياسة `INSERT` لـ `anon` و`authenticated` وصلاحيات الأعمدة (`deal_slug`, `reason`, `note`) وزناد التسريع (`5` لكل عرض خلال `10` دقائق و`300` إجمالاً/ساعة).
   - رصد وجود `deal_reports_created_at_hardening` في سجل الهجرات بالإنتاج برقم إصدار مختلف عن اسم الملف في المستودع (`20261103120000`).

### ب. نتائج مراجعة ملفات SQL في المستودع (`supabase/migrations/`)
- يوجد `10` ملفات SQL مرتبة زمنياً داخل `supabase/migrations/`.
- الملف الأول (`20261017074923`) يحتوي تعليقات SQL فقط بلا أوامر تنفيذية.
- الملف الرابع (`20261020150000`) يحتوي على `ALTER TABLE deals ...` بالإضافة إلى **جمل `UPDATE deals SET ...`** لتصنيف 27 عرضاً وتحديث حالاتهم.
- الملف الثامن (`20261026130000`) والعاشر (`20261119190000`) يخصان طبقة Claims/Evidence غير المفعّلة.

### ج. الاستنتاجات الهندسية
- تطبيق `20261020150000` يدوياً وتطبيق `deal_reports_created_at_hardening` برقم إصدار مختلف يعنيان وجود **انحراف فعلي (`History Drift`)** بين `supabase_migrations.schema_migrations` ومجلد `supabase/migrations/`.
- تشغيل `supabase db push` أو `supabase migration repair` أو إعادة تشغيل السلسلة الكاملة دون إثبات تطابق المخطط يشكّل خطراً مباشراً (فشل على دوال غير موجودة، تعارض قيود، أو إعادة تنفيذ `UPDATE deals` تاريخية على بيانات الإنتاج).
- نجاح وظيفة `validate-migrations` في GitHub Actions (على حاوية `postgres:16-alpine` معزولة تبدأ فارغة) **لا يثبت** حالة الإنتاج ولا يثبت أن أي هجرة طُبّقت في الإنتاج.

### د. النقاط التي لم يتم التحقق منها
- لم تُستخرج لقطة كاملة من `supabase_migrations.schema_migrations` في الإنتاج.
- لم يُجرَ فحص تطابق كامل (`pg_dump --schema-only` أو استعلامات `information_schema` و`pg_proc` و`pg_policies` و`pg_trigger`) للهجرات `1` و`2` و`3` و`5` و`6` و`7`، ولا التحقق الكامل من كل عمود/فهرس/قيد في `4` و`9`.
- بناءً عليه، **لا تُصنَّف أي هجرة على أنها `APPLIED — VERIFIED`** ما لم يثبت تطابق أثرها الكامل وسجلها؛ ووجود جزء من الأثر لا يكفي.

---

## 2. مصفوفة الهجرات العشر (Migration-by-Migration Evidence Matrix)

| Migration | Repository SQL | Production History | Actual DB Evidence | Classification | Recommended Action |
|---|---|---|---|---|---|
| `20261017074923_create_amnabd_deals_tables.sql` | تعليقات SQL فقط (بلا DDL/DML تنفيذي). | غير مؤكد (لا يوجد جرد كامل لـ `schema_migrations`). | لا أثر تنفيذي؛ متجاوَز بالملف `20261017074946`. | `UNKNOWN` | التحقق من `schema_migrations`؛ عدم التنفيذ، وتوثيق كونه ملفاً تاريخياً بلا أوامر. |
| `20261017074946_create_amnabd_deals_tables.sql` | إنشاء `deals` و`usage_guides` و`site_config` + RLS + سياسات `public_select_*`. | غير مؤكد في `schema_migrations`. | جداول التطبيق الأساسية مستخدمة في الإنتاج، لكن التطابق الكامل للأعمدة والسياسات لم يُثبت بمسح كامل. | `UNKNOWN` | جرد قرائي للأعمدة والقيود وسياسات RLS على الجداول الثلاثة ومقارنتها بالملف قبل أي `repair`. |
| `20261017171000_add_icon_url_to_deals.sql` | `ALTER TABLE deals ADD COLUMN IF NOT EXISTS icon_url text;` | غير مؤكد في `schema_migrations`. | وجود عمود `icon_url` في الإنتاج لم يُثبت باستعلام مباشر في هذا التقرير. | `UNKNOWN` | التحقق القرائي من `information_schema.columns` لعمود `deals.icon_url` وسجل `schema_migrations`. |
| `20261020150000_phase0_deals_schema_and_classification.sql` | إضافة أعمدة Phase 0 (`name`, `headline_value`, `key_condition`, `use_cases`, `status`, `ends_at`) + `UPDATE deals` لـ 27 عرضاً. | نسختها (`20261020150000`) **غير موجودة** في `schema_migrations` (وفق تأكيد المالك). | طُبقت يدوياً في الإنتاج (وفق تأكيد المالك)، دون إثبات تفصيلي لبقاء كل عمود/قيمة افتراضية كما في SQL. | `HISTORY DRIFT` | عدم إعادة تشغيل الملف (يحوي `UPDATE deals`)؛ التحقق من الأعمدة والـ defaults، ثم إدراج النسخة في خطة `repair` بعد الإثبات واختبار Staging. |
| `20261020210000_deal_reports.sql` | إنشاء `public.deal_reports` + تفعيل RLS + سياسة `Allow anonymous insert on deal_reports`. | غير مؤكد في `schema_migrations`. | جدول `public.deal_reports` موجود ومفعّل عليه RLS (عُيّن في فحص 2026-11-15)، لكن التطابق الكامل مع الهجرة الأولية وسجلها غير مثبت. | `UNKNOWN` | جرد بنية `deal_reports` وسياساته الحالية ومقارنتها مع الهجرتين `20261020210000` و`20261026120000` و`20261103120000`. |
| `20261023000001_deal_reports_slug_fk.sql` | قيد `deals_slug_key` على `deals(slug)` ومفتاح أجنبي `deal_reports_deal_slug_fkey` على `deal_reports(deal_slug)`. | غير مؤكد في `schema_migrations`. | لم يُتحقق مباشرة من وجود القيدين `deals_slug_key` و`deal_reports_deal_slug_fkey` في الإنتاج. | `UNKNOWN` | التحقق القرائي من `pg_constraint` على `deals` و`deal_reports` قبل أي مواءمة. |
| `20261026120000_deal_reports_hardening.sql` | تقييد `GRANT INSERT (deal_slug, reason, note)` + إنشاء دالة `deal_reports_throttle()` وزناد `trg_deal_reports_throttle`. | غير مؤكد في `schema_migrations`. | فحص 2026-11-15 أثبت تفعيل صلاحيات الأعمدة والزناد بصيغته المحدّثة لاحقاً، دون إثبات `schema_migrations` للنسخة `20261026120000`. | `UNKNOWN` | التحقق القرائي من `schema_migrations` ومن `information_schema.column_privileges` وتعريف الزناد الحالي. |
| `20261026130000_deal_claims_and_evidence.sql` | إنشاء `deal_claims` و`deal_claim_evidence` و`publishable_claims` و`touch_updated_at()` و`claim_evidence_status(uuid)` و`claim_is_publishable(uuid)` + RLS. | غير مسجلة في `schema_migrations` (غير مطبقة). | التحقق من الإنتاج (2026-12-16) أثبت **عدم وجود** الجداول والعرض والدوال في Supabase Production. | `NOT APPLIED — VERIFIED` | إبقاء الهجرة غير مطبقة في الإنتاج؛ عزلها إجرائياً عن أي نشر حتى يكتمل مسار Staging وموافقة المالك. |
| `20261103120000_deal_reports_created_at_hardening.sql` | تحديث `deal_reports_throttle()` (فرض `new.created_at` خادمياً + قفلين استشاريين + حد 5/10د و300/ساعة) وإعادة ربط الزناد. | مسجلة في `schema_migrations` برقم إصدار مختلف عن `20261103120000` (وفق فحص 2026-11-15). | فحص 2026-11-15 أكد تفعيل السياسات والزناد وحدود التسريع، دون إثبات `pg_proc.proconfig` أو مقارنة نص الدالة حرفياً. | `HISTORY DRIFT` | قراءة النسخة المسجلة فعلياً في `schema_migrations` وتعريف `deal_reports_throttle()` و`proconfig` في الإنتاج قبل أي تسوية. |
| `20261119190000_harden_deal_claim_function_search_path.sql` | `ALTER FUNCTION` لضبط `search_path = pg_catalog` على `claim_evidence_status(uuid)` و`claim_is_publishable(uuid)`. | غير مطبقة. | الدالتان المستهدفتان **غير موجودتين** في الإنتاج (وفق تحقق 2026-12-16). | `NOT APPLIED — VERIFIED` | ممنوع تشغيلها منفردة؛ تُطبّق فقط إذا تقرر تفعيل Claims/Evidence لاحقاً عبر مسار Staging المعتمد. |

---

## 3. استراتيجية المواءمة الآمنة (Migration Safety Strategy — غير منفَّذة)

> **قيود صارمة:** يُحظر تنفيذ `supabase db push` أو `supabase migration repair` أو `supabase db reset` أو أي SQL كتابة على الإنتاج في هذه المرحلة. أي أوامر `repair` مستقبلية واردة أدناه هي مرجع تخطيطي فقط ولا تُنفَّذ إلا بعد تحقق الشروط المسبقة (`Preconditions`) وموافقة المالك.

### خطوات الخطة التسع
1. **جرد المخطط الفعلي (Read-Only):** تصدير المخطط من الإنتاج بصلاحية قراءة فقط (`pg_dump --schema-only` أو استعلامات `pg_catalog`/`information_schema`)، واستخراج كامل جدول `supabase_migrations.schema_migrations`.
2. **مقارنة الجداول والأعمدة والقيود والفهارس:** التحقق لكل هجرة (`2, 3, 4, 5, 6`) من وجود كل جدول وعمود ونوع بيانات وقيمة افتراضية و`CHECK` و`UNIQUE` و`FOREIGN KEY` وفهرس.
3. **مقارنة RLS والسياسات (`pg_policies`):** التحقق من تفعيل `rowsecurity` ومطابقة أسماء وأدوار وتعبيرات كل `POLICY` على `deals` و`usage_guides` و`site_config` و`deal_reports`.
4. **مقارنة الدوال والزنادات (`pg_proc`, `pg_trigger`):** التحقق من تعريف `deal_reports_throttle()` و`prosecdef` و`proconfig` (`search_path`) والزناد `trg_deal_reports_throttle`.
5. **مقارنة `GRANTS` و`REVOKES`:** التحقق من صلاحيات الجداول والأعمدة والدوال لأدوار `public`, `anon`, `authenticated`, `service_role`.
6. **مراجعة جمل `UPDATE` وتغييرات البيانات:** فحص `20261020150000_phase0_deals_schema_and_classification.sql` وأي DML تاريخي آخر لضمان **عدم** إعادة تشغيل `UPDATE deals` على بيانات الإنتاج الحالية.
7. **تحديد الهجرات المؤهلة للتسجيل الآمن (`repair`) بعد الإثبات:** فقط الهجرات التي يُثبت تطابق كامل أثرها حرفياً (مثل `20261020150000` بعد إثبات أعمدة Phase 0، وتسوية اختلاف رقم نسخة `deal_reports_created_at_hardening` مع `20261103120000`).
8. **تحديد الهجرات التي تحتاج Staging:** أي هجرة يُكتشف فيها نقص أو اختلاف فعلي في الإنتاج، وأي تفعيل مستقبلي لـ `20261026130000` و`20261119190000` يجب اختباره بالكامل على مشروع Staging مستقل أولاً.
9. **تحديد الهجرات المستبعدة من مسار النشر الحالي:** إبقاء `20261026130000_deal_claims_and_evidence.sql` و`20261119190000_harden_deal_claim_function_search_path.sql` مستبعدتَين من أي تطبيق إنتاجي حالي حتى يصدر قرار تفعيل مستقل.

### الشروط المسبقة لأي `migration repair` مستقبلي (غير منفَّذ)
- **Precondition 1:** وجود سجل جرد قرائي مؤرخ يثبت تطابق 100% من الكائنات والسياسات والأذونات للهجرة المحددة.
- **Precondition 2:** التحقق من خطوات التسوية على نسخة Staging مطابقة لبنية الإنتاج.
- **Precondition 3:** موافقة خطية صريحة من مالك المشروع قبل تشغيل أي أمر مثل `supabase migration repair --status applied <version>` (مثال مرجعي فقط للعرض ولا يُنفَّذ الآن).

---

## 4. سياسة تفعيل Claims/Evidence ومنع التطبيق العرضي (Activation Policy)

- **الوضع الحالي:** الميزة **غير مفعّلة**، ولا تُحذف أو تُنقل ملفات SQL التاريخية قبل مراجعة جميع البيئات.
- **ضمان عدم التطبيق العرضي في الإنتاج:**
  1. عدم ربط مسار نشر GitHub Pages (`Verify & Deploy`) بأي خطوة `supabase db push` على الإنتاج.
  2. إبقاء توثيق حالة الإنتاج ([docs/claims-evidence-status.md](../claims-evidence-status.md)) مرجعاً صريحاً بأن `20261026130000` و`20261119190000` غير مطبقتين.
  3. إلزام أي مهمة صيانة مستقبلية بقراءة هذا التقرير قبل لمس `supabase/migrations/`.
- **شروط التفعيل المستقبلي الإلزامية (8 مراحل):**
  1. مراجعة التصميم وتحديثه إن لزم.
  2. تطبيق الهجرات على مشروع **Staging Supabase** مستقل.
  3. اختبار تنفيذ SQL كاملاً (بما فيه البذور التجريبية والقيود).
  4. مراجعة `SECURITY DEFINER` و`SET search_path = pg_catalog`.
  5. اختبارات RLS وصلاحيات `anon` / `authenticated` / `service_role`.
  6. اختبار تكامل التطبيق مع `publishable_claims` دون كسر مسار التحميل الحالي.
  7. موافقة صريحة من مالك المشروع.
  8. خطة نشر إنتاجي وخطة تراجع (`Rollback Plan`) منفصلتَين.
